#!/usr/bin/env node
// Use a dedicated environment and a persistent ledger. Do not install dependencies in this step.
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { advance, checkIndex, payload, sha256 } from './lib/plugin-index.mjs'
import { parseUniqueJSON } from './lib/plugin-json.mjs'

const string = { type: 'string' }
const { values: args } = parseArgs({ options: { input: string, state: string, out: string, sha256: string } })
if (!args.input || !args.state || !args.out || !args.sha256) {
  throw new Error('Usage: node scripts/sign-plugin-index.mjs --input <file> --sha256 <reviewed digest> --state <ledger> --out <new file>')
}
if (process.env.GITHUB_ACTIONS && process.env.GITHUB_REF !== 'refs/heads/main') {
  throw new Error('Sign on main only')
}
const data = readFileSync(args.input)
if (sha256(data) !== args.sha256) throw new Error('Prepared file changed after review')
const snapshot = parseUniqueJSON(data)
checkIndex(snapshot, parseUniqueJSON(readFileSync(new URL('../marketplace.lock.json', import.meta.url))))

const { indexVersion, entries } = snapshot
if (entries.some((row) => row.normalizedManifest.platform !== undefined)) {
  throw new Error('Platform 2 is preview-only until per-version review ships')
}
const lock = args.state + '.lock'
mkdirSync(lock, { mode: 0o700 })
try {
  const next = advance(parseUniqueJSON(readFileSync(args.state)), snapshot)
  const privateKey = createPrivateKey(process.env.MARKET_SIGNING_KEY_PEM ?? '')
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 signing key')
  const publicKey = createPublicKey(privateKey)
  const { x } = publicKey.export({ format: 'jwk' })
  if (Buffer.from(x, 'base64url').toString('base64') !== process.env.MARKET_PUBLIC_KEY) {
    throw new Error('Marketplace public key mismatch')
  }

  const signed = entries.map((row) => {
    const message = Buffer.from(payload(indexVersion, row))
    const bytes = sign(null, message, privateKey)
    if (!verify(null, message, publicKey, bytes)) throw new Error('Signature verification failed')
    const { id, version, current, status, packageSha256, manifestSha256, normalizedManifest } = row
    const pluginReview = { indexVersion, current, status, packageSha256, manifestSha256, signature: bytes.toString('base64') }
    return { id, version, pluginReview, normalizedManifest }
  })

  // Reserve before releasing any signature. A failed export may leave a gap, never reuse a number.
  const options = { flag: 'wx', mode: 0o600, flush: true }
  writeFileSync(lock + '/next', JSON.stringify(next) + '\n', options)
  renameSync(lock + '/next', args.state)
  writeFileSync(args.out, JSON.stringify({ indexVersion, entries: signed }) + '\n', options)
} finally {
  rmSync(lock, { recursive: true, force: true })
}
