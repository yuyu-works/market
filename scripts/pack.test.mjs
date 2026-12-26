// YUYU_CODE_DIR=<client checkout> node --test scripts/pack.test.mjs
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync } from 'node:crypto'
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createMarketHandler } from './lib/market-handler.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const client = path.resolve(process.env.YUYU_CODE_DIR ?? path.join(repo, '..', 'yuyu-code'))
const lock = 'marketplace.lock.json'
const plugin = 'plugins/ntfy'
const workflow = 'workflows/fix-a-bug'
const theme = 'themes/themes/nord.json'
const held = 'plugins/custom-bridge'
const avatars = 'avatar-packs/packs/origami'
const locale = 'locales/zh-CN.json'
const translations = JSON.parse(readFileSync(path.join(repo, locale), 'utf8'))

// Run the real CLI with a small set of listings. The local clone supplies HEAD for the manifest;
// only the temporary copy sees the removals, changes and lock writes.
function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'market-lock-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const file = (name) => path.join(root, name)
  execFileSync('git', ['clone', '-q', '--local', '--shared', '--no-checkout', repo, root])
  for (const name of ['scripts', 'previews', 'plugins/LICENSE', 'workflows/LICENSE', held, plugin, workflow, theme]) {
    cpSync(path.join(repo, name), file(name), { recursive: true })
  }
  // The copy holds one item back, whatever HELD has here.
  const script = file('scripts/pack.mjs')
  const source = readFileSync(script, 'utf8')
  const holding = source.replace(/^const HELD = \{[^}]*\}$/m, `const HELD = { '${held}': 'for this test' }`)
  assert.notEqual(holding, source)
  writeFileSync(script, holding)
  const read = (name = lock) => JSON.parse(readFileSync(file(name), 'utf8'))
  const write = (name, data) => writeFileSync(file(name), JSON.stringify(data, null, 2) + '\n')
  // The items above whose translations a pack needs, and any the test adds.
  const translated = {}
  const translate = (entries) => write(locale, Object.assign(translated, entries))
  mkdirSync(file('locales'))
  translate({ [held]: translations[held], [plugin]: translations[plugin] })
  const run = (update, expectedError, opts = {}) => {
    const targetClient = opts.client ?? client
    const extra = opts.appVersion ? ['--app-version', opts.appVersion] : []
    const args = ['scripts/pack.mjs', '--client', targetClient, ...extra, update ? '--lock' : '--allow-dirty']
    const state = () => existsSync(file(lock)) ? readFileSync(file(lock), 'utf8') : null
    const before = state()
    const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' })
    assert.equal(result.status, expectedError ? 1 : 0, result.stderr || result.stdout)
    if (expectedError) assert.match(result.stderr, expectedError)
    if (expectedError || !update) assert.equal(state(), before)
    if (opts.withOutput) return { lock: expectedError ? null : read(), stdout: result.stdout, stderr: result.stderr }
    if (!expectedError) return read()
  }
  write(lock, { format: 1, listings: {} })
  return {
    file,
    read,
    write,
    run,
    update: (error, opts) => run(true, error, opts),
    pack: (error, opts) => run(false, error, opts),
    translate,
    remove: (key) => {
      renameSync(file(key), file(path.basename(key)))
      translate({ [key]: undefined })
    },
    restore: (key) => {
      renameSync(file(path.basename(key)), file(key))
      translate({ [key]: translations[key] })
    },
  }
}

test('skills install with a license, localized listing and stable identity across edits', (t) => {
  const { file, read, translate, pack, update } = fixture(t)
  const key = 'skills/progress-updates'
  for (const source of ['skills/LICENSE', key]) {
    cpSync(path.join(repo, source), file(source), { recursive: true })
  }
  const chinese = translations[key]
  update(/missing translation/)
  translate({ [key]: chinese })
  const { id, version } = update().listings[key]
  assert.equal(version, '1.0.0')
  pack()
  const dir = 'dist/marketplace'
  const { listing } = read(`${dir}/listings/${id}.json`)
  assert.equal(listing.kind, 'skill')
  assert.equal(listing.slug, 'progress-updates')
  assert.deepEqual(listing.locales['zh-CN'], chinese)
  assert.deepEqual(listing.adds, [{ label: 'skills', items: [listing.slug] }])
  const { files } = read(`${dir}/versions/${id}/${version}.json`)
  assert.deepEqual(files.map((item) => item.path).sort(), ['LICENSE', 'SKILL.md'])
  for (const item of files) {
    const source = item.path === 'LICENSE' ? 'skills/LICENSE' : `${key}/SKILL.md`
    assert.deepEqual(readFileSync(file(`${dir}/blobs/${item.sha256}`)), readFileSync(file(source)))
  }
  appendFileSync(file(`${key}/SKILL.md`), '\nExtra example.\n')
  pack(/changed since 1\.0\.0/)
  const changed = update().listings[key]
  assert.equal(changed.version, '1.0.1')
  assert.equal(changed.id, id)
  translate({ [key]: { ...chinese, description: '字'.repeat(121) } })
  update(/listing limits/)
  translate({ [key]: chinese, 'skills/missing': chinese })
  update(/no matching item/)
})

