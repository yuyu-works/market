import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { loadPlugin } from '../test-support/harness.mjs'

function expectedIdentityHash(brand, email) {
  return createHash('sha256')
    .update(`kettu:quota-account:v1\0${brand}\0${email.trim().toLowerCase()}`, 'utf8')
    .digest('hex')
}

test('custom-quota resolves bare origin to /v1/kettu/quotas, hashes emails locally, and auto-links matching provider', async () => {
  const plugin = loadPlugin('custom-quota', {
    settings: {
      endpoint: 'http://127.0.0.1:8317',
      authMode: 'bearer',
      matchProvider: true,
      hashEmails: true,
    },
    secrets: { token: 'sk-read-only-secret' },
    providers: [
      {
        id: 'local-gw',
        name: 'Local Gateway',
        kind: 'local',
        presetId: null,
        isLocal: true,
        endpoints: { chat: 'http://127.0.0.1:8317/v1' },
        models: ['claude-sonnet-4-6'],
      },
    ],
    fetch: () => ({
      status: 200,
      body: {
        version: 1,
        nextRefreshSeconds: 90,
        cards: [
          {
            id: 'work-claude',
            title: 'Claude Max',
            brand: 'Anthropic',
            tier: 'Max',
            accountEmail: ' Alice@Example.COM ',
            observedAt: 1_770_000_000_000,
            limits: [{ window: 'five_hour', label: '5-hour', usedPercent: 42, resetsAt: null }],
            route: { active: true },
          },
          {
            id: 'shared-pool',
            title: 'Shared Pool',
            brand: 'OpenAI',
            pooled: { count: 4 },
            accountEmail: 'should-not-hash@example.com',
            observedAt: 1_770_000_000_000,
            limits: [{ window: 'five_hour', label: '5-hour', usedPercent: 20, resetsAt: null }],
          },
          {
            id: 'explicit-route',
            title: 'Other Gateway',
            brand: 'gemini',
            observedAt: 1_770_000_000_000,
            limits: [{ window: 'five_hour', label: '5-hour', usedPercent: 10, resetsAt: null }],
            route: { providerId: 'custom-other', active: false },
          },
        ],
      },
    }),
  })

  const res = await plugin.hook('quota.read', { reason: 'manual', force: true, now: 1_770_000_000_000 })
  assert.equal(plugin.requests.length, 1)
  assert.equal(plugin.requests[0].url, 'http://127.0.0.1:8317/v1/kettu/quotas')
  assert.equal(plugin.requests[0].method, 'GET')
  assert.equal(plugin.requests[0].headers.authorization, 'Bearer sk-read-only-secret')

  assert.equal(res.version, 1)
  assert.equal(res.nextRefreshSeconds, 90)
  assert.equal(res.cards.length, 3)

  const [work, pool, explicit] = res.cards
  // Single-account card hashed with canonical brand ("anthropic" -> "claude") and raw email stripped.
  assert.equal(work.accountIdentityHash, expectedIdentityHash('claude', 'alice@example.com'))
  assert.equal('accountEmail' in work, false)
  // Matched provider id inherited while preserving active flag.
  assert.deepEqual(work.route, { active: true, providerId: 'local-gw' })

  // Pooled card is never hashed as a single account, and still receives matched providerId.
  assert.equal(pool.accountIdentityHash, undefined)
  assert.equal('accountEmail' in pool, false)
  assert.deepEqual(pool.route, { providerId: 'local-gw' })

  // Explicit route.providerId is never overwritten.
  assert.deepEqual(explicit.route, { providerId: 'custom-other', active: false })

  assert.ok(plugin.statuses.at(-1)?.includes('3 quota cards'))
  assert.ok(plugin.statuses.at(-1)?.includes('Local Gateway'))
})

