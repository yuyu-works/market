#!/usr/bin/env node
// Run on the signing Mac. Nothing here publishes a release or writes a private key.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto'
import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { releasePublicKey } from '../plugins/release-key.mjs'
import { buildAndSignChannelManifest as islandManifest } from '../plugins/dynamic-island/scripts/build-manifest.mjs'
import {
  buildAndSignChannelManifest as remoteManifest,
  mirrorPath,
} from '../plugins/remote-desktop/scripts/build-manifest.mjs'

const root = resolve(import.meta.dirname, '..')
const repo = 'yuyu-works/market'
const workflow = 'native-plugins.yml'
const target = 'remote-desktop-win-x64'
const island = 'dynamic-island'
const remote = 'remote-desktop'
const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
const writeJson = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

function run(command, args, show = false) {
  try {
    return execFileSync(command, args, {
      cwd: root,
      encoding: 'utf8',
      stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    })?.trim()
  } catch (error) {
    // Tool diagnostics can contain the certificate holder's name.
    if (['security', 'codesign', 'xcrun'].includes(command)) {
      throw new Error(`${command} ${args[0]} failed (exit ${error.status})`)
    }
    throw error
  }
}

const gh = (...args) => run('gh', [...args, '-R', repo])
const git = (...args) => run('git', args)

export function signingKeys(
  dryRun,
  client,
  keyFile = join(homedir(), '.yuyu-code-keys/release-current.pem'),
) {
  const privateKey = dryRun
    ? generateKeyPairSync('ed25519').privateKey
    : createPrivateKey(readFileSync(keyFile))
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Expected an Ed25519 release key')
  const { x } = createPublicKey(privateKey).export({ format: 'jwk' })
  const publicKeyRawBase64 = Buffer.from(x, 'base64url').toString('base64')
  if (!dryRun && publicKeyRawBase64 !== releasePublicKey(client)) {
    throw new Error('The signing key does not match release.current in the client checkout')
  }
  return { publicKeyRawBase64, privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }) }
}

export function checkWindowsRun(run, workflowId, commit, requireMain) {
  if (
    !workflowId ||
    run.workflowDatabaseId !== workflowId ||
    run.event !== 'workflow_dispatch' ||
    run.headSha !== commit ||
    run.conclusion !== 'success' ||
    (requireMain && run.headBranch !== 'main') ||
    run.displayTitle !== `Native plugin ${target} from ${run.headBranch}`
  ) {
    throw new Error('Expected a successful Windows build from native-plugins.yml for this commit')
  }
}

export function checkWindowsFiles(folder, name, notices) {
  const bytes = readFileSync(join(folder, name))
  const sum = readFileSync(join(folder, 'SHA256SUMS'), 'utf8').trim()
  if (sum !== `${sha256(bytes)}  ${name}` && sum !== `${sha256(bytes)} *${name}`) {
    throw new Error('Windows artifact checksum mismatch')
  }
  const pe = bytes.length >= 64 ? bytes.readUInt32LE(60) : -1
  if (
    bytes.toString('ascii', 0, 2) !== 'MZ' ||
    pe < 64 ||
    pe + 6 > bytes.length ||
    bytes.readUInt32LE(pe) !== 0x4550 ||
    bytes.readUInt16LE(pe + 4) !== 0x8664
  ) {
    throw new Error('Expected a Windows x64 executable')
  }
  const text = (path) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
  if (text(join(folder, 'THIRD_PARTY_NOTICES.md')) !== text(notices)) {
    throw new Error('Windows notices do not match this checkout')
  }
}

