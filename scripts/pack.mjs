#!/usr/bin/env node
// Packs the read-only Marketplace data package the account service serves to Yuyu Code: the sandbox
// plugins, skills, workflows, themes and Bot avatar packs in this repository, checked with the
// client's own publish rules, as the answers of every Marketplace endpoint. docs/data-package.md
// describes the package and the endpoints.
//
//   node scripts/pack.mjs [--client <yuyu-code checkout>] [--out <folder>] [--app-version <v>]
//   node scripts/pack.mjs --lock [--client <yuyu-code checkout>]
//   node scripts/pack.mjs --render-avatars [--client <yuyu-code checkout>]
//
// The client checkout defaults to $YUYU_CODE_DIR, else ../yuyu-code beside this repository; it
// needs its node_modules. A pack reads the files git tracks or would track, and refuses to pack
// uncommitted changes unless --allow-dirty is given. It writes <out>/marketplace/, the package,
// <out>/marketplace.tar and <out>/marketplace.tar.sha256; <out> defaults to dist/.
//
// marketplace.lock.json holds each listing's id, version, files and date. A pack only packs what
// the lock says; --lock records changes in it: a new item gets an id, a changed skill or workflow
// the next patch version, and a changed plugin, theme or avatar pack must have raised its own
// version first. A removed or held listing keeps its id and last version in the lock, even across
// repeated removals.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { openClient, withTransformTypes } from './lib/client.mjs'
import { readSource, withCredit } from './lib/community.mjs'
import { AVATAR_SAMPLES, listingPreviews, renderAvatarPreviews } from './lib/listing-previews.mjs'
import { createMarketHandler } from './lib/market-handler.mjs'
import { parseUniqueJSON, pluginReader } from './lib/plugin-json.mjs'
import { tarFolder } from './lib/tar.mjs'
import { themeSummaries } from './lib/theme-summary.mjs'
import { verifyPackage } from './lib/verify.mjs'

withTransformTypes(import.meta.url)

const REPO = path.resolve(import.meta.dirname, '..')
const FORMAT_VERSION = 1
const REPOSITORY = 'yuyu-works/market'
const PUBLISHER = 'yuyu-works'
const LOCK_FILE = 'marketplace.lock.json'
const SOURCES = ['plugins', 'skills', 'workflows', 'themes', 'avatar-packs', 'community', 'locales', 'previews']
const API = '/api/v1/marketplace'
const ICON_BASE = `${API}/icons`
const ICON_EXTENSIONS = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' }
/** The kinds with names and lines of their own in each language, and the file that has them. */
const MANIFESTS = { 'agent-plugin': 'plugin.json', 'avatar-pack': 'avatars.json' }
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

/**
 * Items that stay out of the package, with why. They do not have to pass the checks, so one can
 * wait here for the client it needs; the pack says when its client takes one. What these wait for
 * is missing in Yuyu Code 0.2.9.
 */
const HELD = {
  'community/plugins/cliproxyapi-quota':
    'waits for page views; section settings; the statusbar.item slot',
  'community/plugins/followup-desk':
    'waits for page views; the sidebar.page slot',
  'community/plugins/hindsight-kettu':
    'waits for custom and page views; section settings; the sidebar.page slot; streaming network calls',
  'plugins/auto-pull':
    'waits for page views; number settings; the board.status and notice.kind slots; the git.read, git.write, files.read, workspace.read, background and system.notify permissions',
  'plugins/budget':
    'waits for page views; number settings; the notice.kind, statusbar.item, tray.widget and usage.card slots; the background and system.notify permissions',
  'plugins/dependency-check':
    'waits for page views; text settings; the menu.item and statusbar.item slots; the files.read and git.read permissions',
  'plugins/docker':
    'waits for custom and page views; the sidebar.page slot; the process.run and system.open permissions',
  'plugins/excalidraw':
    'waits for custom and page views; the file.preview slot; the files.read and files.write permissions; the licenses of Excalidraw and its fonts in its notices',
  'plugins/gitee':
    'waits for page views; the git.read and system.open permissions',
  'plugins/gitlab':
    'waits for page views; the sidebar.page slot; the git.read and system.open permissions',
  'plugins/http-requests':
    'waits for page views; number and section settings; the file.preview slot; the files.read and network:* permissions',
  'plugins/jira':
    'waits for page views; the sidebar.page slot; the git.read and projects.paths permissions',
  'plugins/json-log-viewer':
    'waits for custom and page views; the file.preview slot; the files.read permission',
  'plugins/notebook-viewer':
    'waits for custom and page views; the file.preview slot; the files.read and system.open permissions; the license of its fonts in its notices',
  'plugins/notes':
    'waits for custom and page views; the menu.item, message.action, search.source and sidebar.page slots; the workspace.read and system.open permissions',
  'plugins/prompts':
    'waits for custom and page views; the composer.action, menu.item and search.source slots; the extensions.register and workspace.read permissions',
  'plugins/quota-bar':
    'waits for page views; the statusbar.item and tray.widget slots',
  'plugins/read-aloud':
    'waits for the message.action and statusbar.item slots; the process.run permission',
  'plugins/send-later':
    'waits for page views; the composer.action and statusbar.item slots; the sessions.control and background permissions',
  'plugins/service-status':
    'waits for page views; the notice.kind, statusbar.item and tray.widget slots; the background and system.notify permissions; streaming network calls',
  'plugins/sqlite-viewer':
    'waits for custom and page views; the file.preview slot; the files.read permission',
  'plugins/system-monitor':
    'waits for page views; the sidebar.page and tray.widget slots; the process.run and system.open permissions',
  'plugins/todo-board':
    'waits for custom and page views; the menu.item, message.action, overview.card and sidebar.page slots; the workspace.read and projects.paths permissions',
  'plugins/toolbox':
    'waits for custom and page views; the message.action, search.source and sidebar.page slots',
  'plugins/translate':
    'waits for page views; text settings; the composer.action and message.action slots; the models.ask permission',
  'plugins/work-report':
    'waits for custom and page views; text settings; the sidebar.page slot; the workspace.read, git.read and models.ask permissions',
}

