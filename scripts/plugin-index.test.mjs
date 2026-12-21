// YUYU_CODE_DIR=<client checkout> node --experimental-transform-types --test scripts/plugin-index.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { openClient, withTransformTypes } from './lib/client.mjs'
import { advance, canonical, checkIndex, payload, sha256 } from './lib/plugin-index.mjs'
import { parseUniqueJSON, pluginReader } from './lib/plugin-json.mjs'

withTransformTypes(import.meta.url)
const { publicKey, vectors } = JSON.parse(readFileSync(new URL('testdata/plugin-review-v1.json', import.meta.url)))
const client = openClient(process.env.YUYU_CODE_DIR ?? resolve(import.meta.dirname, '../../yuyu-code'))
const reader = await pluginReader(client, client.version)
const indexVersion = 42
const lock = { format: 3, listings: {}, retired: {} }
const entries = vectors.map(({ listing, pluginReview, manifest }) => {
  const { id, handle, slug, official, version, versions } = listing
  const { current, status, packageSha256, manifestSha256 } = pluginReview
  if (official) {
    lock.listings['plugins/demo'] = { id, version, plugin: { handle, slug, official, packageSha256, manifestSha256 } }
  }
  return { id, handle, slug, official, current, versions, version, status, packageSha256, manifest }
})
const prepared = {
  indexVersion,
  entries: entries.map(({ manifest, ...row }) => ({ ...row, ...reader.normalize(manifest, row.version) })),
}

test('all reference vectors match the installing client and Ed25519 signatures', () => {
  checkIndex(prepared, lock)
  const key = createPublicKey({
    format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(publicKey, 'base64').toString('base64url') },
  })
  for (const [i, v] of vectors.entries()) {
    const row = prepared.entries[i]
    const files = v.files.map((file) => ({ path: file.path, data: Buffer.from(file.base64, 'base64') }))
    const inventory = files.map(({ path, data }) => [path, data.length, sha256(data)])
    inventory.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    assert.equal(JSON.stringify(inventory), v.inventory)
    assert.equal(reader.packageSha256(files), row.packageSha256)
    assert.equal(sha256(v.inventory), row.packageSha256)
    assert.equal(files.find((f) => f.path === 'plugin.json').data.toString('utf8'), v.manifest)
    assert.equal(canonical(row.normalizedManifest), v.canonicalManifest)
    assert.equal(row.manifestSha256, v.pluginReview.manifestSha256)
    assert.equal(sha256(v.canonicalManifest), row.manifestSha256)
    assert.equal(payload(indexVersion, row), v.payload)
    assert.ok(verify(null, Buffer.from(v.payload), key, Buffer.from(v.pluginReview.signature, 'base64')))
  }
})

test('rejects repeated keys per object, including escaped keys in arrays', () => {
  for (const input of ['{"a":1,"a":2}', '[{"nested":{"x":1,"\\u0078":2}}]', '{"a":[{"a":1,"a":2}]}']) {
    assert.throws(() => parseUniqueJSON(input), /Duplicate JSON key/)
  }
  const valid = '{"a":[{"a":"{\\"a\\":}"},{"a":true}],"b":{}}'
  assert.deepEqual(parseUniqueJSON(valid), JSON.parse(valid))
  assert.throws(() => parseUniqueJSON(Buffer.from([0xff])), /UTF-8/)
})

test('checks the whole candidate set, sources, approvals, canonicalization and immutable versions', () => {
  for (const change of [
    (s) => { s.indexVersion = Number.MAX_SAFE_INTEGER + 1 },
    (s) => { s.indexVersion = 0 },
    (s) => { s.entries[0].status = 'pending' },
    (s) => { s.entries[0].id = 'unlocked23' },
    (s) => { s.entries[0].packageSha256 = '0'.repeat(64) },
    (s) => { s.entries[1].normalizedManifest.name = 'changed' },
    (s) => { s.entries[1].versions.push('1.2.0') },
    (s) => { s.entries[2].current = '1.2.0' },
    (s) => { s.entries[2].handle = 'different' },
    (s) => { s.entries.splice(2, 1) },
    (s) => { s.entries.push(s.entries[0]) },
  ]) {
    const snapshot = structuredClone(prepared)
    change(snapshot)
    assert.throws(() => checkIndex(snapshot, lock))
  }
  const ledger = advance({ indexVersion: 0, listings: {} }, prepared)
  const next = { indexVersion: 43, entries: prepared.entries.slice(0, 1) }
  const afterWithdrawal = advance(ledger, next)
  const back = structuredClone(prepared)
  back.indexVersion = 44
  back.entries[1].manifestSha256 = '1'.repeat(64)
  assert.throws(() => advance(afterWithdrawal, back), /replace/)
  assert.throws(() => advance(afterWithdrawal, prepared), /increase/)
})

