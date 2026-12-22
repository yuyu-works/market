import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadPlugin } from '../test-support/harness.mjs'

const FORBIDDEN_KEYS = new Set([
  'style',
  'classname',
  'class',
  'css',
  'html',
  'innerhtml',
  'markup',
  'svg',
  'href',
  'src',
  'url',
  'link',
  'font',
  'fontfamily',
  'color',
  'background',
  'position',
  'zindex',
  'password',
  'secure',
  'masked',
  'secret',
  'sensitive',
  'autocomplete',
  'inputtype',
])

const INSTANCE = 'pg_studio_instance_0001'

const PAGE_REQ = (over = {}) => ({
  page: 'studio',
  instance: INSTANCE,
  revision: 1,
  locale: 'en',
  widthClass: 'wide',
  features: ['imageComposer', 'profilePicker', 'optionsPopover', 'ideaCards', 'batchRow', 'list', 'detail'],
  params: {},
  ...over,
})

const SERVICE = {
  id: 'prof-a',
  template: 'images',
  label: 'Relay A',
  model: 'gpt-image-2',
  enabled: true,
  isDefault: true,
  revision: 3,
  secretState: 'set',
}

function walkNodes(value, visit) {
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) walkNodes(item, visit)
    return
  }
  visit(value)
  for (const child of Object.values(value)) walkNodes(child, visit)
}

const JARGON_PATTERNS = [
  /宿主/,
  /\bPlatform 2\b/i,
  /\bStep 2\b/i,
  /第\s*2\s*步/,
  /yuyu\.[a-z]+@\d+/i,
  /\b0\.[23]\.\d+\b/,
  /awaitingConsent|invalid_params|too_large/,
]

function assertPlainUserCopy(page) {
  const serialized = JSON.stringify({ ...page, body: (page.body ?? []).map(({ state, ...node }) => node) })
  for (const pattern of JARGON_PATTERNS) {
    assert.ok(!pattern.test(serialized), `user-facing page output should not match ${pattern}: ${serialized}`)
  }
}

function assertSemanticTreeOnly(page) {
  assert.ok(page && typeof page === 'object' && Array.isArray(page.body), 'page has body array')
  walkNodes(page, (node) => {
    for (const key of Object.keys(node)) {
      assert.ok(!FORBIDDEN_KEYS.has(key.toLowerCase()), `forbidden visual/secret key "${key}"`)
    }
  })
  assertPlainUserCopy(page)
}

function findNode(page, predicate) {
  let found = null
  walkNodes(page, (node) => {
    if (!found && typeof node.type === 'string' && predicate(node)) found = node
  })
  return found
}

function findAllNodes(page, predicate) {
  const out = []
  walkNodes(page, (node) => {
    if (typeof node.type === 'string' && predicate(node)) out.push(node)
  })
  return out
}

const ofType = (type) => (node) => node.type === type
const composerOf = (page) => findNode(page, ofType('imageComposer'))
const batchesOf = (page) => findAllNodes(page, ofType('batchRow'))
const errorOf = (page) => findNode(page, ofType('error'))

async function open(plugin, over = {}) {
  const page = await plugin.hook('yuyu.page.data', PAGE_REQ(over))
  assertSemanticTreeOnly(page)
  return page
}

async function act(plugin, action, values = {}, item, over = {}) {
  const reply = await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: INSTANCE,
    revision: 1,
    action,
    values,
    locale: 'en',
    ...(item === undefined ? {} : { item }),
    ...over,
  })
  assertPlainUserCopy(reply)
  return reply
}

/** What the host sends with the composer's button: its fields by id, with what the user changed. */
function composerValues(page, changes = {}) {
  const composer = composerOf(page)
  const values = { [composer.id]: composer.value ?? '', [composer.profile.id]: composer.profile.value ?? '' }
  for (const group of composer.options.groups) values[group.id] = group.value
  for (const [field, value] of Object.entries(changes)) {
    const id = Object.keys(values).find((key) => key === field || key.startsWith(`${field}_`))
    assert.ok(id, `the composer has a "${field}" field`)
    values[id] = value
  }
  return values
}

