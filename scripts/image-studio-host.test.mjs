// YUYU_CODE_DIR=<client checkout> node --test scripts/image-studio-host.test.mjs
// Verifies plugins/image-studio directly against Yuyu Code's real manifest parser,
// local profile/keychain store (#470), QuickJS sandbox engine (#472), Platform 2 page tree
// validator (#479) and managed jobs (#634). Zero real network or real keys.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import dns from 'node:dns'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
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

const load = (file) => client.load(`src/${file}.ts`)
const [
  pkgMod,
  platformMod,
  profilesMod,
  profilesSharedMod,
  { PAGE_JOB_STATES },
  { PluginCallError },
  { loadEngine },
  { createPluginService },
  { PluginHostClient },
  { createPluginApi },
  { PluginPages },
  { PluginStorage },
  { PluginJobs },
  { executeManagedDownload, executeManagedSend },
  { runParserTask },
] = await Promise.all([
  load('agent-host/plugins/package'),
  load('agent-host/plugins/platform'),
  load('main/plugin-profiles'),
  load('shared/plugin-profiles'),
  load('shared/plugin-pages'),
  load('shared/plugin-host'),
  load('plugin-host/engine'),
  load('plugin-host/start'),
  load('agent-host/plugin-runtime/client'),
  load('agent-host/plugin-runtime/functions'),
  load('agent-host/plugin-runtime/pages'),
  load('agent-host/plugin-runtime/storage'),
  load('agent-host/plugin-runtime/jobs'),
  load('main/plugin-job-network'),
  load('main/plugin-job-parser-worker'),
])
const HOST = { kettu: '0.1.85', app: '0.2.7' }
const ID = 'image-studio'
const engine = await loadEngine(
  readFileSync(path.join(client.root, 'node_modules/@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm')),
)

function readPluginFiles(renameTo) {
  const manifestRaw = readFileSync(path.join(PLUGIN_DIR, 'plugin.json'))
  parseUniqueJSON(manifestRaw)
  const renamed = renameTo && Buffer.from(JSON.stringify({ ...JSON.parse(manifestRaw.toString('utf8')), name: renameTo }, null, 2))
  return readdirSync(PLUGIN_DIR, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => {
      const file = path.join(entry.parentPath, entry.name)
      const relative = path.relative(PLUGIN_DIR, file).split(path.sep).join('/')
      return { path: relative, data: (relative === 'plugin.json' && renamed) || readFileSync(file), mode: 0o644 }
    })
}

const readManifest = () => pkgMod.readPackage(readPluginFiles(), HOST, true).manifest

/** The app's own store of services and keys, with nothing in it. */
function openServices(t, name) {
  const dir = mkdtempSync(path.join(os.tmpdir(), name))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { platform } = readManifest()
  const cipher = makeFakeCipher()
  const sync = makeFakeSync()
  const store = new profilesMod.PluginProfiles({
    dir,
    host: async () => 'host-test-1',
    cipher,
    sync,
    prompt: (event) => {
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
      templates: platform.profiles,
      settings: platform.settings,
    },
  ])
  return { store, cipher, sync, template: platform.profiles[0] }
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
  const official = pkgMod.readPackage(readPluginFiles(), HOST, true)
  const thirdParty = pkgMod.readPackage(readPluginFiles('third-party-studio'), HOST, true)
  assert.equal(official.manifest.name, 'image-studio')
  assert.equal(thirdParty.manifest.name, 'third-party-studio')
  assert.equal(official.contents.warnings.length, 0)
  assert.equal(thirdParty.contents.warnings.length, 0)
  assert.equal(official.manifest.platform.platform, 2)
  assert.deepEqual(official.manifest.platform.requires, ['yuyu.pages@1', 'yuyu.profiles@1', 'yuyu.jobs@1'])

  // Releases before managed jobs are refused, and told which one to update to.
  for (const version of ['0.2.1', '0.2.6']) {
    const issues = platformMod.getPlatformIssues(official.manifest.platform, version, true)
    assert.ok(issues.some((msg) => msg.includes('0.2.7')), `${version}: ${issues.join('; ')}`)
  }
  assert.deepEqual(platformMod.getPlatformIssues(official.manifest.platform, '0.2.7', true), [])

  // A host without a desktop has neither services nor paid jobs.
  const headless = platformMod.getPlatformIssues(official.manifest.platform, '0.2.7', false)
  for (const capability of ['yuyu.profiles@1', 'yuyu.jobs@1']) {
    assert.ok(headless.some((msg) => msg.includes(capability)), headless.join('; '))
  }
})

