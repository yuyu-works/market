import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadPlugin } from '../test-support/harness.mjs'

const marker = 'fixture-SECRET-keep-out-314159'
const svg = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42"/></svg>'
const defaults = {
  target: 'a',
  mode: 'en',
  compare: 'single',
  effort: 'high',
  limit: '4096',
  samples: '1',
  second: 'none',
  third: 'none',
}
const settings = { aUrl: 'https://api.openai.com/v1/', aModel: 'test-model' }
const load = (over = {}) =>
  loadPlugin('pelican-test', {
    secrets: { aSecret: marker, bSecret: 'other' },
    ...over,
    settings: { ...settings, ...over.settings },
  })
const data = (p, view, params = {}, locale = 'en') => p.hook('view.data', { view, params, locale })
const action = (p, view, action, values = {}, params = {}, row) =>
  p.hook('view.action', { view, action, params, values, locale: 'en', row })
const review = (p, v = {}) => action(p, 'draw', 'preview', { ...defaults, ...v })
const send = (p, params) => action(p, 'review', 'run', { agree: true }, params)
const rows = (p) => p.storage.get('history')
async function start(p, v = {}, ms = 100) {
  const result = await review(p, v)
  assert.ok(result.open, result.error)
  assert.equal((await send(p, result.open.params)).open.view, 'recent')
  await p.advance(ms)
}
async function clean(p) {
  const visible = [...p.storage.values(), p.logs, p.statuses, await data(p, 'recent')]
  for (const r of rows(p) ?? []) {
    visible.push(await data(p, 'result', { id: r.id }), await data(p, 'source', { id: r.id }))
  }
  const selected = await p.hook('mention.search', { source: 'drawings', query: '', locale: 'en' })
  for (const { id } of selected.items)
    visible.push(await p.hook('mention.content', { source: 'drawings', item: id, locale: 'en' }))
  assert.ok(!JSON.stringify(visible).includes(marker))
  assert.equal(JSON.stringify(Object.fromEntries(p.storage)).includes(marker), false)
}
const replies = {
  chat: (text, cut) => ({
    model: 'test-model',
    choices: [{ message: { content: text }, finish_reason: cut ? 'length' : 'stop' }],
    usage: { prompt_tokens: 7, completion_tokens: 42, completion_tokens_details: { reasoning_tokens: 9 } },
  }),
  responses: (text, cut) => ({
    model: 'test-model',
    output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    status: cut ? 'incomplete' : 'completed',
    incomplete_details: cut ? { reason: 'max_output_tokens' } : null,
    usage: { input_tokens: 7, output_tokens: 42, output_tokens_details: { reasoning_tokens: 9 } },
  }),
  messages: (text, cut) => ({
    model: 'test-model',
    content: [
      { type: 'thinking', thinking: 'discard' },
      { type: 'text', text },
    ],
    stop_reason: cut ? 'max_tokens' : 'end_turn',
    usage: { input_tokens: 7, output_tokens: 42 },
  }),
  gemini: (text, cut) => ({
    modelVersion: 'test-model',
    candidates: [
      {
        content: { parts: [{ thought: true, text: 'ignore' }, { text }] },
        finishReason: cut ? 'MAX_TOKENS' : 'STOP',
      },
    ],
    usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 42, thoughtsTokenCount: 9 },
  }),
}

