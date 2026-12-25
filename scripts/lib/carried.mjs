// Follows the community items: what their authors released on the Kettu Marketplace since we carried
// them over, and how a theme moves to a newer version with our own changes kept. Everything it
// downloads is data to it: it checks and merges files, and never runs one.

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { readSource } from './community.mjs'
import { parseUniqueJSON } from './plugin-json.mjs'

export const MARKET = 'https://www.kettu.sh/api/v1/marketplace'
const MAX_FILES = 400
const MAX_BYTES = 50_000_000
const MAX_JSON = 5_000_000
const ID = /^[a-z2-7]{10}$/
const VERSION = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?$/
const DIGEST = /^[0-9a-f]{64}$/
const TEXT = /\.(?:css|svg|md|txt)$/i
const PICTURE = /\.(?:png|jpe?g|webp|gif|avif|svg|ico|mp4|webm)$/i
const LEGAL = /(?:^|\/)(?:licen[cs]e|copying|notice|ofl)[^/]*$/i
const MANIFEST = { themes: 'theme.json', plugins: 'plugin.json' }

/** Why an update did not go on. Nothing was written. */
export class Stop extends Error {}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const pathOrder = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)

/** Orders two versions as numbers; a pre-release comes before its release. */
export function compareVersions(a, b) {
  const split = (version) => {
    const [, core, pre] = /^([\d.]+)(?:-([^+]+))?/.exec(version)
    return { core: core.split('.').map(Number), pre }
  }
  const [x, y] = [split(a), split(b)]
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i]
  if (x.pre === y.pre) return 0
  if (!x.pre) return 1
  if (!y.pre) return -1
  return x.pre.localeCompare(y.pre, 'en', { numeric: true })
}

/** The digest `snapshot` in SOURCE.md has: a line a file, "SHA-256, two spaces, path", sorted by path. */
export function snapshotOf(files) {
  return sha256([...files].sort(pathOrder).map((file) => `${file.sha256}  ${file.path}\n`).join(''))
}