const usage = `Usage: node scripts/pack.mjs [--client <dir>] [--out <dir>] [--app-version <v>] [--allow-dirty]
       node scripts/pack.mjs --lock [--client <dir>]
       node scripts/pack.mjs --render-avatars [--client <dir>]`

let args
try {
  ;({ values: args } = parseArgs({
    options: {
      client: { type: 'string' },
      out: { type: 'string', default: path.join(REPO, 'dist') },
      'app-version': { type: 'string' },
      lock: { type: 'boolean', default: false },
      'render-avatars': { type: 'boolean', default: false },
      'allow-dirty': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  }))
} catch (error) {
  console.error(`${error.message}\n${usage}`)
  process.exit(2)
}
if (args.help) {
  console.log(usage)
  process.exit(0)
}

const problems = []
const fail = (key, message) => problems.push(`${key}: ${message}`)
const stop = () => {
  if (problems.length === 0) return
  console.error(`The pack stopped on ${problems.length} problem${problems.length === 1 ? '' : 's'}:`)
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}

const client = openClient(
  args.client ?? process.env.YUYU_CODE_DIR ?? path.join(REPO, '..', 'yuyu-code'),
)
const appVersion = args['app-version'] ?? client.version
const source = sourceOf()
if (args.lock && args['render-avatars']) {
  console.error(usage)
  process.exit(2)
}
if (!args.lock && !args['render-avatars'] && source.dirty && !args['allow-dirty']) {
  console.error(
    `The repository has uncommitted changes under ${SOURCES.join('/, ')}/, scripts/ or the lock.\n` +
      'Commit them, or pass --allow-dirty for a package that names no commit it can be made from again.',
  )
  process.exit(1)
}

const [
  publishCheck,
  marketPublish,
  themes,
  themePackage,
  avatarPacks,
  pluginIcons,
  pluginPackage,
  workflowFormat,
  marketKey,
  kettuVersion,
  shikiThemes,
  semver,
] = await Promise.all([
  client.load('src/agent-host/marketplace/publish-check.ts'),
  client.load('src/shared/market-publish.ts'),
  client.load('src/shared/themes.ts'),
  client.load('src/shared/theme-package.ts'),
  client.load('src/shared/avatar-packs.ts'),
  client.load('src/agent-host/plugins/icon.ts'),
  client.load('src/agent-host/plugins/package.ts'),
  client.load('src/agent-host/workflow/format.ts'),
  client.load('src/agent-host/plugins/market-key.ts'),
  client.load('src/shared/yuyu/kettu-version.ts'),
  client.loadPackage('shiki/themes'),
  client.loadPackage('semver'),
])
if (!Object.hasOwn(marketKey, 'MARKET_PUBLIC_KEY')) {
  throw new Error('src/agent-host/plugins/market-key.ts must export MARKET_PUBLIC_KEY')
}
const reviewKey = marketKey.MARKET_PUBLIC_KEY
if (
  reviewKey !== undefined &&
  !(
    typeof reviewKey === 'object' &&
    reviewKey !== null &&
    reviewKey.type === 'public' &&
    reviewKey.asymmetricKeyType === 'ed25519'
  )
) {
  throw new Error('MARKET_PUBLIC_KEY must be undefined or an Ed25519 public KeyObject')
}
const perVersionReview = reviewKey !== undefined
const plugins = await pluginReader(client, appVersion)
const summaryOf = themeSummaries({
  themes,
  tokensCss: client.read('src/renderer/src/styles/tokens.css'),
  bundledCodeThemes: new Set(shikiThemes.bundledThemesInfo.map((info) => info.id)),
})

const stage = mkdtempSync(path.join(os.tmpdir(), 'yuyu-pack-'))
// Every way out, process.exit() included, removes the copy the checks ran on.
process.on('exit', () => rmSync(stage, { recursive: true, force: true }))
stageSources(stage)
stop()
const { items, skipped } = findItems(stage)
// SKILL.md and theme.json have no listing translation fields, and the manifest of a plugin or an
// avatar pack has none for its long text. Keep these translations outside the installed files,
// keyed by the same stable paths as the lock, so that adding one is no new version.
const translations = path.join(stage, 'locales', 'zh-CN.json')
const chinese = existsSync(translations) ? JSON.parse(readFileSync(translations, 'utf8')) : {}
for (const [key, entry] of Object.entries(chinese)) {
  const item = items.find((candidate) => candidate.key === key)
  if (!item || !['agent-plugin', 'skill', 'theme', 'avatar-pack'].includes(item.kind)) {
    fail(key, 'no matching item for its Chinese translation: a plugin, skill, theme or avatar pack')
    continue
  }
  if (MANIFESTS[item.kind]) {
    if (
      Object.keys(entry ?? {}).join() !== 'about' ||
      !textOf(entry.about) ||
      entry.about.length > marketPublish.LISTING_ABOUT_CHARS
    ) {
      fail(
        key,
        `expected only a Chinese about within the listing limits; its title and description are in ${MANIFESTS[item.kind]}`,
      )
    }
    continue
  }
  if (
    !textOf(entry?.title) ||
    entry.title.length > marketPublish.LISTING_NAME_CHARS ||
    !textOf(entry.description) ||
    entry.description.length > marketPublish.LISTING_DESCRIPTION_CHARS
  ) {
    fail(key, 'expected a Chinese title and description within the listing limits')
  }
}
stop()
const checked = []
for (const item of items) {
  if (Object.hasOwn(HELD, item.key)) continue
  if (!perVersionReview && (await skipPendingPlatform2(item))) continue
  const entry = await checkItem(item)
  if (entry) checked.push(entry)
}
const held = []
for (const [key, reason] of Object.entries(HELD)) {
  const item = items.find((candidate) => candidate.key === key)
  if (!item) {
    fail(key, 'is held back but no such item is packed')
    continue
  }
  const { problems: refused } = await publishCheck.checkFolder(item.dir, appVersion)
  held.push(`Held: ${key}, ${reason}.${refused.length === 0 ? ' This client takes it.' : ''}`)
}
stop()
if (args['render-avatars']) {
  await renderAvatarPreviews(client, checked, path.join(REPO, 'previews'))
  process.exit(0)
}
const lock = readLock()
stop()
const next = reconcile(checked, lock)
stop()
if (args.lock) {
  const text = `${JSON.stringify(next, null, 2)}\n`
  const before = readFileSync(path.join(REPO, LOCK_FILE), 'utf8')
  if (text === before) {
    console.log(`${LOCK_FILE} is up to date: ${checked.length} listings.`)
  } else {
    writeFileSync(path.join(REPO, LOCK_FILE), text)
    console.log(`Wrote ${LOCK_FILE}: ${checked.length} listings. Commit it with the items.`)
  }
  for (const line of held) console.log(line)
  for (const { key, reason } of skipped) console.log(`Not packed: ${key}, ${reason}.`)
  process.exit(0)
}
for (const entry of checked) {
  if (!entry.theme && !entry.avatars) continue
  try {
    entry.previews = listingPreviews(path.join(stage, 'previews'), entry, ICON_BASE, pluginIcons.checkPreviewImage)
  } catch (error) {
    fail(entry.key, error.message)
  }
}
stop()
const out = path.resolve(args.out)
const dir = path.join(out, 'marketplace')
const listings = writePackage(dir, checked, next.listings, skipped)
checkBlobs(dir)
stop()
const expected = new Map(listings.map((entry) => [entry.listing.id, entry]))
const handle = createMarketHandler(dir)
const verified = await verifyPackage({
  client,
  appVersion,
  expected,
  base: 'http://marketplace.test',
  fetch: (url, init) => handle(new Request(url, init)),
  token: 'pack-check',
})
problems.push(...verified.problems)
stop()
const archive = tarFolder(dir, 'marketplace', source.time)
const sha256 = createHash('sha256').update(archive).digest('hex')
writeFileSync(path.join(out, 'marketplace.tar'), archive)
writeFileSync(path.join(out, 'marketplace.tar.sha256'), `${sha256}  marketplace.tar\n`)
const kinds = {}
for (const { listing } of listings) kinds[listing.kind] = (kinds[listing.kind] ?? 0) + 1
console.log(
  `Packed ${listings.length} listings (${Object.entries(kinds)
    .map(([kind, count]) => `${count} ${kind}`)
    .join(', ')}) from ${REPOSITORY} ${source.commit.slice(0, 12)}${source.dirty ? ' with uncommitted changes' : ''}, checked with yuyu-code ${client.commit.slice(0, 12)} as app version ${appVersion}.`,
)
const { requests, pages, files, icons, installs } = verified.read
console.log(
  `Read back through the client's API client and install checks: ${requests} requests, ${pages} directory pages, ${files} files, ${icons} icons, ${installs} versions installed as their kind installs.`,
)
for (const line of held) console.log(line)
for (const { key, reason } of skipped) console.log(`Not packed: ${key}, ${reason}.`)
console.log(`${shown(dir)}/`)
console.log(`${shown(path.join(out, 'marketplace.tar'))}  sha256 ${sha256}`)

/** A path from the working folder when it is under it, else in full. */
function shown(file) {
  const relative = path.relative(process.cwd(), file)
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative) ? relative : file
}