const choices = (page) => composerOf(page).options.groups.map((group) => group.value)

async function generate(plugin, changes) {
  const reply = await act(plugin, 'generate', composerValues(await open(plugin), changes))
  return { reply, job: plugin.jobs.at(-1)?.job, page: await open(plugin) }
}

const picture = (index, over = {}) => ({
  index,
  state: 'ready',
  ref: `pjo_picture_${index}`,
  width: 1024,
  height: 1024,
  mime: 'image/png',
  bytes: 1000,
  ...over,
})
const requests = (plugin) => plugin.jobRequests.map(({ at, ...sent }) => sent)

test('manifest declares the page, a locally injected service key and paid jobs, and nothing it does not use', () => {
  const plugin = loadPlugin('image-studio')
  const yuyu = plugin.manifest.extensions['com.anzhiyu.yuyucode']
  assert.equal(plugin.manifest.$schema, 'https://agent-plugins.org/schemas/1.1.0/plugin.schema.json')
  assert.deepEqual(plugin.entry.permissions, [])
  assert.equal(yuyu.platform, 2)
  // The first app release with managed jobs.
  assert.equal(yuyu.app, '>=0.2.7')
  assert.deepEqual(yuyu.requires, ['yuyu.pages@1', 'yuyu.profiles@1', 'yuyu.jobs@1'])
  assert.deepEqual(yuyu.permissions, ['yuyu.pages', 'yuyu.profiles.use', 'yuyu.jobs.submit'])
  assert.equal(yuyu.pages.length, 1)
  assert.equal(yuyu.pages[0].id, 'studio')
  assert.equal(yuyu.pages[0].icon, 'image')
  assert.equal(yuyu.sidebar.length, 1)
  assert.equal(yuyu.sidebar[0].page, 'studio')
  assert.equal(yuyu.sidebar[0].icon, 'image')
  assert.equal(yuyu.profiles.length, 1)
  assert.equal(yuyu.profiles[0].id, 'images')
  assert.equal(yuyu.profiles[0].kind, 'endpoint')
  assert.equal(yuyu.profiles[0].auth, 'bearer')
  assert.equal(yuyu.profiles[0].secret.access, 'inject')
  assert.equal(yuyu.profiles[0].secret.sync, false)
  assert.deepEqual(
    yuyu.profiles[0].operations.map((op) => op.id),
    ['create', 'edit'],
  )
  assert.equal(plugin.requests.length, 0)
})

test('asks for an app update on an older host, whatever it lacks, without calling it', async () => {
  const hosts = [
    { legacy: true },
    { capabilities: ['yuyu.manifest@1', 'yuyu.pages@1'] },
    // The app had pages and services before it had paid jobs.
    { capabilities: ['yuyu.manifest@1', 'yuyu.pages@1', 'yuyu.profiles@1'] },
  ]
  for (const host of hosts) {
    const plugin = loadPlugin('image-studio', { profiles: [SERVICE], ...host })
    const page = await open(plugin)
    assert.match(findNode(page, ofType('empty')).description, /update/i)
    assert.equal(errorOf(page), null, 'nothing went wrong, so nothing says so')
    assert.equal(composerOf(page), null)
    const zh = await open(plugin, { locale: 'zh-CN' })
    assert.match(findNode(zh, ofType('empty')).description, /更新/)
    for (const action of ['add-profile', 'generate', 'again']) {
      const reply = await act(plugin, action, { prompt: 'A lighthouse' }, action === 'again' ? 'job_test00000001' : undefined)
      assert.equal(reply.refresh, false)
      assert.match(reply.notice, /update/i)
    }
    assert.equal(plugin.profileManageRequests.length, 0)
    assert.equal(plugin.jobRequests.length, 0)
    assert.equal(plugin.requests.length, 0)
  }
})