async function windowsBuild(work, runId, commit, dryRun) {
  const workflows = JSON.parse(gh('workflow', 'list', '--json', 'id,path'))
  const id = workflows.find((item) => item.path === `.github/workflows/${workflow}`)?.id
  if (!id) throw new Error('Missing native-plugins.yml')
  if (!runId) {
    if (dryRun) throw new Error('A rehearsal cannot dispatch a Windows build')
    const matches = () =>
      JSON.parse(
        gh(
          'run',
          'list',
          '-w',
          workflow,
          '--commit',
          commit,
          '--branch',
          'main',
          '--event',
          'workflow_dispatch',
          '--json',
          'databaseId,displayTitle',
        ),
      ).filter((item) => item.displayTitle === `Native plugin ${target} from main`)
    const previous = new Set(matches().map((item) => item.databaseId))
    const url = gh('workflow', 'run', workflow, '--ref', 'main', '-f', `target=${target}`)
    runId = url.match(/\/actions\/runs\/(\d+)\/?$/)?.[1]
    // Some gh versions dispatch without printing the run URL.
    for (let attempt = 0; !runId && attempt < 20; attempt++) {
      await delay(3000)
      const fresh = matches().filter((item) => !previous.has(item.databaseId))
      if (fresh.length > 1) throw new Error('Multiple new Windows runs. Pass --windows-run <id>')
      runId = fresh[0]?.databaseId.toString()
    }
    if (!runId) {
      throw new Error(
        'No run URL returned. Find the run with gh run list -R yuyu-works/market -w native-plugins.yml and pass --windows-run <id>',
      )
    }
    run('gh', ['run', 'watch', runId, '--exit-status', '--compact', '-R', repo], true)
  }
  const info = JSON.parse(
    gh(
      'run',
      'view',
      runId,
      '--json',
      'workflowDatabaseId,event,headSha,headBranch,displayTitle,conclusion',
    ),
  )
  checkWindowsRun(info, id, commit, !dryRun)
  const folder = join(work, 'windows')
  gh('run', 'download', runId, '-n', `native-${target}-${commit.slice(0, 7)}`, '-D', folder)
  const src = join(root, 'plugins', remote)
  const name = json(join(src, 'native-plugin.json')).assets.win32.assetName
  checkWindowsFiles(folder, name, join(src, 'THIRD_PARTY_NOTICES.md'))
  return join(folder, name)
}

export function checkIdentity(hash, identities) {
  if (
    !/^[a-f0-9]{40}$/i.test(hash) ||
    !identities.split('\n').some((line) => {
      const match =
        /^\s*\d+\)\s+([A-F0-9]{40})\s+"Developer ID Application: .+ \(6HR7NG45WU\)"\s*$/i.exec(line)
      return match && match[1].toUpperCase() === hash.toUpperCase()
    })
  )
    throw new Error('Expected the Developer ID Application SHA-1 for team 6HR7NG45WU')
}

function macIdentity(dryRun) {
  if (dryRun) return { hash: '-' }
  const hash = process.env.CSC_NAME?.trim()
  const profile = process.env.APPLE_KEYCHAIN_PROFILE?.trim()
  if (!hash || !profile) throw new Error('Set CSC_NAME (SHA-1) and APPLE_KEYCHAIN_PROFILE')
  checkIdentity(hash, run('security', ['find-identity', '-v', '-p', 'codesigning']))
  run('xcrun', ['notarytool', 'history', '--keychain-profile', profile])
  return { hash, profile }
}

function signMac(file, slug, { hash, profile }, work) {
  const id =
    slug === remote ? 'com.anzhiyu.yuyucode.remote-desktop.helper' : 'com.anzhiyu.yuyucode.island'
  const flags = hash === '-' ? ['--timestamp=none'] : ['--options', 'runtime', '--timestamp']
  run('codesign', ['--force', '--sign', hash, '--identifier', id, ...flags, file])
  run('codesign', ['--verify', '--strict', '--all-architectures', file])
  const details = spawnSync('codesign', ['--display', '--verbose=2', file], { encoding: 'utf8' })
  const expected = hash === '-' ? /^Signature=adhoc$/m : /flags=0x[0-9a-f]+\([^)]*\bruntime\b/
  if (details.status !== 0 || !expected.test(details.stderr))
    throw new Error(`Unexpected signature: ${slug}`)
  if (hash === '-') return { notarized: false, signingIdentity: 'Yuyu Code (ad hoc)' }

  run('codesign', [
    '--verify',
    '--all-architectures',
    '-R',
    `=anchor apple generic and certificate leaf = H"${hash}"`,
    file,
  ])
  const zip = join(work, `${slug}.zip`)
  run('ditto', ['-c', '-k', '--keepParent', file, zip])
  const result = JSON.parse(
    run('xcrun', [
      'notarytool',
      'submit',
      zip,
      '--wait',
      '--keychain-profile',
      profile,
      '--output-format',
      'json',
    ]),
  )
  if (result.status !== 'Accepted')
    throw new Error(`Notarization failed for ${slug} (${result.id})`)
  return { notarized: true }
}

