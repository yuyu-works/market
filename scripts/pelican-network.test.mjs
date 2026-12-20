// YUYU_CODE_DIR=<client checkout> node --test scripts/pelican-network.test.mjs
import assert from 'node:assert/strict'
import dns from 'node:dns'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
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
  let answers = []
  t.mock.method(dns, 'lookup', (host, options, done) => {
    assert.equal(host, url.hostname)
    assert.equal(options.all, true)
    done(null, answers.map((address) => ({ address, family: isIP(address) })))
  })
  t.mock.method(https, 'request', (target, options, respond) => {
    assert.equal(target.href, url.href)
    const req = new EventEmitter()
    req.end = () => {
      const lookup = options.lookup ?? dns.lookup
      lookup(target.hostname, { all: true }, (error, candidates) => {
        if (error) return req.emit('error', error)
        addresses.push(...candidates.map((item) => item.address))
        const res = Object.assign(new EventEmitter(), {
          statusCode: 307,
          headers: { location: 'https://192.168.1.1/' },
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
    send(ips, target = url.href) {
      answers = ips
      return call.run({ pluginId: manifest.name, permissions }, [target, { method: 'POST' }])
    },
  }
}

test('a saved custom origin works, a redirect stays a response and an unsaved origin is denied', async (t) => {
  const transport = simulate(t)
  const reply = await transport.send(['1.1.1.1'])
  assert.equal(reply.status, 307)
  await assert.rejects(transport.send(['1.1.1.1'], 'https://other.example.org'))
  assert.deepEqual(transport.addresses, ['1.1.1.1'])
})

test('direct connections to a saved gateway reject private DNS answers', async (t) => {
  const transport = simulate(t)
  const local = [
    '0.0.0.0', '127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.1.1', '224.0.0.1',
    '::', '::1', 'fc00::1', 'fd00::1', 'fe80::1', 'ff02::1', '::ffff:192.168.1.1',
  ]
  const remote = '1.1.1.1'
  await transport.send([remote])
  await transport.send([...local, remote])
  const denied = await transport.send(local).then(() => false, () => true)
  assert.deepEqual({ denied, addresses: transport.addresses }, { denied: true, addresses: [remote, remote] })
})
