// YUYU_CODE_DIR=<client checkout> node --test scripts/image-studio-host.test.mjs
// Verifies plugins/image-studio directly against Yuyu Code's real manifest parser,
// local profile/keychain store (#470), QuickJS sandbox engine (#472), and (when present on
// the client checkout) Platform 2 page tree validator (#479). Zero real network or real keys.
import assert from 'node:assert/strict'
import dns from 'node:dns'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { openClient, withTransformTypes } from './lib/client.mjs'
import { parseUniqueJSON } from './lib/plugin-json.mjs'

withTransformTypes(import.meta.url)

const REPO = path.resolve(import.meta.dirname, '..')
const PLUGIN_DIR = path.join(REPO, 'plugins', 'image-studio')
const client = openClient(process.env.YUYU_CODE_DIR ?? path.resolve(REPO, '..', 'yuyu-code'))

const [pkgMod, platformMod, hostFunctionsMod, engineMod, managerMod, yuyuApiMod] = await Promise.all([
  client.load('src/agent-host/plugins/package.ts'),
  client.load('src/agent-host/plugins/platform.ts'),
  client.load('src/plugin-host/host-functions.ts'),
  client.load('src/plugin-host/engine.ts'),
  client.load('src/plugin-host/plugins.ts'),
  client.load('src/agent-host/plugin-runtime/yuyu-api.ts'),
])

const hasProfiles = existsSync(path.join(client.root, 'src/main/plugin-profiles.ts'))
const hasPages = existsSync(path.join(client.root, 'src/agent-host/plugin-runtime/page-data.ts'))
const profilesMod = hasProfiles ? await client.load('src/main/plugin-profiles.ts') : null
const profilesApiMod = hasProfiles ? await client.load('src/agent-host/plugin-runtime/profiles-api.ts') : null
const profilesSharedMod = hasProfiles ? await client.load('src/shared/plugin-profiles.ts') : null
const pageDataMod = hasPages ? await client.load('src/agent-host/plugin-runtime/page-data.ts') : null

function readPluginFiles(renameTo) {
  const manifestRaw = readFileSync(path.join(PLUGIN_DIR, 'plugin.json'))
  parseUniqueJSON(manifestRaw)
  const manifestData = renameTo
    ? Buffer.from(JSON.stringify({ ...JSON.parse(manifestRaw.toString('utf8')), name: renameTo }, null, 2))
    : manifestRaw
  return [
    { path: 'plugin.json', data: manifestData, mode: 0o644 },
    { path: 'sh.kettu/main.js', data: readFileSync(path.join(PLUGIN_DIR, 'sh.kettu/main.js')), mode: 0o644 },
    { path: 'assets/icon.png', data: readFileSync(path.join(PLUGIN_DIR, 'assets/icon.png')), mode: 0o644 },
    { path: 'README.md', data: readFileSync(path.join(PLUGIN_DIR, 'README.md')), mode: 0o644 },
    { path: 'LICENSE', data: readFileSync(path.join(PLUGIN_DIR, 'LICENSE')), mode: 0o644 },
  ]
}

function makeFakeCipher() {
  let locked = false
  const vault = new Map()
  return {
    setLocked(next) {
      locked = next
    },
    available: async () => !locked,
    plainText: () => false,
    async encrypt(plain) {
      if (locked) throw new Error('keychain locked')
      const handle = `h-${vault.size + 1}`
      vault.set(handle, plain)
      return Buffer.from(handle, 'utf8')
    },
    async decrypt(buf) {
      if (locked) throw new Error('keychain locked')
      const result = vault.get(Buffer.from(buf).toString('utf8'))
      if (result === undefined) throw new Error('corrupt sealed value')
      return { result, shouldReEncrypt: false }
    },
  }
}

function makeFakeSync() {
  const synced = {}
  return {
    synced,
    values: () => synced,
    write: async (id, key, value) => {
      synced[`${id}:${key}`] = value
    },
  }
}

function failOnAnyNetwork(t) {
  const deny = (what) => () => {
    throw new Error(`Unexpected network call during offline test: ${what}`)
  }
  t.mock.method(http, 'request', deny('http.request'))
  t.mock.method(https, 'request', deny('https.request'))
  t.mock.method(dns, 'lookup', deny('dns.lookup'))
}