/** Why a path cannot be written on every system, or null. The rules of docs/data-package.md. */
export function unsafePath(name) {
  if (typeof name !== 'string' || name === '' || name.length > 240) return 'is not a usable path'
  for (const part of name.split('/')) {
    if (part === '' || part === '.' || part === '..' || part.toLowerCase() === '.git') return 'leaves its folder'
    if (/[\\:*?"<>|#\u0000-\u001f\u007f]/.test(part)) return 'has a character that is not allowed'
    if (/[. ]$/.test(part)) return 'has a part that ends in a dot or a space'
    if (/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part)) return 'has a name Windows reserves'
  }
  return null
}

/** Reads the public API, which needs no sign-in. Gives null for a 404. */
export function marketReader(fetchImpl = fetch, wait = (ms) => new Promise((done) => setTimeout(done, ms))) {
  async function read(route, limit) {
    for (let attempt = 1; ; attempt++) {
      let problem
      let pause = attempt * 1000
      let tries = 3
      try {
        const answer = await fetchImpl(`${MARKET}/${route}`, {
          headers: { 'user-agent': 'marketplace-check/1.0' },
          redirect: 'error',
          signal: AbortSignal.timeout(60_000),
        })
        if (answer.status === 404) return null
        if (answer.ok) {
          const parts = []
          let size = 0
          for await (const part of answer.body ?? []) {
            size += part.length
            if (size > limit) throw new Stop(`${route} is larger than it may be`)
            parts.push(part)
          }
          return Buffer.concat(parts)
        }
        problem = `HTTP ${answer.status}`
        await answer.body?.cancel()
        if (answer.status === 429) {
          // Over the rate limit: wait as long as it says, or longer each time.
          tries = 6
          const said = Number(answer.headers.get('retry-after'))
          pause = said > 0 ? Math.min(said, 60) * 1000 : attempt * 5000
        } else if (answer.status < 500) tries = 1
      } catch (error) {
        if (error instanceof Stop) throw error
        problem = error.cause?.code ?? error.name
      }
      if (attempt >= tries) throw new Error(`Could not read ${route}: ${problem}`)
      await wait(pause)
    }
  }
  const json = async (route) => {
    const bytes = await read(route, MAX_JSON)
    return bytes && parseUniqueJSON(bytes)
  }
  return {
    async listing(id) {
      const listing = (await json(`listings/${id}`))?.listing
      if (!listing) return null
      if (listing.id !== id || !VERSION.test(listing.version ?? '') || !Array.isArray(listing.versions)) {
        throw new Error(`listings/${id} is not a listing`)
      }
      return listing
    },
    /** A version's files, checked for paths, count and size, without their content. */
    async files(id, version) {
      const files = (await json(`listings/${id}/versions/${version}`))?.files
      if (!files) return null
      if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES) {
        throw new Stop(`version ${version} has no usable list of files`)
      }
      const seen = new Set()
      let total = 0
      for (const file of files) {
        const why = unsafePath(file?.path)
        if (why) throw new Stop(`version ${version}: ${JSON.stringify(file?.path)} ${why}`)
        const folded = file.path.normalize('NFC').toLowerCase()
        if (seen.has(folded)) throw new Stop(`version ${version}: ${file.path} is there twice`)
        seen.add(folded)
        if (!DIGEST.test(file.sha256) || !Number.isSafeInteger(file.size) || file.size < 0) {
          throw new Stop(`version ${version}: ${file.path} has no usable size and SHA-256`)
        }
        total += file.size
      }
      for (const name of seen) {
        for (let at = name.indexOf('/'); at > 0; at = name.indexOf('/', at + 1)) {
          if (seen.has(name.slice(0, at))) throw new Stop(`version ${version}: ${name.slice(0, at)} is a file and a folder`)
        }
      }
      if (total > MAX_BYTES) throw new Stop(`version ${version} is larger than ${MAX_BYTES} bytes`)
      return files
    },
    async file(id, version, file) {
      const route = `listings/${id}/versions/${version}/files/${file.path.split('/').map(encodeURIComponent).join('/')}`
      const bytes = await read(route, file.size)
      if (!bytes) throw new Stop(`version ${version}: ${file.path} is not there`)
      if (bytes.length !== file.size || sha256(bytes) !== file.sha256) {
        throw new Stop(`version ${version}: ${file.path} is not the file its SHA-256 names`)
      }
      return bytes
    },
  }
}

async function mapPool(items, work, size = 6) {
  const results = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const at = next++
        results[at] = await work(items[at])
      }
    }),
  )
  return results
}

/** A version's files, checked against `snapshot` first when given one. `have` keeps content by SHA-256, so that a file is only downloaded once. */
async function download(market, id, version, have, snapshot) {
  const files = await market.files(id, version)
  if (!files) throw new Stop(`version ${version} is gone from the Kettu Marketplace`)
  if (snapshot && snapshotOf(files) !== snapshot) {
    throw new Stop(`version ${version} is no longer what snapshot in SOURCE.md pins`)
  }
  const bytes = await mapPool(files, async (file) => {
    if (!have.has(file.sha256)) have.set(file.sha256, await market.file(id, version, file))
    return have.get(file.sha256)
  })
  return { files, content: new Map(files.map((file, i) => [file.path, bytes[i]])) }
}

/** Every community item in the repository, with what its SOURCE.md says. */
export function carriedItems(repo) {
  const items = []
  for (const kind of ['plugins', 'skills', 'workflows', 'themes']) {
    const folder = path.join(repo, 'community', kind)
    if (!existsSync(folder)) continue
    for (const name of readdirSync(folder).sort()) {
      const dir = path.join(folder, name)
      if (!lstatSync(dir).isDirectory()) continue
      const key = `community/${kind}/${name}`
      const source = readSource(dir, (message) => {
        throw new Error(`${key}: ${message}`)
      })
      const market = source.source.startsWith(`${MARKET}/`)
        ? /^listings\/([^/]+)\/versions\/([^/]+)$/.exec(source.source.slice(MARKET.length + 1))
        : null
      const id = market ? market[1] : source.listing
      if (!ID.test(id ?? '')) throw new Error(`${key}: SOURCE.md names no listing`)
      if (!VERSION.test(source.version)) throw new Error(`${key}: SOURCE.md has no usable version`)
      if (market && market[2] !== source.version) {
        throw new Error(`${key}: source and version in SOURCE.md name different versions`)
      }
      items.push({ key, kind, name, dir, id, source, fromMarket: Boolean(market) })
    }
  }
  return items
}