for (const [protocol, reply] of Object.entries(replies)) {
  const url = {
    chat: settings.aUrl,
    responses: settings.aUrl,
    messages: 'https://api.anthropic.com/v1/',
    gemini: 'https://generativelanguage.googleapis.com/v1beta/',
  }[protocol]
  const config = { aProtocol: protocol, aUrl: url }
  test(protocol + ' sends a reviewed request to exactly the selected endpoint', async () => {
    const p = load({ settings: config, fetch: () => ({ body: reply(svg) }) })
    const { open } = await review(p)
    const path = {
      chat: 'chat/completions',
      responses: 'responses',
      messages: 'messages',
      gemini: 'models/test-model:generateContent',
    }[protocol]
    const preview = await data(p, 'review', open.params)
    assert.ok(JSON.stringify(preview).includes(url + path))
    assert.match(JSON.stringify(preview), /Charges may apply/)
    assert.ok((await action(p, 'review', 'run', {}, open.params)).error)
    assert.equal(p.requests.length, 0)
    await send(p, open.params)
    await p.advance(2)
    assert.equal(p.requests.length, 1)
    assert.ok((await send(p, open.params)).error)
    const { headers, body, url: target, method, timeoutMs } = p.requests[0]
    assert.deepEqual([method, target, timeoutMs], ['POST', url + path, 60000])
    const prompt = 'Draw an SVG of a pelican riding a bicycle.'
    const messages = [{ role: 'user', content: prompt }]
    const common = { 'content-type': 'application/json' }
    const auth = { ...common, authorization: 'Bearer ' + marker }
    if (protocol === 'chat') {
      assert.deepEqual(headers, auth)
      assert.deepEqual(body, {
        model: 'test-model',
        messages,
        max_completion_tokens: 4096,
        reasoning_effort: 'high',
      })
    } else if (protocol === 'responses') {
      assert.deepEqual(headers, auth)
      assert.deepEqual(body, {
        model: 'test-model',
        input: prompt,
        store: false,
        max_output_tokens: 4096,
        reasoning: { effort: 'high' },
      })
    } else if (protocol === 'messages') {
      assert.deepEqual(headers, { ...common, 'x-api-key': marker, 'anthropic-version': '2023-06-01' })
      assert.deepEqual(body, {
        model: 'test-model',
        messages,
        max_tokens: 4096,
        thinking: { type: 'adaptive' },
        output_config: { effort: 'high' },
      })
    } else {
      assert.deepEqual(headers, { ...common, 'x-goog-api-key': marker })
      assert.deepEqual(body, {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: 'HIGH' } },
      })
    }
    const [r] = rows(p)
    assert.deepEqual(
      [r.model, r.status, r.size, r.input, r.output, r.reasoning],
      ['test-model', 'complete', svg.length, 7, 42, protocol === 'messages' ? undefined : 9],
    )
    assert.match((await data(p, 'result', { id: r.id })).body, /```svg/)
    await clean(p)
  })
  test(protocol + ' incomplete, missing, empty, reflected, large and failed replies', async () => {
    for (const [response, status, error] of [
      [{ body: reply(svg, true) }, 'truncated'],
      [{ body: reply('No image') }, 'missing'],
      [{ body: reply('') }, 'empty'],
      [{ body: reply('<svg><text>' + marker + '</text></svg>') }, 'failed', 'invalid'],
      [{ body: reply('x'.repeat(262145)) }, 'failed', 'large'],
      [{ body: 'not JSON' }, 'failed', 'invalid'],
      ...[401, 429, 500, 503].map((code) => [{ status: code, body: marker }, 'failed', 'HTTP ' + code]),
      [new Error('Timed out ' + marker), 'failed', 'timeout'],
    ]) {
      const p = load({
        settings: config,
        fetch: () => {
          if (response instanceof Error) throw response
          return response
        },
      })
      await start(p, { samples: '3' })
      const r = rows(p)[0]
      assert.deepEqual([r.status, r.error], [status, error])
      assert.ok(!r.svg)
      if (error) assert.equal(p.requests.length, 1)
      await clean(p)
    }
  })
}
test('SVG sanitizer rebuilds static elements and rejects broken documents', async () => {
  for (const [text, status] of [
    ['<svg><g></svg>', 'invalid'],
    ['<svg><g>', 'truncated'],
    ['<svg><path d=x /></svg>', 'invalid'],
    ['<svg a="x" a="y"></svg>', 'invalid'],
    ['<svg><text>&bad;</text></svg>', 'invalid'],
    [
      '```svg\n<svg onLoad="alert(1)"><script>alert(1)</script><foreignObject><text>bad</text></foreignObject>' +
        '<style>@import url(https://example.org)</style><path onclick="go()" style="fill:red;stroke:url(https://example.org)"/>' +
        '<use href="data:secret"/><image xlink:href="https://evil.test"/><g fill="url(#ok)"><text>```</text></g></svg>\n```',
      'complete',
    ],
  ]) {
    const p = load({ fetch: () => ({ body: replies.chat(text) }) })
    await start(p)
    const [r] = rows(p)
    assert.equal(r.status, status)
    if (status === 'complete') {
      assert.doesNotMatch(r.svg, /script|onload|onclick|bad|foreignObject|data:|href|https:|`|style/i)
      assert.match(r.svg, /fill="red"/)
      assert.match(r.svg, /url\(#ok\)/)
      assert.equal(r.changed, true)
    } else assert.ok(!r.svg)
  }
})
test('history is byte bounded, long SVG can be copied and attached only on selection', async () => {
  const text = '<svg><text>' + '鹈'.repeat(29000) + '</text></svg>'
  const p = load({ fetch: () => ({ body: replies.chat(text) }) })
  for (let i = 0; i < 5; i++) await start(p, { samples: '3' })
  assert.ok(Buffer.byteLength(JSON.stringify(Object.fromEntries(p.storage))) <= 256 * 1024)
  assert.equal(rows(p).length, 12)
  const { id } = rows(p)[0]
  assert.equal((await data(p, 'result', { id })).body, '')
  assert.match((await data(p, 'source', { id })).body, /```xml/)
  const { items } = await p.hook('mention.search', { source: 'drawings', query: '' })
  let all = ''
  for (const item of items.slice(0, 2)) {
    const content = await p.hook('mention.content', { source: 'drawings', item: item.id })
    assert.ok(content.text.length <= 16000)
    all += content.text
  }
  assert.equal(all, rows(p)[0].svg)
  assert.equal(await p.hook('session.beforeSend', { text: 'hello' }), undefined)
  await clean(p)
})
test('same seed, same question across targets and efforts', async () => {
  const p = load({
    settings: { bModel: 'second', bUrl: 'https://openrouter.ai/api' },
    fetch: () => ({ body: replies.chat(svg) }),
  })
  const v = { mode: 'random', seed: 'repeat-this' }
  await start(p, { ...v, compare: 'targets', second: 'b' })
  assert.match((await data(p, 'compare', { id: rows(p)[0].id })).body, /x="360"/)
  await start(p, { ...v, compare: 'effort' })
  assert.equal(new Set(p.requests.map((r) => r.body.messages[0].content)).size, 1)
  assert.deepEqual(
    p.requests.slice(-2).map((r) => r.body.reasoning_effort),
    ['low', 'high'],
  )
  assert.equal(p.requests[1].url, 'https://openrouter.ai/api/v1/chat/completions')
  assert.equal(p.requests[1].headers.authorization, 'Bearer other')
  const reroll = await action(p, 'draw', 'reroll', v)
  const draw = await data(p, 'draw', reroll.open.params)
  assert.notEqual(draw.fields.find((f) => f.key === 'seed').value, v.seed)
  assert.equal(draw.fields.find((f) => f.key === 'mode').value, 'random')
  await start(p, { mode: 'custom', prompt: 'A bird on a boat' })
  await start(p, { mode: 'zh' })
  assert.equal(p.requests[4].body.messages[0].content, 'A bird on a boat')
  assert.match(p.requests[5].body.messages[0].content, /骑自行车的鹈鹕/)
})
test('network access is limited to origins saved in the URL settings', () => {
  const grants = load().entry.permissions.filter((p) => p.startsWith('network'))
  assert.deepEqual(grants, ['network.custom'])
})
test('custom gateway prefixes, ports and public IP literals survive review and sending', async () => {
  for (const origin of [
    'https://relay.example.org:8443',
    'https://models.example.net',
    'https://1.1.1.1:9443',
    'https://[2606:4700:4700::1111]',
    'https://[::ffff:1.1.1.1]',
    'https://[::ffff:101:101]',
  ]) {
    const aUrl = origin + '/proxy/openai'
    const p = load({ settings: { aUrl }, fetch: () => ({ body: replies.chat(svg) }) })
    const expected = aUrl + '/v1/chat/completions'
    const check = await action(p, 'connections', 'check', {}, {}, 'a')
    const card = await data(p, 'review', check.open.params)
    assert.ok(card.fields[0].description.startsWith(expected))
    assert.equal(p.requests.length, 0)
    await send(p, check.open.params)
    await p.advance(5)
    await start(p)
    assert.deepEqual(p.requests.map((r) => r.url), [expected, expected])
    assert.deepEqual(rows(p).map((r) => r.status), ['complete', 'connected'])
    await clean(p)
  }
})
test('URL settings, connection checks and API reviews explain proxy and direct DNS limits', async () => {
  const p = load()
  for (const [locale, proxy, direct] of [
    ['zh-CN', /经代理时无法检查目标是否为内网地址/, /直连.*域名解析/],
    ['en', /proxy.*private/i, /direct.*DNS/i],
  ]) {
    const urls = p.entry.settings.filter((s) => s.type === 'url')
    assert.equal(urls.length, 3)
    const descriptions = urls.map((s) => s.description[locale])
    descriptions.push((await data(p, 'connections', {}, locale)).scope.join(' '))
    for (const item of [
      await review(p),
      await action(p, 'connections', 'check', {}, {}, 'a'),
      await action(p, 'fingerprint', 'preview', { target: 'a', rounds: '1', limit: '4096' }),
    ]) {
      const card = await data(p, 'review', item.open.params, locale)
      descriptions.push(card.fields.map((f) => f.description).join(' '))
    }
    for (const text of descriptions) {
      assert.match(text, proxy)
      assert.match(text, direct)
    }
  }
  assert.equal(p.requests.length, 0)
})
test('redirects are never followed or retried, even to another saved origin', async () => {
  for (const [status, location] of [
    [301, 'https://10.0.0.1'],
    [302, 'https://[fc00::1]'],
    [303, '//127.0.0.1/'],
    [307, 'https://169.254.1.1/'],
    [308, 'https://openrouter.ai/api/v1'],
  ]) {
    const p = load({
      settings: { bUrl: location, bModel: 'other' },
      fetch: () => ({ status, headers: { location: location + '?data=' + marker }, body: marker }),
    })
    await start(p, { samples: '3' })
    assert.equal(p.requests.length, 1)
    assert.equal(rows(p)[0].error, 'redirect')
    assert.equal(rows(p)[0].status, 'failed')
    await clean(p)
  }
})
test('unsafe or malformed URLs are excluded from all API workflows', async () => {
  for (const aUrl of [
    ...[
      'localhost', 'sub.localhost', 'host.local', 'host.lan', 'host.internal', 'router.home.arpa',
      'intranet', 'localhost.', 'host.LOCAL.', 'router.corp', '127.0.0.1', '127.42.0.1', '0.0.0.0',
      '0', '127.1', '127.0.0.1.', '0177.0.0.1', '0x7f000001', '2130706433', '0x7f.0.0.1',
      '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.1', '169.254.1.2', '100.64.0.1',
      '224.0.0.1', '239.255.255.250', '255.255.255.255', '[::]', '[::1]', '[fc00::1]',
      '[Fdff::1]', '[fe80::1]', '[febf::1]', '[fe80::1%25en0]', '[ff02::1]', '[ff0e::1]',
      '[::ffff:192.168.1.1]', '[::ffff:7f00:1]', '[0:0:0:0:0:ffff:0:0]', '[::ffff:e000:1]',
      '[::ffff:169.254.0.1]', '[::ffff:a00:1]', '[::10.1.2.3]', '[64:ff9b::7f00:1]',
      'example..org', 'relay.example.org:0', 'relay.example.org:65536', 'relay.example.org:1:2',
      '[2001::1::2]', '[2001:db8::abcd]', '[2606:4700]', '999.1.2.3',
    ].map((host) => 'https://' + host),
    'http://api.openai.com',
    'https://user@api.openai.com',
    'https://api.openai.com/?key=abc',
    'https://api.openai.com/../v1',
    'https://api.openai.com/#x',
    '',
  ]) {
    const p = load({ settings: { aUrl } })
    assert.ok((await review(p)).error, aUrl)
    assert.deepEqual((await data(p, 'connections')).rows, [])
    assert.ok((await action(p, 'connections', 'check', {}, {}, 'a')).error)
    assert.equal((await data(p, 'fingerprint')).submit.disabled, true)
    assert.ok((await action(p, 'fingerprint', 'preview', { target: 'a', rounds: '1', limit: '4096' })).error)
    assert.equal(p.requests.length, 0)
  }
})
test('stale confirmations and a minimal connection check', async () => {
  const p = load({ fetch: () => ({ body: replies.chat('OK') }) })
  const { open } = await review(p)
  p.setSetting('aUrl', 'https://openrouter.ai/api/v1')
  await send(p, open.params)
  await p.advance(5)
  assert.equal(p.requests.length, 0)
  const check = await action(p, 'connections', 'check', {}, {}, 'a')
  assert.equal(p.requests.length, 0)
  await send(p, check.open.params)
  await p.advance(5)
  assert.equal(p.requests.length, 1)
  assert.equal(p.requests[0].url, 'https://openrouter.ai/api/v1/chat/completions')
  assert.equal(p.requests[0].body.max_completion_tokens, 16)
  assert.equal(rows(p)[0].status, 'connected')
})
test('a saved URL on the standard port keeps its path and is rechecked before sending', async () => {
  const p = load({ settings: { aUrl: 'https://OpenRouter.ai:443/api/v1/' } })
  const { open } = await review(p)
  const preview = await data(p, 'review', open.params)
  assert.equal(preview.fields[0].description, 'https://openrouter.ai/api/v1/chat/completions · high')
  p.setSetting('aUrl', 'https://localhost')
  await send(p, open.params)
  await p.advance(5)
  assert.equal(p.requests.length, 0)
  assert.equal(rows(p)[0].error, 'changed')
})
test('a local agent can take more than two minutes and only its own session is read', async () => {
  let started,
    polls = 0
  const p = load({
    start: (opts) => {
      started = opts
      return { id: 'own', agent: opts.agent }
    },
    sessions: () => [
      { id: 'unrelated', state: 'ready' },
      { id: 'own', state: ++polls > 60 ? 'ready' : 'running' },
    ],
    read: (opts) => {
      assert.deepEqual(opts, { id: 'own', limit: 1 })
      return { turns: [{ number: 1, agent: 'codex', assistant: svg }] }
    },
  })
  await start(p, { target: 'agent:codex' }, 125000)
  assert.deepEqual(started, {
    agent: 'codex',
    title: 'Pelican Test',
    prompt: 'Draw an SVG of a pelican riding a bicycle.',
  })
  assert.equal(rows(p)[0].status, 'complete')
  assert.equal(rows(p)[0].ms, 122000)
  assert.equal(p.requests.length, 0)
  assert.ok((await review(p, { target: 'agent:codex', compare: 'effort' })).error)
  await clean(p)
})
test('agent review and cancellation warn that the active turn runs to completion', async () => {
  for (const [locale, warning, sidebar] of [
    ['zh-CN', /已经开始的那一轮会跑完/, /侧栏/],
    ['en', /turn already in progress will finish/i, /sidebar/i],
  ]) {
    let starts = 0,
      polls = 0
    const p = load({
      start: ({ agent }) => ({ id: String(++starts), agent }),
      sessions: () => {
        polls++
        return [{ id: '1', state: 'running' }]
      },
    })
    const { open } = await review(p, { target: 'agent:codex', compare: 'targets', second: 'a', samples: '2' })
    const form = await data(p, 'review', open.params, locale)
    const consent = form.fields.find((f) => f.key === 'agree').description
    assert.match(consent, warning)
    assert.match(consent, sidebar)
    await send(p, open.params)
    await p.advance(2200)
    const { notice } = await p.hook('view.action', { view: 'recent', action: 'cancel', params: {}, locale })
    assert.match(notice, warning)
    assert.match(notice, sidebar)
    await p.advance(600000)
    assert.deepEqual([starts, polls, p.requests.length, p.storage.size], [1, 1, 0, 0])
  }
})
test('cancelling while the status check finishes skips reading the agent reply', async () => {
  let reads = 0,
    polls = 0
  const p = load({
    start: ({ agent }) => ({ id: 'own', agent }),
    sessions: () => {
      polls++
      void action(p, 'recent', 'cancel')
      return [{ id: 'own', state: 'ready' }]
    },
    read: () => {
      reads++
      return { turns: [] }
    },
  })
  await start(p, { target: 'agent:codex' }, 5000)
  assert.deepEqual([polls, reads, p.storage.size], [1, 0, 0])
})
test('cancel discards the reply and stops further work', async () => {
  let resolve
  const p = load({
    fetch: () =>
      new Promise((r) => {
        resolve = r
      }),
  })
  await start(p, { samples: '3' })
  assert.equal(p.requests.length, 1)
  const { notice } = await action(p, 'recent', 'cancel')
  assert.doesNotMatch(notice, /agent|sidebar/i)
  resolve({ body: replies.chat(svg) })
  await p.advance(60000)
  assert.equal(p.requests.length, 1)
  assert.equal(rows(p), undefined)
})