test('sends exactly what the composer holds as one job, and draws the batch waiting for confirmation', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
  const { reply, job, page } = await generate(plugin, {
    prompt: 'A lighthouse at dusk',
    size: '1024x1536',
    count: '4',
    quality: 'high',
  })
  assert.deepEqual(reply, { refresh: true })
  assert.deepEqual(requests(plugin), [
    {
      profile: 'prof-a',
      revision: 3,
      operation: 'create',
      request: { prompt: 'A lighthouse at dusk', count: 4, size: '1024x1536', quality: 'high' },
    },
  ])
  const [batch] = batchesOf(page)
  assert.equal(batch.job, job)
  assert.equal(batch.prompt, 'A lighthouse at dusk')
  assert.equal(batch.state, 'awaitingConsent')
  assert.deepEqual(batch.cells, Array(4).fill({ width: 1024, height: 1536, state: 'waiting' }))
  assert.equal(batch.actions, undefined, 'nothing to press while the confirmation is open')
  assert.ok(!composerOf(page).value, 'the field is free for the next prompt')
  assert.deepEqual(choices(page), ['1024x1536', '4', 'high'], 'the choices stay for the next batch')
  assert.equal(plugin.requests.length, 0, 'the plugin itself reaches no network')
})

test('puts the prompt back when nothing was sent, and never submits again by itself', async () => {
  const endings = [
    { state: 'declined', outcome: 'declined', failureCode: 'declined' },
    { state: 'expired', outcome: 'expired', failureCode: 'expired' },
    { state: 'cancelled', outcome: 'cancelled', failureCode: 'cancelled' },
  ]
  for (const ending of endings) {
    const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
    const { job } = await generate(plugin, { prompt: 'A red kite', count: '2' })
    await plugin.moveJob(job, ending)
    const page = await open(plugin)
    assert.equal(composerOf(page).value, 'A red kite', ending.state)
    assert.deepEqual(batchesOf(page)[0].cells, [], ending.state)
    assert.equal(plugin.jobRequests.length, 1)
  }

  // One the service already had is not offered again as if it were new.
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
  const { job } = await generate(plugin, { prompt: 'A red kite' })
  await plugin.moveJob(job, { state: 'running', sent: true })
  await open(plugin)
  await plugin.moveJob(job, { state: 'cancelled', outcome: 'cancelled', failureCode: 'cancelled' })
  assert.ok(!composerOf(await open(plugin)).value)
})

test('draws every state a job goes through', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
  const { job } = await generate(plugin, { prompt: 'Four paper boats', count: '4' })
  const at = async (patch) => {
    await plugin.moveJob(job, { items: [], errors: [], ...patch })
    const [batch] = batchesOf(await open(plugin))
    return batch
  }
  const states = (batch) => batch.cells.map((cell) => cell.state)
  const offered = (batch) => (batch.actions ?? []).map((button) => [button.action, button.cost])
  const twice = [
    ['reuse', undefined],
    ['again', 'maybe'],
  ]

  const queued = await at({ state: 'queued' })
  assert.deepEqual(states(queued), Array(4).fill('queued'))
  assert.ok(queued.reason)

  const running = await at({ state: 'running', sent: true })
  assert.deepEqual(states(running), Array(4).fill('running'))
  assert.ok(running.reason && running.reason !== queued.reason)
  assert.deepEqual(offered(running), [])

  const done = await at({ state: 'succeeded', items: [0, 1, 2, 3].map((index) => picture(index)) })
  assert.deepEqual(done.cells[2], { ref: 'pjo_picture_2', width: 1024, height: 1024, state: 'ready' })
  assert.equal(done.reason, undefined)
  assert.deepEqual(offered(done), twice)

  const fewer = await at({ state: 'succeeded', items: [picture(0), picture(1)] })
  assert.deepEqual(states(fewer), ['ready', 'ready'])
  assert.match(fewer.reason, /4.*2/)

  const partial = await at({
    state: 'partial',
    failureCode: 'parse_failed',
    items: [picture(0), { index: 1, state: 'failed', errorCode: 'parse_failed' }, picture(2), picture(3)],
    errors: [{ index: 1, code: 'parse_failed' }],
  })
  assert.deepEqual(states(partial), ['ready', 'failed', 'ready', 'ready'])

  const stopped = await at({
    state: 'cancelled',
    failureCode: 'cancelled',
    items: [picture(0), { index: 1, state: 'downloading' }],
  })
  assert.deepEqual(states(stopped), ['ready', 'stopped', 'stopped', 'stopped'])
  assert.deepEqual(offered(stopped), twice)

  for (const patch of [
    { state: 'failed', failureCode: 'service_error' },
    { state: 'unknown', failureCode: undefined },
  ]) {
    const batch = await at(patch)
    assert.deepEqual(batch.cells, [], patch.state)
    assert.deepEqual(offered(batch), twice, patch.state)
  }

  // The app drops finished pictures after a while; the job itself stays done.
  const dropped = await at({
    state: 'succeeded',
    items: [0, 1, 2, 3].map((index) => ({ index, state: 'missing', width: 1024, height: 1024 })),
  })
  assert.deepEqual(dropped.cells, [])
  assert.equal(plugin.jobRequests.length, 1)
})