/** Whether a script may update the item, or why somebody has to. */
function byHand(item) {
  if (item.kind !== 'themes') return 'it runs on people’s computers: read its code first'
  if (!item.fromMarket) return 'its source is a repository, not the Marketplace'
  return null
}

/** What the author has now, for each item. One that could not be read has `problem`. */
export async function listCarried(repo, market, { kettu } = {}) {
  return mapPool(carriedItems(repo), async (item) => {
    const { source } = item
    const row = {
      key: item.key,
      kind: item.kind,
      name: item.name,
      id: item.id,
      handle: source.handle,
      ours: source.version,
      latest: null,
      behind: false,
      license: source.license,
      latestLicense: null,
      licenseChanged: false,
      publisherChanged: false,
      gone: false,
      minKettuVersion: null,
      needsNewerClient: null,
      byHand: byHand(item),
    }
    try {
      const listing = await market.listing(item.id)
      if (!listing || listing.visibility !== 'public') return { ...row, gone: true }
      row.latest = listing.version
      row.behind = compareVersions(listing.version, source.version) > 0
      row.publisherChanged = listing.handle !== source.handle
      const manifest = MANIFEST[item.kind]
      const files = await market.files(item.id, listing.version)
      if (!files) throw new Error(`version ${listing.version} is not there`)
      const file = files.find((candidate) => candidate.path === manifest)
      if (manifest && !file) throw new Error(`version ${listing.version} has no ${manifest}`)
      const stated = manifest ? parseUniqueJSON(await market.file(item.id, listing.version, file)) : {}
      row.latestLicense = stated.license ?? listing.license ?? null
      row.licenseChanged =
        row.latestLicense !== source.license || (listing.license ?? source.license) !== source.license
      row.minKettuVersion = stated.minKettuVersion ?? stated.extensions?.['sh.kettu']?.kettu ?? null
      row.needsNewerClient = needsNewer(row.minKettuVersion, kettu)
      return row
    } catch (error) {
      return { ...row, problem: error.message }
    }
  })
}

/** Whether a theme's `minKettuVersion` is above the client's; null when either is not known. */
function needsNewer(wanted, kettu) {
  if (!wanted) return false
  if (!kettu || !VERSION.test(wanted)) return null
  return compareVersions(wanted, kettu) > 0
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const GONE = Symbol('gone')

/** Merges two sets of changes to a JSON value. Lists count as one value. Adds each clash to `clashes`. */
export function mergeValue(base, ours, theirs, clashes, at = '') {
  if (isDeepStrictEqual(ours, theirs) || isDeepStrictEqual(base, ours)) return theirs
  if (isDeepStrictEqual(base, theirs)) return ours
  if (!isObject(ours) || !isObject(theirs) || !(isObject(base) || base === GONE)) {
    clashes.push(at)
    return theirs
  }
  const of = (value, key) => (isObject(value) && Object.hasOwn(value, key) ? value[key] : GONE)
  const merged = []
  // The author's order, then what only we have: our license notice is the last field.
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
    const value = mergeValue(of(base, key), of(ours, key), of(theirs, key), clashes, at ? `${at}.${key}` : key)
    if (value !== GONE) merged.push([key, value])
  }
  return Object.fromEntries(merged)
}