test('a plugin with a long English text needs a Chinese one, which leaves its own files alone', (t) => {
  const { read, write, translate, update, pack } = fixture(t)
  const about = '中文长介绍。'
  translate({ [plugin]: undefined })
  update(/plugins\/ntfy: missing Chinese about in locales\/zh-CN\.json/)
  translate({ [plugin]: { about } })
  const locked = update()
  const { id } = locked.listings[plugin]
  const listingOf = () => read(`dist/marketplace/listings/${id}.json`).listing
  pack()
  const manifest = read(`${plugin}/plugin.json`)
  const { title, description } = manifest.extensions['sh.kettu']
  assert.deepEqual(listingOf().locales['zh-CN'], {
    title: title['zh-CN'],
    description: description['zh-CN'],
    about,
  })
  assert.equal(listingOf().about, manifest.description)
  assert.deepEqual(update(), locked)

  for (const [entry, error] of [
    [{ about: ' ' }, /expected only a Chinese about/],
    [{ about: '字'.repeat(4001) }, /expected only a Chinese about/],
    [{ about, title: '别的名字' }, /expected only a Chinese about/],
  ]) {
    translate({ [plugin]: entry })
    update(error)
  }
  translate({ [plugin]: { about }, 'plugins/missing': { about } })
  update(/plugins\/missing: no matching item/)

  // A manifest whose top-level text fits one line may still have a long English one of its own.
  translate({ [plugin]: undefined, 'plugins/missing': undefined })
  write(`${plugin}/plugin.json`, { ...manifest, version: '9.0.0', description: 'Short.' })
  update(/missing Chinese about/)
  const short = structuredClone(manifest)
  short.version = '9.0.0'
  short.description = short.extensions['sh.kettu'].description.en = 'Short.'
  write(`${plugin}/plugin.json`, short)
  update()
})

const featuredFaces = {
  origami: ['whale', 'turtle', 'penguin', 'owl'],
  'fluent-3d': ['octopus', 'robot', 'frog', 'penguin'],
  'fun-emoji': ['sunny', 'coral', 'sky', 'mint'],
  'kawaii-buddies': ['astronaut', 'cat', 'mug', 'ghost'],
  'clay-buddies': ['cloud', 'ember', 'mochi', 'orbit'],
  'pixel-bots': ['robo-frog', 'mecha-duck', 'bento-bot', 'terminal-cat'],
  'open-peeps': ['claire', 'theo', 'suki', 'tobias'],
  'plush-blobs': ['octopus', 'triangle', 'circle', 'hexagon'],
}

function checkFaces({ slug, previews, avatarPack }, files) {
  const { avatars } = JSON.parse(readFileSync(path.join(repo, 'avatar-packs/packs', slug, 'avatars.json')))
  const ids = featuredFaces[slug] ?? avatars.slice(0, 4).map(({ id }) => id)
  const columns = ids.map((id) => avatars.find((face) => face.id === id))
  const expected = columns.map(({ id, mode, defaultPalette }) =>
    mode === 'tinted' ? { id, palette: defaultPalette ?? 'indigo' } : { id },
  )
  assert.deepEqual(previews.avatars.faces, expected, slug)
  assert.deepEqual(avatarPack.sample.map(({ id }) => id), avatars.slice(0, 4).map(({ id }) => id), slug)

  // Match the columns to the ordered source digests pinned with this exact WebP.
  const grid = ['idle', 'working', 'needs', 'paused', 'done'].map((state) =>
    columns.map(({ states }) => files.find((file) => file.path === (states[state] ?? states.idle)).sha256),
  )
  const pin = JSON.parse(readFileSync(path.join(repo, 'previews/avatars.json')))[slug]
  assert.equal(pin.sources, createHash('sha256').update(JSON.stringify(grid)).digest('hex'), slug)
  assert.equal(pin.sheet, previews.avatars.sha256, slug)
}

