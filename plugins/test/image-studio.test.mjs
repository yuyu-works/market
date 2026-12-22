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

const PAGE_REQ = (over = {}) => ({
  page: 'studio',
  instance: 'pg_studio_instance_0001',
  revision: 1,
  locale: 'en',
  widthClass: 'wide',
  features: ['imageComposer', 'profilePicker', 'optionsPopover', 'ideaCards', 'list', 'detail'],
  params: {},
  ...over,
})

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
  /\b0\.3\.0\b/,
]

function assertPlainUserCopy(page) {
  const serialized = JSON.stringify(page)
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

test('manifest declares Platform 2 page, sidebar, and local injected profile without general network permissions', () => {
  const plugin = loadPlugin('image-studio')
  const yuyu = plugin.manifest.extensions['com.anzhiyu.yuyucode']
  assert.equal(plugin.manifest.$schema, 'https://agent-plugins.org/schemas/1.1.0/plugin.schema.json')
  assert.deepEqual(plugin.entry.permissions, [])
  assert.equal(yuyu.platform, 2)
  assert.equal(yuyu.app, '>=0.3.0')
  assert.deepEqual(yuyu.requires, ['yuyu.pages@1', 'yuyu.profiles@1'])
  assert.deepEqual(yuyu.permissions, ['yuyu.pages', 'yuyu.profiles.use'])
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

test('blocks older or legacy hosts cleanly without calling profiles or network APIs', async () => {
  const legacy = loadPlugin('image-studio', { legacy: true })
  const legacyPage = await legacy.hook('yuyu.page.data', PAGE_REQ())
  assertSemanticTreeOnly(legacyPage)
  const legacyErr = findNode(legacyPage, (n) => n.type === 'error')
  assert.ok(legacyErr, 'legacy host shows upgrade error')
  assert.match(legacyErr.description, /update/i)
  const legacyAct = await legacy.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 1,
    action: 'add-profile',
    values: {},
    locale: 'en',
  })
  assert.equal(legacyAct.refresh, false)
  assert.ok(legacyAct.notice)
  assertPlainUserCopy(legacyAct)
  assert.equal(legacy.profileManageRequests.length, 0)
  assert.equal(legacy.requests.length, 0)

  const missingProfiles = loadPlugin('image-studio', {
    capabilities: ['yuyu.manifest@1', 'yuyu.pages@1'],
    locale: 'zh-CN',
  })
  const pageZh = await missingProfiles.hook('yuyu.page.data', PAGE_REQ({ locale: 'zh-CN' }))
  assertSemanticTreeOnly(pageZh)
  const errZh = findNode(pageZh, (n) => n.type === 'error')
  assert.ok(errZh, 'missing profiles shows update error')
  assert.match(errZh.description, /更新/)
  assert.equal(missingProfiles.requests.length, 0)
})

test('first open with no profiles shows D-59 no-service state and opens protected add dialog offline', async () => {
  const plugin = loadPlugin('image-studio', { profiles: [] })
  const page = await plugin.hook('yuyu.page.data', PAGE_REQ())
  assertSemanticTreeOnly(page)

  const empty = findNode(page, (n) => n.type === 'empty')
  assert.ok(empty, 'shows empty state when no services configured')
  assert.equal(empty.icon, 'image')
  assert.equal(empty.action?.action, 'add-profile')

  const composer = findNode(page, (n) => n.type === 'imageComposer')
  assert.ok(composer, 'shows D-59 imageComposer')
  assert.equal(composer.id, 'prompt')
  assert.equal(composer.profile?.manage, true)
  assert.deepEqual(composer.profile?.items, [])
  assert.equal(composer.submit.disabled, true)

  const addResult = await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 1,
    action: 'add-profile',
    values: {},
    locale: 'en',
  })
  assert.deepEqual(plugin.profileManageRequests, [{ template: 'images', action: 'add' }])
  assert.equal(addResult.refresh, true)
  assert.ok(addResult.notice)
  assert.equal(plugin.requests.length, 0)
})