/** `git merge-file`, or null when both sides changed the same lines. */
function mergeText(base, ours, theirs) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'yuyu-carried-'))
  try {
    const names = ['ours', 'base', 'theirs'].map((name) => path.join(dir, name))
    ;[ours, base, theirs].forEach((bytes, i) => writeFileSync(names[i], bytes))
    return execFileSync('git', ['merge-file', '-p', '-q', ...names], {
      maxBuffer: MAX_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    // The exit code is the number of conflicts; 128 and up is a failure to merge at all.
    if (error.status > 0 && error.status < 128) return null
    throw error
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function mergeJson(name, base, ours, theirs) {
  const [b, o, t] = [base, ours, theirs].map((bytes) => parseUniqueJSON(bytes))
  const clashes = []
  const merged = mergeValue(b, o, t, clashes)
  if (clashes.length > 0) throw new Stop(`${name}: we and the author both changed ${clashes.join(', ')}`)
  // Merging the lines keeps the author's layout, when it comes to the same value.
  const text = mergeText(base, ours, theirs)
  if (text) {
    try {
      if (isDeepStrictEqual(parseUniqueJSON(text), merged)) return text
    } catch {
      // Not JSON any more: write the value instead.
    }
  }
  return Buffer.from(`${JSON.stringify(merged, null, 2)}\n`)
}

function readFolder(dir) {
  const content = new Map()
  const walk = (folder, prefix) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name === '.DS_Store') continue
      if (entry.isDirectory()) walk(path.join(folder, entry.name), `${prefix}${entry.name}/`)
      else if (entry.isFile()) content.set(`${prefix}${entry.name}`, readFileSync(path.join(folder, entry.name)))
      else throw new Stop(`${prefix}${entry.name} is neither a file nor a folder`)
    }
  }
  walk(dir, '')
  return content
}

/** What a theme package holds, and what an author may put beside it that does not come along. */
const packed = (name) => name === 'theme.json' || name === 'theme.css' || name.startsWith('assets/')
const beside = (name) => name.startsWith('.kettu/') || /^[^/]+\.(?:md|txt)$|^LICENSE$/i.test(name)
const same = (a, b) => (a && b ? a.equals(b) : a === b)
const words = (bytes) => bytes.toString('utf8').replace(/\s+/g, ' ').trim()
const covers = (list, name) => list.some((entry) => (entry.endsWith('/') ? name.startsWith(entry) : name === entry))