test('lists the newest batch last, right above the composer', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
  const first = await open(plugin)
  assert.ok(findNode(first, ofType('ideaCards')), 'samples show before the first batch')
  for (const prompt of ['First', 'Second', 'Third']) {
    const { job } = await generate(plugin, { prompt })
    await plugin.moveJob(job, { state: 'succeeded', items: [picture(0)] })
  }
  const page = await open(plugin)
  assert.deepEqual(
    page.body.filter((node) => ['batchRow', 'imageComposer', 'ideaCards'].includes(node.type)).map((node) => node.prompt),
    ['First', 'Second', 'Third', undefined],
  )
  assert.equal(page.body.at(-1).type, 'imageComposer')
})

test('keeps batches, their prompts and the last choices over a restart, and sends nothing again', async () => {
  const before = loadPlugin('image-studio', { profiles: [SERVICE] })
  const { job } = await generate(before, { prompt: 'A harbour in fog', count: '2', quality: 'low' })
  await before.moveJob(job, { state: 'unknown', sent: true })

  const after = loadPlugin('image-studio', { profiles: [SERVICE], storage: before.storage, jobs: before.jobs })
  const page = await open(after)
  const [batch] = batchesOf(page)
  assert.equal(batch.prompt, 'A harbour in fog')
  assert.equal(batch.state, 'unknown')
  assert.deepEqual(choices(page), ['1024x1024', '2', 'low'])
  assert.equal(after.jobRequests.length, 0)

  await act(after, 'again', {}, job)
  assert.deepEqual(requests(after), requests(before), 'only a press asks for another confirmation')
})

test('explains each refusal in its own words and keeps the prompt', async () => {
  const seen = new Set()
  for (const code of ['restricted', 'unavailable', 'too_large', 'invalid_params', 'permission_denied', 'failed']) {
    const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
    plugin.refuseJob(code)
    const { reply, page } = await generate(plugin, { prompt: 'Keep me', count: '2' })
    assert.equal(reply.notice, undefined, 'a notice would read as a success')
    const error = errorOf(page)
    assert.ok(error?.description, code)
    seen.add(error.description)
    assert.equal(composerOf(page).value, 'Keep me')
    assert.deepEqual(choices(page), ['1024x1024', '2', 'medium'])
    assert.equal(batchesOf(page).length, 0)

    const zh = errorOf(await open(plugin, { locale: 'zh-CN' }))
    assert.match(zh.description, /[一-鿿]/)

    await act(plugin, 'dismiss')
    assert.equal(errorOf(await open(plugin)), null)
  }
  assert.equal(seen.size, 6)
})

test('tells the reasons the app is busy apart', async () => {
  const reason = async (plugin) => errorOf((await generate(plugin, { prompt: 'One more' })).page).description

  const asking = loadPlugin('image-studio', { profiles: [SERVICE] })
  await generate(asking, { prompt: 'Waiting for a yes' })
  const open = await reason(asking)

  const job = (state, index) => ({ job: `job_early${String(index).padStart(7, '0')}`, sequence: 1, state, items: [], errors: [] })
  const full = loadPlugin('image-studio', {
    profiles: [SERVICE],
    jobs: Array.from({ length: 8 }, (_, index) => job('queued', index)),
  })
  const queue = await reason(full)

  const often = loadPlugin('image-studio', { profiles: [SERVICE] })
  for (let i = 0; i < 10; i++) {
    const { job: id } = await generate(often, { prompt: `No. ${i}` })
    await often.moveJob(id, { state: 'declined', outcome: 'declined', failureCode: 'declined' })
  }
  const rate = await reason(often)

  assert.equal(new Set([open, queue, rate]).size, 3)
})