test('every theme and avatar pack has reproducible listing previews outside its version', async (t) => {
  const out = mkdtempSync(path.join(os.tmpdir(), 'market-previews-'))
  t.after(() => rmSync(out, { recursive: true, force: true }))
  const pack = () => {
    execFileSync(process.execPath, ['scripts/pack.mjs', '--client', client, '--out', out, '--allow-dirty'], { cwd: repo })
    return readFileSync(path.join(out, 'marketplace.tar'))
  }
  const first = pack()
  assert.ok(first.length <= 64 * 1024 * 1024, 'archive exceeds the service limit')
  const dir = path.join(out, 'marketplace')
  const read = (name) => JSON.parse(readFileSync(path.join(dir, name)))
  const { icons } = read('manifest.json')
  const handle = createMarketHandler(dir)
  for (const item of read('directory.json').items) {
    const { id, slug, version, previews } = item
    if (!['theme', 'avatar-pack'].includes(item.kind)) {
      assert.equal(previews, undefined, slug)
      continue
    }
    assert.ok(previews, `${slug} has no listing previews`)
    const details = readFileSync(path.join(dir, 'listings', `${id}.json`))
    assert.ok(details.length <= 256 * 1024, slug)
    assert.deepEqual(JSON.parse(details).listing.previews, previews, slug)
    const { files } = read(`versions/${id}/${version}.json`)
    const images = []
    if (item.theme) {
      const modes = item.theme.modes.length ? item.theme.modes : ['light', 'dark']
      assert.deepEqual(Object.keys(previews), [...modes, 'locales'], slug)
      const chinese = previews.locales['zh-CN']
      assert.deepEqual(Object.keys(chinese), modes, slug)
      for (const mode of modes) {
        assert.notEqual(chinese[mode].sha256, previews[mode].sha256, slug)
        for (const [folder, image] of [['', previews[mode]], ['zh-CN', chinese[mode]]]) {
          const data = readFileSync(path.join(repo, 'previews/themes', folder, mode, `${slug}.webp`))
          assert.equal(image.sha256, createHash('sha256').update(data).digest('hex'), slug)
          images.push(image)
        }
      }
    } else {
      assert.deepEqual(Object.keys(previews), ['avatars'], slug)
      checkFaces(item, files)
      images.push(previews.avatars)
    }
    for (const { url, sha256, type, width, height } of images) {
      assert.equal(url, `/api/v1/marketplace/icons/${sha256}.webp`)
      assert.equal(type, 'image/webp')
      assert.equal(icons[sha256], type)
      assert.ok(!files.some((file) => file.sha256 === sha256), slug)
      const response = await handle(new Request(`http://market.test${url}`))
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('content-type'), type)
      const data = Buffer.from(await response.arrayBuffer())
      assert.ok(data.length > 0 && data.length <= 512 * 1024)
      assert.equal(createHash('sha256').update(data).digest('hex'), sha256)
      if (item.theme) assert.ok(width > height && height > 0, slug)
      else assert.deepEqual([width, height], [4 * 144, 5 * 144], slug)
    }
  }
  assert.ok(first.equals(pack()), 'the second archive differs')
})

test('missing, oversized and mistyped previews stop the pack and name the theme', (t) => {
  const { file, update, pack } = fixture(t)
  update()
  const dark = file('previews/themes/dark/nord.webp')
  rmSync(dark)
  pack(/nord\.json: .*dark.*missing/)
  writeFileSync(dark, Buffer.alloc(512 * 1024 + 1))
  pack(/nord\.json: .*dark.*512/)
  writeFileSync(dark, readFileSync(file(`${plugin}/assets/icon.png`)))
  pack(/nord\.json: .*dark.*WebP/)
})

test('localized previews require each mode and a landscape screenshot', (t) => {
  const { file, update, pack } = fixture(t)
  update()
  const light = file('previews/themes/zh-CN/light/nord.webp')
  rmSync(light, { force: true })
  pack(/nord\.json: .*zh-CN\/light.*missing/)
  cpSync(file('previews/avatars/origami.webp'), light)
  pack(/nord\.json: .*zh-CN\/light.*landscape/)
})

test('a single-mode theme needs only its own preview in each language', (t) => {
  const { file, read, write, update, pack } = fixture(t)
  const nord = read(theme)
  delete nord.dark
  delete nord.options
  write(theme, nord)
  rmSync(file('previews/themes/dark/nord.webp'))
  rmSync(file('previews/themes/zh-CN/dark/nord.webp'), { force: true })
  const { id } = update().listings[theme]
  pack()
  const { previews } = read(`dist/marketplace/listings/${id}.json`).listing
  assert.deepEqual(Object.keys(previews), ['light', 'locales'])
  assert.deepEqual(Object.keys(previews.locales['zh-CN']), ['light'])
})

function avatarFixture(t) {
  const setup = fixture(t)
  const { file, update, translate } = setup
  for (const name of ['avatar-packs/LICENSE', avatars]) cpSync(path.join(repo, name), file(name), { recursive: true })
  translate({ [avatars]: translations[avatars] })
  update()
  return setup
}

test('avatar previews reject unknown faces and repeated columns', (t) => {
  const { write, pack } = avatarFixture(t)
  write('previews/faces.json', { origami: ['whale', 'turtle', 'penguin', 'missing-face'] })
  pack(/origami: .*missing-face/)
  write('previews/faces.json', { origami: ['whale', 'turtle', 'penguin', 'whale'] })
  pack(/origami: .*four distinct avatars/)
})

test('avatar previews reject sheets of the wrong size', (t) => {
  const { file, pack } = avatarFixture(t)
  cpSync(file('previews/themes/light/nord.webp'), file('previews/avatars/origami.webp'))
  pack(/origami: .*576x720/)
})