test('installs as an ordinary package (including renamed third-party copy) and blocks older hosts', () => {
  const official = pkgMod.readPackage(readPluginFiles(), { kettu: '0.1.85', app: '0.3.0' }, true)
  const thirdParty = pkgMod.readPackage(readPluginFiles('third-party-studio'), { kettu: '0.1.85', app: '0.3.0' }, true)
  assert.equal(official.manifest.name, 'image-studio')
  assert.equal(thirdParty.manifest.name, 'third-party-studio')
  assert.equal(official.contents.warnings.length, 0)
  assert.equal(thirdParty.contents.warnings.length, 0)
  assert.equal(official.manifest.platform.platform, 2)
  assert.deepEqual(official.manifest.platform.requires, ['yuyu.pages@1', 'yuyu.profiles@1'])

  // Older app release versions are blocked by app range >=0.3.0.
  const oldHostIssues = platformMod.getPlatformIssues(official.manifest.platform, '0.2.5', true)
  assert.ok(oldHostIssues.some((msg) => msg.includes('0.3.0') || msg.includes('0.2.5')), oldHostIssues.join('; '))
  const veryOldIssues = platformMod.getPlatformIssues(official.manifest.platform, '0.2.1', true)
  assert.ok(veryOldIssues.length >= 1)

  // A host lacking profiles capability reports missing yuyu.profiles@1.
  const noProfilesIssues = platformMod.getPlatformIssues(official.manifest.platform, '0.3.0', false)
  assert.ok(noProfilesIssues.some((msg) => msg.includes('yuyu.profiles@1')), noProfilesIssues.join('; '))
})