test('real host PluginProfiles keeps two profiles isolated on URL edit and delete, with zero network calls', async (t) => {
  failOnAnyNetwork(t)
  const { store, cipher, sync, template } = openServices(t, 'image-studio-profiles-')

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
})

/** Both ends of the port between the app and its plugin host, which carries JSON and answers later. */
function portPair() {
  const end = () => {
    const self = { peer: null, listener: null, queued: [], closers: [], open: true }
    self.channel = {
      send(message) {
        if (!self.open) return
        const copy = JSON.parse(JSON.stringify(message))
        queueMicrotask(() => (self.peer.listener ? self.peer.listener(copy) : self.peer.queued.push(copy)))
      },
      onMessage(next) {
        self.listener = next
        for (const message of self.queued.splice(0)) next(message)
      },
      onClose: (next) => self.closers.push(next),
      close() {
        if (!self.open) return
        self.open = false
        queueMicrotask(() => self.peer.closers.forEach((closer) => closer()))
      },
    }
    return self
  }
  const [a, b] = [end(), end()]
  a.peer = b
  b.peer = a
  return [a.channel, b.channel]
}

/** The studio as one window has it open: the app's sandbox, calls and page checks around the script. */
function openStudio(t, { dir, services, jobs, locale = () => 'en' }) {
  const { platform } = readManifest()
  const warnings = []
  const refreshed = []
  let service = null
  let clicks = 0
  let shown = {}
  const host = new PluginHostClient({
    want(run) {
      if (!run) return service?.stop()
      queueMicrotask(() => {
        service = createPluginService({
          engine,
          readScript: async () => readFileSync(path.join(PLUGIN_DIR, 'sh.kettu/main.js'), 'utf8'),
          log: (_scope, level, message) => level !== 'info' && warnings.push(message),
          limits: { callMs: 2_000, answerMs: 10_000 },
        })
        const [appEnd, pluginEnd] = portPair()
        service.connect(pluginEnd)
        host.attach(appEnd)
      })
    },
    functions: createPluginApi({
      info: { appVersion: () => HOST.app, api: () => 1 },
      pages: { invalidate: (id, input) => pages.invalidate(id, input) },
      profiles: { available: () => true, platform: () => platform, request: services },
      jobs: { available: () => true, ...jobs },
      own: {
        setting: () => '',
        secret: () => null,
        storage: new PluginStorage(
          () => dir,
          () => {},
        ),
        setStatus: () => {},
      },
      locale,
      colorMode: () => 'dark',
      sessions: {},
      channels: { answer: () => {} },
    }),
    log: () => {},
    timings: { startMs: 5_000, idleStopMs: 30_000, crashWindowMs: 5_000 },
  })
  host.register({ id: ID, scriptPath: './sh.kettu/main.js', activation: ['page:studio'] }, platform.permissions)
  const pages = new PluginPages({
    client: host,
    pages: () => ({ generation: 'one', pages: platform.pages }),
    locale,
    window: () => true,
    send: (_ports, event) => refreshed.push(event.page),
    closed: () => {},
    log: (_level, message) => warnings.push(message),
  })
  const window = { portId: 'win-1' }
  const studio = {
    refreshed,
    emit: (event, payload) => host.deliverEvent(ID, event, payload),
    /** Reads the page again, or opens it; the app refuses one that breaks its rules. */
    async read(widthClass = 'wide') {
      const { instance, revision, result } = await pages.data(window, {
        pluginId: ID,
        pageId: 'studio',
        widthClass,
        ...(shown.instance ? { instance: shown.instance } : {}),
      })
      assert.deepEqual([result.error, ...warnings], [undefined])
      shown = { instance, revision }
      return result.data
    },
    async press(action, { values = {}, item } = {}) {
      const { result } = await pages.action(window, {
        pluginId: ID,
        ...shown,
        action,
        actionId: `act_click_${String(++clicks).padStart(8, '0')}`,
        values,
        ...(item === undefined ? {} : { item }),
      })
      assert.deepEqual([result.error, ...warnings], [undefined])
      return result.value
    },
    leave() {
      pages.close(window, { pluginId: ID, instance: shown.instance })
      shown = {}
    },
    stop() {
      host.stop()
      service?.stop()
    },
  }
  t.after(() => studio.stop())
  return studio
}

const composerOf = (page) => page.body.find((node) => node.type === 'imageComposer')
const batchesOf = (page) => page.body.filter((node) => node.type === 'batchRow')

/** What the window sends with the composer's button. */
function composerValues(page, { prompt, size, count, quality }) {
  const composer = composerOf(page)
  const picked = [size, count, quality]
  return {
    [composer.id]: prompt,
    [composer.profile.id]: composer.profile.value,
    ...Object.fromEntries(composer.options.groups.map((group, index) => [group.id, picked[index]])),
  }
}

