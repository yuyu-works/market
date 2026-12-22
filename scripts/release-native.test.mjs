import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  checkIdentity,
  checkWindowsFiles,
  checkWindowsRun,
  copyToMirror,
  nextVersion,
  signingKeys,
} from './release-native.mjs'
import { releasePublicKey } from '../plugins/release-key.mjs'
import { buildAndSignChannelManifest as island } from '../plugins/dynamic-island/scripts/build-manifest.mjs'
import { buildAndSignChannelManifest as remote } from '../plugins/remote-desktop/scripts/build-manifest.mjs'

function temp(t) {
  const folder = mkdtempSync(join(tmpdir(), 'yuyu-native-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

test('rehearsal ignores the keychain, client checkout and key file, and uses a fresh key each time', (t) => {
  const folder = temp(t)
  const a = signingKeys(true, folder, join(folder, 'missing'))
  const b = signingKeys(true, folder, join(folder, 'missing'))
  assert.notEqual(a.publicKeyRawBase64, b.publicKeyRawBase64)
  const keys = join(folder, 'src/main')
  mkdirSync(keys, { recursive: true })
  const pem = join(folder, 'test.pem')
  writeFileSync(pem, a.privateKeyPem, { mode: 0o600 })
  const write = (current) =>
    writeFileSync(
      join(keys, 'update-keys.json'),
      JSON.stringify({
        release: { current, next: a.publicKeyRawBase64 },
      }),
    )
  write(b.publicKeyRawBase64)
  assert.throws(() => signingKeys(false, folder, pem), /release.current/)
  write('invalid')
  assert.throws(() => releasePublicKey(folder), /32-byte/)
  write(a.publicKeyRawBase64)
  assert.equal(signingKeys(false, folder, pem).publicKeyRawBase64, a.publicKeyRawBase64)
})

test('both standalone builders use the client table lazily and reject a stale release key', (t) => {
  const client = temp(t)
  const keys = signingKeys(true)
  mkdirSync(join(client, 'src/main'), { recursive: true })
  const table = join(client, 'src/main/update-keys.json')
  const binaryPath = join(client, 'fixture')
  writeFileSync(binaryPath, 'test')
  const previous = process.env.YUYU_CODE_DIR
  process.env.YUYU_CODE_DIR = client
  t.after(() => {
    if (previous === undefined) delete process.env.YUYU_CODE_DIR
    else process.env.YUYU_CODE_DIR = previous
  })
  for (const build of [island, remote]) {
    const options = {
      binaryPath,
      binaries: [{ platform: 'darwin', binaryPath }],
      privateKeyPem: keys.privateKeyPem,
    }
    writeFileSync(table, JSON.stringify({ release: { current: keys.publicKeyRawBase64 } }))
    const [entry] = build(options).releases
    assert.equal(entry.notarized, false)
    assert.equal(entry.publisher, '@yuyu-works')
    writeFileSync(
      table,
      JSON.stringify({ release: { current: signingKeys(true).publicKeyRawBase64 } }),
    )
    assert.throws(() => build(options), /does not match/)
  }
})

test('an update rehearsal raises the patch number and leaves a build number out', () => {
  assert.equal(nextVersion('1.0.6'), '1.0.7')
  assert.equal(nextVersion('1.1.2+2'), '1.1.3')
})

test('a new build joins its release on the mirror, where the manifest links to it', (t) => {
  const work = temp(t)
  const keys = signingKeys(true)
  const channel = join(work, 'native-plugins', 'sh.kettu.remote-desktop')
  const [mac, exe] = ['yuyu-remote-desktop-darwin-universal', 'yuyu-remote-desktop-win32-x64.exe']
  for (const version of ['1.1.2', '1.1.2+2']) {
    const folder = join(work, 'github', `remote-desktop-v${version}`)
    mkdirSync(folder, { recursive: true })
    for (const name of [mac, exe, 'LICENSE', 'manifest.json']) {
      writeFileSync(join(folder, name), `${name} of ${version}`)
    }
    copyToMirror(folder, channel, version)
    assert.throws(() => copyToMirror(folder, channel, version), /EEXIST/)
    const { releases } = remote({
      ...keys,
      version,
      binaries: [
        { platform: 'darwin', binaryPath: join(folder, mac) },
        { platform: 'win32', binaryPath: join(folder, exe) },
      ],
    })
    assert.equal(releases.length, 2)
    for (const { urls, sha256 } of releases) {
      const file = readFileSync(join(work, new URL(urls.mirror).pathname))
      assert.equal(createHash('sha256').update(file).digest('hex'), sha256)
    }
  }
  assert.deepEqual(readdirSync(channel), ['v1.1.2'])
  assert.deepEqual(readdirSync(join(channel, 'v1.1.2')).sort(), [
    'LICENSE',
    'LICENSE-b2',
    'manifest-b2.json',
    'manifest.json',
    'yuyu-remote-desktop-darwin-universal',
    'yuyu-remote-desktop-darwin-universal-b2',
    'yuyu-remote-desktop-win32-x64-b2.exe',
    'yuyu-remote-desktop-win32-x64.exe',
  ])
  const manifest = readFileSync(join(channel, 'v1.1.2', 'manifest.json'), 'utf8')
  assert.equal(manifest, 'manifest.json of 1.1.2')
})

test('only the requested Developer ID certificate on the Yuyu Code team is eligible', () => {
  const hash = 'A'.repeat(40)
  const line = `  1) ${hash} "Developer ID Application: Test (6HR7NG45WU)"`
  checkIdentity(hash.toLowerCase(), line)
  assert.throws(() => checkIdentity('B'.repeat(40), line))
  assert.throws(() => checkIdentity(hash, line.replace('6HR7NG45WU', '1234567890')))
  assert.throws(() =>
    checkIdentity(hash, line.replace('Developer ID Application', 'Apple Development')),
  )
})

test('Windows release input must be a successful dispatch for this target and main commit', () => {
  const run = {
    event: 'workflow_dispatch',
    workflowDatabaseId: 2,
    headSha: 'a'.repeat(40),
    headBranch: 'main',
    displayTitle: 'Native plugin remote-desktop-win-x64 from main',
    conclusion: 'success',
  }
  checkWindowsRun(run, 2, run.headSha, true)
  for (const change of [
    { event: 'pull_request' },
    { workflowDatabaseId: 3 },
    { headSha: 'stale' },
    { headBranch: 'dev', displayTitle: 'Native plugin remote-desktop-win-x64 from dev' },
    { displayTitle: 'Native plugin remote-desktop-mac from main' },
    { conclusion: 'failure' },
  ]) {
    assert.throws(() => checkWindowsRun({ ...run, ...change }, 2, run.headSha, true))
  }
})

test('Windows input needs matching notices, artifact name, checksum and an AMD64 PE header', (t) => {
  const folder = temp(t)
  const name = 'yuyu-remote-desktop-win32-x64.exe'
  const notices = join(folder, 'notices')
  writeFileSync(notices, 'test\n')
  writeFileSync(join(folder, 'THIRD_PARTY_NOTICES.md'), 'test\r\n')
  const fixture = Buffer.alloc(128)
  fixture.write('MZ')
  fixture.writeUInt32LE(64, 60)
  fixture.write('PE', 64)
  const write = (arch) => {
    fixture.writeUInt16LE(arch, 68)
    writeFileSync(join(folder, name), fixture)
    const checksum = createHash('sha256').update(fixture).digest('hex')
    writeFileSync(join(folder, 'SHA256SUMS'), `${checksum}  ${name}\n`)
  }
  const check = () => checkWindowsFiles(folder, name, notices)
  write(0xaa64)
  assert.throws(check, /x64/)
  write(0x8664)
  check()
  writeFileSync(notices, 'old')
  assert.throws(check, /notices/)
  writeFileSync(join(folder, name), 'modified')
  assert.throws(check, /checksum/)
})