/** The commit packed, whether what is packed differs from it, and its time for the archive. */
function sourceOf() {
  const git = (...rest) => execFileSync('git', ['-C', REPO, ...rest], { encoding: 'utf8' }).trim()
  return {
    commit: git('rev-parse', 'HEAD'),
    dirty:
      git('status', '--porcelain', '--untracked-files=all', '--', ...SOURCES, 'scripts', LOCK_FILE) !==
      '',
    time: Number(git('show', '-s', '--format=%ct', 'HEAD')),
  }
}

/** Copies the files git tracks, or would track, so nothing it ignores is packed. */
function stageSources(to) {
  const listed = execFileSync(
    'git',
    ['-C', REPO, 'ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...SOURCES],
    { encoding: 'utf8' },
  )
  for (const file of new Set(listed.split('\0').filter(Boolean))) {
    const from = path.join(REPO, file)
    if (!existsSync(from) && !isLink(from)) continue
    if (isLink(from)) {
      fail(file, 'is a symbolic link, which the Marketplace does not take')
      continue
    }
    if (!statSync(from).isFile()) continue
    mkdirSync(path.dirname(path.join(to, file)), { recursive: true })
    copyFileSync(from, path.join(to, file))
  }
}

function isLink(file) {
  try {
    return lstatSync(file).isSymbolicLink()
  } catch {
    return false
  }
}

/**
 * Only theme files need repackaging as theme.json. Plugins, workflows, skills and avatar packs
 * carry their own LICENSE or inherit the one in the directory they come from.
 */
function findItems(root) {
  const items = []
  const skipped = []
  const folders = (dir) =>
    existsSync(dir)
      ? readdirSync(dir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
          .sort()
      : []
  const withLicense = (dir, license) => {
    if (!existsSync(path.join(dir, 'LICENSE'))) copyFileSync(license, path.join(dir, 'LICENSE'))
    return dir
  }
  for (const name of folders(path.join(root, 'plugins'))) {
    const dir = path.join(root, 'plugins', name)
    const key = `plugins/${name}`
    if (existsSync(path.join(dir, 'plugin.json'))) {
      items.push({ key, kind: 'agent-plugin', dir: withLicense(dir, path.join(root, 'plugins', 'LICENSE')) })
    } else if (existsSync(path.join(dir, 'native-plugin.json'))) {
      skipped.push({ key, reason: 'a native plugin, which ships through the signed native plugin channel' })
    }
  }
  for (const [kind, file] of [['skill', 'SKILL.md'], ['workflow', 'workflow.yaml']]) {
    const parent = path.join(root, `${kind}s`)
    for (const name of folders(parent)) {
      const dir = path.join(parent, name)
      if (existsSync(path.join(dir, file))) {
        items.push({ key: `${kind}s/${name}`, kind, dir: withLicense(dir, path.join(parent, 'LICENSE')) })
      }
    }
  }
  const themeDir = path.join(root, 'themes', 'themes')
  const themeFiles = existsSync(themeDir)
    ? readdirSync(themeDir).filter((name) => name.endsWith('.json')).sort()
    : []
  for (const name of themeFiles) {
    const dir = path.join(root, '.theme-packages', name.slice(0, -'.json'.length))
    mkdirSync(dir, { recursive: true })
    copyFileSync(path.join(themeDir, name), path.join(dir, 'theme.json'))
    items.push({ key: `themes/themes/${name}`, kind: 'theme', dir })
  }
  // Our themes that need a stylesheet or images, each the folder its package is.
  const themePackages = path.join(root, 'themes', 'packages')
  for (const name of folders(themePackages)) {
    const dir = path.join(themePackages, name)
    if (existsSync(path.join(dir, 'theme.json'))) items.push({ key: `themes/packages/${name}`, kind: 'theme', dir })
  }
  const avatars = path.join(root, 'avatar-packs')
  for (const name of folders(path.join(avatars, 'packs'))) {
    const dir = path.join(avatars, 'packs', name)
    if (existsSync(path.join(dir, 'avatars.json'))) {
      items.push({
        key: `avatar-packs/packs/${name}`,
        kind: 'avatar-pack',
        dir: withLicense(dir, path.join(avatars, 'LICENSE')),
      })
    }
  }
  // Items other people wrote, each with its own LICENSE and a SOURCE.md that names who and where.
  const community = path.join(root, 'community')
  for (const [group, kind, file] of [
    ['plugins', 'agent-plugin', 'plugin.json'],
    ['skills', 'skill', 'SKILL.md'],
    ['workflows', 'workflow', 'workflow.yaml'],
    ['themes', 'theme', 'theme.json'],
  ]) {
    for (const name of folders(path.join(community, group))) {
      const dir = path.join(community, group, name)
      const key = `community/${group}/${name}`
      const origin = readSource(dir, (message) => fail(key, message))
      if (!existsSync(path.join(dir, file))) fail(key, `has no ${file}`)
      if (!origin || !existsSync(path.join(dir, file))) continue
      rmSync(path.join(dir, 'SOURCE.md'))
      // A theme package takes no license file; its listing and theme.json carry the notice.
      if (kind === 'theme') rmSync(path.join(dir, 'LICENSE'))
      items.push({ key, kind, dir, origin })
    }
  }
  return { items, skipped }
}

/**
 * Valid platform 2 plugins stay out of the data package until the client enables per-version
 * review (by pinning its Marketplace review public key). Broken manifests or incomplete packages
 * still fail loudly instead of hiding behind a skip.
 */
async function skipPendingPlatform2(item) {
  if (item.kind !== 'agent-plugin') return false
  const file = path.join(item.dir, 'plugin.json')
  if (!existsSync(file)) return false
  let raw
  let parsed
  try {
    raw = readFileSync(file)
    parsed = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''))
  } catch {
    return false
  }
  const yuyu = parsed?.extensions?.['com.anzhiyu.yuyucode']
  if (
    !yuyu ||
    typeof yuyu !== 'object' ||
    Array.isArray(yuyu) ||
    typeof yuyu.platform !== 'number' ||
    yuyu.platform < 2
  ) {
    return false
  }
  try {
    plugins.normalize(raw, parsed.version)
    const files = await pluginPackage.readPackageFolder(item.dir)
    const { contents } = pluginPackage.readPackage(
      files,
      {
        kettu: appVersion === client.version ? kettuVersion.KETTU_VERSION : appVersion,
        app: appVersion === kettuVersion.KETTU_VERSION ? client.version : appVersion,
        profiles: true,
      },
      true,
    )
    if (!textOf(contents.description)) throw new Error('missing description')
  } catch (error) {
    fail(item.key, `plugin.json: ${error.message}`)
    return true
  }
  skipped.push({
    key: item.key,
    reason: 'a platform 2 plugin, waiting for Marketplace per-version review to be enabled in the client',
  })
  return true
}

