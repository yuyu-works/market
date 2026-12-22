// YUYU_CODE_DIR=<client checkout> node --test scripts/pelican-network.test.mjs
import assert from 'node:assert/strict'
import dns from 'node:dns'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { isIP } from 'node:net'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { openClient, withTransformTypes } from './lib/client.mjs'

withTransformTypes(import.meta.url)
const client = openClient(process.env.YUYU_CODE_DIR ?? resolve(import.meta.dirname, '../../yuyu-code'))
const { createCustomHttpTransport, createHttpsTransport, networkFetch } = await client.load(
  'src/agent-host/plugin-runtime/network.ts',
)
const manifest = JSON.parse(readFileSync(new URL('../plugins/pelican-test/plugin.json', import.meta.url)))
const { permissions } = manifest.extensions['sh.kettu']
const url = new URL('https://relay.example.org:8443/gateway/v1/chat/completions')

// Exercise the transport selected by the client for this manifest. Replace DNS and HTTPS
// before constructing either transport. No socket is opened and no credentials are used.
function simulate(t) {
  const addresses = []
  const requests = []
  let answers = []
  let redirect
  t.mock.method(dns, 'lookup', (host, options, done) => {
    assert.equal(host, url.hostname)
    assert.equal(options.all, true)
    done(null, answers.map((address) => ({ address, family: isIP(address) })))
  })
  t.mock.method(http, 'request', (target) => assert.fail(`${target.href} was requested over http`))
  t.mock.method(https, 'request', (target, options, respond) => {
    requests.push(target.href)
    const req = new EventEmitter()
    req.end = () => {
      const lookup = options.lookup ?? dns.lookup
      lookup(target.hostname, { all: true }, (error, candidates) => {
        if (error) return req.emit('error', error)
        addresses.push(...candidates.map((item) => item.address))
        const res = Object.assign(new EventEmitter(), {
          statusCode: 307,
          headers: { location: redirect },
        })
        respond(res)
        res.emit('end')
      })
    }
    return req
  })
  const call = networkFetch(createHttpsTransport(), {
    customOrigins: () => [url.origin],
    customTransport: createCustomHttpTransport(),
  })
  return {
    addresses,
    requests,
    send(ips, target = url.href, location = 'https://192.168.1.1/') {
      answers = ips
      redirect = location
      return call.run({ pluginId: manifest.name, permissions }, [target, { method: 'POST' }])
    },
  }
}

test('a saved gateway connects whether its name resolves to a public or a private address', async (t) => {
  // network.custom reaches the origins the user entered, "which may use `http://`, another port and
  // a local or private address" (network.fetch in the client's packages/plugin-api/index.d.ts).
  const transport = simulate(t)
  const answers = [
    '1.1.1.1', '127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.1.1',
    '::1', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1',
  ]
  for (const address of answers) {
    assert.equal((await transport.send([address])).status, 307, address)
  }
  assert.deepEqual(transport.addresses, answers)
})

test('a redirect from a saved gateway is returned, not followed', async (t) => {
  // To an address nobody saved, and to the saved origin itself.
  for (const location of ['https://192.168.1.1/', `${url.origin}/elsewhere`]) {
    await t.test(location, async (t) => {
      const transport = simulate(t)
      const reply = await transport.send(['1.1.1.1'], url.href, location)
      assert.equal(reply.status, 307)
      assert.equal(reply.headers.location, location)
      assert.deepEqual(transport.requests, [url.href])
    })
  }
})

test('an origin the user did not save is refused before any request', async (t) => {
  const transport = simulate(t)
  for (const [target, code] of [
    ['https://other.example.org/', 'permission_denied'],
    ['https://sub.relay.example.org:8443/', 'restricted'],
    ['https://192.168.1.1/', 'permission_denied'],
    ['https://127.0.0.1:8443/', 'restricted'],
    // The saved host on another port, on the default port and over http.
    ['https://relay.example.org:9443/gateway/v1/chat/completions', 'restricted'],
    ['https://relay.example.org/gateway/v1/chat/completions', 'permission_denied'],
    ['http://relay.example.org:8443/gateway/v1/chat/completions', 'restricted'],
  ]) {
    await assert.rejects(transport.send(['1.1.1.1'], target), { code }, target)
  }
  assert.deepEqual(transport.requests, [])
  assert.deepEqual(transport.addresses, [])
})