test('avatar previews follow the chosen column order and regenerate byte for byte', (t) => {
  const { file, read, write, pack } = avatarFixture(t)
  const ids = [...featuredFaces.origami].reverse()
  write('previews/faces.json', { origami: ids })
  pack(/origami: avatar preview is stale/)
  const sheet = file('previews/avatars/origami.webp')
  rmSync(sheet)
  pack(/origami: .*origami\.webp is missing/)
  const render = () => {
    execFileSync(process.execPath, ['scripts/pack.mjs', '--client', client, '--render-avatars'], { cwd: file('.') })
    return readFileSync(sheet)
  }
  const first = render()
  assert.ok(!first.equals(readFileSync(path.join(repo, 'previews/avatars/origami.webp'))))
  rmSync(sheet)
  assert.ok(first.equals(render()))
  pack()
  const { id } = read().listings[avatars]
  const { previews } = read(`dist/marketplace/listings/${id}.json`).listing
  assert.deepEqual(previews.avatars.faces.map((face) => face.id), ids)
  cpSync(file('previews/avatars/micah.webp'), sheet)
  pack(/origami: avatar preview is stale/)
})

test('an avatar pack lists what its card shows, with the license it inherits', async (t) => {
  const { file, read, translate, update, pack } = fixture(t)
  for (const source of ['avatar-packs/LICENSE', avatars]) {
    cpSync(path.join(repo, source), file(source), { recursive: true })
  }
  update(/origami: missing Chinese about in locales\/zh-CN\.json/)
  translate({ [avatars]: { ...translations[avatars], title: '折纸' } })
  update(/its title and description are in avatars\.json/)
  translate({ [avatars]: translations[avatars] })
  const { id, version } = update().listings[avatars]
  pack()
  const manifest = read(`${avatars}/avatars.json`)
  assert.equal(version, manifest.version)
  const dir = 'dist/marketplace'
  const { listing } = read(`${dir}/listings/${id}.json`)
  assert.deepEqual([listing.kind, listing.slug, listing.icon], ['avatar-pack', 'origami', null])
  assert.deepEqual(listing.locales['zh-CN'], {
    title: manifest.locales['zh-CN'].name,
    description: manifest.locales['zh-CN'].description,
    about: translations[avatars].about,
  })
  // The client shows this text as it is, so the README's marks stay out of it.
  assert.match(listing.about, /^Twelve folded-paper animals.*\n\n- Kind: Bot avatar pack/)
  assert.doesNotMatch(listing.about, /[#*`]/)

  const { count, states, modes, sample } = listing.avatarPack
  assert.deepEqual([count, modes], [12, ['tinted']])
  assert.deepEqual(states, ['idle', 'working', 'needs', 'paused', 'done'])
  assert.deepEqual(sample.map((avatar) => avatar.id), manifest.avatars.slice(0, 4).map((avatar) => avatar.id))
  assert.deepEqual(listing.previews.avatars.faces.map(({ id }) => id), featuredFaces.origami)
  const base = `/api/v1/marketplace/listings/${id}/versions/${version}/files/`
  for (const [index, avatar] of sample.entries()) {
    assert.deepEqual(Object.keys(avatar.states), states)
    for (const [state, image] of Object.entries(avatar.states)) {
      const source = manifest.avatars[index].states[state]
      const sha256 = createHash('sha256').update(readFileSync(file(`${avatars}/${source}`))).digest('hex')
      assert.deepEqual(image, { url: `${base}${source}`, type: 'image/svg+xml', sha256 })
    }
  }
  const license = read(`${dir}/versions/${id}/${version}.json`).files.find((item) => item.path === 'LICENSE')
  assert.deepEqual(readFileSync(file(`${dir}/blobs/${license.sha256}`)), readFileSync(file('avatar-packs/LICENSE')))

  // Clients before 0.2.7 cannot read a page with an avatar pack, so only its kind finds one.
  const handle = createMarketHandler(file(dir))
  const get = async (route) => (await handle(new Request(`http://market.test/api/v1/marketplace${route}`))).json()
  const found = await get('/directory?kind=avatar-pack')
  assert.deepEqual([found.items.map((item) => item.slug), found.total], [['origami'], 1])
  for (const query of ['', '?q=origami', '?publisher=yuyu-works', '?sort=recent']) {
    const page = await get(`/directory${query}`)
    assert.ok(!page.items.some((item) => item.kind === 'avatar-pack'), query)
    assert.equal(page.total, undefined)
  }
  assert.deepEqual(await get('/featured'), { items: [] })

  appendFileSync(file(`${avatars}/README.md`), '\nMore.\n')
  update(/raise the version in avatars\.json/)
})

test('a CC BY avatar pack names its author, source and license in both languages', (t) => {
  const { file, read, translate, update, pack } = fixture(t)
  const key = 'avatar-packs/packs/micah'
  cpSync(path.join(repo, key), file(key), { recursive: true })
  const { about } = translations[key]
  const credit = [
    'Micah Lanier',
    'https://www.figma.com/community/file/829741575478342595',
    'https://creativecommons.org/licenses/by/4.0/',
  ]
  translate({ [key]: { about } })
  const { id } = update().listings[key]
  pack()
  const { listing } = read(`dist/marketplace/listings/${id}.json`)
  for (const part of credit) assert.ok(listing.about.includes(part) && about.includes(part), part)
  translate({ [key]: { about: '现代扁平插画。' } })
  update(new RegExp(`its zh-CN about leaves out what CC-BY-4\\.0 asks to name: ${RegExp.escape(credit.join(', '))}`))
  translate({ [key]: { about } })
  const readme = file(`${key}/README.md`)
  writeFileSync(readme, readFileSync(readme, 'utf8').replaceAll('Micah Lanier', 'the artist'))
  update(/its en about leaves out what CC-BY-4\.0 asks to name: Micah Lanier/)
  writeFileSync(file(`${key}/LICENSE`), 'CC BY 4.0')
  update(/its LICENSE names no author, source and CC-BY-4\.0 address/)
})

test('what users read of an avatar pack names no other product', () => {
  const packs = path.join(repo, 'avatar-packs/packs')
  for (const name of readdirSync(packs)) {
    for (const text of ['README.md', 'avatars.json']) {
      assert.doesNotMatch(readFileSync(path.join(packs, name, text), 'utf8'), /kettu/i, `${name}/${text}`)
    }
  }
})

test('one line of a description keeps the 120 characters the service stores', (t) => {
  const { file, read, write, update, pack } = fixture(t)
  const nord = read(theme)
  const line = `${'word '.repeat(23)}ends`
  assert.equal(line.length, 119)
  const packed = (description) => {
    write(theme, { ...nord, description, version: '9.0.0' })
    write(lock, { format: 1, listings: {} })
    const { id } = update().listings[theme]
    pack()
    return read(`dist/marketplace/listings/${id}.json`).listing
  }
  const kept = packed(line)
  assert.equal(kept.description, line)
  assert.equal(kept.about, undefined)
  const cut = packed(`${line} and more words`)
  assert.equal(cut.description, `${line}…`)
  assert.equal(cut.about, `${line} and more words`)
  assert.equal(packed(`One sentence. ${line}`).description, 'One sentence.')

  // A workflow's about is its README, so its one line comes from workflow.yaml.
  const text = readFileSync(file(`${workflow}/workflow.yaml`), 'utf8')
  writeFileSync(file(`${workflow}/workflow.yaml`), text.replace(/^description: .*$/m, `description: ${line}`))
  write(lock, { format: 1, listings: {} })
  const { id } = update().listings[workflow]
  pack()
  const { listing } = read(`dist/marketplace/listings/${id}.json`)
  assert.equal(listing.description, line)
  assert.equal(listing.about, readFileSync(file(`${workflow}/README.md`), 'utf8').trim())
})

test('a held item can wait for a newer client, and the pack says when its client takes it', (t) => {
  const { file, read, translate, update, pack } = fixture(t)
  const manifest = file(`${held}/plugin.json`)
  const taken = readFileSync(manifest, 'utf8')
  const newer = JSON.parse(taken)
  newer.extensions['sh.kettu'].kettu = '>=99.0.0'
  writeFileSync(manifest, JSON.stringify(newer))
  const waiting = /^Held: plugins\/custom-bridge, for this test\.$/m
  const { lock: locked, stdout } = update(undefined, { withOutput: true })
  assert.match(stdout, waiting)
  assert.equal(locked.listings[held], undefined)
  assert.match(pack(undefined, { withOutput: true }).stdout, waiting)
  assert.deepEqual(read('dist/marketplace/manifest.json').held, [{ key: held, reason: 'for this test' }])

  writeFileSync(manifest, taken)
  assert.match(
    pack(undefined, { withOutput: true }).stdout,
    /^Held: plugins\/custom-bridge, for this test\. This client takes it\.$/m,
  )

  rmSync(file(held), { recursive: true })
  translate({ [held]: undefined })
  pack(/plugins\/custom-bridge: is held back but no such item is packed/)
})

test('removing and restoring the same files preserves the whole record and reserves its id', (t) => {
  const { update, pack, read, write, file, remove, restore } = fixture(t)
  const initial = update()
  assert.equal(initial.format, 3)
  // The first id candidate for the new plugin already belongs to an item now held back.
  const previous = initial.listings[plugin]
  delete initial.listings[plugin]
  initial.listings[held] = previous
  write(lock, { format: 1, listings: initial.listings })
  const active = update()
  assert.deepEqual(active.retired, { [held]: previous })
  const entry = active.listings[plugin]
  assert.notEqual(entry.id, previous.id)

  remove(plugin)
  pack(/no longer packed/)
  const retired = update()
  assert.deepEqual(retired.retired, { [held]: previous, [plugin]: entry })
  assert.equal(retired.listings[plugin], undefined)
  assert.deepEqual(update(), retired)
  pack()
  const dir = 'dist/marketplace'
  const manifest = read(`${dir}/manifest.json`)
  assert.deepEqual(manifest.listings.map(({ key }) => key), [theme, workflow])
  assert.ok(manifest.held.some(({ key }) => key === held))
  for (const { id } of Object.values(retired.retired)) {
    assert.ok(!read(`${dir}/directory.json`).items.some((item) => item.id === id))
    assert.equal(read(`${dir}/standings.json`).standings[id], undefined)
    assert.ok(!existsSync(file(`${dir}/listings/${id}.json`)))
    assert.ok(!existsSync(file(`${dir}/versions/${id}`)))
  }
  restore(plugin)
  pack(/is retired/)
  assert.deepEqual(update(), active)
  pack()
  assert.equal(read(`${dir}/listings/${entry.id}.json`).listing.version, entry.version)
})

test('restored plugins and versioned themes must advance their versions on change', (t) => {
  const { update, pack, read, write, file, remove, restore } = fixture(t)
  const manifest = `${plugin}/plugin.json`
  const original = read(manifest)
  const first = update().listings
  remove(plugin)
  remove(theme)
  update()
  restore(theme)
  appendFileSync(file(theme), '\n')
  update(/raise the version in the theme file/)
  write(theme, { ...read(theme), version: '9.0.0' })
  restore(plugin)
  appendFileSync(file(`${plugin}/README.md`), '\nNew content.\n')
  pack(/raise the version/)
  update(/raise the version/)
  write(manifest, { ...original, version: '0.0.1' })
  update(/raise the version/)
  write(manifest, { ...original, version: '9.0.0' })
  pack(/is not locked yet/)
  const current = update().listings
  for (const key of [plugin, theme]) {
    assert.equal(current[key].id, first[key].id)
    assert.equal(current[key].version, '9.0.0')
    assert.notEqual(current[key].files, first[key].files)
  }
  pack()
  remove(plugin)
  assert.deepEqual(update().retired[plugin], current[plugin])
  restore(plugin)
  write(manifest, original)
  update(/changed since 9\.0\.0/)
})

test('restored workflows and unversioned themes increment from the last locked version', (t) => {
  const { update, read, write, file, remove, restore, pack } = fixture(t)
  const nord = read(theme)
  delete nord.version
  write(theme, nord)
  const first = update().listings
  for (const version of ['1.0.1', '1.0.2']) {
    remove(workflow)
    remove(theme)
    update()
    restore(workflow)
    restore(theme)
    appendFileSync(file(`${workflow}/README.md`), '\n')
    appendFileSync(file(theme), '\n')
    pack(/is retired/)
    const next = update()
    for (const key of [workflow, theme]) {
      assert.equal(next.listings[key].version, version)
      assert.equal(next.listings[key].id, first[key].id)
      assert.notEqual(next.listings[key].files, first[key].files)
    }
    assert.deepEqual(next.retired, {})
  }
  pack()
})

test('neither mode discards missing, malformed or conflicting history', (t) => {
  const { update, pack, write, file } = fixture(t)
  const initial = update()
  const entry = initial.listings[plugin]
  for (const [retired, error] of [
    [null, /format 2/],
    [{ [plugin]: entry }, /both listed and retired/],
    [{ [held]: entry }, /same id/],
    [{ [held]: { ...entry, files: '' } }, /invalid/],
    [{ [held]: { ...entry, version: 'not-a-version' } }, /invalid/],
  ]) {
    write(lock, { ...initial, retired })
    pack(error)
    update(error)
  }
  rmSync(file(lock))
  pack(/is missing/)
  update(/is missing/)
})

test('community items keep their author and are never official', (t) => {
  const { file, read, translate, pack, update } = fixture(t)
  const key = 'community/themes/glacier-cyan'
  cpSync(path.join(repo, key), file(key), { recursive: true })
  translate({ [key]: translations[key] })
  const { id, version } = update().listings[key]
  pack()
  const { listing } = read(`dist/marketplace/listings/${id}.json`)
  assert.deepEqual([listing.handle, listing.official], ['why-miss', false])
  assert.match(listing.about, /Community item\. By Hong \(@why-miss\).*under MIT/)
  assert.match(listing.locales['zh-CN'].about, /社区条目。作者 Hong/)
  const { origin } = read('dist/marketplace/manifest.json').listings[0]
  assert.deepEqual([origin.author, origin.license], ['Hong', 'MIT'])
  assert.ok(listing.about.includes(origin.source))
  const files = read(`dist/marketplace/versions/${id}/${version}.json`).files.map((item) => item.path)
  assert.deepEqual(files, ['theme.json'])
  const source = `${key}/SOURCE.md`
  const text = readFileSync(file(source), 'utf8')
  for (const [from, to, error] of [
    [/^handle: .*$/m, 'handle: yuyu-works', /official one/],
    [/^license: .*$/m, 'license: none', /no usable license/],
    [/^snapshot: .*$/m, 'snapshot: main', /commit or snapshot/],
  ]) {
    writeFileSync(file(source), text.replace(from, to))
    pack(error)
  }
  writeFileSync(file(source), text)
  rmSync(file(`${key}/LICENSE`))
  pack(/has no LICENSE/)
})

test('plugin locks pin both digests and source, and ambiguous manifests never pack', (t) => {
  const { file, write, update, pack } = fixture(t)
  const initial = update()
  const pinned = initial.listings[plugin].plugin
  assert.equal(pinned.official, true)
  for (const field of ['packageSha256', 'manifestSha256', 'handle']) {
    const changed = structuredClone(initial)
    changed.listings[plugin].plugin[field] = '0'.repeat(64)
    write(lock, changed)
    update(/locked plugin/)
    pack(/locked plugin/)
  }
  write(lock, initial)
  const manifest = file(`${plugin}/plugin.json`)
  const text = readFileSync(manifest, 'utf8')
  writeFileSync(manifest, text.replace('{', '{"ignored":{"x":1,"\\u0078":2},'))
  update(/Duplicate JSON key/)
  pack(/Duplicate JSON key/)
})

test('upgrading the lock keeps old file pins, dates and retired versions', (t) => {
  const { file, write, update, pack, remove, restore } = fixture(t)
  const current = update()
  const legacy = structuredClone(current)
  legacy.format = 2
  delete legacy.listings[plugin].plugin
  write(lock, legacy)
  pack(/run --lock/)
  remove(plugin)
  const retired = update()
  assert.deepEqual(retired.retired[plugin], legacy.listings[plugin])
  pack()
  restore(plugin)
  assert.deepEqual(update(), current)
  write(lock, legacy)
  appendFileSync(file(`${plugin}/README.md`), '\nChanged.\n')
  update(/raise the version/)
})

test('platform 2 plugins are skipped until per-version review is enabled in the client, then pack automatically', (t) => {
  const platformPlugin = 'plugins/image-studio'
  const { file, read, translate, update, pack } = fixture(t)
  cpSync(path.join(repo, platformPlugin), file(platformPlugin), { recursive: true })
  translate({ [platformPlugin]: translations[platformPlugin] })

  // 1. Before per-version review is enabled (market-key.json has publicKey: null), pack skips
  // valid platform 2 plugins with an explicit line and still packs v1 items cleanly.
  const lockSkip = update(undefined, { withOutput: true })
  assert.ok(!Object.hasOwn(lockSkip.lock.listings, platformPlugin))
  assert.match(lockSkip.stdout, /Not packed: plugins\/image-studio, a platform 2 plugin/)

  const packSkip = pack(undefined, { withOutput: true })
  assert.match(packSkip.stdout, /Not packed: plugins\/image-studio, a platform 2 plugin/)
  const skippedManifest = read('dist/marketplace/manifest.json')
  assert.ok(!skippedManifest.listings.some((item) => item.key === platformPlugin))
  assert.ok(skippedManifest.skipped.some((item) => item.key === platformPlugin && /per-version review/.test(item.reason)))
  assert.ok(skippedManifest.listings.some((item) => item.key === plugin))

  // A broken platform 2 manifest or incomplete package must still fail loudly instead of hiding behind the skip.
  const manifestPath = file(`${platformPlugin}/plugin.json`)
  const originalManifest = readFileSync(manifestPath, 'utf8')
  writeFileSync(manifestPath, originalManifest.replace('{', '{"dup":{"x":1,"\\u0078":2},'))
  pack(/Duplicate JSON key/)
  writeFileSync(manifestPath, originalManifest)

  // Deleting the declared script or description must also fail instead of skipping silently.
  const scriptPath = file(`${platformPlugin}/sh.kettu/main.js`)
  const originalScript = readFileSync(scriptPath)
  rmSync(scriptPath)
  pack(/sh\.kettu\/main\.js|script|not found|missing/i)
  writeFileSync(scriptPath, originalScript)

  const withoutDesc = JSON.parse(originalManifest)
  delete withoutDesc.description
  writeFileSync(manifestPath, `${JSON.stringify(withoutDesc, null, 2)}\n`)
  pack(/description/i)
  writeFileSync(manifestPath, originalManifest)

  // A valid v1 plugin declaring com.anzhiyu.yuyucode.app (without platform: 2) must NEVER be
  // misclassified as platform 2 or dropped from the lock.
  const ntfyManifestPath = file(`${plugin}/plugin.json`)
  const originalNtfy = readFileSync(ntfyManifestPath, 'utf8')
  const ntfyWithYuyuApp = JSON.parse(originalNtfy)
  ntfyWithYuyuApp.version = '1.2.0'
  ntfyWithYuyuApp.extensions['com.anzhiyu.yuyucode'] = { app: '>=0.2.0' }
  writeFileSync(ntfyManifestPath, `${JSON.stringify(ntfyWithYuyuApp, null, 2)}\n`)
  const v1Lock = update(undefined, { withOutput: true })
  assert.ok(Object.hasOwn(v1Lock.lock.listings, plugin), 'v1 plugin with com.anzhiyu.yuyucode.app must stay locked')
  assert.ok(!/Not packed: plugins\/ntfy/.test(v1Lock.stdout))
  const v1Pack = pack(undefined, { withOutput: true })
  assert.ok(!/Not packed: plugins\/ntfy/.test(v1Pack.stdout))
  assert.ok(read('dist/marketplace/manifest.json').listings.some((item) => item.key === plugin))
  writeFileSync(ntfyManifestPath, originalNtfy)

  // 2. Once the client enables per-version review by pinning an Ed25519 key in market-key.json,
  // pack automatically stops skipping platform 2 plugins with no manual flag in scripts/pack.mjs.
  const marketKeyFile = path.join(client, 'src/agent-host/plugins/market-key.json')
  assert.ok(existsSync(marketKeyFile), 'expected client checkout to provide src/agent-host/plugins/market-key.json')

  const makeClientCopy = () => {
    const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'market-client-review-')))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    for (const name of readdirSync(client)) {
      if (name.startsWith('.') || name === 'src') continue
      symlinkSync(path.join(client, name), path.join(dir, name))
    }
    cpSync(path.join(client, 'src'), path.join(dir, 'src'), { recursive: true })
    execFileSync('git', ['-C', dir, 'init', '-q'])
    execFileSync('git', ['-C', dir, 'add', 'src/agent-host/plugins/market-key.json'])
    execFileSync('git', [
      '-C',
      dir,
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '-q',
      '-m',
      'init',
    ])
    return dir
  }

  // Fail closed: missing/renamed market-key.ts, renamed MARKET_PUBLIC_KEY, or an invalid export
  // value must stop packing with a non-zero exit rather than silently treating review as disabled.
  const missingKeyModule = makeClientCopy()
  rmSync(path.join(missingKeyModule, 'src/agent-host/plugins/market-key.ts'))
  pack(/market-key/, { client: missingKeyModule })

  const renamedExport = makeClientCopy()
  const keyTsPath = path.join(renamedExport, 'src/agent-host/plugins/market-key.ts')
  writeFileSync(keyTsPath, readFileSync(keyTsPath, 'utf8').replaceAll('MARKET_PUBLIC_KEY', 'REVIEW_PUBLIC_KEY'))
  const reviewTsPath = path.join(renamedExport, 'src/agent-host/plugins/market-review.ts')
  writeFileSync(reviewTsPath, readFileSync(reviewTsPath, 'utf8').replaceAll('MARKET_PUBLIC_KEY', 'REVIEW_PUBLIC_KEY'))
  pack(/MARKET_PUBLIC_KEY/, { client: renamedExport })

  const badExportValue = makeClientCopy()
  writeFileSync(
    path.join(badExportValue, 'src/agent-host/plugins/market-key.ts'),
    'export const MARKET_PUBLIC_KEY = null\nexport function parseMarketPublicKey() { return undefined }\n',
  )
  pack(/MARKET_PUBLIC_KEY/, { client: badExportValue })

  const reviewClient = makeClientCopy()

  const { publicKey } = generateKeyPairSync('ed25519')
  const rawPub = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64')
  writeFileSync(
    path.join(reviewClient, 'src/agent-host/plugins/market-key.json'),
    `${JSON.stringify({ publicKey: rawPub }, null, 2)}\n`,
  )

  // Even before publish-check.ts is updated, pinning the review key stops skipping image-studio
  // and sends it directly into publish-check.
  pack(/per-version review/, { client: reviewClient })

  // When publish-check.ts also enables platform 2 publishing (checking desktop capabilities),
  // pack.mjs locks, packs, and verifies plugins/image-studio automatically (including under
  // --app-version set to KETTU_VERSION, matching release packaging).
  const publishCheckPath = path.join(reviewClient, 'src/agent-host/marketplace/publish-check.ts')
  const publishCheckSource = readFileSync(publishCheckPath, 'utf8')
  const opened = publishCheckSource.replace(
    /if \(contents\.platform\) \{[\s\S]*?\n  \}/,
    `if (contents.platform) {\n    for (const message of getPlatformIssues(contents.platform, '', true)) {\n      check.problems.push({ path: MANIFEST_FILE, message })\n    }\n  }`,
  )
  assert.notEqual(opened, publishCheckSource)
  writeFileSync(publishCheckPath, opened)

  // Re-lock ntfy at its original version before verifying full platform 2 packing.
  writeFileSync(
    file(lock),
    `${JSON.stringify({ format: 1, listings: {} }, null, 2)}\n`,
  )

  // Only run the full verifyPackage check if the client advertises both yuyu.pages@1 and yuyu.profiles@1.
  const platformSrc = readFileSync(path.join(reviewClient, 'src/shared/plugin-platform.ts'), 'utf8')
  if (platformSrc.includes('yuyu.pages@1') && platformSrc.includes('yuyu.profiles@1')) {
    const kettuVersionSrc = readFileSync(path.join(reviewClient, 'src/shared/yuyu/kettu-version.ts'), 'utf8')
    const kettuVersion = kettuVersionSrc.match(/KETTU_VERSION\s*=\s*'([^']+)'/)?.[1]
    assert.ok(kettuVersion, 'expected KETTU_VERSION constant in client')

    const locked = update(undefined, { client: reviewClient })
    assert.ok(Object.hasOwn(locked.listings, platformPlugin))
    assert.equal(locked.listings[platformPlugin].plugin.slug, 'image-studio')
    assert.match(locked.listings[platformPlugin].plugin.manifestSha256, /^[a-f0-9]{64}$/)
    assert.match(locked.listings[platformPlugin].plugin.packageSha256, /^[a-f0-9]{64}$/)
    const packed = pack(undefined, { client: reviewClient, appVersion: kettuVersion, withOutput: true })
    assert.ok(!/Not packed: plugins\/image-studio/.test(packed.stdout))
    const fullManifest = read('dist/marketplace/manifest.json')
    assert.ok(fullManifest.listings.some((item) => item.key === platformPlugin))
    assert.ok(!fullManifest.skipped.some((item) => item.key === platformPlugin))
  }
})