/** An item checked with the client's publish check, with what its listing says; null with problems. */
async function checkItem(item) {
  const check = await publishCheck.checkFolder(item.dir, appVersion)
  for (const problem of check.problems) {
    fail(item.key, `${problem.path ? `${problem.path}: ` : ''}${problem.message}`)
  }
  if (check.problems.length > 0) return null
  if (check.kind !== item.kind) {
    fail(item.key, `the publish check reads it as ${check.kind ?? 'nothing it takes'}, not ${item.kind}`)
    return null
  }
  if (check.native) {
    fail(item.key, 'declares a native plugin, which ships through the native plugin channel instead')
    return null
  }
  const files = check.files.map(({ path: file, size, sha256 }) => ({ path: file, size, sha256 }))
  const text = listingText(check)
  const entry = {
    key: item.key,
    origin: item.origin ?? null,
    kind: check.kind,
    slug: check.slug,
    name: check.name,
    description: text.description,
    about: text.about,
    category: check.category,
    tags: check.tags,
    // Since 0.2.9 the check leaves a plugin's longer texts out of its own locales.
    locales: localesOf(withChinese(check.plugin?.locales ?? check.locales, chinese[item.key])),
    runtimeTier: check.kind === 'agent-plugin' ? runtimeTier(check.plugin) : undefined,
    authored: check.version,
    adds: check.adds,
    icon: null,
    theme: undefined,
    files,
    data: new Map(check.files.map((file) => [file.sha256, file.data])),
    digest: sha256Of(`${JSON.stringify({ files })}\n`),
  }
  if (check.kind === 'agent-plugin') {
    try {
      const raw = check.files.find((file) => file.path === 'plugin.json').data
      const { manifestSha256 } = plugins.normalize(raw, entry.authored)
      entry.plugin = {
        handle: item.origin?.handle ?? PUBLISHER,
        slug: entry.slug,
        official: item.origin === undefined,
        packageSha256: plugins.packageSha256(check.files),
        manifestSha256,
      }
    } catch (error) {
      fail(item.key, `plugin.json: ${error.message}`)
      return null
    }
    if (check.icon?.result === 'passed') {
      const file = check.files.find((candidate) => candidate.path === check.icon.path)
      const type = pluginIcons.ICON_FILES.find(([name]) => name === check.icon.path)?.[1]
      if (!ICON_EXTENSIONS[type]) {
        fail(item.key, `its icon ${check.icon.path} is ${type}, which the Marketplace does not serve`)
        return null
      }
      entry.icon = { url: `${ICON_BASE}/${file.sha256}.${ICON_EXTENSIONS[type]}`, sha256: file.sha256, type }
    } else {
      console.warn(`${item.key}: no icon in the listing, so it shows the puzzle glyph: ${check.icon?.note}`)
    }
  }
  if (check.kind === 'avatar-pack') {
    const read = avatarPacks.validateAvatarPackFiles(
      check.files.map(({ path: file, data }) => ({ path: file, bytes: new Uint8Array(data) })),
    )
    if (!read.ok) {
      fail(item.key, `the avatar pack validator refuses it: ${JSON.stringify(read.problems)}`)
      return null
    }
    entry.avatars = read
    // Before 0.2.9 the check gives no locales for an avatar pack.
    entry.locales = localesOf(withChinese(read.manifest.locales, chinese[item.key]))
    checkCredit(entry, check.files.find((file) => file.path === 'LICENSE').data.toString('utf8'))
  }
  let needsTranslation = check.kind === 'skill'
  if (check.kind === 'theme') {
    const read = themePackage.validateThemePackage(check.files.map(({ path: file, data }) => ({ path: file, data })))
    if (!read.ok) {
      fail(item.key, `the theme validator refuses it: ${JSON.stringify(read.error)}`)
      return null
    }
    needsTranslation = read.pkg.theme.author === PUBLISHER || Boolean(item.origin)
    entry.theme = summaryOf(read.pkg.theme, read.pkg.cssText !== null)
  }
  if (needsTranslation && !entry.locales?.['zh-CN']) {
    fail(item.key, 'missing translation in locales/zh-CN.json')
  }
  if (
    MANIFESTS[check.kind] &&
    (entry.about || entry.locales?.en?.about) &&
    !entry.locales?.['zh-CN']?.about
  ) {
    fail(item.key, 'missing Chinese about in locales/zh-CN.json, for its long English description')
  }
  if (item.origin) Object.assign(entry, withCredit(entry, item.origin))
  return entry
}