test('custom-quota preserves explicit custom path, supports x-api-key auth, and respects opt-out toggles', async () => {
  const plugin = loadPlugin('custom-quota', {
    settings: {
      endpoint: 'https://quota.example.internal/api/v2/quotas?team=core',
      authMode: 'x-api-key',
      matchProvider: false,
      hashEmails: false,
    },
    secrets: { token: 'key-xyz-999' },
    providers: [
      {
        id: 'corp-gw',
        name: 'Corp Gateway',
        kind: 'custom',
        presetId: null,
        isLocal: false,
        endpoints: { chat: 'https://quota.example.internal/v1' },
        models: ['gpt-5'],
      },
    ],
    fetch: () => ({
      status: 200,
      body: {
        version: 1,
        cards: [
          {
            id: 'c1',
            title: 'Team Account',
            brand: 'codex',
            accountEmail: 'team@example.com',
            observedAt: 1_770_000_000_000,
            limits: [{ window: 'five_hour', label: '5-hour', usedPercent: 15, resetsAt: null }],
          },
        ],
      },
    }),
  })

  const res = await plugin.hook('quota.read', { reason: 'open', force: false, now: 1_770_000_000_000 })
  assert.equal(plugin.requests[0].url, 'https://quota.example.internal/api/v2/quotas?team=core')
  assert.equal(plugin.requests[0].headers['x-api-key'], 'key-xyz-999')
  assert.equal(plugin.requests[0].headers.authorization, undefined)
  assert.equal(res.cards[0].route, undefined)
  assert.equal(res.cards[0].accountIdentityHash, undefined)
  assert.equal(res.cards[0].accountEmail, 'team@example.com')
})

test('custom-quota rejects embedded credentials and invalid payloads', async () => {
  const withCreds = loadPlugin('custom-quota', {
    settings: { endpoint: 'http://user:pass@127.0.0.1:8317/v1/kettu/quotas' },
  })
  await assert.rejects(() => withCreds.hook('quota.read', { reason: 'manual', force: true, now: 1 }), /valid http\(s\)/i)

  const badVersion = loadPlugin('custom-quota', {
    settings: { endpoint: 'http://127.0.0.1:8317/v1' },
    fetch: () => ({ status: 200, body: { version: 2, cards: [] } }),
  })
  await assert.rejects(() => badVersion.hook('quota.read', { reason: 'manual', force: true, now: 1 }), /version 1 JSON object/)
})

test('custom-quota renders status view and handles test and throttled refresh actions', async () => {
  const plugin = loadPlugin('custom-quota', {
    locale: 'zh-CN',
    settings: { endpoint: 'http://127.0.0.1:8317/v1', authMode: 'none' },
    fetch: () => ({
      status: 200,
      body: {
        version: 1,
        cards: [
          {
            id: 'c1',
            title: 'Card 1',
            observedAt: 1_770_000_000_000,
            limits: [{ window: 'five_hour', label: '5-hour', usedPercent: 50, resetsAt: null }],
          },
        ],
      },
    }),
  })

  const initialView = await plugin.hook('view.data', { view: 'status' })
  assert.equal(initialView.title, '自定义额度源')
  assert.equal(initialView.fields[0].value, 'http://127.0.0.1:8317/v1/kettu/quotas')

  const testResult = await plugin.hook('action.run', { action: 'test' })
  assert.ok(testResult.notice.includes('1 张'))
  assert.equal(plugin.quotaInvalidations.length, 1)

  // Immediate refresh within 5s is throttled by host.
  const throttled = await plugin.hook('action.run', { action: 'refresh' })
  assert.ok(throttled.error.includes('5 秒'))
  assert.equal(plugin.quotaInvalidations.length, 1)

  // Advancing 5s allows the next refresh.
  await plugin.advance(5000)
  const accepted = await plugin.hook('action.run', { action: 'refresh' })
  assert.ok(accepted.notice.includes('刷新'))
  assert.equal(plugin.quotaInvalidations.length, 2)
})

const read = (plugin) => plugin.hook('quota.read', { reason: 'scheduled', force: false, now: 1 })
const empty = () => ({ status: 200, body: { version: 1, cards: [] } })
const withToken = (endpoint, more = {}) =>
  loadPlugin('custom-quota', {
    settings: { endpoint, ...more.settings },
    secrets: { token: 'token' in more ? more.token : 'sk-first' },
    locale: more.locale,
    storage: more.storage,
    fetch: more.fetch ?? empty,
  })

test('custom-quota sends a token only to the origin it was first sent to', async () => {
  const plugin = withToken('https://a.example.com')
  await read(plugin)
  assert.equal(plugin.requests[0].headers.authorization, 'Bearer sk-first')
  assert.equal(plugin.storage.get('tokenOrigin'), 'https://a.example.com')

  // Another path on the same origin is still the same service.
  plugin.setSetting('endpoint', 'https://A.example.com:443/other')
  await read(plugin)
  assert.equal(plugin.requests.length, 2)

  for (const endpoint of ['https://b.example.com', 'https://a.example.com:8443', 'http://127.0.0.1:8317']) {
    plugin.setSetting('endpoint', endpoint)
    await assert.rejects(() => read(plugin), /address changed.*was not sent/i)
    // The status line is cut at 120 characters, and the way out is at its end.
    assert.match(plugin.statuses.at(-1), /address changed.*Use token for this address”\.$/i)
  }
  assert.equal(plugin.requests.length, 2)
  assert.equal(plugin.storage.get('tokenOrigin'), 'https://a.example.com')

  // The record outlives the script, and the notice follows the language.
  const restarted = withToken('https://b.example.com', { locale: 'zh-CN', storage: plugin.storage })
  await assert.rejects(() => read(restarted), /地址换了，没有发送原来的令牌/)
  assert.equal(restarted.requests.length, 0)
})