function checkCheckout(commit) {
  if (
    git('rev-parse', 'HEAD') !== commit ||
    git('status', '--porcelain', '--', 'plugins', 'native-public', 'scripts', '.github')
  ) {
    throw new Error('The release sources changed during the build')
  }
}

// Stops at a file that is there already: every build stays on the mirror.
export function copyToMirror(folder, channel, version) {
  for (const name of readdirSync(folder)) {
    const file = join(channel, mirrorPath(version, name))
    mkdirSync(dirname(file), { recursive: true })
    copyFileSync(join(folder, name), file, constants.COPYFILE_EXCL)
  }
}

// Writes github/<tag>/ with the files of each release, and native-plugins/ as the mirror has them.
function stage({ sources, dest, keys, identity, windows, work, commit }) {
  const builds = []
  for (const slug of [island, remote]) {
    const src = join(sources, slug)
    const meta = json(join(src, 'native-plugin.json'))
    const channel = join(dest, 'native-plugins', meta.id)
    const folder = join(dest, 'github', `${slug}-v${meta.version}`)
    const name = slug === island ? meta.assetName : meta.assets.darwin.assetName
    const binaryPath = join(folder, name)
    run(process.execPath, [join(src, 'build.mjs'), folder, '--universal', '--name', name], true)
    const archs = run('lipo', ['-archs', binaryPath]).split(/\s+/)
    if (!archs.includes('arm64') || !archs.includes('x86_64'))
      throw new Error(`Not universal: ${name}`)
    for (const file of ['LICENSE', 'NOTICE.md']) {
      copyFileSync(join(root, 'native-public', file), join(folder, file))
    }
    const license = slug === island ? 'assets/MARKS-LICENSES.txt' : 'THIRD_PARTY_NOTICES.md'
    copyFileSync(join(src, license), join(folder, basename(license)))
    if (slug === remote && windows) copyFileSync(windows, join(folder, meta.assets.win32.assetName))
    builds.push({ slug, src, version: meta.version, channel, folder, binaryPath })
  }
  for (const { slug, src, version, channel, folder, binaryPath } of builds) {
    if (commit) checkCheckout(commit)
    const signed = signMac(binaryPath, slug, identity, work)
    const options = { ...keys, metaPath: join(src, 'native-plugin.json') }
    const binaries = [{ platform: 'darwin', binaryPath, ...signed }]
    if (slug === remote && windows) {
      binaries.push({
        platform: 'win32',
        binaryPath: join(folder, basename(windows)),
        notarized: false,
      })
    }
    const manifest =
      slug === island
        ? islandManifest({ ...options, binaryPath, ...signed })
        : remoteManifest({ ...options, binaries })
    writeJson(join(folder, 'manifest.json'), manifest)
    copyToMirror(folder, channel, version)
    mkdirSync(join(channel, 'latest'))
    writeJson(join(channel, 'latest', 'manifest.json'), manifest)
  }
}

// Raise the patch number and drop a build number, which Remote Desktop does not report.
export const nextVersion = (version) =>
  version.replace(/(\d+)(\+\d+)?$/, (_, patch) => String(Number(patch) + 1))