/** The item's own locales with what locales/zh-CN.json adds. */
function withChinese(locales, entry) {
  return entry ? { ...locales, 'zh-CN': { ...locales?.['zh-CN'], ...entry } } : locales
}

/**
 * One line of a description, as long as the service stores: its first sentence or else cut at a
 * word, and the whole when that is longer. The client's publish check cuts new lines shorter,
 * which would rewrite every listing already out.
 */
function describe(full) {
  const max = marketPublish.LISTING_DESCRIPTION_CHARS
  const flat = full.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return { description: flat, about: null }
  const sentence = flat.indexOf('. ') + 1
  const space = flat.lastIndexOf(' ', max - 1)
  const description =
    sentence > 0 && sentence <= max
      ? flat.slice(0, sentence)
      : `${flat.slice(0, space > 0 ? space : max - 1).trimEnd()}…`
  return { description, about: full.trim() }
}

/** The listing's one line and the rest. The check keeps the whole text as `about` when it cut it. */
function listingText(check) {
  if (check.kind === 'avatar-pack') {
    // Its README says who made the artwork, and under what license.
    const readme = check.files.find((file) => file.path === 'README.md')
    return {
      description: describe(check.about ?? check.description ?? '').description,
      about: readme ? plainText(readme.data.toString('utf8')) : null,
    }
  }
  if (check.kind !== 'workflow') return describe(check.about ?? check.description ?? '')
  // A workflow's about is its README instead, so its whole description is only in its file.
  const source = check.files.find((file) => file.path === 'workflow.yaml').data.toString('utf8')
  const { workflow } = workflowFormat.parseWorkflow(source)
  const { description, about } = describe(workflow.description)
  return { description, about: check.about ?? about }
}