test('takes the service as it is now, and says so when it changed under the page', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
  const values = composerValues(await open(plugin), { prompt: 'A quiet library' })
  plugin.setProfiles([{ ...SERVICE, secretState: 'reenter', revision: 4 }])
  assert.deepEqual(await act(plugin, 'generate', values), { refresh: true })
  assert.equal(plugin.jobRequests.length, 0)
  const page = await open(plugin)
  assert.ok(errorOf(page)?.description)
  assert.equal(composerOf(page).value, 'A quiet library')

  plugin.setProfiles([{ ...SERVICE, revision: 5 }])
  await generate(plugin, { prompt: 'A quiet library' })
  assert.equal(plugin.jobRequests[0].revision, 5)
  assert.equal(errorOf(await open(plugin)), null, 'a sent batch clears the last refusal')
})

test('reuses a batch in fields of their own, and makes another only through a new confirmation', async () => {
  const other = { ...SERVICE, id: 'prof-b', label: 'Relay B', isDefault: false, revision: 1 }
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE, other] })
  const { job } = await generate(plugin, {
    prompt: 'Paper boats',
    size: '1536x1024',
    count: '2',
    quality: 'low',
    profile: 'prof-b',
  })
  await plugin.moveJob(job, { state: 'succeeded', items: [picture(0), picture(1)] })

  // Someone picked other settings since, for a batch they have not sent.
  const { job: second } = await generate(plugin, { prompt: 'A kite', count: '1', size: '1024x1024', profile: 'prof-a' })
  await plugin.moveJob(second, { state: 'succeeded', items: [picture(0)] })
  const before = await open(plugin)

  assert.deepEqual(await act(plugin, 'reuse', {}, job), { refresh: true })
  const page = await open(plugin)
  // The app keeps what was typed by field id, so what is put back needs new ids to show.
  assert.notEqual(composerOf(page).id, composerOf(before).id)
  assert.equal(composerOf(page).value, 'Paper boats')
  assert.deepEqual(choices(page), ['1536x1024', '2', 'low'])
  assert.equal(composerOf(page).profile.value, 'prof-b')
  assert.equal(plugin.jobRequests.length, 2, 'reusing sends nothing')

  await act(plugin, 'again', {}, job)
  assert.deepEqual(requests(plugin)[2], requests(plugin)[0])
  assert.equal(plugin.jobs.at(-1).state, 'awaitingConsent')
  assert.equal(composerOf(await open(plugin)).value, 'Paper boats', 'what is in the field stays')

  // The service it used may be gone by now.
  await plugin.moveJob(plugin.jobs.at(-1).job, { state: 'declined', outcome: 'declined', failureCode: 'declined' })
  plugin.setProfiles([SERVICE])
  await act(plugin, 'again', {}, job)
  assert.equal(plugin.jobRequests.at(-1).profile, 'prof-a')
})

test('reloads the page as a job moves on, but never while its own action runs', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
  await act(plugin, 'generate', composerValues(await open(plugin), { prompt: 'A comet' }))
  // The app drops the answer of an action whose page was read again meanwhile.
  assert.deepEqual(plugin.pageInvalidations, [])
  await plugin.advance(1000)
  assert.deepEqual(plugin.pageInvalidations, ['studio'], 'other windows still hear of it')
  await plugin.moveJob(plugin.jobs[0].job, { state: 'queued' })
  assert.deepEqual(plugin.pageInvalidations, ['studio', 'studio'])
})