const rules = (css) => css.toString('utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** theme.json without the fields that name a file that stays out, such as a preview or an icon. */
function withoutFiles(bytes, leftOut) {
  let found = false
  const prune = (value) => {
    if (!isObject(value)) return value
    const fields = []
    for (const [key, field] of Object.entries(value)) {
      if (typeof field === 'string' && leftOut.has(field)) {
        found = true
        continue
      }
      const next = prune(field)
      if (isObject(next) && Object.keys(next).length === 0 && Object.keys(field).length > 0) continue
      fields.push([key, next])
    }
    return Object.fromEntries(fields)
  }
  const value = prune(parseUniqueJSON(bytes))
  return found ? Buffer.from(`${JSON.stringify(value, null, 2)}\n`) : bytes
}

function namedAssets(content) {
  const named = new Set()
  const add = (text) => {
    for (const [name] of text.matchAll(/assets\/[^"'()\s\\]+/g)) named.add(name)
  }
  add(JSON.stringify(parseUniqueJSON(content.get('theme.json'))))
  add(rules(content.get('theme.css') ?? ''))
  return named
}

/**
 * Works out a theme's files at a newer version, with our changes kept. Stops at anything a person
 * has to decide, before anything is written. `leaveOut` are files of the new version that stay
 * out, `allow` new files somebody has looked at; either takes a folder when it ends in "/".
 */
export function mergeTheme({ source, base, ours, theirs, version, leaveOut = [], allow = [] }) {
  const stops = []
  const manifest = (content, whose) => {
    if (!content.has('theme.json')) throw new Stop(`${whose} has no theme.json`)
    const value = parseUniqueJSON(content.get('theme.json'))
    if (!isObject(value)) throw new Stop(`${whose} has no usable theme.json`)
    return value
  }
  const [was, now] = [manifest(base, `version ${source.version}`), manifest(theirs, `version ${version}`)]
  manifest(ours, 'our copy')
  if (now.version !== version) stops.push(`theme.json says version ${now.version}, not ${version}`)
  if (now.license !== source.license) {
    stops.push(`the license was ${source.license} and is now ${now.license ?? 'not stated'}`)
  }
  if (now.author !== was.author) stops.push(`theme.json named ${was.author} as the author and now names ${now.author}`)
  for (const [name, bytes] of theirs) {
    if (!LEGAL.test(name) || same(base.get(name), bytes) || covers(allow, name)) continue
    if (!name.includes('/') && ours.has('LICENSE') && words(bytes) === words(ours.get('LICENSE'))) continue
    stops.push(`${name} is new or changed: read it, a license may have changed`)
  }
  for (const entry of [...leaveOut, ...allow]) {
    if (![...theirs.keys()].some((name) => covers([entry], name))) stops.push(`version ${version} has no ${entry}`)
  }

  const removed = [...base.keys()].filter((name) => packed(name) && !ours.has(name))
  const kept = new Set([...ours.values()].map(sha256))
  const removedDigests = new Map(
    removed.map((name) => [sha256(base.get(name)), name]).filter(([digest]) => !kept.has(digest)),
  )
  const leftOut = new Set([...theirs.keys()].filter((name) => name !== 'theme.json' && covers(leaveOut, name)))
  const merged = new Map()
  const notes = { added: [], changed: [], dropped: [], leftOut: [], commentsLost: [] }
  for (const name of [...new Set([...base.keys(), ...ours.keys(), ...theirs.keys()])].sort()) {
    if (name === 'SOURCE.md' || name === 'LICENSE') continue
    if (!packed(name)) {
      if (ours.has(name)) stops.push(`${name} does not belong in a theme package`)
      else if (theirs.has(name) && (beside(name) || leftOut.has(name))) notes.leftOut.push(name)
      else if (theirs.has(name)) stops.push(`${name} is not something this script knows in a theme`)
      continue
    }
    const [b, o] = [base.get(name), ours.get(name)]
    const t = name === 'theme.json' ? withoutFiles(theirs.get(name), leftOut) : theirs.get(name)
    if (leftOut.has(name)) {
      notes.leftOut.push(name)
      continue
    }
    if (b && !o) {
      if (t && !same(b, t)) stops.push(`${name}, which we took out, is back with other content`)
      else if (t) notes.leftOut.push(name)
      continue
    }
    if (t && !b) {
      const before = removedDigests.get(sha256(t))
      if (before) {
        stops.push(`${name} is ${before}, which we took out, under another name`)
        continue
      }
      if (removed.some((old) => PICTURE.test(old)) && PICTURE.test(name) && !covers(allow, name)) {
        stops.push(`${name} is a new picture, and we took pictures out of this theme: look at it`)
        continue
      }
    }
    let result
    if (same(o, t) || same(b, o)) result = t
    else if (same(b, t)) result = o
    else if (!b || !o || !t) {
      stops.push(`${name}: ${!b ? 'we and the author both added it' : 'the author removed it and we changed it'}`)
      continue
    } else if (name.endsWith('.json')) {
      try {
        // Our own version of the item can be ahead of the one it is based on; the new one wins.
        const own = name === 'theme.json' ? withVersion(o, was.version) : o
        result = mergeJson(name, b, own, t)
      } catch (error) {
        if (!(error instanceof Stop)) throw error
        stops.push(error.message)
        continue
      }
    } else {
      result = TEXT.test(name) ? mergeText(b, o, t) : null
      if (!result && name.endsWith('.css') && rules(b) === rules(o)) {
        // We only ever changed its comments, so the author's rules stand as they are.
        result = t
        notes.commentsLost.push(name)
      }
      if (!result) {
        stops.push(`${name}: we and the author changed the same ${TEXT.test(name) ? 'lines' : 'file'}`)
        continue
      }
    }
    if (!result) notes.dropped.push(name)
    else {
      merged.set(name, result)
      if (!o) notes.added.push(name)
      else if (!same(o, result)) notes.changed.push(name)
    }
  }
  if (stops.length === 0) {
    for (const name of namedAssets(merged)) {
      if (!merged.has(name) && (base.has(name) || theirs.has(name))) stops.push(`${name} is left out but still used`)
    }
    const { version: ownVersion } = manifest(ours, 'our copy')
    if (compareVersions(version, ownVersion ?? source.version) <= 0) {
      stops.push(`our copy already says version ${ownVersion}, which ${version} is not above`)
    }
  }
  if (stops.length > 0) throw new Stop(stops.join('\n'))
  return { files: merged, notes }
}

function withVersion(bytes, version) {
  const value = parseUniqueJSON(bytes)
  if (value.version === version) return bytes
  return Buffer.from(`${JSON.stringify({ ...value, version }, null, 2)}\n`)
}

/** SOURCE.md for the new version. The lists of changes and findings in it are for a person to check. */
export function nextSource(text, source, id, version, snapshot) {
  const replaceOnce = (from, to) => {
    if (text.split(from).length !== 2) throw new Stop(`SOURCE.md does not say "${from.trim()}" exactly once`)
    text = text.replace(from, () => to)
  }
  replaceOnce(`\nsource: ${source.source}\n`, `\nsource: ${MARKET}/listings/${id}/versions/${version}\n`)
  replaceOnce(`\nversion: ${source.version}\n`, `\nversion: ${version}\n`)
  replaceOnce(`\nsnapshot: ${source.snapshot}\n`, `\nsnapshot: ${snapshot}\n`)
  replaceOnce(`this is version ${source.version} from`, `this is version ${version} from`)
  return text
}

/** Moves one theme to `to`, or to the newest version. Writes only when every check passed. */
export async function updateCarried(repo, key, market, options = {}) {
  const { to, kettu, leaveOut, allow, dryRun = false } = options
  const item = carriedItems(repo).find((candidate) => candidate.key === key)
  if (!item) throw new Stop(`${key} is not a community item`)
  const why = byHand(item)
  if (why) throw new Stop(`${key} is not updated by this script: ${why}`)
  const { source, dir, id } = item
  const listing = await market.listing(id)
  if (!listing || listing.visibility !== 'public') throw new Stop('the listing is gone from the Kettu Marketplace')
  if (listing.handle !== source.handle) {
    throw new Stop(`the publisher was @${source.handle} and is now @${listing.handle}`)
  }
  if (listing.license && listing.license !== source.license) {
    throw new Stop(`the license was ${source.license} and the listing now says ${listing.license}`)
  }
  const version = to ?? listing.version
  if (!VERSION.test(version) || !listing.versions.includes(version)) throw new Stop(`there is no version ${version}`)
  if (compareVersions(version, source.version) <= 0) {
    return { key, from: source.version, version, upToDate: true }
  }
  const ours = readFolder(dir)
  const have = new Map([...ours.values()].map((bytes) => [sha256(bytes), bytes]))
  const base = await download(market, id, source.version, have, source.snapshot)
  const theirs = await download(market, id, version, have)
  const wanted = parseUniqueJSON(theirs.content.get('theme.json') ?? Buffer.from('{}')).minKettuVersion
  const newer = needsNewer(wanted, kettu)
  if (newer) throw new Stop(`version ${version} needs Kettu ${wanted} and the client is built on ${kettu}`)
  const { files, notes } = mergeTheme({
    source,
    base: base.content,
    ours,
    theirs: theirs.content,
    version,
    leaveOut,
    allow,
  })
  const text = nextSource(ours.get('SOURCE.md').toString('utf8'), source, id, version, snapshotOf(theirs.files))
  if (!dryRun) {
    // Removals go first: a file may have become a folder.
    for (const name of ours.keys()) {
      if (packed(name) && !files.has(name)) rmSync(path.join(dir, name))
    }
    removeEmpty(dir)
    for (const [name, bytes] of files) {
      if (same(ours.get(name), bytes)) continue
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
      writeFileSync(path.join(dir, name), bytes)
    }
    writeFileSync(path.join(dir, 'SOURCE.md'), text)
  }
  return { key, from: source.version, version, minKettuVersion: wanted ?? null, kettuUnknown: newer === null, ...notes }
}

function removeEmpty(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const child = path.join(dir, entry.name)
    removeEmpty(child)
    if (readdirSync(child).length === 0) rmSync(child, { recursive: true })
  }
}