test('draws every state within the rules of the app, in both languages and widths', async (t) => {
  failOnAnyNetwork(t)
  const dir = mkdtempSync(path.join(os.tmpdir(), 'image-studio-states-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  // The app keeps some words out of titles and buttons; a service may still be named with them.
  const service = {
    id: 'prof-a',
    label: 'Yuyu Settings Relay',
    kind: 'endpoint',
    model: 'gpt-image-2',
    enabled: true,
    isDefault: true,
    revision: 1,
    secretState: 'set',
  }
  let services = []
  let jobs = []
  let refusal = null
  let locale = 'en'
  const studio = openStudio(t, {
    dir,
    locale: () => locale,
    services: async (_id, query) => {
      if (query.type !== 'list') return { pending: 'pending-1' }
      if (!services) throw new Error('The services cannot be read')
      return services
    },
    jobs: {
      list: () => {
        if (!jobs) throw new PluginCallError('unavailable', 'The saved jobs cannot be read')
        return { jobs: [...jobs].reverse() }
      },
      submit: () => {
        if (refusal) throw new PluginCallError(refusal, 'Refused')
        const job = { job: `job_state${String(jobs.length).padStart(6, '0')}`, sequence: 1, state: 'awaitingConsent', items: [], errors: [] }
        jobs.push(job)
        return { job: job.job, state: job.state }
      },
    },
  })
  const look = async () => {
    for (locale of ['zh-CN', 'en']) for (const width of ['narrow', 'wide']) await studio.read(width)
    return studio.read()
  }

  const setups = [
    [],
    null,
    [{ ...service, secretState: 'missing' }],
    [{ ...service, secretState: 'reenter' }],
    [{ ...service, secretState: 'locked' }],
    [{ ...service, enabled: false }],
    [
      { ...service, secretState: 'missing' },
      { ...service, id: 'prof-b', enabled: false, isDefault: false },
    ],
    [service],
  ]
  for (services of setups) {
    await look()
    await studio.press('switch-tab', { values: { tab: 'services' } })
    await look()
    await studio.press('switch-tab', { values: { tab: 'studio' } })
    await studio.read()
  }

  const prompt = '山'.repeat(8000)
  const generate = async () => {
    const values = composerValues(await studio.read(), { prompt, size: '1024x1536', count: '4', quality: 'high' })
    return studio.press('generate', { values })
  }
  for (refusal of ['busy', 'restricted', 'unavailable', 'too_large', 'invalid_params', 'permission_denied', 'failed']) {
    assert.deepEqual(await generate(), { refresh: true })
    const page = await look()
    assert.ok(page.body.some((node) => node.type === 'error' && node.action.action === 'dismiss'), refusal)
    assert.equal(composerOf(page).value, prompt)
  }
  refusal = null

  // As many batches as the page shows, one in every state a job can be in.
  for (let made = 0; made < 12; made++) await generate()
  const ready = (index) => ({ index, state: 'ready', ref: `pjo_picture_0${index}`, width: 1024, height: 1536 })
  PAGE_JOB_STATES.forEach((state, index) => {
    Object.assign(jobs[index], { state, items: ['succeeded', 'partial', 'downloading', 'cancelled'].includes(state) ? [0, 1, 2, 3].map(ready) : [] })
    if (state === 'partial') jobs[index].items[3] = { index: 3, state: 'failed', errorCode: 'parse_failed' }
  })
  const page = await look()
  assert.deepEqual(batchesOf(page).map((batch) => batch.state), [...PAGE_JOB_STATES])
  await studio.press('reuse', { item: jobs[PAGE_JOB_STATES.indexOf('succeeded')].job })
  assert.equal(composerOf(await look()).value, prompt)

  jobs = null
  await look()
})

test('runs paid batches in the app: one confirmed request each, and none again after a restart', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'image-studio-jobs-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const picture = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )

  // A provider on this computer, for the address the service is saved with.
  const pem = (name) => path.join(dir, name)
  execFileSync(
    'openssl',
    ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=relay.example.com', '-addext', 'subjectAltName=DNS:relay.example.com', '-keyout', pem('key'), '-out', pem('cert')],
    { stdio: 'ignore' },
  )
  const ca = readFileSync(pem('cert'), 'utf8')
  const received = []
  let answer = () => {}
  const provider = https.createServer({ key: readFileSync(pem('key')), cert: ca }, async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    received.push({ path: request.url, key: request.headers.authorization, body: JSON.parse(Buffer.concat(chunks)) })
    answer(response)
  })
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    provider.closeAllConnections()
    provider.close()
  })
  const reply = (status, body) => (response) => {
    response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  }
  const network = {
    env: () => ({}),
    resolveSystemProxy: async () => null,
    lookup: (_host, options, done) =>
      options.all ? done(null, [{ address: '127.0.0.1', family: 4 }]) : done(null, '127.0.0.1', 4),
    allowTestLoopback: true,
    ca,
  }

  const { store } = openServices(t, 'image-studio-services-')
  const { version } = await store.read(ID)
  await store.save(ID, version, {
    action: 'add',
    template: 'images',
    label: 'Relay',
    address: `https://relay.example.com:${provider.address().port}/v1`,
    model: 'gpt-image-2',
    enabled: true,
    value: 'synthetic-key',
  })

  /** The app from its start to its end; what it keeps on disk stays for the next one. */
  const startApp = async () => {
    const asks = []
    const sending = new Map()
    let ahead = 0
    let studio = null
    const jobs = new PluginJobs({
      dir: path.join(dir, 'jobs'),
      hostLabel: () => 'This computer',
      isDesktopApp: () => true,
      owner: () => ({
        pluginId: ID,
        title: 'Image Studio',
        source: { kind: 'local', path: PLUGIN_DIR },
        epoch: 'epoch-1',
        revision: 'rev-1',
        platform: readManifest().platform,
        permissions: readManifest().platform.permissions,
      }),
      windows: () => ['win-1'],
      isLocalWindow: () => true,
      send: (_ports, event) => event.type === 'plugins.jobConsentAsked' && asks.push(event.ask),
      emitPluginEvent: (_id, event, payload) => void studio?.emit(event, payload).catch(() => {}),
      pinMedia: () => {},
      takeMedia: () => [],
      unpinMedia: () => {},
      prepareProfile: ({ pluginId, profileId, revision, operation }) =>
        store.inspectForJob(pluginId, profileId, revision, operation),
      // What the app's main process does with a job, less Electron's own processes around it.
      executeJob: async (input) => {
        const call = new AbortController()
        sending.set(input.callId, call)
        mkdirSync(input.outputDir, { recursive: true })
        const responseFile = path.join(input.outputDir, 'response')
        let sent
        const redeem = await store.approve(input.pluginId, input.profileId, input.revision, input.operation, input.target)
        await redeem(async (target, auth, secret) => {
          sent = await executeManagedSend(
            { target, auth, secret, bodySpec: input.bodySpec, inputs: [], responseFile, timeoutMs: 10_000, signal: call.signal },
            network,
          )
        })
        if (!sent.ok) return { ok: false, sent: sent.sent, failureCode: sent.failureCode }
        const parsed = await runParserTask({
          responseFile,
          contentEncoding: sent.contentEncoding,
          resultSpec: input.resultSpec,
          outputDir: input.outputDir,
        })
        if (!parsed.ok) return { ok: false, sent: true, failureCode: parsed.errorCode }
        const image = { mime: 'image/png', width: 1024, height: 1536, thumbnail: picture }
        return {
          ok: true,
          sent: true,
          outputs: parsed.items.map(({ index, kind, url, filePath }) =>
            kind === 'url' ? { index, kind, url } : { index, kind: 'image', image: { ...image, data: readFileSync(filePath) } },
          ),
        }
      },
      pollJob: async () => ({ ok: false, sent: false, failureCode: 'unavailable' }),
      downloadItem: async ({ url, downloadDomains, outputDir, timeoutMs }) => {
        const outputFile = path.join(outputDir, 'download')
        const signal = new AbortController().signal
        const got = await executeManagedDownload({ url, downloadDomains, outputFile, timeoutMs, signal }, network)
        return got.ok ? { ok: false, errorCode: 'parse_failed' } : { ok: false, errorCode: got.failureCode }
      },
      abortCall: (id) => sending.get(id)?.abort(),
      now: () => Date.now() + ahead,
    })
    await jobs.recover()
    studio = openStudio(t, {
      dir,
      services: (id, query) => store.request(id, query),
      jobs: {
        submit: (context, input) => jobs.submit(context, input),
        list: (id, input) => jobs.list(id, input),
      },
    })
    const stop = async () => {
      studio.stop()
      await jobs.flush()
      jobs.stop()
    }
    t.after(stop)
    return {
      ...studio,
      stop,
      asks,
      jobs,
      async generate(prompt) {
        const page = await studio.read()
        const values = composerValues(page, { prompt, size: '1024x1536', count: '2', quality: 'high' })
        assert.deepEqual(await studio.press('generate', { values }), { refresh: true })
        return asks.at(-1)
      },
      async decide(ask, allow) {
        // The confirmation takes no answer in its first moment, against a click meant for the page.
        ahead += 1000
        await jobs.answerConsent({ job: ask.job, token: ask.token, allow }, 'win-1')
      },
      /** The job's row in the page once the job is in that state. */
      async row(ask, state) {
        const end = Date.now() + 10_000
        while (jobs.jobCard(ID, ask.job, 'win-1').state !== state) {
          assert.ok(Date.now() < end, `${ask.job} is ${jobs.jobCard(ID, ask.job, 'win-1').state}, not ${state}`)
          await new Promise((resolve) => setTimeout(resolve, 10))
        }
        return batchesOf(await studio.read()).find((batch) => batch.job === ask.job)
      },
    }
  }

  let app = await startApp()
  const first = await app.generate('A lighthouse at dusk')
  assert.equal(first.prompt, 'A lighthouse at dusk')
  assert.equal(first.model, 'gpt-image-2')
  assert.equal(first.maxOutputs, 2)
  assert.deepEqual(first.parameters, [
    { label: 'size', value: '1024x1536' },
    { label: 'quality', value: 'high' },
  ])
  await app.decide(first, false)
  assert.deepEqual((await app.row(first, 'declined')).cells, [])
  assert.equal(composerOf(await app.read()).value, 'A lighthouse at dusk')
  assert.equal(received.length, 0, 'nothing is sent without a yes')

  answer = reply(200, { data: [{ b64_json: picture.toString('base64') }, { b64_json: picture.toString('base64') }] })
  const done = await app.generate('A lighthouse at dusk')
  assert.equal(received.length, 0)
  await app.decide(done, true)
  const row = await app.row(done, 'succeeded')
  assert.deepEqual(received, [
    {
      path: '/v1/images/generations',
      key: 'Bearer synthetic-key',
      body: { model: 'gpt-image-2', prompt: 'A lighthouse at dusk', n: 2, size: '1024x1536', quality: 'high' },
    },
  ])
  assert.deepEqual(row.cells.map((cell) => [cell.state, /^pjo_/.test(cell.ref)]), Array(2).fill(['ready', true]))
  assert.ok(app.refreshed.length > 0, 'the page is read again as the job moves on')

  // Each failure ends its batch, and only a press and another yes would send it again.
  answer = reply(500, { error: { message: 'overloaded' } })
  const failed = await app.generate('A red kite')
  await app.decide(failed, true)
  await app.row(failed, 'failed')
  await app.press('again', { item: failed.job })
  assert.equal(app.asks.at(-1).prompt, 'A red kite')
  await app.decide(app.asks.at(-1), false)
  await app.row(app.asks.at(-1), 'declined')
  assert.equal(received.length, 2)

  answer = reply(200, { data: [{ url: 'https://files.example.com/a.png' }, { url: 'https://files.example.com/b.png' }] })
  const links = await app.generate('A comet')
  await app.decide(links, true)
  await app.row(links, 'failed')
  assert.equal(app.jobs.jobCard(ID, links.job, 'win-1').failureCode, 'download_domain_blocked')

  answer = () => {}
  const stopped = await app.generate('A harbour in fog')
  await app.decide(stopped, true)
  await app.row(stopped, 'submitting')
  while (received.length < 4) await new Promise((resolve) => setTimeout(resolve, 10))
  await app.jobs.hostCancel(ID, stopped.job, 'win-1')
  await app.row(stopped, 'cancelled')
  assert.equal(composerOf(await app.read()).value, '', 'what the service already had is not offered as unsent')

  // The app closes while the service is still drawing.
  const lost = await app.generate('A quiet library')
  await app.decide(lost, true)
  await app.row(lost, 'submitting')
  while (received.length < 5) await new Promise((resolve) => setTimeout(resolve, 10))
  await app.stop()
  app = await startApp()
  const page = await app.read()
  assert.deepEqual(
    batchesOf(page).map((batch) => [batch.prompt, batch.state]),
    [
      ['A lighthouse at dusk', 'declined'],
      ['A lighthouse at dusk', 'succeeded'],
      ['A red kite', 'failed'],
      ['A red kite', 'declined'],
      ['A comet', 'failed'],
      ['A harbour in fog', 'cancelled'],
      ['A quiet library', 'unknown'],
    ],
  )
  assert.deepEqual(app.asks, [])
  await new Promise((resolve) => setTimeout(resolve, 200))
  assert.equal(received.length, 5, 'a restart sends nothing')
})