test('a full, unreadable or damaged storage costs a prompt at most, never a batch or what was kept', async () => {
  const long = '山'.repeat(8000)
  const full = loadPlugin('image-studio', { profiles: [SERVICE] })
  for (let i = 0; i < 14; i++) {
    const { job, reply } = await generate(full, { prompt: `${i}${long}`.slice(0, 8000) })
    assert.deepEqual(reply, { refresh: true })
    await full.moveJob(job, { state: 'failed', failureCode: 'service_error' })
    await full.advance(60_000)
  }
  assert.equal(full.jobRequests.length, 14)
  const page = await open(full)
  assert.equal(errorOf(page), null)
  assert.match(batchesOf(page).at(-1).prompt, /^13山/)

  const kept = loadPlugin('image-studio', { profiles: [SERVICE] })
  const { job } = await generate(kept, { prompt: 'Kept before' })
  await kept.moveJob(job, { state: 'failed', failureCode: 'service_error' })
  const unreadable = loadPlugin('image-studio', { profiles: [SERVICE], storage: kept.storage, jobs: kept.jobs })
  unreadable.setStorageUnreadable(true)
  await generate(unreadable, { prompt: 'Sent meanwhile' })
  assert.deepEqual(
    batchesOf(await open(unreadable)).map((batch) => batch.prompt === 'Sent meanwhile'),
    [false, true],
  )
  unreadable.setStorageUnreadable(false)
  assert.deepEqual(
    batchesOf(await open(unreadable)).map((batch) => batch.prompt),
    ['Kept before', 'Sent meanwhile'],
  )

  const damaged = loadPlugin('image-studio', {
    profiles: [SERVICE],
    storage: new Map([...kept.storage].map(([key]) => [key, { not: 'what was written' }])),
    jobs: kept.jobs,
  })
  const [row] = batchesOf(await open(damaged))
  assert.ok(row.prompt, 'a batch without its prompt still shows')
  assert.equal(row.actions, undefined, 'and offers nothing it cannot repeat')
})

test('does not take unreadable jobs for a first visit', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE], jobsUnreadable: true })
  const page = await open(plugin)
  assert.equal(errorOf(page).action.action, 'retry')
  assert.equal(findNode(page, ofType('ideaCards')), null)
  assert.ok(composerOf(page), 'a new batch can still be made')
})

test('does not take unreadable services for none', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE], profilesUnavailable: true })
  const page = await open(plugin)
  assert.equal(errorOf(page).action.action, 'retry')
  assert.equal(findNode(page, (node) => node.action?.action === 'add-profile'), null)
  assert.equal(composerOf(page).submit.hint, errorOf(page).title)

  plugin.setProfilesUnavailable(false)
  assert.notEqual(composerOf(await open(plugin)).submit.disabled, true)
})

test('cleans a pasted prompt of what the app refuses to draw or send', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [SERVICE] })
  const { page } = await generate(plugin, { prompt: '  Two cats\r\non a\u0007 roof\u202e, e\u0301\u0301\u0301\u0301 ' })
  assert.equal(plugin.jobRequests[0].request.prompt, 'Two cats\non a roof, e\u0301\u0301')
  assert.equal(batchesOf(page)[0].prompt, 'Two cats on a roof, e\u0301\u0301')

  const blank = loadPlugin('image-studio', { profiles: [SERVICE] })
  const empty = await generate(blank, { prompt: ' \u0007\u202e ' })
  assert.equal(blank.jobRequests.length, 0)
  assert.ok(errorOf(empty.page)?.description)
})

test('first open with no services lets the prompt be written and opens the protected add window', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [] })
  const page = await open(plugin)

  const empty = findNode(page, ofType('empty'))
  assert.equal(empty.action?.action, 'add-profile')
  const composer = composerOf(page)
  assert.equal(composer.id, 'prompt')
  assert.equal(composer.profile?.manage, true)
  assert.deepEqual(composer.profile?.items, [])
  assert.equal(composer.submit.disabled, true)
  assert.ok(composer.submit.hint)
  assert.equal(findNode(page, ofType('ideaCards')).target, composer.id)

  const reply = await act(plugin, 'add-profile')
  assert.deepEqual(plugin.profileManageRequests, [{ template: 'images', action: 'add' }])
  assert.equal(reply.refresh, true)
  assert.equal(plugin.requests.length, 0)

  await act(plugin, 'switch-tab', { tab: 'services' })
  const services = await open(plugin, { revision: 2 })
  const add = findAllNodes(services, ofType('button')).filter((button) => button.action === 'add-profile')
  assert.equal(add.length + (services.actions ?? []).length, 1, 'one way to add the first service is enough')
})

