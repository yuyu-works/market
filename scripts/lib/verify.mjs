// Reads a data package back with the client's own API client and install checks, the way Yuyu Code
// reads the account service: every listing as the client parses it, every page of the directory,
// the standings, every file of every version with its SHA-256, every icon, and each version as its
// kind installs. Anything the client would read differently, refuse or fail on is a problem, named
// with the item. The pack reads through the reference handler; scripts/check-server.mjs reads a
// running service the same way.

import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { listingImages } from './listing-previews.mjs'

/**
 * Problems with what `fetch` answers at `base`, whose listings should be `expected` by id with
 * their items' keys, and how much was read. With a `token` the signed-in endpoints are tried too.
 */
export async function verifyPackage({ client, appVersion, expected, base, fetch: send, token }) {
  const [
    marketApi,
    community,
    publishTools,
    yuyuMarket,
    pluginPackage,
    skills,
    workflowFormat,
    themePackage,
    avatarPacks,
    avatarPackStore,
    icons,
    marketPublish,
    kettuVersion,
  ] = await Promise.all([
    client.load('src/main/market-api.ts'),
    client.load('src/agent-host/marketplace/community.ts'),
    client.load('src/agent-host/marketplace/publish-tools.ts'),
    client.load('src/main/yuyu/market.ts'),
    client.load('src/agent-host/plugins/package.ts'),
    client.load('src/agent-host/marketplace/skills.ts'),
    client.load('src/agent-host/workflow/format.ts'),
    client.load('src/shared/theme-package.ts'),
    client.load('src/shared/avatar-packs.ts'),
    client.load('src/agent-host/bots/avatar-packs.ts'),
    client.load('src/agent-host/plugins/icon.ts'),
    client.load('src/shared/market-publish.ts'),
    client.load('src/shared/yuyu/kettu-version.ts'),
  ])
  const { MarketApi, MarketApiError, MarketUnauthorized, iconPath, marketCallOf } = marketApi
  const { checkFileList, matches, modeOf } = community
  const problems = []
  const read = { requests: 0, pages: 0, files: 0, icons: 0, samples: 0, installs: 0 }
  const say = (key, message) => problems.push(`${key}: ${message}`)
  const fetch = (url, init) => {
    read.requests++
    return send(url, init)
  }
  const anonymous = new MarketApi({ base, token: null, fetch })
  const signedIn = token ? new MarketApi({ base, token, fetch }) : null
  const all = [...expected.values()]
  const keyOf = (id) => expected.get(id)?.key ?? id
  const installVersions = {
    kettu: appVersion === client.version ? kettuVersion.KETTU_VERSION : appVersion,
    app: appVersion === kettuVersion.KETTU_VERSION ? client.version : appVersion,
    profiles: true,
  }

  // Each listing as the client parses it is what the package says, field by field.
  for (const { key, listing } of all) {
    let parsed
    const wrote = { ...listing, mine: false }
    try {
      parsed = await anonymous.listing(listing.id)
      // Clients that omit the website's previews still need a service that returns them.
      if (listing.previews && !Object.hasOwn(parsed, 'previews')) {
        const response = await fetch(`${base}/api/v1/marketplace/listings/${listing.id}`)
        const raw = await response.json()
        if (!response.ok || !isDeepStrictEqual(raw.listing?.previews, listing.previews)) {
          say(key, 'its listing previews differ')
        }
        delete wrote.previews
      }
    } catch (error) {
      say(key, `the client cannot read its listing: ${error.message}`)
      continue
    }
    // Newer clients return null for a missing share link. A supplied URL must still match.
    if (!Object.hasOwn(wrote, 'shareUrl') && parsed.shareUrl === null) wrote.shareUrl = null
    // Since 0.2.9 the client gives a language's title as its name too.
    for (const text of Object.values(parsed.locales ?? {})) if (text.name === text.title) delete text.name
    for (const field of new Set([...Object.keys(wrote), ...Object.keys(parsed)])) {
      if (!isDeepStrictEqual(parsed[field], wrote[field])) {
        say(
          key,
          `the client reads the listing's ${field} as ${JSON.stringify(parsed[field])}, not ${JSON.stringify(wrote[field])}`,
        )
      }
    }
  }

  // Every page of the directory for each filter the client sends, each listing once.
  const unknownId = ['aaaaaaaaaa', 'aaaaaaaaab', 'aaaaaaaaac'].find((id) => !expected.has(id))
  // Each filter with the listings it finds: all of them and no others, or for a search at least
  // those (a slug can be found in other listings' text too).
  const finds = (query, wanted, only = true) => ({ query, wanted, only })
  // Avatar packs are only found by their kind: clients before 0.2.7 fail on a page with one.
  const isPack = ({ listing }) => listing.kind === 'avatar-pack'
  const packs = all.filter(isPack)
  const others = all.filter((entry) => !isPack(entry))
  const scopes = [
    finds({}, others),
    ...['skill', 'workflow', 'mcp-server', 'agent-plugin', 'theme', 'avatar-pack'].map((kind) =>
      finds({ kind }, all.filter(({ listing }) => listing.kind === kind)),
    ),
    ...['popular', 'recent', 'official'].map((sort) => finds({ sort }, others)),
    ...[1, 2, 3].map((runtimeTier) =>
      finds({ runtimeTier }, all.filter(({ listing }) => listing.runtimeTier === runtimeTier)),
    ),
    ...[...new Set(all.map(({ listing }) => listing.handle))].map((publisher) =>
      finds({ publisher }, others.filter(({ listing }) => listing.handle === publisher)),
    ),
    finds({ publisher: 'someone-else' }, []),
    ...[...new Set(all.map(({ listing }) => listing.category).filter(Boolean))].map((category) =>
      finds({ category }, all.filter(({ listing }) => listing.category === category)),
    ),
    ...[others, packs].flatMap((group) =>
      group.map(({ listing }) =>
        finds(
          { q: listing.slug, ...(group === packs ? { kind: listing.kind } : {}) },
          group.filter(({ listing: other }) => other.slug.includes(listing.slug)),
          false,
        ),
      ),
    ),
  ]
  for (const { query, wanted, only } of scopes) {
    const scope = JSON.stringify(query)
    const seen = []
    let cursor
    for (let page = 0; page < 100; page++) {
      let answer
      try {
        answer = await anonymous.directory({ ...query, ...(cursor ? { cursor } : {}) })
        read.pages++
      } catch (error) {
        say('directory', `${scope} page ${page + 1} fails: ${error.message}`)
        break
      }
      seen.push(...answer.items.map((item) => item.id))
      if (answer.next === null) break
      const call = marketCallOf({ kind: 'directory', cursor: answer.next })
      if (!call) {
        say('directory', `${scope} gives a cursor the client refuses: ${answer.next}`)
        break
      }
      cursor = answer.next
    }
    if (new Set(seen).size !== seen.length) say('directory', `${scope} lists a listing twice`)
    if (!query.kind && packs.some(({ listing }) => seen.includes(listing.id))) {
      say('directory', `${scope} lists an avatar pack, which older clients cannot read`)
    }
    const ids = wanted.map(({ listing }) => listing.id)
    const missing = ids.filter((id) => !seen.includes(id))
    if (missing.length > 0) say('directory', `${scope} leaves out ${missing.map(keyOf).join(', ')}`)
    if (only) {
      const extra = seen.filter((id) => !ids.includes(id))
      if (extra.length > 0) say('directory', `${scope} also lists ${extra.map(keyOf).join(', ')}`)
    }
  }

  try {
    const { total } = await anonymous.directory({ kind: 'avatar-pack' })
    if (total !== packs.length) say('directory', `it counts ${total} avatar packs, not ${packs.length}`)
    // The client also takes a 404 for no picks, so this reads the answer itself.
    const picks = await fetch(`${base}/api/v1/marketplace/featured`, { redirect: 'error' })
    if (picks.status !== 200 || !isDeepStrictEqual(await picks.json(), { items: [] })) {
      say('featured', `it answers ${picks.status}, not 200 with no items`)
    }
  } catch (error) {
    say('directory', `counting avatar packs or reading the picks fails: ${error.message}`)
  }

  // The standings of every listing, and of one the package does not have, 100 at a time as the
  // client asks.
  try {
    const ids = [...expected.keys(), unknownId]
    const standings = {}
    for (let at = 0; at < ids.length; at += 100) {
      Object.assign(standings, await anonymous.standings(ids.slice(at, at + 100)))
    }
    for (const { key, listing } of all) {
      const wanted = { state: 'listed', current: listing.version, versions: listing.versions }
      if (!isDeepStrictEqual(standings[listing.id], wanted)) {
        say(key, `its standing reads ${JSON.stringify(standings[listing.id])}`)
      }
    }
    if (!isDeepStrictEqual(standings[unknownId], { state: 'gone' })) {
      say('standings', `a listing the package does not have reads ${JSON.stringify(standings[unknownId])}, not gone`)
    }
  } catch (error) {
    say('standings', `the client cannot read them: ${error.message}`)
  }

  // What the client is told for what is not there, and for counting without signing in.
  const first = all[0].listing
  const refused = async (what, run, check) => {
    try {
      await run()
      say('errors', `${what} is answered, not refused`)
    } catch (error) {
      if (!check(error)) say('errors', `${what} is refused with ${error.constructor.name} ${JSON.stringify(error.failure ?? error.message)}`)
    }
  }
  const notFound = (error) =>
    error instanceof MarketApiError && error.failure.code === 'not_found' && error.failure.status === 404
  await refused('a listing the package does not have', () => anonymous.listing(unknownId), notFound)
  await refused('a version the listing does not have', () => anonymous.version(first.id, '999.0.0'), notFound)
  await refused('a file the version does not have', () => anonymous.file(first.id, first.version, 'no/such/file.txt'), notFound)
  await refused(
    'a cursor from no page',
    () => anonymous.directory({ cursor: '24-000000000000' }),
    (error) => error instanceof MarketApiError && error.failure.status === 400,
  )
  await refused(
    'counting an install signed out',
    () => anonymous.countInstall(first.id, first.version, 'install'),
    (error) => error instanceof MarketUnauthorized,
  )
  if (signedIn) {
    try {
      await signedIn.countInstall(first.id, first.version, 'install')
      // The API that added reports for unlisted plugins also takes structured listing reports.
      const message = 'A report from the pack check.'
      await signedIn.report(first.id, typeof signedIn.reportPlugin === 'function' ? { message } : message)
    } catch (error) {
      say('errors', `counting an install or reporting signed in fails: ${error.message}`)
    }
  }

  // Each version downloaded as the client downloads it, then read as its kind installs.
  const { AVATAR_PACK_IMAGE_MIMES, AVATAR_PACK_MAX_IMAGE_BYTES } = avatarPacks
  for (const { key, listing } of all) {
    let files
    try {
      ;({ files } = await anonymous.version(listing.id, listing.version))
      checkFileList(files)
    } catch (error) {
      say(key, `the client refuses its file list: ${error.message}`)
      continue
    }
    const downloaded = []
    for (const file of files) {
      try {
        const { bytes, sha256 } = await anonymous.file(listing.id, listing.version, file.path)
        const data = Buffer.from(bytes)
        if (!matches(file, data, sha256)) say(key, `${file.path} is not the file its version lists`)
        downloaded.push({ path: file.path, data })
        read.files++
      } catch (error) {
        say(key, `${file.path} cannot be downloaded: ${error.message}`)
      }
    }
    if (downloaded.length !== files.length) continue
    try {
      installCheck(listing, downloaded)
      read.installs++
    } catch (error) {
      say(key, `it would not install: ${error.message}`)
    }
    for (const [name, image] of listingImages(listing)) {
      try {
        if (iconPath(image.url) === null) throw new Error(`${image.url} is not a Marketplace path`)
        const { bytes, sha256 } = await anonymous.icon(image.url)
        const actual = createHash('sha256').update(bytes).digest('hex')
        if (actual !== image.sha256 || sha256 !== actual) throw new Error('its SHA-256 does not match')
        const check = name === 'icon' ? icons.checkIcon : icons.checkPreviewImage
        const checked = check(Buffer.from(bytes), image.type)
        if (!checked.ok) throw new Error(checked.reason)
        if (name !== 'icon' && (checked.width !== image.width || checked.height !== image.height)) {
          throw new Error('its size differs')
        }
        read.icons++
      } catch (error) {
        say(key, `its ${name} would not show: ${error.message}`)
      }
    }
    // An avatar pack's card shows its first avatars, fetched on their own before any install.
    for (const { id, states } of listing.avatarPack?.sample ?? []) {
      for (const [state, image] of Object.entries(states)) {
        try {
          const { bytes, sha256 } = await anonymous.icon(
            image.url,
            AVATAR_PACK_MAX_IMAGE_BYTES,
            AVATAR_PACK_IMAGE_MIMES.join(', '),
          )
          const actual = createHash('sha256').update(bytes).digest('hex')
          if (actual !== image.sha256 || sha256 !== actual) throw new Error('its SHA-256 does not match')
          const checked = avatarPacks.validateAvatarAssetBytes(new Uint8Array(bytes), image.type)
          if (!checked.ok) throw new Error(checked.message)
          read.samples++
        } catch (error) {
          say(key, `its preview of ${id} ${state} would not show: ${error.message}`)
        }
      }
    }
  }

  // The agent host's own Marketplace service, signed out, with main's read-only calls under it:
  // the directory's pages, the workflow catalog (each workflow.yaml downloaded and read), every
  // listing's page, and every plugin, skill and workflow downloaded as Install does.
  const signedOut = new Error('signed out')
  const service = new community.MarketCommunityService({
    // Nothing here reads or writes user data: no installed items are asked about.
    userDataPath: '/nonexistent/yuyu-pack-user-data',
    log: () => {},
    account: () => null,
    call: async (call) => {
      const answer = await yuyuMarket.guardedMarketCall(call, {
        base,
        fetch,
        withToken: () => Promise.reject(signedOut),
        signedOut: (error) => error === signedOut,
        account: () => null,
        revokePublishing: () => {},
      })
      if ('error' in answer) throw new publishTools.MarketCallError(answer.error)
      return answer.result
    },
    kept: () => [],
    installWorkflow: async (text, origin) => {
      const parsed = workflowFormat.parseWorkflow(text)
      return {
        entry: { id: origin.listingId, workflow: parsed.workflow, problems: parsed.problems, hash: '' },
        updated: false,
      }
    },
  })
  try {
    const seen = []
    let cursor
    do {
      const page = await service.directory(cursor ? { cursor } : {})
      if (page.error) throw new Error(page.error)
      seen.push(...page.items.map((item) => item.id))
      cursor = page.next ?? undefined
    } while (cursor)
    const missing = others.filter(({ listing }) => !seen.includes(listing.id))
    if (missing.length > 0 || seen.length !== others.length) {
      say('service', `its directory lists ${seen.length} of ${others.length}, leaving out ${missing.map(({ key }) => key).join(', ')}`)
    }
    const catalog = await service.publicWorkflows()
    const workflows = all.filter(({ listing }) => listing.kind === 'workflow')
    if (catalog.status !== 'available' || catalog.items.length !== workflows.length) {
      say('service', `its workflow catalog is ${catalog.status} with ${catalog.items.length} of ${workflows.length}`)
    }
    for (const item of catalog.items) {
      if (!item.workflow) say(keyOf(item.id), 'the workflow catalog cannot read its workflow.yaml')
    }
  } catch (error) {
    say('service', `the agent host's Marketplace service fails: ${error.message}`)
  }
  // Exercise the real skill and avatar pack installers in an isolated store, including name conflicts.
  const store = await mkdtemp(path.join(os.tmpdir(), 'market-installs-'))
  try {
    const kept = []
    const installer = new skills.MarketSkillsService({
      userDataPath: store,
      settings: () => kept,
      kettu: (id) => service.download(id, 'skill'),
    })
    const avatars = new avatarPackStore.AvatarPackStore(store)
    for (const { key, listing } of all) {
      try {
        await checkServiceInstall(listing, installer, kept, avatars)
      } catch (error) {
        say(key, `the agent host's Marketplace service would not install it: ${error.message}`)
      }
    }
  } finally {
    await rm(store, { recursive: true, force: true })
  }

  async function checkServiceInstall(listing, installer, kept, avatars) {
    const page = await service.listing(listing.id)
    if (page.state !== 'listed') throw new Error(`its page is ${page.state}`)
    if (listing.kind === 'agent-plugin') {
      const { files } = await service.download(listing.id, 'agent-plugin')
      pluginPackage.readPackage(
        files.map(({ path, data }) => ({ path, data, mode: modeOf(data) })),
        installVersions,
      )
    } else if (listing.kind === 'skill') {
      kept.push(await installer.add({ kind: 'kettu', id: listing.id }))
    } else if (listing.kind === 'workflow') {
      const entry = await service.installWorkflow(listing.id)
      if (!entry.workflow) throw new Error('the workflow library would refuse it')
    } else if (listing.kind === 'avatar-pack') {
      const { files } = await service.download(listing.id, 'avatar-pack')
      const { handle, slug, version } = listing
      const outcome = await avatars.installFromFiles(
        files.map(({ path, data }) => ({ path, bytes: new Uint8Array(data) })),
        { kind: 'marketplace', listingId: listing.id, handle, slug, version },
        { expectedVersion: version },
      )
      if (!outcome.ok) throw new Error(outcome.problems.map((found) => found.message).join('; '))
      for (const { id, states } of outcome.pack.avatars) {
        const loaded = await avatars.readAvatarStateFiles(slug, id)
        if (Object.keys(loaded?.files ?? {}).length !== Object.keys(states).length) {
          throw new Error(`a Bot could not take ${id} from the installed pack`)
        }
      }
    }
  }

  function installCheck(listing, downloaded) {
    if (listing.kind === 'agent-plugin') {
      const { contents } = pluginPackage.readPackage(
        downloaded.map(({ path, data }) => ({ path, data, mode: modeOf(data) })),
        installVersions,
      )
      if (contents.version !== listing.version) {
        throw new Error(`the package is version ${contents.version}, the listing ${listing.version}`)
      }
    } else if (listing.kind === 'skill') {
      const file = downloaded.find((item) => item.path === 'SKILL.md')
      if (!file) throw new Error('the version has no SKILL.md')
      const info = skills.skillInfo(file.data.toString('utf8'), listing.slug)
      if (marketPublish.toHandle(info.name) !== listing.slug) {
        throw new Error(`the skill is named ${info.name}, the listing ${listing.slug}`)
      }
    } else if (listing.kind === 'workflow') {
      const file = downloaded.find((item) => item.path === 'workflow.yaml')
      if (!file) throw new Error('the version has no workflow.yaml')
      const read = workflowFormat.parseWorkflow(file.data.toString('utf8'))
      if (!read.workflow) throw new Error(read.problems.map((found) => found.message).join('; '))
      if (marketPublish.toHandle(read.workflow.name) !== listing.slug) {
        throw new Error(`the workflow is named ${read.workflow.name}, the listing ${listing.slug}`)
      }
    } else if (listing.kind === 'theme') {
      const checked = themePackage.validateThemePackage(downloaded)
      if (!checked.ok) throw new Error(JSON.stringify(checked.error))
      if (checked.pkg.theme.name !== listing.name) {
        throw new Error(`the theme is named ${checked.pkg.theme.name}, the listing ${listing.name}`)
      }
    } else if (listing.kind === 'avatar-pack') {
      const checked = avatarPacks.validateAvatarPackFiles(
        downloaded.map(({ path, data }) => ({ path, bytes: new Uint8Array(data) })),
        { expectedVersion: listing.version },
      )
      if (!checked.ok) throw new Error(checked.problems.map((found) => found.message).join('; '))
      if (checked.manifest.id !== listing.slug) {
        throw new Error(`the pack's id is ${checked.manifest.id}, the listing ${listing.slug}`)
      }
    } else {
      throw new Error(`the pack does not check ${listing.kind} installs`)
    }
  }

  return { problems, read }
}
