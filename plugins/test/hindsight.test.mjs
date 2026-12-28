import assert from 'node:assert/strict'
import { test } from 'node:test'
import { load } from '../test-support/load.mjs'

function memory(storage) {
  return load('../community/plugins/hindsight', {
    settings: { endpoint: 'https://memory.example.org/banks' },
    secrets: { apiKey: 'sample' },
    storage,
    fetch: () => ({ status: 200, body: { total_nodes: 2 } }),
  })
}

test('the status view asks for a fresh key when the Hindsight server changes', async () => {
  const plugin = memory()
  const save = () => plugin.emit('settings.changed', { key: 'apiKey', secret: true, value: null })
  await save()
  plugin.setSetting('endpoint', 'https://memory.example.org:8443')
  const page = await plugin.hook('view.data', { view: 'status', locale: 'en', params: {}, context: {} })
  assert.match(JSON.stringify(page), /enter.*key/i)
  assert.equal(plugin.requests.length, 0)
  plugin.setSecret('apiKey', 'replacement')
  await save()
  assert.equal((await plugin.hook('memory.getStatus', {})).healthy, true)
  assert.ok(plugin.requests.every((r) => r.url.startsWith('https://memory.example.org:8443/')))
  const next = memory(Object.fromEntries(plugin.storage))
  assert.equal((await next.hook('memory.getStatus', {})).healthy, false)
  assert.equal(next.requests.length, 0)
})

test('a key entered before setup binds on the first Hindsight request', async () => {
  for (const endpoint of ['', 'incomplete']) {
    const plugin = memory()
    const status = () => plugin.hook('memory.getStatus', {})
    plugin.setSetting('endpoint', endpoint)
    await plugin.emit('settings.changed', { key: 'apiKey', secret: true, value: null })
    assert.equal(plugin.storage.has('keyOrigin'), false)
    plugin.setSetting('endpoint', 'https://first.example.org')
    plugin.setSetting('bankId', 'a/b')
    assert.equal((await status()).healthy, false)
    assert.equal(plugin.requests.length, 0)
    assert.equal(plugin.storage.has('keyOrigin'), false)
    plugin.setSetting('bankId', 'notes')
    plugin.setSetting('endpoint', 'https://notes.example.org')
    assert.equal((await status()).healthy, true)
    assert.equal(plugin.storage.get('keyOrigin'), 'https://notes.example.org')
    const count = plugin.requests.length
    assert.ok(count)
    plugin.setSetting('endpoint', 'https://other.example.org')
    assert.equal((await status()).healthy, false)
    assert.equal(plugin.requests.length, count)
  }
})