test('custom-quota sends nothing when it cannot tell where the token belongs', async () => {
  const plugin = withToken('https://a.example.com')
  plugin.setStorageUnreadable(true)
  await assert.rejects(() => read(plugin))
  assert.equal(plugin.requests.length, 0)
})

test('custom-quota uses the token for a new address after the action or a new token', async () => {
  const storage = [['tokenOrigin', 'https://a.example.com']]
  const moved = withToken('https://b.example.com', { storage })
  assert.ok(moved.entry.actions.some((action) => action.id === 'useToken'))
  const done = await moved.hook('action.run', { action: 'useToken' })
  assert.ok(done.notice.includes('https://b.example.com'))
  assert.equal(moved.quotaInvalidations.length, 1)
  await read(moved)
  assert.equal(moved.requests[0].headers.authorization, 'Bearer sk-first')

  const replaced = withToken('https://b.example.com', { storage })
  await replaced.emit('settings.changed', { key: 'endpoint', secret: false, value: 'https://b.example.com' })
  await assert.rejects(() => read(replaced), /address changed/i)
  replaced.setSecret('token', 'sk-second')
  await replaced.emit('settings.changed', { key: 'token', secret: true, value: null })
  await read(replaced)
  assert.equal(replaced.requests[0].headers.authorization, 'Bearer sk-second')
  assert.equal(replaced.storage.get('tokenOrigin'), 'https://b.example.com')
})

// The address is already new when a new token is saved, which also clears the record. `when` puts
// that save just before or just after the plugin reads the record.
const savedDuringRead = (when) => {
  const plugin = withToken('https://b.example.com', { storage: [['tokenOrigin', 'https://a.example.com']] })
  const { storage } = plugin
  const save = () => {
    plugin.setSecret('token', 'sk-second')
    storage.delete('tokenOrigin')
  }
  const method = when === 'before' ? 'has' : 'get'
  const original = storage[method].bind(storage)
  storage[method] = (key) => {
    storage[method] = original
    if (when === 'before') save()
    const value = original(key)
    if (when === 'after') save()
    return value
  }
  return plugin
}

test('custom-quota never sends the old token when a new one is saved during a read', async () => {
  const before = savedDuringRead('before')
  await read(before)
  assert.deepEqual(before.requests.map((request) => request.headers.authorization), ['Bearer sk-second'])

  // The old record still counts here, so this read sends nothing and the next one works.
  const after = savedDuringRead('after')
  await assert.rejects(() => read(after), /address changed/i)
  assert.equal(after.requests.length, 0)
  await read(after)
  assert.equal(after.requests[0].headers.authorization, 'Bearer sk-second')
})

// The app reads a damaged storage file as empty instead of failing, which looks the same as a
// token that was never sent. The plugin then sends it to the address set now, even if that changed,
// and records that origin.
test('custom-quota treats an empty storage as a token that was never sent', async () => {
  const plugin = withToken('https://a.example.com')
  await read(plugin)
  plugin.setSetting('endpoint', 'https://b.example.com')
  await assert.rejects(() => read(plugin), /address changed/i)

  plugin.storage.clear()
  await read(plugin)
  assert.equal(plugin.requests.length, 2)
  assert.equal(plugin.requests[1].url, 'https://b.example.com/v1/kettu/quotas')
  assert.equal(plugin.requests[1].headers.authorization, 'Bearer sk-first')
  assert.equal(plugin.storage.get('tokenOrigin'), 'https://b.example.com')

  // From here the new origin is protected like any other.
  plugin.setSetting('endpoint', 'https://a.example.com')
  await assert.rejects(() => read(plugin), /address changed/i)
  assert.equal(plugin.requests.length, 2)
})

test('custom-quota refuses the action when no token would be sent', async () => {
  for (const [endpoint, more] of [
    ['not a url', {}],
    ['https://b.example.com', { token: null }],
    ['https://b.example.com', { settings: { authMode: 'none' } }],
    ['http://b.example.com', {}],
  ]) {
    const plugin = withToken(endpoint, { ...more, storage: [['tokenOrigin', 'https://a.example.com']] })
    const res = await plugin.hook('action.run', { action: 'useToken' })
    assert.ok(res.error, endpoint)
    assert.equal(plugin.storage.get('tokenOrigin'), 'https://a.example.com')
  }
})