test('a service that needs a key opens its own window straight from the studio', async () => {
  for (const secretState of ['missing', 'reenter']) {
    const plugin = loadPlugin('image-studio', { profiles: [{ ...SERVICE, secretState }] })
    const page = await open(plugin)
    assert.equal(composerOf(page).submit.disabled, true)
    const card = findNode(page, ofType('empty'))
    assert.equal(card.action.action, 'edit-profile')
    await act(plugin, card.action.action)
    assert.deepEqual(plugin.profileManageRequests, [{ template: 'images', action: 'edit', id: 'prof-a' }])
  }
  const locked = loadPlugin('image-studio', { profiles: [{ ...SERVICE, secretState: 'locked' }] })
  assert.equal(errorOf(await open(locked)).action.action, 'retry')
})

test('two profiles stay isolated across address change (reenter) and deletion, without leaking secrets or URLs', async () => {
  const secretA = 'synthetic-token-alpha-999'
  const secretB = 'synthetic-token-beta-888'
  const addressA = 'https://relay-a.example.com/v1'
  const addressB = 'https://relay-b.example.com/v1'
  const relayA = { ...SERVICE, revision: 1, address: addressA, secret: secretA }
  const relayB = {
    ...SERVICE,
    id: 'prof-b',
    label: 'Relay B',
    model: 'gpt-image-1.5',
    isDefault: false,
    revision: 1,
    address: addressB,
    secret: secretB,
  }

  const plugin = loadPlugin('image-studio', { profiles: [relayA, relayB] })
  const studio = await open(plugin)
  const serialized = JSON.stringify(studio)
  for (const sensitive of [secretA, secretB, addressA, addressB]) {
    assert.ok(!serialized.includes(sensitive), `page output must never contain ${sensitive}`)
  }

  const composer = composerOf(studio)
  assert.equal(composer.profile.value, 'prof-a')
  assert.equal(composer.profile.manage, true)
  assert.deepEqual(
    composer.profile.items.map((item) => item.available),
    [true, true],
  )
  // Omit static summary so ProfileMenu updates immediately when the user picks another service.
  assert.equal(composer.summary, undefined)
  assert.ok(!composer.submit.disabled)
  assert.equal(composer.submit.cost, 'maybe')

  // Switch to Services tab and pick Relay B temporarily (must NOT call setDefault).
  assert.equal((await act(plugin, 'switch-tab', { tab: 'services' })).refresh, true)
  const services = await open(plugin, { revision: 2 })
  assert.deepEqual(
    findNode(services, ofType('list')).items.map((item) => item.id),
    ['prof-a', 'prof-b'],
  )
  await act(plugin, 'select-profile', {}, 'prof-b')
  assert.equal(plugin.profileManageRequests.length, 0, 'selecting a profile does not change default')

  // Host updates Relay A address -> only Relay A requires re-entering API key; Relay B stays set.
  plugin.setProfiles([{ ...relayA, revision: 2, secretState: 'reenter' }, relayB])
  const servicesAfterMove = await open(plugin, { revision: 3 })
  assert.deepEqual(
    findNode(servicesAfterMove, ofType('list')).items.map((item) => item.badge.tone),
    ['warning', 'success'],
  )

  // Switch back to Studio tab: Relay A is unusable with reason, Relay B remains available and selected.
  await act(plugin, 'switch-tab', { tab: 'studio' })
  const movedComposer = composerOf(await open(plugin, { revision: 4 }))
  const itemA = movedComposer.profile.items.find((item) => item.id === 'prof-a')
  assert.equal(itemA.available, false)
  assert.ok(itemA.reason && itemA.reason.length > 0)
  assert.equal(movedComposer.profile.items.find((item) => item.id === 'prof-b').available, true)
  assert.equal(movedComposer.profile.value, 'prof-b')

  // Host deletes Relay A -> Relay B stays ready with no impact.
  plugin.setProfiles([relayB])
  const afterDelete = composerOf(await open(plugin, { revision: 5 }))
  assert.deepEqual(
    afterDelete.profile.items.map((item) => ({ id: item.id, available: item.available })),
    [{ id: 'prof-b', available: true }],
  )
  assert.equal(afterDelete.profile.value, 'prof-b')
  assert.equal(plugin.requests.length, 0)
})

