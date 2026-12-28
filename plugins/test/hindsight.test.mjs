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
