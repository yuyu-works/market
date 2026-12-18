// The public export has no client checkout. Its builder also accepts an explicit public key.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export function releasePublicKey(
  client = process.env.YUYU_CODE_DIR ?? resolve(import.meta.dirname, '../../yuyu-code'),
) {
  const file = resolve(client, 'src/main/update-keys.json')
  const key = JSON.parse(readFileSync(file, 'utf8')).release?.current
  if (
    typeof key !== 'string' ||
    Buffer.from(key, 'base64').length !== 32 ||
    Buffer.from(key, 'base64').toString('base64') !== key
  ) {
    throw new Error('Expected a 32-byte Ed25519 release.current in the client update-keys.json')
  }
  return key
}

// Never copy a certificate subject or arbitrary signing metadata into a public channel.
/** @param {string | undefined} label @param {string} expected */
export function signingLabel(label, expected) {
  if (!label || label === expected) return expected
  if (label === 'Ad-hoc (unsigned)' || label === 'Yuyu Code (ad hoc)') return label
  throw new Error('Expected a public Yuyu Code signing label')
}
