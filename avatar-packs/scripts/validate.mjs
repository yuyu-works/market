#!/usr/bin/env node
// Validates Kettu Bot avatar packs against the Tier 1 avatar-pack spec (SPEC.md).
// Usage:
//   node scripts/validate.mjs                     # validates packs/* and templates/starter-pack
//   node scripts/validate.mjs path/to/my-pack     # validates one or more explicit pack directories

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACKS_DIR = path.join(ROOT, 'packs')
const STARTER_DIR = path.join(ROOT, 'templates', 'starter-pack')
const STATES = new Set(['idle', 'working', 'needs', 'paused', 'done'])
const MODES = new Set(['tinted', 'fullBleed'])
const PALETTES = new Set(['fox', 'slate', 'sage', 'indigo', 'amber', 'rose', 'cyan', 'plum'])
const PACK_ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/
const AVATAR_ID_RE = /^[a-z0-9](?:[a-z0-9_-]{0,46}[a-z0-9])?$/
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/
const MAX_PACK_BYTES = 5 * 1024 * 1024
const MAX_PACK_FILES = 150
const MAX_MANIFEST_BYTES = 128 * 1024
const MAX_IMAGE_BYTES = 128 * 1024
const MIN_DIM = 128
const MAX_DIM = 1024

function inspectBitmap(bytes) {
  const ascii = (at, text) => [...text].every((ch, i) => bytes[at + i] === ch.charCodeAt(0))
  const has = (end) => bytes.byteLength >= end
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (has(24) && ascii(0, '\x89PNG\r\n\x1a\n') && ascii(12, 'IHDR')) {
    return { type: 'image/png', width: view.getUint32(16), height: view.getUint32(20) }
  }
  if (has(16) && ascii(0, 'RIFF') && ascii(8, 'WEBP')) {
    if (has(30) && ascii(12, 'VP8 ') && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { type: 'image/webp', width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
    }
    if (has(25) && ascii(12, 'VP8L') && bytes[20] === 0x2f) {
      const bits = view.getUint32(21, true)
      return { type: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
    }
    if (has(30) && ascii(12, 'VP8X')) {
      const u24 = (at) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
      return { type: 'image/webp', width: u24(24) + 1, height: u24(27) + 1 }
    }
  }
  return null
}

function walkFiles(dir, base = '') {
  const out = []
  for (const name of readdirSync(dir)) {
    if (name === '.DS_Store') continue
    const abs = path.join(dir, name)
    const rel = base ? `${base}/${name}` : name
    const st = statSync(abs)
    if (st.isDirectory()) out.push(...walkFiles(abs, rel))
    else out.push({ rel, abs, size: st.size })
  }
  return out
}

function checkSvg(text, rel) {
  const trimmed = text.trim()
  if (!/<svg[\s>]/i.test(trimmed) || !/<\/svg>\s*$/i.test(trimmed)) return `${rel}: invalid <svg> root`
  if (/<!doctype|<!entity/i.test(trimmed)) return `${rel}: DOCTYPE/ENTITY forbidden`
  if (/<\s*(?:script|foreignobject|iframe|object|embed|audio|video|animate|set)\b/i.test(trimmed)) {
    return `${rel}: forbidden active/SMIL element`
  }
  if (/\son[a-z]+\s*=/i.test(trimmed)) return `${rel}: inline event handler forbidden`
  if (/(?:javascript|vbscript)\s*:/i.test(trimmed)) return `${rel}: script URI forbidden`
  if (/url\s*\(\s*['"]?\s*(?!#)/i.test(trimmed)) return `${rel}: external url() forbidden`
  const stripped = trimmed.replace(
    /\bxmlns(?::[a-z0-9_-]+)?\s*=\s*["']https?:\/\/www\.w3\.org\/(?:2000\/svg|1999\/xlink|XML\/1998\/namespace)["']/gi,
    '',
  )
  if (/https?:\/\/|file:\/\/|ftp:\/\//i.test(stripped)) return `${rel}: external URL forbidden`
  if (/\b(?:href|xlink:href)\s*=\s*["']\s*(?!#)/i.test(stripped)) return `${rel}: external href forbidden`
  return null
}

function validatePackDir(packDir, { requireFolderIdMatch = true } = {}) {
  const label = path.relative(ROOT, packDir) || path.basename(packDir)
  const slug = path.basename(packDir)
  const files = walkFiles(packDir)
  const totalBytes = files.reduce((s, f) => s + f.size, 0)
  const problems = []

  if (files.length > MAX_PACK_FILES) problems.push(`too many files: ${files.length} (max ${MAX_PACK_FILES})`)
  if (totalBytes > MAX_PACK_BYTES) problems.push(`too large: ${totalBytes} bytes (max ${MAX_PACK_BYTES})`)

  for (const f of files) {
    const lower = f.rel.toLowerCase()
    if (f.rel === 'avatars.json' || lower === 'readme.md' || lower === 'license' || lower === 'license.txt') {
      continue
    }
    if (!f.rel.startsWith('assets/')) {
      problems.push(`${f.rel}: files outside avatars.json / README.md / LICENSE must live under assets/`)
    }
  }

  let avatarCount = 0
  const usedStates = new Set()
  const manifestFile = files.find((f) => f.rel === 'avatars.json')
  if (!manifestFile) {
    problems.push('missing avatars.json')
  } else if (manifestFile.size > MAX_MANIFEST_BYTES) {
    problems.push(`avatars.json exceeds ${MAX_MANIFEST_BYTES / 1024} KB`)
  } else {
    const manifest = JSON.parse(readFileSync(manifestFile.abs, 'utf8'))
    if (manifest.format !== 1) problems.push(`format must be 1, got ${manifest.format}`)
    if (!PACK_ID_RE.test(manifest.id ?? '')) problems.push(`invalid pack id: ${manifest.id}`)
    if (requireFolderIdMatch && manifest.id !== slug) {
      problems.push(`pack id ${manifest.id} does not match folder ${slug}`)
    }
    if (typeof manifest.version !== 'string' || !SEMVER_RE.test(manifest.version)) {
      problems.push(`invalid SemVer version: ${manifest.version}`)
    }
    if (!manifest.name) problems.push('missing pack name')
    if (!Array.isArray(manifest.avatars) || manifest.avatars.length < 1 || manifest.avatars.length > 24) {
      problems.push('avatars must have 1..24 entries')
    } else {
      avatarCount = manifest.avatars.length
      const seen = new Set()
      for (const av of manifest.avatars) {
        if (!AVATAR_ID_RE.test(av.id ?? '') || seen.has(av.id)) {
          problems.push(`invalid/duplicate avatar id: ${av.id}`)
        }
        seen.add(av.id)
        if (!MODES.has(av.mode)) problems.push(`invalid mode for ${av.id}: ${av.mode}`)
        if (av.defaultPalette && !PALETTES.has(av.defaultPalette)) {
          problems.push(`invalid palette for ${av.id}: ${av.defaultPalette}`)
        }
        if (!av.states?.idle) problems.push(`${av.id}: missing idle state`)
        for (const [st, rel] of Object.entries(av.states ?? {})) {
          if (!STATES.has(st)) problems.push(`${av.id}: unknown state ${st}`)
          else usedStates.add(st)
          if (typeof rel !== 'string' || !rel.startsWith('assets/')) {
            problems.push(`${av.id}.${st}: asset path must start with assets/ (got ${rel})`)
            continue
          }
          const found = files.find((f) => f.rel === rel)
          if (!found) {
            problems.push(`${av.id}.${st}: missing file ${rel}`)
          } else {
            if (found.size === 0) problems.push(`${rel}: empty image file`)
            if (found.size > MAX_IMAGE_BYTES) problems.push(`${rel}: exceeds 128 KB (${found.size})`)
            if (rel.endsWith('.svg')) {
              const err = checkSvg(readFileSync(found.abs, 'utf8'), rel)
              if (err) problems.push(err)
            } else if (rel.endsWith('.png') || rel.endsWith('.webp')) {
              const info = inspectBitmap(readFileSync(found.abs))
              const expected = rel.endsWith('.png') ? 'image/png' : 'image/webp'
              if (!info || info.type !== expected) {
                problems.push(`${rel}: invalid ${expected} header`)
              } else if (info.width !== info.height) {
                problems.push(`${rel}: must be square (${info.width}x${info.height})`)
              } else if (info.width < MIN_DIM || info.width > MAX_DIM) {
                problems.push(`${rel}: dimensions out of range (${info.width}x${info.height})`)
              }
            } else {
              problems.push(`${rel}: unsupported image extension`)
            }
          }
        }
        if (av.rig !== undefined && av.rig !== null) {
          const rigBytes = Buffer.byteLength(JSON.stringify(av.rig), 'utf8')
          if (rigBytes > 28 * 1024) problems.push(`${av.id}.rig exceeds 28 KB (${rigBytes})`)
          if (av.rig.v !== 1 || !Array.isArray(av.rig.box) || av.rig.box.length !== 4 || !av.rig.body) {
            problems.push(`${av.id}.rig: invalid v/box/body structure`)
          }
          const checkShapes = (shapes) => {
            for (const s of shapes ?? []) {
              if (s?.k === 'sprite') {
                const found = files.find((f) => f.rel === s.asset)
                if (!found) problems.push(`${av.id}.rig: missing sprite asset ${s.asset}`)
                else if (s.asset.endsWith('.png') || s.asset.endsWith('.webp')) {
                  const info = inspectBitmap(readFileSync(found.abs))
                  if (!info || info.width !== info.height || info.width < MIN_DIM || info.width > MAX_DIM) {
                    problems.push(`${s.asset}: invalid square bitmap dimensions for rig sprite`)
                  }
                }
              }
            }
          }
          const checkParts = (parts) => {
            for (const p of parts ?? []) {
              checkShapes(p.shapes)
              checkParts(p.parts)
            }
          }
          checkShapes(av.rig.backdrop)
          checkShapes(av.rig.body?.shapes)
          checkParts(av.rig.parts)
          for (const list of Object.values(av.rig.accents ?? {})) {
            for (const a of list ?? []) checkShapes(a.shapes)
          }
        }
      }
    }
  }

  if (problems.length > 0) {
    console.error(`FAIL ${label}:\n  - ${problems.join('\n  - ')}`)
    return false
  }
  console.log(
    `OK   ${label}: ${avatarCount} avatars, ${usedStates.size}/5 states, ${files.length} files, ${(totalBytes / 1024).toFixed(1)} KB`,
  )
  return true
}

const cliArgs = process.argv.slice(2)
const targets =
  cliArgs.length > 0
    ? cliArgs.map((arg) => ({ dir: path.resolve(arg), requireFolderIdMatch: false }))
    : [
        ...readdirSync(PACKS_DIR)
          .sort()
          .map((slug) => path.join(PACKS_DIR, slug))
          .filter((d) => statSync(d).isDirectory())
          .map((dir) => ({ dir, requireFolderIdMatch: true })),
        ...(existsSync(STARTER_DIR) ? [{ dir: STARTER_DIR, requireFolderIdMatch: true }] : []),
      ]

let failures = 0
for (const target of targets) {
  if (!existsSync(target.dir) || !statSync(target.dir).isDirectory()) {
    console.error(`FAIL ${target.dir}: not a directory`)
    failures++
    continue
  }
  if (!validatePackDir(target.dir, { requireFolderIdMatch: target.requireFolderIdMatch })) {
    failures++
  }
}

process.exit(failures > 0 ? 1 : 0)