test('retains the current SemVer floor and fails closed on corrupt signing history', () => {
  const snapshot = (indexVersion, version) => ({
    indexVersion,
    entries: [{ ...prepared.entries[1], version, current: version, versions: [version] }],
  })
  let ledger = { indexVersion: 0, listings: {} }
  const releases = ['1.0.0-1', '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-beta.2', '1.0.0-beta.10',
    '1.0.0-rc-test', '1.0.0', '1.2.1', '1.10.0']
  for (const [i, version] of releases.entries()) {
    ledger = advance(ledger, snapshot(i + 1, version))
    if (i > 0) assert.throws(() => advance(ledger, snapshot(i + 2, releases[i - 1])), /backwards/)
  }
  for (const change of [
    (s) => { s.indexVersion = 0 },
    (s) => { s.listings = {} },
    (s) => { Object.values(s.listings)[0].current = '1.2.1' },
    (s) => { Object.values(s.listings)[0].versions['1.0.0'] = {} },
  ]) {
    const damaged = structuredClone(ledger)
    change(damaged)
    assert.throws(() => advance(damaged, snapshot(100, '2.0.0')), /Invalid ledger/)
  }
})

test('prepare and sign from a single ledger using an ephemeral key', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'market-sign-test-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const name of ['lib', 'prepare-plugin-index.mjs', 'sign-plugin-index.mjs']) {
    cpSync(join(import.meta.dirname, name), join(cwd, 'scripts', name), { recursive: true })
  }
  const write = (name, value) => writeFileSync(join(cwd, name), JSON.stringify(value))
  const read = (name) => readFileSync(join(cwd, name))
  write('marketplace.lock.json', lock)
  const run = (args, env = {}, error) => {
    const result = spawnSync(process.execPath, args, { cwd, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' })
    assert.equal(result.status, error ? 1 : 0, result.stderr)
    if (error) assert.match(result.stderr, error)
  }
  const prepare = (rows, error) => {
    write('snapshot', { indexVersion, entries: rows })
    run(['scripts/prepare-plugin-index.mjs', '--client', client.root, '--input', 'snapshot', '--out', 'ready'], {}, error)
  }
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const env = {
    MARKET_SIGNING_KEY_PEM: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    MARKET_PUBLIC_KEY: Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('base64'),
  }
  const sign = (error, extra = {}, hash = sha256(read('ready'))) => {
    run(['scripts/sign-plugin-index.mjs', '--input', 'ready', '--sha256', hash, '--state', 'state', '--out', 'signed'],
      { ...env, ...extra }, error)
  }
  const ambiguous = structuredClone(entries)
  ambiguous[0].manifest = ambiguous[0].manifest.replace('{', '{"more":[{"x":1,"\\u0078":2}],')
  prepare(ambiguous, /Duplicate JSON key/)
  prepare(entries)
  sign(/preview-only/)
  rmSync(join(cwd, 'ready'))
  const allowed = entries.filter((_, i) => !vectors[i].normalizedManifest.platform)
  prepare(allowed)
  sign(/ENOENT/)
  write('state', { indexVersion: 0, listings: {} })
  sign(/changed after review/, {}, '0'.repeat(64))
  sign(/main only/, { GITHUB_ACTIONS: 'true', GITHUB_REF: 'refs/heads/feature' })
  sign(/key mismatch/, { MARKET_PUBLIC_KEY: 'bad' })
  mkdirSync(join(cwd, 'state.lock'))
  sign(/EEXIST/)
  rmSync(join(cwd, 'state.lock'), { recursive: true })
  assert.equal(JSON.parse(read('state')).indexVersion, 0)
  sign()
  const result = JSON.parse(read('signed'))
  assert.equal(result.indexVersion, indexVersion)
  assert.equal(result.entries.length, allowed.length)
  for (const [i, entry] of result.entries.entries()) {
    const { signature, ...review } = entry.pluginReview
    const { signature: unused, ...expected } = vectors[i].pluginReview
    assert.deepEqual(review, expected)
    assert.deepEqual(entry.normalizedManifest, vectors[i].normalizedManifest)
    assert.ok(verify(null, Buffer.from(vectors[i].payload), publicKey, Buffer.from(signature, 'base64')))
  }
  assert.equal(JSON.parse(read('state')).indexVersion, indexVersion)
  sign(/did not increase/)
})