test('profile manage actions delegate edit, copy, setDefault, disable, and delete to host protected dialog', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [{ ...SERVICE, id: 'prof-1', isDefault: false }] })
  await act(plugin, 'switch-tab', { tab: 'services' })
  await open(plugin, { revision: 2 })
  for (const [action, expected] of [
    ['edit-profile', 'edit'],
    ['copy-profile', 'copy'],
    ['default-profile', 'setDefault'],
    ['disable-profile', 'disable'],
    ['delete-profile', 'delete'],
  ]) {
    assert.equal((await act(plugin, action)).refresh, true)
    assert.deepEqual(plugin.profileManageRequests.at(-1), { template: 'images', action: expected, id: 'prof-1' })
  }
  assert.equal(plugin.requests.length, 0)
})

test('handles locked keychain, busy editor, narrow/wide & theme switches, and page close cleanly', async () => {
  const plugin = loadPlugin('image-studio', {
    profiles: [{ ...SERVICE, id: 'prof-locked', secretState: 'locked' }],
    onProfileManage: () => {
      const err = new Error('busy')
      err.code = 'busy'
      throw err
    },
  })
  const zh = { locale: 'zh-CN' }
  await act(plugin, 'switch-tab', { tab: 'services' }, undefined, zh)

  // Switching theme and narrow width keeps tab state and emits semantic-only nodes.
  plugin.setColorMode('dark')
  const narrowDark = await open(plugin, { ...zh, revision: 2, widthClass: 'narrow' })
  assert.equal(findNode(narrowDark, ofType('tabs')).value, 'services')
  const editBtn = findAllNodes(narrowDark, ofType('button')).find((b) => b.action === 'edit-profile')
  assert.equal(editBtn?.disabled, true, 'locked profile cannot be edited or overwritten')

  const busy = await act(plugin, 'add-profile', {}, undefined, zh)
  assert.equal(busy.refresh, false)
  assert.ok(busy.notice)

  // Closing the page clears per-instance tab memory.
  await plugin.emit('yuyu.page.closed', { instance: INSTANCE })
  const reopened = await open(plugin, zh)
  assert.equal(findNode(reopened, ofType('tabs'))?.value, 'studio')
  assert.equal(plugin.requests.length, 0)
})

test('selecting a service row from the Studio tab no-ready list switches straight to Services detail', async () => {
  const plugin = loadPlugin('image-studio', {
    profiles: [
      { ...SERVICE, id: 'prof-broken', label: 'Moved Relay', secretState: 'reenter' },
      { ...SERVICE, id: 'prof-off', label: 'Resting Relay', isDefault: false, enabled: false },
    ],
  })
  const zh = { locale: 'zh-CN' }
  const studio = await open(plugin, zh)
  assert.equal(findNode(studio, ofType('tabs'))?.value, 'studio')
  assert.equal(findNode(studio, ofType('list'))?.items[0]?.action, 'select-profile')

  assert.equal((await act(plugin, 'select-profile', {}, 'prof-broken', zh)).refresh, true)
  const services = await open(plugin, { ...zh, revision: 2 })
  assert.equal(findNode(services, ofType('tabs'))?.value, 'services')
  assert.equal(findNode(services, ofType('detail'))?.subtitle, 'Moved Relay')
  const editBtn = findAllNodes(services, ofType('button')).find((b) => b.action === 'edit-profile')
  assert.equal(editBtn?.disabled, false)
  assert.equal(plugin.requests.length, 0)
})