test('two profiles stay isolated across address change (reenter) and deletion, without leaking secrets or URLs', async () => {
  const secretA = 'synthetic-token-alpha-999'
  const secretB = 'synthetic-token-beta-888'
  const addressA = 'https://relay-a.example.com/v1'
  const addressB = 'https://relay-b.example.com/v1'

  const plugin = loadPlugin('image-studio', {
    profiles: [
      {
        id: 'prof-a',
        template: 'images',
        label: 'Relay A',
        model: 'gpt-image-2',
        enabled: true,
        isDefault: true,
        revision: 1,
        secretState: 'set',
        address: addressA,
        secret: secretA,
      },
      {
        id: 'prof-b',
        template: 'images',
        label: 'Relay B',
        model: 'gpt-image-1.5',
        enabled: true,
        isDefault: false,
        revision: 1,
        secretState: 'set',
        address: addressB,
        secret: secretB,
      },
    ],
  })

  const studio = await plugin.hook('yuyu.page.data', PAGE_REQ())
  assertSemanticTreeOnly(studio)
  const serialized = JSON.stringify(studio)
  for (const sensitive of [secretA, secretB, addressA, addressB]) {
    assert.ok(!serialized.includes(sensitive), `page output must never contain ${sensitive}`)
  }

  const composer = findNode(studio, (n) => n.type === 'imageComposer')
  assert.ok(composer)
  assert.equal(composer.profile.value, 'prof-a')
  assert.equal(composer.profile.manage, true)
  assert.equal(composer.profile.items.length, 2)
  assert.equal(composer.profile.items[0].available, true)
  assert.equal(composer.profile.items[1].available, true)
  // Omit static summary so ProfileMenu updates immediately when the user picks another service.
  assert.equal(composer.summary, undefined)
  // Step 1 does not implement jobs/generation yet; submit stays disabled.
  assert.equal(composer.submit.disabled, true)

  const ideas = findNode(studio, (n) => n.type === 'ideaCards')
  assert.ok(ideas && ideas.target === 'prompt' && ideas.items.length >= 2)

  // Switch to Services tab and pick Relay B temporarily (must NOT call setDefault).
  const tabReply = await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 1,
    action: 'switch-tab',
    values: { tab: 'services' },
    locale: 'en',
  })
  assert.equal(tabReply.refresh, true)

  const services = await plugin.hook('yuyu.page.data', PAGE_REQ({ revision: 2 }))
  assertSemanticTreeOnly(services)
  const list = findNode(services, (n) => n.type === 'list')
  assert.ok(list && list.items.length === 2)
  assert.deepEqual(
    list.items.map((item) => item.id),
    ['prof-a', 'prof-b'],
  )

  await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 2,
    action: 'select-profile',
    values: {},
    item: 'prof-b',
    locale: 'en',
  })
  assert.equal(plugin.profileManageRequests.length, 0, 'selecting a profile does not change default')

  // Host updates Relay A address -> only Relay A requires re-entering API key; Relay B stays set.
  plugin.setProfiles([
    {
      id: 'prof-a',
      template: 'images',
      label: 'Relay A',
      model: 'gpt-image-2',
      enabled: true,
      isDefault: true,
      revision: 2,
      secretState: 'reenter',
    },
    {
      id: 'prof-b',
      template: 'images',
      label: 'Relay B',
      model: 'gpt-image-1.5',
      enabled: true,
      isDefault: false,
      revision: 1,
      secretState: 'set',
    },
  ])

  const servicesAfterMove = await plugin.hook('yuyu.page.data', PAGE_REQ({ revision: 3 }))
  const listAfterMove = findNode(servicesAfterMove, (n) => n.type === 'list')
  assert.equal(listAfterMove.items[0].badge.tone, 'warning')
  assert.equal(listAfterMove.items[1].badge.tone, 'success')

  // Switch back to Studio tab: Relay A is unusable with reason, Relay B remains available and selected.
  await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 3,
    action: 'switch-tab',
    values: { tab: 'studio' },
    locale: 'en',
  })
  const studioAfterMove = await plugin.hook('yuyu.page.data', PAGE_REQ({ revision: 4 }))
  const movedComposer = findNode(studioAfterMove, (n) => n.type === 'imageComposer')
  const itemA = movedComposer.profile.items.find((item) => item.id === 'prof-a')
  const itemB = movedComposer.profile.items.find((item) => item.id === 'prof-b')
  assert.equal(itemA.available, false)
  assert.ok(itemA.reason && itemA.reason.length > 0)
  assert.equal(itemB.available, true)
  assert.equal(movedComposer.profile.value, 'prof-b')

  // Host deletes Relay A -> Relay B stays ready with no impact.
  plugin.setProfiles([
    {
      id: 'prof-b',
      template: 'images',
      label: 'Relay B',
      model: 'gpt-image-1.5',
      enabled: true,
      isDefault: false,
      revision: 1,
      secretState: 'set',
    },
  ])
  const studioAfterDelete = await plugin.hook('yuyu.page.data', PAGE_REQ({ revision: 5 }))
  const afterDeleteComposer = findNode(studioAfterDelete, (n) => n.type === 'imageComposer')
  assert.deepEqual(
    afterDeleteComposer.profile.items.map((item) => ({ id: item.id, available: item.available })),
    [{ id: 'prof-b', available: true }],
  )
  assert.equal(afterDeleteComposer.profile.value, 'prof-b')
  assert.equal(plugin.requests.length, 0)
})