// Build an actual second version in a private copy, with both helpers reporting the new version.
function nextSources(work) {
  const sources = join(work, 'next-src')
  for (const slug of [island, remote]) {
    const src = join(sources, slug)
    for (const path of git('ls-files', '-z', '--', `plugins/${slug}`).split('\0').filter(Boolean)) {
      const file = join(sources, path.slice('plugins/'.length))
      mkdirSync(dirname(file), { recursive: true })
      copyFileSync(join(root, path), file)
    }
    const metaFile = join(src, 'native-plugin.json')
    const meta = json(metaFile)
    const old = meta.version
    meta.version = nextVersion(old)
    writeJson(metaFile, meta)
    const files = slug === island ? ['Sources/Protocol.swift'] : ['Cargo.toml', 'Cargo.lock']
    for (const file of files) {
      const path = join(src, file)
      const text = readFileSync(path, 'utf8')
      const updated =
        file === 'Cargo.lock'
          ? text.replace(
              /(name = "(?:rd-abr|rd-ipc|rd-protocol|yuyu-remote-desktop)"\r?\nversion = )"[^"]+"/g,
              (_, prefix) => `${prefix}"${meta.version}"`,
            )
          : text.replace(`"${old}"`, `"${meta.version}"`)
      if (updated === text) throw new Error(`No version in ${file}`)
      writeFileSync(path, updated)
    }
  }
  return sources
}

async function main() {
  const { values } = parseArgs({
    options: {
      'dry-run': { type: 'boolean' },
      release: { type: 'boolean' },
      out: { type: 'string' },
      'windows-run': { type: 'string' },
      'with-update': { type: 'boolean' },
    },
  })
  const dryRun = Boolean(values['dry-run'])
  const runId = values['windows-run']
  if (
    dryRun === Boolean(values.release) ||
    !values.out ||
    (runId !== undefined && !/^\d+$/.test(runId)) ||
    (!dryRun && values['with-update'])
  ) {
    throw new Error(
      'Usage: node scripts/release-native.mjs (--dry-run [--with-update] | --release) [--windows-run ID] --out NEW_DIR',
    )
  }
  if (process.platform !== 'darwin') throw new Error('Run on the signing Mac')
  const out = resolve(values.out)
  if (existsSync(out)) throw new Error('Choose a new output directory')
  const commit = git('rev-parse', 'HEAD')
  if ((!dryRun || runId) && git('status', '--porcelain'))
    throw new Error('Use a clean market checkout')
  if (
    !dryRun &&
    git('ls-remote', `git@github.com:${repo}.git`, 'refs/heads/main').split(/\s/)[0] !== commit
  ) {
    throw new Error('Release from the current market main commit')
  }
  const keys = signingKeys(dryRun)
  const identity = macIdentity(dryRun)
  run(process.execPath, ['scripts/export-native.mjs', '--audit'], true)
  run(process.execPath, ['plugins/remote-desktop/scripts/third-party-notices.mjs', '--check'], true)
  mkdirSync(dirname(out), { recursive: true })
  const work = mkdtempSync(join(dirname(out), '.native-'))
  try {
    const dest = join(work, 'site')
    const windows = dryRun && !runId ? null : await windowsBuild(work, runId, commit, dryRun)
    if (!windows) console.log('Rehearsal: macOS only. No Windows workflow dispatched.')
    stage({
      sources: join(root, 'plugins'),
      dest,
      keys,
      identity,
      windows,
      work,
      commit: dryRun && !windows ? undefined : commit,
    })
    if (dryRun) writeJson(join(dest, 'rehearsal.json'), { publicKey: keys.publicKeyRawBase64 })
    if (values['with-update']) {
      stage({ sources: nextSources(work), dest: join(dest, 'next'), keys, identity, work })
    }
    renameSync(dest, out)
    console.log(`${dryRun ? 'Ad hoc rehearsal' : 'Release'} staged in ${out}. Nothing published.`)
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