test(
  'real host PluginProfiles keeps two profiles isolated on URL edit and delete, with zero network calls',
  { skip: !hasProfiles },
  async (t) => {
    failOnAnyNetwork(t)
    const dir = mkdtempSync(path.join(os.tmpdir(), 'image-studio-profiles-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))

    const parsed = pkgMod.readPackage(readPluginFiles(), { kettu: '0.1.85', app: '0.3.0' }, true)
    const template = parsed.manifest.platform.profiles[0]
    const cipher = makeFakeCipher()
    const sync = makeFakeSync()
    const prompts = []
    const store = new profilesMod.PluginProfiles({
      dir,
      host: async () => 'host-test-1',
      cipher,
      sync,
      prompt: (event) => {
        prompts.push(event)
        queueMicrotask(() => store.acknowledge(event.requestId, true))
        return true
      },
    })

    const owner = {
      pluginId: 'image-studio',
      title: 'Image Studio',
      source: { kind: 'local', path: PLUGIN_DIR },
      epoch: 'epoch-1',
      bindings: { settings: {}, templates: { images: 'policy-v1' } },
      revision: 'rev-1',
      templates: parsed.manifest.platform.profiles,
      settings: parsed.manifest.platform.settings,
    }
    store.activate([owner])

    // Rejects non-HTTPS, loopback, LAN, and embedded credentials offline with zero network calls.
    for (const bad of [
      'http://relay-a.example.com/v1',
      'https://127.0.0.1/v1',
      'https://192.168.1.10/v1',
      'https://user:pass@relay-a.example.com/v1',
    ]) {
      assert.equal(profilesSharedMod.profileTargets(template, bad, 'gpt-image-2'), null, `must reject ${bad}`)
    }
    assert.deepEqual(profilesSharedMod.profileTargets(template, 'https://relay-a.example.com/v1', 'gpt-image-2'), [
      'https://relay-a.example.com/v1/images/generations',
      'https://relay-a.example.com/v1/images/edits',
    ])

    // Save two separate profiles offline with distinct synthetic secret markers.
    const secretA = 'synthetic-secret-alpha'
    const secretB = 'synthetic-secret-beta'
    let view = await store.read('image-studio')
    view = await store.save('image-studio', view.version, {
      action: 'add',
      template: 'images',
      label: 'Relay A',
      address: 'https://relay-a.example.com/v1',
      model: 'gpt-image-2',
      enabled: true,
      value: secretA,
    })
    view = await store.save('image-studio', view.version, {
      action: 'add',
      template: 'images',
      label: 'Relay B',
      address: 'https://relay-b.example.com/v1',
      model: 'gpt-image-1.5',
      enabled: true,
      value: secretB,
    })
    assert.equal(view.rows.length, 2)
    const [rowA, rowB] = view.rows
    assert.equal(rowA.secretState, 'set')
    assert.equal(rowB.secretState, 'set')

    // Script-visible profiles.list contains neither addresses nor secrets.
    const listed = await store.request('image-studio', { type: 'list', template: 'images' })
    const listedJson = JSON.stringify(listed)
    assert.ok(!listedJson.includes('relay-a.example.com'))
    assert.ok(!listedJson.includes('relay-b.example.com'))
    assert.ok(!listedJson.includes(secretA))
    assert.ok(!listedJson.includes(secretB))

    // Changing Relay A's address without re-entering a key is refused by the host.
    await assert.rejects(
      store.save('image-studio', view.version, {
        action: 'edit',
        id: rowA.id,
        template: 'images',
        label: 'Relay A',
        address: 'https://relay-a-moved.example.com/v1',
        model: 'gpt-image-2',
        enabled: true,
      }),
    )

    // Saving Relay A's new address with a re-entered key updates ONLY Relay A; Relay B stays untouched.
    const secretA2 = 'synthetic-secret-alpha-moved'
    view = await store.save('image-studio', view.version, {
      action: 'edit',
      id: rowA.id,
      template: 'images',
      label: 'Relay A',
      address: 'https://relay-a-moved.example.com/v1',
      model: 'gpt-image-2',
      enabled: true,
      value: secretA2,
    })
    const movedA = view.rows.find((r) => r.id === rowA.id)
    const untouchedB = view.rows.find((r) => r.id === rowB.id)
    assert.equal(movedA.secretState, 'set')
    assert.equal(movedA.revision, rowA.revision + 1)
    assert.equal(untouchedB.secretState, 'set')
    assert.equal(untouchedB.revision, rowB.revision)

    // Old Relay A URL is rejected; new Relay A URL delivers secretA2; Relay B still delivers secretB.
    await assert.rejects(
      store.approve(
        'image-studio',
        movedA.id,
        movedA.revision,
        'create',
        'https://relay-a.example.com/v1/images/generations',
      ),
    )
    let deliveredA2 = null
    const sendA2 = await store.approve(
      'image-studio',
      movedA.id,
      movedA.revision,
      'create',
      'https://relay-a-moved.example.com/v1/images/generations',
    )
    await sendA2((_target, _auth, secret) => {
      deliveredA2 = secret
    })
    assert.equal(deliveredA2, secretA2)

    let deliveredB = null
    const sendB = await store.approve(
      'image-studio',
      untouchedB.id,
      untouchedB.revision,
      'create',
      'https://relay-b.example.com/v1/images/generations',
    )
    await sendB((_target, _auth, secret) => {
      deliveredB = secret
    })
    assert.equal(deliveredB, secretB)

    // Deleting Relay A leaves Relay B intact, and nothing entered the synced credential map.
    view = await store.save('image-studio', view.version, { action: 'delete', id: rowA.id })
    assert.deepEqual(
      view.rows.map((r) => ({ id: r.id, secretState: r.secretState, revision: r.revision })),
      [{ id: rowB.id, secretState: 'set', revision: rowB.revision }],
    )
    assert.deepEqual(sync.synced, {})

    // Locked keychain reports locked and refuses writes without overwriting existing keys.
    cipher.setLocked(true)
    const lockedView = await store.read('image-studio')
    assert.equal(lockedView.locked, true)
    await assert.rejects(
      store.save('image-studio', view.version, { action: 'delete', id: rowB.id }),
    )
    cipher.setLocked(false)
    const unlockedView = await store.read('image-studio')
    assert.equal(unlockedView.locked, false)
    assert.equal(unlockedView.rows.length, 1)
    assert.equal(unlockedView.rows[0].secretState, 'set')

    // Disabling the plugin immediately blocks further profile calls.
    store.activate([])
    await assert.rejects(store.request('image-studio', { type: 'list', template: 'images' }))
  },
)

test('runs main.js inside the real QuickJS WASM sandbox with host profile calls and page validation', async (t) => {
  failOnAnyNetwork(t)
  const dir = mkdtempSync(path.join(os.tmpdir(), 'image-studio-qjs-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  const parsed = pkgMod.readPackage(readPluginFiles(), { kettu: '0.1.85', app: '0.3.0' }, true)
  const source = readFileSync(path.join(PLUGIN_DIR, 'sh.kettu/main.js'), 'utf8')
  const wasmPath = path.join(
    client.root,
    'node_modules/@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm',
  )
  const engine = await engineMod.loadEngine(new Uint8Array(readFileSync(wasmPath)))

  let store = null
  const prompts = []
  let fakeRows = [
    {
      id: 'prof-a',
      label: 'Yuyu Settings Relay',
      kind: 'endpoint',
      model: 'gpt-image-2',
      enabled: true,
      isDefault: true,
      revision: 1,
      secretState: 'set',
    },
    {
      id: 'prof-b',
      label: 'Relay B',
      kind: 'endpoint',
      model: 'gpt-image-1.5',
      enabled: true,
      isDefault: false,
      revision: 1,
      secretState: 'reenter',
    },
    {
      id: 'prof-c',
      label: 'Locked Relay',
      kind: 'endpoint',
      model: 'gpt-image-1',
      enabled: true,
      isDefault: false,
      revision: 1,
      secretState: 'locked',
    },
  ]

  if (hasProfiles) {
    store = new profilesMod.PluginProfiles({
      dir,
      host: async () => 'host-test-1',
      cipher: makeFakeCipher(),
      sync: makeFakeSync(),
      prompt: (event) => {
        prompts.push(event)
        queueMicrotask(() => store.acknowledge(event.requestId, true))
        return true
      },
    })
    store.activate([
      {
        pluginId: 'image-studio',
        title: 'Image Studio',
        source: { kind: 'local', path: PLUGIN_DIR },
        epoch: 'epoch-1',
        bindings: { settings: {}, templates: { images: 'policy-v1' } },
        revision: 'rev-1',
        templates: parsed.manifest.platform.profiles,
        settings: parsed.manifest.platform.settings,
      },
    ])
    let view = await store.read('image-studio')
    view = await store.save('image-studio', view.version, {
      action: 'add',
      template: 'images',
      label: 'Relay A',
      address: 'https://relay-a.example.com/v1',
      model: 'gpt-image-2',
      enabled: true,
      value: 'synthetic-a',
    })
    view = await store.save('image-studio', view.version, {
      action: 'add',
      template: 'images',
      label: 'Relay B',
      address: 'https://relay-b.example.com/v1',
      model: 'gpt-image-1.5',
      enabled: false,
      value: 'synthetic-b',
    })
    assert.equal(view.rows.length, 2)
  }

  const profileApi = hasProfiles
    ? profilesApiMod.profileCalls({
        available: () => true,
        platform: () => parsed.manifest.platform,
        request: (pluginId, query) => store.request(pluginId, query),
      })
    : {
        'yuyu.profiles.list': { permission: 'yuyu.profiles.use', run: () => fakeRows },
        'yuyu.profiles.manage': {
          permission: 'yuyu.profiles.use',
          run: (_ctx, [req]) => {
            prompts.push(req)
            return { pending: 'pending-1' }
          },
        },
      }

  const baseInfo = yuyuApiMod.yuyuCalls(
    [...Object.keys(hostFunctionsMod.HOST_FUNCTIONS), ...Object.keys(profileApi)],
    { appVersion: () => '0.3.0', api: () => 1 },
    () => true,
  )
  const api = {
    ...profileApi,
    'yuyu.api.info': {
      permission: null,
      run: (ctx, args) => {
        const info = baseInfo['yuyu.api.info'].run(ctx, args)
        return {
          ...info,
          capabilities: [...new Set([...info.capabilities, 'yuyu.pages@1', 'yuyu.profiles@1'])],
        }
      },
    },
  }

  const manager = new managerMod.PluginManager({
    functions: hostFunctionsMod.HOST_FUNCTIONS,
    engine,
    forward: async (pluginId, name, args) => {
      const call = api[name]
      if (!call) throw new Error(`Unknown call ${name}`)
      return call.run({ pluginId, permissions: parsed.manifest.platform.permissions }, args)
    },
    log: () => {},
    readScript: async () => source,
  })
  t.after(() => manager.clear())

  await manager.activate({ id: 'image-studio', scriptPath: './sh.kettu/main.js', activation: ['page:studio'] }, 'page:studio')

  // Helper to run yuyu.page.data and validate with real #479 parsePageData whenever available.
  const readPage = async (instance, revision, locale, widthClass) => {
    const reply = await manager.hook(
      'image-studio',
      'yuyu.page.data',
      {
        page: 'studio',
        instance,
        revision,
        locale,
        widthClass,
        features: ['imageComposer', 'profilePicker', 'optionsPopover', 'ideaCards', 'list', 'detail'],
        params: {},
      },
      'call',
    )
    assert.deepEqual(reply.errors, [])
    assert.equal(reply.answers.length, 1)
    const page = reply.answers[0]
    const checked = hasPages ? pageDataMod.parsePageData(page) : null
    if (checked) assert.ok(checked.data.body.length > 0)
    return { page, checked }
  }

  for (const locale of ['en', 'zh-CN']) {
    for (const widthClass of ['wide', 'narrow']) {
      await readPage('pg_qjs_test_instance_01', 1, locale, widthClass)
    }
  }

  // Switch to Services tab and trigger add-profile via real host profileCalls.
  const { checked: studioChecked } = await readPage('pg_qjs_test_instance_01', 1, 'en', 'wide')
  if (hasPages && studioChecked) {
    assert.deepEqual(pageDataMod.parsePageValues({ tab: 'services' }, studioChecked.schema, 'switch-tab'), {
      tab: 'services',
    })
  }
  const tabAction = await manager.hook(
    'image-studio',
    'yuyu.page.action',
    {
      page: 'studio',
      instance: 'pg_qjs_test_instance_01',
      revision: 1,
      action: 'switch-tab',
      values: { tab: 'services' },
      locale: 'en',
    },
    'call',
  )
  assert.deepEqual(tabAction.errors, [])
  if (hasPages) {
    pageDataMod.parsePageActionResult(tabAction.answers[0], new Set(['studio']))
  }

  await readPage('pg_qjs_test_instance_01', 2, 'en', 'wide')

  const addAction = await manager.hook(
    'image-studio',
    'yuyu.page.action',
    {
      page: 'studio',
      instance: 'pg_qjs_test_instance_01',
      revision: 2,
      action: 'add-profile',
      values: {},
      locale: 'en',
    },
    'call',
  )
  assert.deepEqual(addAction.errors, [])
  assert.equal(prompts.length, 1)
  if (hasPages) {
    pageDataMod.parsePageActionResult(addAction.answers[0], new Set(['studio']))
  }

  // Always validate empty, reenter, and locked states through real parsePageData/parsePageActionResult
  // regardless of whether the client checkout also carries PluginProfiles (#470).
  const stateDriver = {
    rows: [],
    locked: false,
    legacy: false,
  }
  const stateManager = new managerMod.PluginManager({
    functions: hostFunctionsMod.HOST_FUNCTIONS,
    engine,
    forward: async (_pluginId, name) => {
      if (name === 'yuyu.api.info') {
        if (stateDriver.legacy) throw new Error('unknown_function')
        return {
          app: 'yuyu-code',
          appVersion: '0.3.0',
          kettuVersion: '0.1.85',
          api: 1,
          apiVersions: [1],
          platforms: [1, 2],
          capabilities: ['yuyu.manifest@1', 'yuyu.pages@1', 'yuyu.profiles@1'],
          calls: ['yuyu.api.info', 'yuyu.profiles.list', 'yuyu.profiles.manage'],
          events: ['yuyu.page.data', 'yuyu.page.action', 'yuyu.page.closed'],
          granted: ['yuyu.pages', 'yuyu.profiles.use'],
        }
      }
      if (name === 'yuyu.profiles.list') return stateDriver.rows
      throw new Error(`Unexpected call ${name}`)
    },
    log: () => {},
    readScript: async () => source,
  })
  t.after(() => stateManager.clear())
  await stateManager.activate(
    { id: 'image-studio', scriptPath: './sh.kettu/main.js', activation: ['page:studio'] },
    'page:studio',
  )

  const checkStates = [
    { name: 'empty', rows: [], legacy: false },
    {
      name: 'reenter',
      rows: [
        {
          id: 'prof-reenter',
          label: 'Yuyu Settings Relay',
          kind: 'endpoint',
          model: 'gpt-image-2',
          enabled: true,
          isDefault: true,
          revision: 2,
          secretState: 'reenter',
        },
      ],
      legacy: false,
    },
    {
      name: 'locked',
      rows: [
        {
          id: 'prof-locked',
          label: 'Locked Relay',
          kind: 'endpoint',
          model: 'gpt-image-2',
          enabled: true,
          isDefault: true,
          revision: 1,
          secretState: 'locked',
        },
      ],
      legacy: false,
    },
    { name: 'legacy', rows: [], legacy: true },
  ]
  for (const scenario of checkStates) {
    stateDriver.rows = scenario.rows
    stateDriver.legacy = scenario.legacy
    for (const locale of ['en', 'zh-CN']) {
      for (const widthClass of ['wide', 'narrow']) {
        const reply = await stateManager.hook(
          'image-studio',
          'yuyu.page.data',
          {
            page: 'studio',
            instance: `pg_state_${scenario.name}_${locale}_${widthClass}`,
            revision: 1,
            locale,
            widthClass,
            features: ['imageComposer', 'profilePicker', 'optionsPopover', 'ideaCards', 'list', 'detail'],
            params: {},
          },
          'call',
        )
        assert.deepEqual(reply.errors, [], `${scenario.name} ${locale} ${widthClass}`)
        assert.equal(reply.answers.length, 1)
        if (hasPages) {
          const parsedPage = pageDataMod.parsePageData(reply.answers[0])
          assert.ok(parsedPage.data.body.length > 0)
        }
      }
    }
  }
})