test('profile manage actions delegate edit, copy, setDefault, disable, and delete to host protected dialog', async () => {
  const plugin = loadPlugin('image-studio', {
    profiles: [
      {
        id: 'prof-1',
        template: 'images',
        label: 'Primary',
        model: 'gpt-image-2',
        enabled: true,
        isDefault: false,
        revision: 1,
        secretState: 'set',
      },
    ],
  })

  await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 1,
    action: 'switch-tab',
    values: { tab: 'services' },
    locale: 'en',
  })
  await plugin.hook('yuyu.page.data', PAGE_REQ({ revision: 2 }))

  for (const [action, expected] of [
    ['edit-profile', 'edit'],
    ['copy-profile', 'copy'],
    ['default-profile', 'setDefault'],
    ['disable-profile', 'disable'],
    ['delete-profile', 'delete'],
  ]) {
    const res = await plugin.hook('yuyu.page.action', {
      page: 'studio',
      instance: 'pg_studio_instance_0001',
      revision: 2,
      action,
      values: {},
      locale: 'en',
    })
    assert.equal(res.refresh, true)
    assert.deepEqual(plugin.profileManageRequests.at(-1), {
      template: 'images',
      action: expected,
      id: 'prof-1',
    })
  }
  assert.equal(plugin.requests.length, 0)
})

test('handles locked keychain, busy editor, narrow/wide & theme switches, and page close cleanly', async () => {
  const plugin = loadPlugin('image-studio', {
    profiles: [
      {
        id: 'prof-locked',
        template: 'images',
        label: 'Locked Relay',
        model: 'gpt-image-2',
        enabled: true,
        isDefault: true,
        revision: 1,
        secretState: 'locked',
      },
    ],
    onProfileManage: () => {
      const err = new Error('busy')
      err.code = 'busy'
      throw err
    },
  })

  await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 1,
    action: 'switch-tab',
    values: { tab: 'services' },
    locale: 'zh-CN',
  })

  // Switching theme and narrow width keeps tab state and emits semantic-only nodes.
  plugin.setColorMode('dark')
  const narrowDark = await plugin.hook(
    'yuyu.page.data',
    PAGE_REQ({ revision: 2, locale: 'zh-CN', widthClass: 'narrow' }),
  )
  assertSemanticTreeOnly(narrowDark)
  const tabs = findNode(narrowDark, (n) => n.type === 'tabs')
  assert.equal(tabs.value, 'services')
  const buttons = findAllNodes(narrowDark, (n) => n.type === 'button')
  const editBtn = buttons.find((b) => b.action === 'edit-profile')
  assert.equal(editBtn?.disabled, true, 'locked profile cannot be edited or overwritten')

  const busyRes = await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 2,
    action: 'add-profile',
    values: {},
    locale: 'zh-CN',
  })
  assert.equal(busyRes.refresh, false)
  assert.ok(busyRes.notice)

  // Closing the page clears per-instance tab memory.
  await plugin.emit('yuyu.page.closed', { instance: 'pg_studio_instance_0001' })
  const reopened = await plugin.hook('yuyu.page.data', PAGE_REQ({ revision: 1, locale: 'zh-CN' }))
  assert.equal(findNode(reopened, (n) => n.type === 'tabs')?.value, 'studio')
  assert.equal(plugin.requests.length, 0)
})

test('selecting a service row from the Studio tab no-ready list switches straight to Services detail', async () => {
  const plugin = loadPlugin('image-studio', {
    profiles: [
      {
        id: 'prof-broken',
        template: 'images',
        label: 'Moved Relay',
        model: 'gpt-image-2',
        enabled: true,
        isDefault: true,
        revision: 2,
        secretState: 'reenter',
      },
    ],
  })

  const studio = await plugin.hook('yuyu.page.data', PAGE_REQ({ locale: 'zh-CN' }))
  assertSemanticTreeOnly(studio)
  assert.equal(findNode(studio, (n) => n.type === 'tabs')?.value, 'studio')
  const studioList = findNode(studio, (n) => n.type === 'list')
  assert.ok(studioList && studioList.items[0]?.action === 'select-profile')

  const picked = await plugin.hook('yuyu.page.action', {
    page: 'studio',
    instance: 'pg_studio_instance_0001',
    revision: 1,
    action: 'select-profile',
    values: {},
    item: 'prof-broken',
    locale: 'zh-CN',
  })
  assert.equal(picked.refresh, true)

  const services = await plugin.hook('yuyu.page.data', PAGE_REQ({ revision: 2, locale: 'zh-CN' }))
  assertSemanticTreeOnly(services)
  assert.equal(findNode(services, (n) => n.type === 'tabs')?.value, 'services')
  const detail = findNode(services, (n) => n.type === 'detail')
  assert.equal(detail?.subtitle, 'Moved Relay')
  const editBtn = findAllNodes(services, (n) => n.type === 'button').find((b) => b.action === 'edit-profile')
  assert.equal(editBtn?.disabled, false)
  assert.equal(plugin.requests.length, 0)
})