test('custom-quota reads any address when it sends no token', async () => {
  for (const more of [{ token: null }, { settings: { authMode: 'none' } }]) {
    const plugin = withToken('http://b.example.com', { ...more, storage: [['tokenOrigin', 'https://a.example.com']] })
    await read(plugin)
    assert.equal(plugin.requests.length, 1)
    assert.equal(plugin.requests[0].headers.authorization, undefined)
    assert.equal(plugin.storage.get('tokenOrigin'), 'https://a.example.com')
  }
})

test('custom-quota sends a token over http only to this computer and private networks', async () => {
  const local = [
    '127.0.0.1:8317', '127.255.0.1', '10.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.1.1',
    '100.64.0.1', '100.127.255.255', '[::1]:8317', '[0:0:0:0:0:0:0:1]', '[fc00::1]', '[fdab:1::2]', '[fe80::1]',
    '[febf::1]', 'localhost:8317', 'nas', 'nas.local', 'nas.lan', 'gw.internal', 'nas.home.arpa', 'app.localhost',
  ]
  const remote = [
    'quota.example.com', '10.0.0.1.evil.com', 'evil.com\\.internal', 'evil.com%2f.internal', 'evil.com\\nas',
    '8.8.8.8', '172.15.0.1', '172.32.0.1', '100.63.0.1', '100.128.0.1', '192.169.0.1', '169.253.0.1', '11.0.0.1',
    // The host reads these as 8.8.8.8, 8.0.0.1 and 16.0.0.1, whatever they look like.
    '134744072', '0x8080808', '010.0.0.1', '10.1', '0x10.0.0.1',
    'evil-local.com', 'local.evil.com', '.local', 'a..local', 'ｅvil.local',
    '[2001:db8::1]', '[::2]', '[fc::1]', '[fe8::1]', '[fec0::1]', '[::ffff:8.8.8.8]',
  ]
  await Promise.all([
    ...local.map(async (host) => {
      const plugin = withToken(`http://${host}`)
      await read(plugin)
      assert.equal(plugin.requests[0]?.headers.authorization, 'Bearer sk-first', host)
    }),
    ...remote.map(async (host) => {
      const plugin = withToken(`http://${host}`)
      await assert.rejects(() => read(plugin), /not encrypted.*https/i, host)
      assert.equal(plugin.requests.length, 0, host)
      assert.equal(plugin.storage.has('tokenOrigin'), false, host)
    }),
  ])

  const zh = withToken('http://quota.example.com', { locale: 'zh-CN', settings: { authMode: 'x-api-key' } })
  await assert.rejects(() => read(zh), /公网 http 不加密，没有发送令牌，请改用 https/)
  assert.equal(zh.requests.length, 0)
})

test('custom-quota says in both languages how addresses are judged', () => {
  const { entry } = withToken('https://a.example.com')
  const { description } = entry.settings.find((setting) => setting.key === 'token')
  assert.match(description.en, /DNS/)
  assert.match(description['zh-CN'], /DNS/)
})

test('custom-quota reports only the status of a refused request', async () => {
  for (const [token, body] of [
    ['abc', 'bad abc'],
    ['sk-"quoted"', JSON.stringify({ error: 'bad sk-"quoted"' })],
    ['sk-super-secret', 'bad sk-super / -secret'],
  ]) {
    const plugin = withToken('https://a.example.com', { token, fetch: () => ({ status: 401, body }) })
    await assert.rejects(() => read(plugin), (err) => err.message === 'HTTP 401')
    assert.equal(plugin.statuses.at(-1), 'Read failed: HTTP 401')
  }
})

test('custom-quota drops every raw email while hashing is on', async () => {
  const cards = [
    { id: 'no-brand', accountEmail: 'a@example.com' },
    { id: 'pool', brand: 'codex', pooled: { count: 2 }, accountEmail: 'b@example.com' },
    { id: 'hashed', brand: 'codex', accountIdentityHash: 'f'.repeat(64), accountEmail: 'c@example.com' },
    { id: 'invalid', brand: 'codex', accountEmail: 'd-without-at' },
  ]
  const res = await read(withToken('https://a.example.com', { fetch: () => ({ status: 200, body: { version: 1, cards } }) }))
  assert.equal(res.cards.length, 4)
  for (const card of res.cards) assert.equal('accountEmail' in card, false, card.id)
  assert.equal(res.cards[2].accountIdentityHash, 'f'.repeat(64))
})
