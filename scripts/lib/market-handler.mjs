// The Marketplace API over a data package, as docs/data-package.md describes it: a reference for the
// account service, which serves the same answers, and what scripts/pack.mjs checks the package
// through with the client's own API client. It takes a Request and gives a Response, so it runs
// in a test with no network as well as behind node:http (scripts/serve.mjs).

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const API = '/api/v1/marketplace'
const LISTING_ID = /^[a-z2-7]{10}$/
const CURSOR = /^[A-Za-z0-9+/=_-]{1,256}$/
const KINDS = new Set(['skill', 'workflow', 'mcp-server', 'agent-plugin', 'theme', 'avatar-pack'])
const SORTS = new Set(['popular', 'recent', 'official'])
const ICON_EXTENSIONS = { 'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg' }
const MAX_QUERY = 200
const MAX_FILTER = 64
const MAX_STANDINGS = 100
const MAX_REPORT = 4000
export const PAGE_SIZE = 24

/** Reads the package in `dir` and answers its requests. */
export function createMarketHandler(dir, options = {}) {
  const pageSize = options.pageSize ?? PAGE_SIZE
  // The account service checks the token; anything that is not empty passes here.
  const signedIn = options.signedIn ?? ((token) => token !== null && token !== '')
  const json = (file) => JSON.parse(readFileSync(path.join(dir, file), 'utf8'))
  const manifest = json('manifest.json')
  if (manifest.formatVersion !== 1) {
    throw new Error(`${dir} is format ${manifest.formatVersion}; this handler reads format 1`)
  }
  const listings = json('directory.json').items
  const byId = new Map(listings.map((listing) => [listing.id, listing]))
  const standings = json('standings.json').standings
  // Only versions the package has are read and kept, so asking for others costs nothing.
  const versions = new Map()
  const versionOf = (id, version) => {
    if (!byId.get(id)?.versions.includes(version)) return null
    const key = `${id}/${version}`
    if (!versions.has(key)) versions.set(key, json(`versions/${id}/${version}.json`))
    return versions.get(key)
  }
  // Every page's cursor names the package, so one from before a new package was loaded is refused.
  const packageId = manifest.source.commit

  return async function handle(request) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith(`${API}/`)) return failure(404, 'not_found', 'No such endpoint.')
    const route = url.pathname.slice(API.length)
    const parts = route.split('/').slice(1)
    const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? null
    const method = request.method

    if (route === '/directory') {
      if (method !== 'GET') return notAllowed()
      return directory(url.searchParams)
    }
    if (route === '/featured') {
      if (method !== 'GET') return notAllowed()
      return answer(200, { items: [] })
    }
    if (route === '/listings/standings') {
      if (method !== 'POST') return notAllowed()
      return standingsOf(await body(request))
    }
    if (parts[0] === 'icons' && parts.length === 2) {
      if (method !== 'GET') return notAllowed()
      return icon(parts[1])
    }
    if (parts[0] !== 'listings' || parts.length < 2) {
      return failure(404, 'not_found', 'No such endpoint.')
    }
    const id = parts[1]
    if (parts.length === 2) {
      if (method !== 'GET') return notAllowed()
      const listing = LISTING_ID.test(id) ? byId.get(id) : undefined
      return listing ? answer(200, { listing }) : failure(404, 'not_found', 'No such listing.')
    }
    if (parts.length === 3 && (parts[2] === 'installs' || parts[2] === 'reports')) {
      if (method !== 'POST') return notAllowed()
      if (!signedIn(token)) return failure(401, 'unauthorized', 'Sign in first.')
      const listing = LISTING_ID.test(id) ? byId.get(id) : undefined
      if (!listing) return failure(404, 'not_found', 'No such listing.')
      const sent = await body(request)
      if (parts[2] === 'installs') {
        const known =
          typeof sent?.version === 'string' && listing.versions.includes(sent.version)
        if (!known || (sent.reason !== 'install' && sent.reason !== 'update')) {
          return failure(400, 'invalid', 'Send a version of the listing and a reason.')
        }
        options.onInstall?.({ id, version: sent.version, reason: sent.reason, token })
      } else {
        const message = typeof sent?.message === 'string' ? sent.message.trim() : ''
        if (message === '' || message.length > MAX_REPORT) {
          return failure(400, 'invalid', `Send a message of 1 to ${MAX_REPORT} characters.`)
        }
        options.onReport?.({ id, message, token })
      }
      return new Response(null, { status: 204 })
    }
    if (parts[2] !== 'versions' || parts.length < 4) {
      return failure(404, 'not_found', 'No such endpoint.')
    }
    if (method !== 'GET') return notAllowed()
    const version = parts[3]
    const files = LISTING_ID.test(id) ? versionOf(id, version) : null
    if (!files) return failure(404, 'not_found', 'No such version.')
    if (parts.length === 4) return answer(200, files)
    if (parts[4] !== 'files' || parts.length < 6) {
      return failure(404, 'not_found', 'No such endpoint.')
    }
    // The client encodes each part of the path on its own; a part that decodes to a slash is no
    // part of any listed path, so it finds nothing.
    let wanted
    try {
      wanted = parts.slice(5).map((part) => decodeURIComponent(part))
    } catch {
      return failure(404, 'not_found', 'No such file.')
    }
    if (wanted.some((part) => part.includes('/'))) return failure(404, 'not_found', 'No such file.')
    const file = files.files.find((item) => item.path === wanted.join('/'))
    if (!file) return failure(404, 'not_found', 'No such file.')
    return blob(file.sha256, 'application/octet-stream')
  }

  function directory(params) {
    const q = params.get('q')?.trim().toLowerCase() ?? ''
    const kind = params.get('kind') ?? ''
    const category = params.get('category') ?? ''
    const publisher = params.get('publisher')?.toLowerCase() ?? ''
    const sort = params.get('sort') || 'popular'
    const tier = params.get('runtimeTier') ?? ''
    const cursor = params.get('cursor') ?? ''
    if (q.length > MAX_QUERY) return failure(400, 'invalid', `Search for ${MAX_QUERY} characters at most.`)
    if (kind !== '' && !KINDS.has(kind)) return failure(400, 'invalid', 'No such kind.')
    if (category.length > MAX_FILTER || publisher.length > MAX_FILTER) {
      return failure(400, 'invalid', `A filter is ${MAX_FILTER} characters at most.`)
    }
    if (!SORTS.has(sort)) return failure(400, 'invalid', 'No such order.')
    if (tier !== '' && !['1', '2', '3'].includes(tier)) {
      return failure(400, 'invalid', 'runtimeTier is 1, 2 or 3.')
    }
    const query = [q, kind, category, publisher, sort, tier].join('\0')
    const scope = createHash('sha256').update(`${packageId}\0${query}`).digest('hex').slice(0, 12)
    let offset = 0
    if (cursor !== '') {
      const read = CURSOR.test(cursor) ? /^(\d{1,6})-([0-9a-f]{12})$/.exec(cursor) : null
      if (!read || read[2] !== scope) {
        return failure(400, 'invalid_cursor', 'The page is out of date; read the first one again.')
      }
      offset = Number(read[1])
    }
    const found = listings
      .filter(
        (listing) =>
          // Clients before 0.2.7 fail on a page with a kind they do not know, so avatar packs are
          // only found by their kind.
          (kind === '' ? listing.kind !== 'avatar-pack' : listing.kind === kind) &&
          (category === '' || listing.category === category) &&
          (publisher === '' || listing.handle === publisher) &&
          (tier === '' || listing.runtimeTier === Number(tier)) &&
          (q === '' || haystack(listing).includes(q)),
      )
      .sort(ORDERS[sort])
    const items = found.slice(offset, offset + pageSize)
    const end = offset + items.length
    return answer(200, {
      items,
      next: end < found.length ? `${end}-${scope}` : null,
      ...(kind === 'avatar-pack' ? { total: found.length } : {}),
    })
  }

  function standingsOf(sent) {
    const ids = sent?.ids
    if (!Array.isArray(ids) || ids.length > MAX_STANDINGS || !ids.every((id) => typeof id === 'string')) {
      return failure(400, 'invalid', `Send ids, ${MAX_STANDINGS} at most.`)
    }
    const out = {}
    for (const id of ids) {
      if (!LISTING_ID.test(id)) continue
      out[id] = standings[id] ?? { state: 'gone' }
    }
    return answer(200, { standings: out })
  }

  function icon(name) {
    const [, sha256, extension] = /^([0-9a-f]{64})\.([a-z]+)$/.exec(name) ?? []
    const type = sha256 ? manifest.icons[sha256] : undefined
    if (!type || ICON_EXTENSIONS[type] !== extension) {
      return failure(404, 'not_found', 'No such icon.')
    }
    return blob(sha256, type)
  }

  function blob(sha256, type) {
    const data = readFileSync(path.join(dir, 'blobs', sha256))
    return new Response(data, {
      status: 200,
      headers: {
        'content-type': type,
        'content-length': String(data.length),
        'x-content-sha256': sha256,
        'cache-control': 'public, max-age=31536000, immutable',
      },
    })
  }
}

