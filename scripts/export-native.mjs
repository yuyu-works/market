#!/usr/bin/env node
// Exports the two native plugins to a checkout of their public repository,
// github.com/yuyu-works/native-plugins, which holds their source as the AGPL asks: Dynamic Island,
// Remote Desktop and their tests as this repository has them, with native-public/'s README,
// NOTICE, LICENSE and CI at its root. Only files git tracks here are copied. Everything the
// checkout had besides .git goes first, so a file deleted here is deleted there too.
//
// Before copying it looks through what it would export for secrets and private details (keys,
// tokens, local paths and addresses) and stops on any. Names that must stay private cannot be
// written here, so it also reads them from the file $YUYU_PRIVATE_NAMES names, one regular
// expression a line, and says so when there is none.
//
//   node scripts/export-native.mjs <checkout of yuyu-works/native-plugins>
//   node scripts/export-native.mjs --audit      only the look, of what would be exported
//
// Then review `git -C <checkout> status` and commit there.

import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** What goes where: a folder or file here, and its path in the public repository. */
const SOURCES = [
  ['native-public', ''],
  ['plugins/release-key.mjs', 'release-key.mjs'],
  ['plugins/dynamic-island', 'dynamic-island'],
  ['plugins/remote-desktop', 'remote-desktop'],
  ['plugins/test/dynamic-island.test.mjs', 'test/dynamic-island.test.mjs'],
  ['plugins/test/remote-desktop.test.mjs', 'test/remote-desktop.test.mjs'],
  ['plugins/test/remote-desktop-notices.test.mjs', 'test/remote-desktop-notices.test.mjs'],
]

/** What must not be published, by what it looks like. */
const FINDINGS = [
  // The tests sign with a placeholder written as `-----BEGIN PRIVATE KEY-----\nTESTKEYDATA`.
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----(?!\\nTESTKEYDATA)/, 'a private key'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/, 'a GitHub token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'an AWS key'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'an API key'],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}/, 'a Slack token'],
  [/(?:^|[\s"'`(=])(?:\/Users\/|\/home\/[a-z]|[A-Z]:\\Users\\)/, 'a local path'],
  [/\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/, 'a Tailscale address'],
  [/\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/, 'a private address'],
]
const privateNames = process.env.YUYU_PRIVATE_NAMES
if (privateNames) {
  for (const line of readFileSync(privateNames, 'utf8').split('\n')) {
    if (line.trim()) FINDINGS.push([new RegExp(line.trim(), 'i'), 'a private name'])
  }
}

/** The files to export: [path here, path there, mode], from git's index. */
function exported() {
  const files = []
  for (const [from, to] of SOURCES) {
    const listed = execFileSync('git', ['ls-files', '-s', '-z', '--', from], { cwd: ROOT })
      .toString()
      .split('\0')
      .filter(Boolean)
    if (listed.length === 0) throw new Error(`git tracks nothing at ${from}`)
    for (const entry of listed) {
      const [info, path] = entry.split('\t')
      const mode = info.split(' ')[0]
      const rest = relative(from, path)
      files.push([path, rest ? join(to, rest) : to, mode])
    }
  }
  return files
}

/** What the look found, as `path: what` lines. */
function audit(files) {
  const found = []
  for (const [path] of files) {
    const bytes = readFileSync(join(ROOT, path))
    if (bytes.includes(0)) continue // a picture
    const text = bytes.toString('utf8')
    for (const [pattern, what] of FINDINGS) {
      const match = pattern.exec(text)
      if (match) {
        const line = text.slice(0, match.index).split('\n').length
        found.push(`${path}:${line}: ${what}`)
      }
    }
  }
  return found
}

const args = process.argv.slice(2)
const files = exported()
const found = audit(files)
if (found.length) {
  console.error(`Not exported, ${found.length} findings:\n${found.join('\n')}`)
  process.exit(1)
}
console.log(`${files.length} files, nothing found that must not be published`)
if (!privateNames) console.log('Private names not checked: set YUYU_PRIVATE_NAMES to their file')
if (args[0] === '--audit') process.exit(0)

const target = args[0]
if (!target || !existsSync(join(target, '.git'))) {
  console.error('usage: node scripts/export-native.mjs <checkout of yuyu-works/native-plugins>')
  process.exit(2)
}
for (const name of readdirSync(target)) {
  if (name !== '.git') rmSync(join(target, name), { recursive: true, force: true })
}
for (const [from, to, mode] of files) {
  const destination = join(target, to)
  mkdirSync(dirname(destination), { recursive: true })
  copyFileSync(join(ROOT, from), destination)
  chmodSync(destination, mode === '100755' ? 0o755 : 0o644)
}
console.log(`exported to ${target}; review git -C ${target} status, then commit there`)
