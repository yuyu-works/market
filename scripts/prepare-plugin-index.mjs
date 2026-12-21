#!/usr/bin/env node
// Run without secrets, using the exact checkout that will verify the index.
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { openClient, withTransformTypes } from './lib/client.mjs'
import { checkIndex, sha256 } from './lib/plugin-index.mjs'
import { parseUniqueJSON, pluginReader } from './lib/plugin-json.mjs'

if (process.env.MARKET_SIGNING_KEY_PEM) throw new Error('Run the preparation step without the signing key')
withTransformTypes(import.meta.url)

const string = { type: 'string' }
const { values: args } = parseArgs({ options: { input: string, out: string, client: string, 'app-version': string } })
if (!args.input || !args.out || !args.client) {
  throw new Error('Usage: node scripts/prepare-plugin-index.mjs --input <file> --out <new file> --client <checkout> [--app-version <v>]')
}
const client = openClient(args.client)
if (client.dirty) throw new Error('Use a clean client checkout to prepare the index')
const plugins = await pluginReader(client, args['app-version'] ?? client.version)
const { entries, indexVersion } = parseUniqueJSON(readFileSync(args.input))
const prepared = {
  indexVersion,
  entries: entries.map(({ id, handle, slug, official, current, versions, version, status, packageSha256, manifest }) => {
    if (typeof manifest !== 'string') throw new Error('Expected the original plugin.json text')
    return {
      id, handle, slug, official, current, versions, version, status, packageSha256,
      ...plugins.normalize(manifest, version),
    }
  }),
}
checkIndex(prepared, parseUniqueJSON(readFileSync(new URL('../marketplace.lock.json', import.meta.url))))
const data = JSON.stringify(prepared) + '\n'
writeFileSync(args.out, data, { flag: 'wx', mode: 0o600 })
console.log(`Prepared index ${indexVersion} with client ${client.commit}. SHA-256 ${sha256(data)}`)