/** What a search reads: the listing's names, descriptions, publisher, slug and tags, in every language. */
function haystack(listing) {
  const locales = Object.values(listing.locales ?? {}).flatMap((text) => [
    text.title ?? '',
    text.description ?? '',
  ])
  return [listing.name, listing.description, listing.handle, listing.slug, ...(listing.tags ?? []), ...locales]
    .join('\n')
    .toLowerCase()
}

const byName = (a, b) => {
  const left = a.name.toLowerCase()
  const right = b.name.toLowerCase()
  if (left !== right) return left < right ? -1 : 1
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

const ORDERS = {
  popular: (a, b) => b.installs - a.installs || byName(a, b),
  recent: (a, b) => (a.updatedAt === b.updatedAt ? byName(a, b) : a.updatedAt < b.updatedAt ? 1 : -1),
  official: (a, b) => Number(b.official) - Number(a.official) || b.installs - a.installs || byName(a, b),
}

async function body(request) {
  try {
    const value = JSON.parse(await request.text())
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

function answer(status, value) {
  return new Response(`${JSON.stringify(value)}\n`, {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache' },
  })
}

function failure(status, error, message) {
  return answer(status, { error, message })
}

function notAllowed() {
  return failure(405, 'method_not_allowed', 'This endpoint takes another method.')
}
