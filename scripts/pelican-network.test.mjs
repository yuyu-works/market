// YUYU_CODE_DIR=<client checkout> node --test scripts/pelican-network.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { openClient, withTransformTypes } from './lib/client.mjs'

withTransformTypes(import.meta.url)
const client = openClient(process.env.YUYU_CODE_DIR ?? resolve(import.meta.dirname, '../../yuyu-code'))
const { checkPluginNetworkTarget, publicLookup } = await client.load(
  'src/agent-host/plugin-runtime/network.ts',
)
const manifest = JSON.parse(readFileSync(new URL('../plugins/pelican-test/plugin.json', import.meta.url)))
const { permissions } = manifest.extensions['sh.kettu']

test('saved API URLs still use the public transport', () => {
  const protocols = { public: 'https:', custom: ['https:', 'http:'] }
  const route = (url) => checkPluginNetworkTarget(url, permissions, [url.origin], protocols)
  for (const host of [
    'api.openai.com',
    'api.anthropic.com',
    'generativelanguage.googleapis.com',
    'openrouter.ai',
  ]) {
    assert.equal(route(new URL('https://' + host)).custom, false)
  }
  assert.throws(() => route(new URL('https://localhost')))
  assert.throws(() => route(new URL('https://unlisted.example.org')))
})

test('direct connections filter every DNS answer before selecting a destination', async () => {
  // Use the client's actual lookup with a fake resolver. No DNS or socket traffic.
  const local = [
    '127.0.0.1',
    '10.0.0.1',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.1.1',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:192.168.1.1',
  ]
  const remote = '1.1.1.1'
  let answers = [...local, remote]
  const lookup = publicLookup((host, options, done) => {
    assert.equal(options.all, true)
    done(
      null,
      answers.map((address) => ({ address, family: isIP(address) })),
    )
  })
  const resolveAll = () =>
    new Promise((accept, reject) => {
      lookup('api.openai.com', { all: true }, (error, addresses) =>
        error ? reject(error) : accept(addresses),
      )
    })
  assert.deepEqual(await resolveAll(), [{ address: remote, family: 4 }])
  answers = local
  await assert.rejects(resolveAll(), { code: 'EACCES' })
})
