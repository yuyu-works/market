#!/usr/bin/env node
// Checks a running service against a data package with the client's own API client and install
// checks, the same check scripts/pack.mjs runs on the reference handler: for the account service's
// implementation of docs/data-package.md.
//
//   node scripts/check-server.mjs <service base, such as http://127.0.0.1:8080> [--package <dir>]
//        [--client <yuyu-code checkout>] [--token <access token>]
//
// The base is what the client puts before /api/v1/marketplace. The package defaults to
// dist/marketplace. With --token it also counts an install and sends a report, which a real
// service records, so give it a test account's token on a test service.

import path from 'node:path'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { openClient, withTransformTypes } from './lib/client.mjs'
import { verifyPackage } from './lib/verify.mjs'

withTransformTypes(import.meta.url)

const REPO = path.resolve(import.meta.dirname, '..')
const { values, positionals } = parseArgs({
  options: {
    package: { type: 'string', default: path.join(REPO, 'dist', 'marketplace') },
    client: { type: 'string' },
    token: { type: 'string' },
  },
  allowPositionals: true,
})
if (positionals.length !== 1) {
  console.error('Usage: node scripts/check-server.mjs <service base> [--package <dir>] [--client <dir>] [--token <token>]')
  process.exit(2)
}
const base = positionals[0].replace(/\/+$/, '')
const dir = path.resolve(values.package)
const client = openClient(values.client ?? process.env.YUYU_CODE_DIR ?? path.join(REPO, '..', 'yuyu-code'))
const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
const keys = new Map(manifest.listings.map((entry) => [entry.id, entry.key]))
const { items } = JSON.parse(readFileSync(path.join(dir, 'directory.json'), 'utf8'))
const expected = new Map(items.map((listing) => [listing.id, { key: keys.get(listing.id), listing }]))

const { problems, read } = await verifyPackage({
  client,
  appVersion: manifest.client.appVersion,
  expected,
  base,
  fetch: (url, init) => fetch(url, init),
  token: values.token ?? null,
})
// A service counts installs; the package says 0, so another number is no difference.
const shown = problems.filter((problem) => !/reads the listing's installs as \d+, not 0$/.test(problem))
if (shown.length > 0) {
  console.error(`${base} differs from the package in ${shown.length} way${shown.length === 1 ? '' : 's'}:`)
  for (const problem of shown) console.error(`  ${problem}`)
  process.exit(1)
}
console.log(
  `${base} answers as the package says: ${read.requests} requests, ${read.pages} directory pages, ${read.files} files, ${read.icons} icons, ${read.installs} versions installed${values.token ? '' : '; the signed-in endpoints were not tried without --token'}.`,
)