/** A README without its title and Markdown marks: the client shows a listing's text as it is. */
function plainText(markdown) {
  return markdown
    .replace(/^# .*\n/, '')
    .replace(/\[([^\]]+)\]\((https:[^)\s]+)\)/g, '$1 ($2)')
    .replace(/\*\*|`/g, '')
    .trim()
}

/**
 * CC BY asks for the author, the source and the license wherever the work is shown, so each
 * language's text has to name what the pack's LICENSE does.
 */
function checkCredit({ key, avatars, about, locales }, notice) {
  const { license } = avatars.manifest
  if (!license?.startsWith('CC-BY')) return
  const credit = [
    /^".+" by (.+?) \(https:/m.exec(notice)?.[1],
    /^Source: (https:\S+)$/m.exec(notice)?.[1],
    /^https:\/\/creativecommons\.org\/licenses\/\S+$/m.exec(notice)?.[0],
  ]
  if (credit.includes(undefined)) return fail(key, `its LICENSE names no author, source and ${license} address`)
  const texts = Object.entries(locales ?? {}).map(([lang, entry]) => [lang, entry.about])
  for (const [lang, text] of [['en', about], ...texts]) {
    const missing = credit.filter((part) => !text?.includes(part)).join(', ')
    if (missing) fail(key, `its ${lang} about leaves out what ${license} asks to name: ${missing}`)
  }
}

/** What an avatar pack's card shows: its counts and its first avatars, with where each image is. */
function avatarSummary({ avatars, files }, base) {
  const { manifest, states, modes, mimeByPath } = avatars
  const image = (file) => ({
    url: `${base}/${file}`,
    type: mimeByPath[file],
    sha256: files.find((item) => item.path === file).sha256,
  })
  return {
    count: manifest.avatars.length,
    states,
    modes,
    sample: manifest.avatars.slice(0, AVATAR_SAMPLES).map((avatar) => ({
      id: avatar.id,
      name: avatar.name,
      mode: avatar.mode,
      ...(avatar.defaultPalette ? { palette: avatar.defaultPalette } : {}),
      states: Object.fromEntries(Object.entries(avatar.states).map(([state, file]) => [state, image(file)])),
    })),
  }
}

/** Listing locales: a title, one line of description, and the rest. */
function localesOf(locales) {
  if (!locales) return undefined
  const out = {}
  for (const [lang, entry] of Object.entries(locales)) {
    const title = textOf(entry.title) ?? textOf(entry.name)
    const long = textOf(entry.description) ?? textOf(entry.summary)
    const described = long ? describe(long) : null
    const about = textOf(entry.about) ?? described?.about ?? null
    const localized = {
      ...(title ? { title } : {}),
      ...(described ? { description: described.description } : {}),
      ...(about ? { about } : {}),
    }
    if (Object.keys(localized).length > 0) out[lang] = localized
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function textOf(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** As the client's extension tools tell it: 3 native, 2 a sandboxed script, 1 declarations only. */
function runtimeTier(contents) {
  if (contents.native === true) return 3
  return contents.script !== null ? 2 : 1
}

function sha256Of(text) {
  return createHash('sha256').update(text).digest('hex')
}

function validVersion(version) {
  return typeof version === 'string' && marketPublish.VERSION.test(version) && semver.valid(version) !== null
}

function readLock() {
  const file = path.join(REPO, LOCK_FILE)
  if (!existsSync(file)) return fail(LOCK_FILE, 'is missing; restore it from git to keep listing history')
  let lock
  try {
    lock = parseUniqueJSON(readFileSync(file))
  } catch {
    return fail(LOCK_FILE, 'is not valid JSON with unique fields')
  }
  // Format 3 keeps older scripts from dropping plugin digests on --lock.
  const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
  if (lock?.format === 1 && !Object.hasOwn(lock, 'retired')) lock = { ...lock, format: 2, retired: {} }
  if (![2, 3].includes(lock?.format) || !record(lock.listings) || !record(lock.retired)) {
    return fail(LOCK_FILE, 'expected a format 3 lock or a legacy format 2 or 1 lock')
  }
  if (lock.format < 3 && !args.lock) fail(LOCK_FILE, 'run --lock to pin plugin digests')
  const ids = new Map()
  for (const entries of [lock.listings, lock.retired]) {
    for (const [key, item] of Object.entries(entries)) {
      if (entries === lock.retired && Object.hasOwn(lock.listings, key)) {
        fail(key, `is both listed and retired in ${LOCK_FILE}`)
      }
      if (
        typeof item?.id !== 'string' ||
        !marketPublish.LISTING_ID.test(item.id) ||
        !validVersion(item.version) ||
        typeof item.files !== 'string' ||
        !/^[a-f0-9]{64}$/.test(item.files) ||
        typeof item.updatedAt !== 'string' ||
        !Number.isFinite(Date.parse(item.updatedAt))
      ) {
        fail(key, `has an invalid id, version, file digest or update time in ${LOCK_FILE}`)
        continue
      }
      // A format 2 retirement can only be backfilled when its original files return.
      if (lock.format === 3 && entries === lock.listings && /^(community\/)?plugins\//.test(key) && !record(item.plugin)) {
        fail(key, 'missing locked plugin identity and digests')
      }
      if (ids.has(item.id)) fail(key, `has the same id as ${ids.get(item.id)} in ${LOCK_FILE}`)
      ids.set(item.id, key)
    }
  }
  return lock
}

/**
 * The lock for what was checked, against the lock as it is. Without --lock any difference is a
 * problem; with it, a new item gets an id and 1.0.0 or its own version, a changed item without a
 * version of its own gets the next patch version, and a changed item with one must have raised it.
 */
function reconcile(entries, lock) {
  const update = args.lock
  const next = {}
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
  const history = { ...lock.listings, ...lock.retired }
  const taken = new Set(Object.values(history).map((locked) => locked.id))
  const run = update ? '' : `; run node scripts/pack.mjs --lock and commit ${LOCK_FILE}`
  for (const entry of [...entries].sort((a, b) => (a.key < b.key ? -1 : 1))) {
    const locked = history[entry.key]
    const plugin = entry.plugin ? { plugin: entry.plugin } : {}
    const where = MANIFESTS[entry.kind] ?? 'the theme file'
    if (entry.authored !== null && !validVersion(entry.authored)) {
      fail(entry.key, `cannot compare version ${entry.authored} in ${where}`)
      continue
    }
    if (!locked) {
      if (!update) {
        fail(entry.key, `is not in ${LOCK_FILE}${run}`)
        continue
      }
      const id = newId(entry.key, taken)
      taken.add(id)
      next[entry.key] = { id, version: entry.authored ?? '1.0.0', files: entry.digest, ...plugin, updatedAt: now }
      continue
    }
    if (!update && lock.retired[entry.key]) fail(entry.key, `is retired in ${LOCK_FILE}${run}`)
    if (locked.plugin && ['handle', 'slug', 'official'].some((key) => locked.plugin[key] !== entry.plugin?.[key])) {
      fail(entry.key, 'the locked plugin source changed')
      continue
    }
    if (locked.files === entry.digest) {
      if (locked.plugin && ['packageSha256', 'manifestSha256'].some((key) => locked.plugin[key] !== entry.plugin[key])) {
        fail(entry.key, 'the locked plugin digests changed without a version increase')
        continue
      }
      if (entry.authored !== null && entry.authored !== locked.version) {
        fail(entry.key, `says version ${entry.authored}, but ${LOCK_FILE} has ${locked.version} for the same files`)
        continue
      }
      next[entry.key] = { ...locked, ...plugin }
      continue
    }
    if (entry.authored === null) {
      if (!update) {
        fail(entry.key, `changed since ${locked.version} was locked${run}, which gives it the next patch version`)
        continue
      }
      const version = semver.inc(locked.version, 'patch')
      if (!validVersion(version) || !semver.gt(version, locked.version)) {
        fail(entry.key, `cannot increment version ${locked.version}`)
        continue
      }
      next[entry.key] = { id: locked.id, version, files: entry.digest, ...plugin, updatedAt: now }
      continue
    }
    if (!semver.gt(entry.authored, locked.version)) {
      fail(
        entry.key,
        `changed since ${locked.version} was locked, but its version is ${entry.authored}; raise the version in ${where} (see "Versions" in README.en.md)`,
      )
      continue
    }
    if (!update) {
      fail(entry.key, `version ${entry.authored} is not locked yet (${LOCK_FILE} has ${locked.version})${run}`)
      continue
    }
    next[entry.key] = { id: locked.id, version: entry.authored, files: entry.digest, ...plugin, updatedAt: now }
  }
  const active = new Set(entries.map((entry) => entry.key))
  const retired = Object.create(null)
  for (const key of Object.keys(history).sort()) {
    if (active.has(key)) continue
    if (!update && lock.listings[key]) fail(key, `is in ${LOCK_FILE} but no longer packed${run}`)
    retired[key] = history[key]
  }
  return { format: 3, listings: next, retired }
}

/** A listing id for a new item, from its key, so --lock gives the same one on any computer. */
function newId(key, taken) {
  for (let attempt = 0; ; attempt++) {
    const hash = createHash('sha256').update(`${REPOSITORY}:${key}${attempt ? `#${attempt}` : ''}`)
    const bits = hash.digest().readBigUInt64BE(0)
    let id = ''
    // The top 50 bits, five at a time, in the alphabet listing ids take.
    for (let at = 59n; at >= 14n; at -= 5n) id += BASE32[Number((bits >> at) & 31n)]
    if (!taken.has(id)) return id
  }
}

/** Writes the package as docs/data-package.md describes it; gives each listing with its key. */
function writePackage(dir, entries, lock, skipped) {
  if (existsSync(dir)) {
    const manifest = path.join(dir, 'manifest.json')
    let previous = null
    try {
      previous = JSON.parse(readFileSync(manifest, 'utf8'))
    } catch {
      previous = null
    }
    if (typeof previous?.formatVersion !== 'number') {
      console.error(`${dir} is there and is not a data package; move it away first.`)
      process.exit(1)
    }
    rmSync(dir, { recursive: true, force: true })
  }
  const write = (file, value) => {
    const full = path.join(dir, file)
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(full, typeof value === 'string' || Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`)
  }
  const slugs = new Map()
  const listings = []
  const blobs = new Map()
  const icons = {}
  for (const entry of entries) {
    const { id, version, updatedAt } = lock[entry.key]
    if (slugs.has(entry.slug)) fail(entry.key, `has the slug ${entry.slug}, as ${slugs.get(entry.slug)} does`)
    slugs.set(entry.slug, entry.key)
    const listing = {
      id,
      handle: entry.origin?.handle ?? PUBLISHER,
      slug: entry.slug,
      name: entry.name,
      kind: entry.kind,
      description: entry.description,
      ...(entry.about ? { about: entry.about } : {}),
      ...(entry.category ? { category: entry.category } : {}),
      ...(entry.tags.length > 0 ? { tags: entry.tags } : {}),
      ...(entry.locales ? { locales: entry.locales } : {}),
      ...(entry.runtimeTier !== undefined ? { runtimeTier: entry.runtimeTier } : {}),
      visibility: 'public',
      official: entry.origin === null,
      version,
      versions: [version],
      icon: entry.icon,
      ...(entry.theme ? { theme: entry.theme } : {}),
      ...(entry.avatars ? { avatarPack: avatarSummary(entry, `${API}/listings/${id}/versions/${version}/files`) } : {}),
      ...(entry.previews ? { previews: entry.previews } : {}),
      ...(entry.adds.length > 0 ? { adds: entry.adds } : {}),
      installs: 0,
      updatedAt,
    }
    listings.push({ key: entry.key, listing, origin: entry.origin })
    write(`listings/${id}.json`, { listing })
    write(`versions/${id}/${version}.json`, { files: entry.files })
    for (const [sha256, data] of entry.data) blobs.set(sha256, data)
    if (entry.icon) icons[entry.icon.sha256] = entry.icon.type
    for (const image of Object.values(entry.previews ?? {})) icons[image.sha256] = image.type
  }
  for (const [sha256, data] of [...blobs].sort(([a], [b]) => (a < b ? -1 : 1))) write(`blobs/${sha256}`, data)
  const order = (a, b) => {
    const left = a.listing.name.toLowerCase()
    const right = b.listing.name.toLowerCase()
    if (left !== right) return left < right ? -1 : 1
    return a.listing.id < b.listing.id ? -1 : 1
  }
  listings.sort(order)
  write('directory.json', { items: listings.map(({ listing }) => listing) })
  const standings = {}
  for (const { listing } of [...listings].sort((a, b) => (a.listing.id < b.listing.id ? -1 : 1))) {
    standings[listing.id] = { state: 'listed', current: listing.version, versions: listing.versions }
  }
  write('standings.json', { standings })
  write('manifest.json', {
    formatVersion: FORMAT_VERSION,
    source: { repository: REPOSITORY, commit: source.commit, dirty: source.dirty },
    client: { commit: client.commit, dirty: client.dirty, appVersion },
    publisher: PUBLISHER,
    listings: [...listings]
      .sort((a, b) => (a.key < b.key ? -1 : 1))
      .map(({ key, listing, origin }) => ({
        key,
        id: listing.id,
        kind: listing.kind,
        slug: listing.slug,
        version: listing.version,
        ...(origin ? { origin: { author: origin.author, license: origin.license, source: origin.source } } : {}),
      })),
    icons: Object.fromEntries(Object.entries(icons).sort(([a], [b]) => (a < b ? -1 : 1))),
    held: Object.entries(HELD).map(([key, reason]) => ({ key, reason })),
    skipped,
  })
  return listings
}

/** Every blob is the file its name says, and every file a version or an icon names is there. */
function checkBlobs(dir) {
  const names = new Set(readdirSync(path.join(dir, 'blobs')))
  const named = new Set()
  for (const id of readdirSync(path.join(dir, 'versions'))) {
    for (const version of readdirSync(path.join(dir, 'versions', id))) {
      const { files } = JSON.parse(readFileSync(path.join(dir, 'versions', id, version), 'utf8'))
      for (const file of files) named.add(file.sha256)
    }
  }
  for (const sha256 of Object.keys(JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8')).icons)) {
    named.add(sha256)
  }
  for (const sha256 of named) {
    if (!names.has(sha256)) fail('blobs', `${sha256} is named but not written`)
  }
  for (const name of names) {
    if (!named.has(name)) fail('blobs', `${name} is written but nothing names it`)
    const actual = createHash('sha256').update(readFileSync(path.join(dir, 'blobs', name))).digest('hex')
    if (actual !== name) fail('blobs', `${name} holds a file whose SHA-256 is ${actual}`)
  }
}
