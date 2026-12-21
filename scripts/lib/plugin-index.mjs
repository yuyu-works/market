// The signer needs only Node built-ins. It never loads the client or any package code.
import { createHash } from 'node:crypto'

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const digest = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const handle = (v) => typeof v === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(v)
const listingId = (v) => typeof v === 'string' && /^[a-z2-7]{10}$/.test(v)

// Emit keys directly. Stringifying a sorted object would put integer keys back in numeric order.
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (!record(value)) return JSON.stringify(value)
  const fields = Object.keys(value).sort().filter((key) => value[key] !== undefined)
  return '{' + fields.map((key) => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
}

export function payload(indexVersion, row) {
  return JSON.stringify([
    'yuyu.market.plugin.v1', indexVersion, row.id, row.handle, row.slug, row.official,
    row.current, [...row.versions].sort(), row.version, row.packageSha256, row.manifestSha256, row.status,
  ])
}

function release(v) {
  if (typeof v !== 'string' || v.length > 256) return false
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(v)
  return match && match.slice(1, 4).every((n) => Number.isSafeInteger(Number(n))) &&
    !match[4]?.split('.').some((part) => /^0\d+$/.test(part))
}

// Compare validated SemVer releases without loading dependencies in the signing job.
// Only the first hyphen separates the prerelease. Later hyphens belong to identifiers.
function older(candidate, previous) {
  const [a, b] = [candidate, previous].map((v) => v.replace('-', '.').split('.'))
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] === b[i]) continue
    const numericA = /^\d+$/.test(a[i])
    const numericB = /^\d+$/.test(b[i])
    if (numericA !== numericB) return numericA
    if (numericA && a[i].length !== b[i].length) return a[i].length < b[i].length
    return a[i] < b[i]
  }
  // A final release outranks every prerelease of the same core version.
  return a.length > 3 && (b.length === 3 || a.length < b.length)
}

function validSource(row) {
  return record(row) && handle(row.handle) && handle(row.slug) && row.official === (row.handle === 'yuyu-works')
}

function source(row) {
  return JSON.stringify([row.handle, row.slug, row.official])
}

function checkLocked(snapshot, lock) {
  if (lock.format !== 3 || !record(lock.listings) || !record(lock.retired)) throw new Error('Missing plugin locks')
  const byId = new Map(Object.values(lock.listings).map((item) => [item.id, item]))
  const retired = new Set(Object.values(lock.retired).map((item) => item.id))
  for (const row of snapshot.entries) {
    const locked = byId.get(row.id)
    // Only community submissions outside this package may have no local lock.
    if (!locked && !row.official && !retired.has(row.id)) continue
    if (!locked?.plugin || source(row) !== source(locked.plugin) || row.version !== locked.version ||
        row.packageSha256 !== locked.plugin.packageSha256 || row.manifestSha256 !== locked.plugin.manifestSha256) {
      throw new Error('Plugin does not match the repository lock')
    }
  }
}

export function checkIndex(snapshot, lock) {
  const { indexVersion, entries } = snapshot
  if (!Number.isSafeInteger(indexVersion) || indexVersion < 1 || !Array.isArray(entries) || !entries.length) {
    throw new Error('Invalid or empty plugin index')
  }
  const groups = new Map()
  for (const row of entries) {
    const { id, current, versions, version, normalizedManifest: manifest } = row
    if (!listingId(id) || !validSource(row) || row.status !== 'approved' ||
        !digest(row.packageSha256) || !digest(row.manifestSha256) ||
        !record(manifest) || manifest.version !== version || Object.hasOwn(manifest, 'warnings') ||
        manifest.kettu?.native || sha256(canonical(manifest)) !== row.manifestSha256 ||
        !Array.isArray(versions) || !versions.every(release) || !versions.includes(current) ||
        !versions.includes(version) || new Set(versions).size !== versions.length ||
        versions.some((v) => older(current, v))) {
      throw new Error('Invalid plugin entry or missing approval')
    }
    const identity = JSON.stringify([source(row), current, [...versions].sort()])
    const group = groups.get(id) ?? { identity, remaining: new Set(versions) }
    if (identity !== group.identity || !group.remaining.delete(version)) {
      throw new Error('Conflicting or duplicate plugin entry')
    }
    groups.set(id, group)
  }
  for (const { remaining } of groups.values()) {
    if (remaining.size) throw new Error('Missing review for a candidate version')
  }
  checkLocked(snapshot, lock)
}

// Never discard versions on withdrawal. The publisher allocates one number per snapshot,
// and the signer keeps an independent high-water mark across listings and restarts.
export function advance(ledger, { indexVersion, entries }) {
  if (!Number.isSafeInteger(ledger.indexVersion) || ledger.indexVersion < 0 ||
      !record(ledger.listings) || (ledger.indexVersion === 0) !== (Object.keys(ledger.listings).length === 0)) {
    throw new Error('Invalid ledger')
  }
  if (indexVersion <= ledger.indexVersion) throw new Error('Index version did not increase')
  for (const [id, listing] of Object.entries(ledger.listings)) {
    if (!listingId(id) || !validSource(listing) || !release(listing.current) ||
        !record(listing.versions) || !Object.hasOwn(listing.versions, listing.current)) {
      throw new Error('Invalid ledger listing')
    }
    for (const [v, pin] of Object.entries(listing.versions)) {
      if (!release(v) || older(listing.current, v) || !record(pin) ||
          !digest(pin.packageSha256) || !digest(pin.manifestSha256)) {
        throw new Error('Invalid ledger version')
      }
    }
  }
  const listings = structuredClone(ledger.listings)
  for (const row of entries) {
    const { id, handle, slug, official, current, version, packageSha256, manifestSha256 } = row
    if (!Object.hasOwn(listings, id)) listings[id] = { handle, slug, official, current, versions: {} }
    const prior = listings[id]
    if (source(prior) !== source(row)) throw new Error('Plugin source changed')
    if (older(current, prior.current)) throw new Error('Plugin current version went backwards')
    prior.current = current
    const pinned = prior.versions[version]
    if (pinned !== undefined && (pinned.packageSha256 !== packageSha256 || pinned.manifestSha256 !== manifestSha256)) {
      throw new Error('Cannot replace a previously signed version')
    }
    prior.versions[version] = { packageSha256, manifestSha256 }
  }
  return { indexVersion, listings }
}
