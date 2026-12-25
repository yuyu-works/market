import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  carriedItems,
  compareVersions,
  listCarried,
  marketReader,
  MARKET,
  snapshotOf,
  unsafePath,
  updateCarried,
} from './lib/carried.mjs'

const ID = 'abcdefghij'
const KEY = 'community/themes/demo'
const digest = (text) => createHash('sha256').update(text).digest('hex')
const json = (value) => `${JSON.stringify(value, null, 2)}\n`
const theme = (version, more = {}) =>
  json({ kettuTheme: 2, name: 'Demo', author: 'Ann', version, license: 'MIT', light: { bg: '#fff' }, ...more })

/** A Marketplace with one listing, and a repository that carries its version 1.0.0. */
function setUp(t, versions, { ours = {}, removed = [], listing = {}, kind = 'themes', source } = {}) {
  const repo = mkdtempSync(path.join(os.tmpdir(), 'yuyu-carried-test-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const dir = path.join(repo, 'community', kind, 'demo')
  const requests = []
  const served = {
    listing: {
      id: ID,
      handle: 'ann',
      visibility: 'public',
      license: null,
      version: Object.keys(versions).at(-1),
      versions: Object.keys(versions).reverse(),
      ...listing,
    },
    versions,
    // What a test changes in the answers: route to body, a status or a list of files.
    odd: {},
  }
  const filesOf = (version) =>
    Object.entries(versions[version]).map(([name, text]) => ({
      path: name,
      size: Buffer.byteLength(text),
      sha256: digest(text),
    }))
  const answer = (route) => {
    if (route in served.odd) return served.odd[route]
    const [, , , version, , ...name] = route.split('/')
    if (route === `listings/${ID}`) return served.listing && json({ listing: served.listing })
    if (!versions[version]) return null
    if (name.length === 0) return json({ files: filesOf(version) })
    return versions[version][decodeURIComponent(name.join('/'))]
  }
  const market = marketReader(async (url, init) => {
    assert.equal(init.redirect, 'error')
    assert.ok(url.startsWith(`${MARKET}/`))
    const route = url.slice(MARKET.length + 1)
    requests.push(route)
    const body = answer(route)
    if (typeof body === 'number') return new Response('', { status: body })
    return body == null ? new Response('{}', { status: 404 }) : new Response(body)
  }, async () => {})
  const write = (name, text) => {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    writeFileSync(path.join(dir, name), text)
  }
  const first = versions['1.0.0']
  for (const [name, text] of Object.entries({ ...first, ...ours })) if (!removed.includes(name)) write(name, text)
  write('LICENSE', 'MIT License\n\nCopyright (c) 2026 Ann\n')
  write(
    'SOURCE.md',
    `---\nhandle: ann\nauthor: Ann\nlicense: MIT\n${
      source ?? `source: ${MARKET}/listings/${ID}/versions/1.0.0\nversion: 1.0.0\nsnapshot: ${snapshotOf(filesOf('1.0.0'))}`
    }\n---\n\n- Source: this is version 1.0.0 from the Kettu Marketplace's public API.\n`,
  )
  return {
    repo,
    market,
    served,
    requests,
    filesOf,
    read: (name) => readFileSync(path.join(dir, name), 'utf8'),
    has: (name) => existsSync(path.join(dir, name)),
    update: (options) => updateCarried(repo, KEY, market, options),
    /** Expects the update to stop, with every file as it was. */
    async stops(expected, options) {
      const before = ['SOURCE.md', 'theme.json'].map((name) => readFileSync(path.join(dir, name), 'utf8'))
      await assert.rejects(updateCarried(repo, KEY, market, options), expected)
      assert.deepEqual(['SOURCE.md', 'theme.json'].map((name) => readFileSync(path.join(dir, name), 'utf8')), before)
    },
  }
}

test('versions are compared as numbers', () => {
  assert.ok(compareVersions('1.0.10', '1.0.9') > 0)
  assert.ok(compareVersions('2.0.0-beta.2', '2.0.0-beta.10') < 0)
  assert.ok(compareVersions('2.0.0-beta.1', '2.0.0') < 0)
  assert.equal(compareVersions('1.2.3', '1.2.3'), 0)
})

test('paths that leave the folder or that a system refuses are unsafe', () => {
  for (const name of ['', '/a', '../a', 'a/../b', 'a//b', 'a\\b', '.git/config', 'a/.GIT/x', 'c:x', 'a.', 'a ', 'nul.txt', 'a\u0000']) {
    assert.ok(unsafePath(name), JSON.stringify(name))
  }
  assert.equal(unsafePath('assets/icons/file-ts.svg'), null)
})

test('an update keeps our changes, takes the author’s and rewrites the source', async (t) => {
  const old = { 'theme.json': theme('1.0.0', { preview: 'assets/p.png' }), 'theme.css': 'a {}\n\n\n\nb {}\n', 'assets/p.png': 'KETTU', 'assets/gone.svg': '<svg/>' }
  const next = { 'theme.json': theme('1.1.0', { preview: 'assets/p.png', light: { bg: '#eee' } }), 'theme.css': 'a {}\n\n\n\nb { color: red }\n', 'assets/p.png': 'KETTU', 'assets/new.wav': 'sound', 'README.md': 'hi' }
  const s = setUp(t, { '1.0.0': old, '1.1.0': next }, {
    ours: { 'theme.json': theme('1.0.0', { notice: 'MIT License' }), 'theme.css': 'a { margin: 0 }\n\n\n\nb {}\n' },
    removed: ['assets/p.png'],
  })
  const done = await s.update()
  assert.deepEqual(JSON.parse(s.read('theme.json')), JSON.parse(theme('1.1.0', { light: { bg: '#eee' }, notice: 'MIT License' })))
  assert.equal(s.read('theme.css'), 'a { margin: 0 }\n\n\n\nb { color: red }\n')
  assert.deepEqual([s.has('assets/p.png'), s.has('assets/gone.svg'), s.has('assets/new.wav'), s.has('README.md')], [false, false, true, false])
  assert.deepEqual([done.added, done.dropped, done.leftOut], [['assets/new.wav'], ['assets/gone.svg'], ['README.md', 'assets/p.png']])
  const text = s.read('SOURCE.md')
  assert.match(text, /^source: .*\/versions\/1\.1\.0$/m)
  assert.match(text, /^version: 1\.1\.0$/m)
  assert.ok(text.includes(`snapshot: ${snapshotOf(s.filesOf('1.1.0'))}\n`))
  assert.match(text, /this is version 1\.1\.0 from/)
  assert.equal((await s.update()).upToDate, true)
})

test('a file both versions have is downloaded once, and a dry run writes nothing', async (t) => {
  const s = setUp(t, { '1.0.0': { 'theme.json': theme('1.0.0'), 'assets/a.wav': 'a' }, '1.1.0': { 'theme.json': theme('1.1.0'), 'assets/a.wav': 'a' } })
  await s.update({ dryRun: true })
  assert.equal(JSON.parse(s.read('theme.json')).version, '1.0.0')
  assert.equal(s.requests.filter((route) => route.endsWith('a.wav')).length, 0)
})

test('it stops when license, publisher or author changed, or the listing is gone', async (t) => {
  const old = { 'theme.json': theme('1.0.0') }
  const next = (more) => ({ '1.0.0': old, '1.1.0': { 'theme.json': theme('1.1.0', more) } })
  await setUp(t, next({ license: 'MIT; OFL-1.1 (fonts)' })).stops(/license was MIT and is now MIT; OFL-1\.1/)
  await setUp(t, next({ license: undefined })).stops(/now not stated/)
  await setUp(t, next(), { listing: { license: 'GPL-3.0-only' } }).stops(/listing now says GPL-3\.0-only/)
  await setUp(t, next({ author: 'Bob' })).stops(/named Ann as the author and now names Bob/)
  await setUp(t, next(), { listing: { handle: 'bob' } }).stops(/publisher was @ann and is now @bob/)
  await setUp(t, next(), { listing: { visibility: 'private' } }).stops(/is gone/)
  const gone = setUp(t, next())
  gone.served.listing = null
  await gone.stops(/is gone/)
  const text = setUp(t, { '1.0.0': old, '1.1.0': { 'theme.json': theme('1.1.0'), LICENSE: 'All rights reserved' } })
  await text.stops(/LICENSE is new or changed/)
  const font = setUp(t, { '1.0.0': old, '1.1.0': { 'theme.json': theme('1.1.0'), 'assets/OFL.txt': 'OFL' } })
  await font.stops(/OFL\.txt is new or changed/)
})

test('it stops when a file or the old version is not what was promised', async (t) => {
  const versions = { '1.0.0': { 'theme.json': theme('1.0.0') }, '1.1.0': { 'theme.json': theme('1.1.0'), 'assets/a.wav': 'sound' } }
  const forged = setUp(t, versions)
  forged.served.odd[`listings/${ID}/versions/1.1.0/files/assets/a.wav`] = 'other'
  await forged.stops(/a\.wav is not the file its SHA-256 names/)
  const long = setUp(t, versions)
  long.served.odd[`listings/${ID}/versions/1.1.0/files/assets/a.wav`] = 'much longer than it said'
  await long.stops(/larger than it may be/)
  const old = setUp(t, versions)
  old.served.odd[`listings/${ID}/versions/1.0.0`] = json({ files: old.filesOf('1.1.0') })
  await old.stops(/no longer what snapshot/)
  for (const [names, expected] of [
    [['../theme.json'], /leaves its folder/],
    [['a.css', 'A.css'], /there twice/],
    [['assets', 'assets/a'], /a file and a folder/],
  ]) {
    const s = setUp(t, versions)
    s.served.odd[`listings/${ID}/versions/1.1.0`] = json({ files: names.map((name) => ({ path: name, size: 1, sha256: digest(name) })) })
    await s.stops(expected)
  }
})

test('it stops when both sides changed the same thing', async (t) => {
  const css = { 'theme.json': theme('1.0.0'), 'theme.css': 'a { top: 0 }\n' }
  await setUp(t, { '1.0.0': css, '1.1.0': { 'theme.json': theme('1.1.0'), 'theme.css': 'a { top: 1px }\n' } }, { ours: { 'theme.css': 'a { top: 2px }\n' } })
    .stops(/theme\.css: we and the author changed the same lines/)
  await setUp(t, { '1.0.0': css, '1.1.0': { 'theme.json': theme('1.1.0', { light: { bg: '#111' } }), 'theme.css': css['theme.css'] } }, { ours: { 'theme.json': theme('1.0.0', { light: { bg: '#222' } }) } })
    .stops(/both changed light\.bg/)
  await setUp(t, { '1.0.0': css, '1.1.0': { 'theme.json': theme('1.1.0') } }, { ours: { 'theme.css': 'a { top: 2px }\n' } })
    .stops(/the author removed it and we changed it/)
})

test('changes of ours that were only to comments give way to the author’s', async (t) => {
  const s = setUp(t, { '1.0.0': { 'theme.json': theme('1.0.0'), 'theme.css': '/* for Kettu */ a {}\n' }, '1.1.0': { 'theme.json': theme('1.1.0'), 'theme.css': '/* for Kettu 2 */ a {}\n' } }, { ours: { 'theme.css': '/* for this */ a {}\n' } })
  assert.deepEqual((await s.update()).commentsLost, ['theme.css'])
  assert.equal(s.read('theme.css'), '/* for Kettu 2 */ a {}\n')
})

test('a picture we took out does not come back', async (t) => {
  const old = { 'theme.json': theme('1.0.0', { preview: 'assets/p.png' }), 'assets/p.png': 'one' }
  const ours = { ours: { 'theme.json': theme('1.0.0') }, removed: ['assets/p.png'] }
  const next = (files, more = {}) => ({ '1.0.0': old, '1.1.0': { 'theme.json': theme('1.1.0', more), ...files } })
  await setUp(t, next({ 'assets/p.png': 'two' }, { preview: 'assets/p.png' }), ours).stops(/p\.png, which we took out, is back/)
  await setUp(t, next({ 'assets/q.png': 'one' }), ours).stops(/q\.png is assets\/p\.png, which we took out, under another name/)
  // Nor by saying it was looked at.
  await setUp(t, next({ 'assets/q.png': 'one' }), ours).stops(/under another name/, { allow: ['assets/q.png'] })
  await setUp(t, next({ 'assets/q.png': 'three' }), ours).stops(/q\.png is a new picture/)
  await setUp(t, next({ 'assets/p.png': 'one', 'theme.css': 'a { background: url("assets/p.png") }' }), ours).stops(/left out but still used/)

  const allowed = setUp(t, next({ 'assets/new/q.svg': '<svg/>' }), ours)
  await allowed.update({ allow: ['assets/new/'] })
  assert.ok(allowed.has('assets/new/q.svg'))
  const out = setUp(t, next({ 'assets/p.png': 'two', 'assets/q.png': 'three' }, { previews: { light: 'assets/q.png' }, preview: 'assets/p.png' }), ours)
  await out.update({ leaveOut: ['assets/p.png', 'assets/q.png'] })
  assert.deepEqual([out.has('assets/p.png'), out.has('assets/q.png')], [false, false])
  assert.deepEqual(JSON.parse(out.read('theme.json')), JSON.parse(theme('1.1.0')))
  await setUp(t, next({}), ours).stops(/has no assets\/typo\.png/, { leaveOut: ['assets/typo.png'] })
})

test('it stops at what the client or this script does not know', async (t) => {
  const old = { 'theme.json': theme('1.0.0') }
  const newer = { '1.0.0': old, '1.1.0': { 'theme.json': theme('1.1.0', { minKettuVersion: '0.1.100' }) } }
  await setUp(t, newer).stops(/needs Kettu 0\.1\.100 and the client is built on 0\.1\.96/, { kettu: '0.1.96' })
  assert.equal((await setUp(t, newer).update()).kettuUnknown, true)
  await setUp(t, { '1.0.0': old, '1.1.0': { 'theme.json': theme('1.1.0'), 'components/a.html': '<b>' } }).stops(/components\/a\.html is not something/)
  await setUp(t, { '1.0.0': old, '1.1.0': { 'theme.json': theme('1.2.0') } }).stops(/says version 1\.2\.0, not 1\.1\.0/)
  await setUp(t, { '1.0.0': old }).stops(/there is no version 9\.9\.9/, { to: '9.9.9' })
})

test('plugins and items from a repository are listed and never updated', async (t) => {
  const plugin = setUp(t, { '1.0.0': { 'plugin.json': json({ license: 'MIT' }), 'theme.json': '{}' }, '1.1.0': { 'plugin.json': json({ license: 'MIT', extensions: { 'sh.kettu': { kettu: '>=0.1.98' } } }), 'theme.json': '{}' } }, { kind: 'plugins' })
  const [row] = await listCarried(plugin.repo, plugin.market)
  assert.deepEqual([row.behind, row.latest, row.licenseChanged, row.minKettuVersion], [true, '1.1.0', false, '>=0.1.98'])
  assert.match(row.byHand, /read its code first/)
  await assert.rejects(updateCarried(plugin.repo, 'community/plugins/demo', plugin.market), /is not updated by this script/)
  const git = `source: https://github.com/ann/demo\nversion: 1.0.0\nlisting: ${ID}\ncommit: ${'a'.repeat(40)}`
  const repository = setUp(t, { '1.0.0': { 'theme.json': theme('1.0.0') }, '1.1.0': { 'theme.json': theme('1.1.0') } }, { source: git })
  assert.equal((await listCarried(repository.repo, repository.market))[0].behind, true)
  await repository.stops(/its source is a repository/)
})

test('the list tells what changed, and does not take a failure for nothing new', async (t) => {
  const versions = { '1.0.0': { 'theme.json': theme('1.0.0') }, '1.1.0': { 'theme.json': theme('1.1.0', { license: 'GPL-3.0-only', minKettuVersion: '0.1.98' }) } }
  const s = setUp(t, versions)
  const [row] = await listCarried(s.repo, s.market, { kettu: '0.1.96' })
  assert.deepEqual([row.ours, row.latest, row.licenseChanged, row.latestLicense, row.needsNewerClient], ['1.0.0', '1.1.0', true, 'GPL-3.0-only', true])
  s.served.odd[`listings/${ID}`] = 500
  assert.match((await listCarried(s.repo, s.market))[0].problem, /HTTP 500/)
  s.served.odd = {}
  s.served.listing = null
  assert.equal((await listCarried(s.repo, s.market))[0].gone, true)
})

test('a full rate limit is waited out as long as the service says', async () => {
  const waits = []
  let calls = 0
  const market = marketReader(
    async () => (++calls < 5 ? new Response('', { status: 429, headers: { 'retry-after': '7' } }) : new Response('{}', { status: 404 })),
    async (ms) => waits.push(ms),
  )
  assert.equal(await market.listing(ID), null)
  assert.deepEqual(waits, [7000, 7000, 7000, 7000])
})

test('every community item names its listing', () => {
  const items = carriedItems(path.resolve(import.meta.dirname, '..'))
  assert.ok(items.length >= 26)
})
