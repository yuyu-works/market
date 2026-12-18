// A POSIX ustar archive of a folder, the same bytes on every run and every system: entries in
// byte order of their paths, one fixed time, mode, owner and group, and no compression (Node's
// zlib is Chromium's, whose output is not the same as other builds' for the same input).

import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const BLOCK = 512
const RECORD = BLOCK * 20

/** The archive of `dir` with its files under `root/`, every entry dated `mtime` (Unix seconds). */
export function tarFolder(dir, root, mtime) {
  const entries = []
  const visit = (folder, relative) => {
    for (const name of readdirSync(folder).sort(byBytes)) {
      const full = path.join(folder, name)
      const inside = `${relative}/${name}`
      const info = statSync(full)
      if (info.isDirectory()) {
        entries.push({ path: `${inside}/`, data: null })
        visit(full, inside)
      } else if (info.isFile()) {
        entries.push({ path: inside, data: readFileSync(full) })
      } else {
        throw new Error(`${full} is neither a file nor a folder`)
      }
    }
  }
  entries.push({ path: `${root}/`, data: null })
  visit(dir, root)
  entries.sort((a, b) => byBytes(a.path, b.path))
  const blocks = []
  for (const entry of entries) {
    blocks.push(header(entry.path, entry.data, mtime))
    if (entry.data) {
      blocks.push(entry.data)
      const rest = entry.data.length % BLOCK
      if (rest !== 0) blocks.push(Buffer.alloc(BLOCK - rest))
    }
  }
  blocks.push(Buffer.alloc(BLOCK * 2))
  const size = blocks.reduce((sum, block) => sum + block.length, 0)
  if (size % RECORD !== 0) blocks.push(Buffer.alloc(RECORD - (size % RECORD)))
  return Buffer.concat(blocks)
}

function byBytes(a, b) {
  return Buffer.compare(Buffer.from(a), Buffer.from(b))
}

function header(entryPath, data, mtime) {
  const block = Buffer.alloc(BLOCK)
  const { name, prefix } = split(entryPath)
  block.write(name, 0, 100, 'utf8')
  octal(block, 100, 8, data ? 0o644 : 0o755)
  octal(block, 108, 8, 0)
  octal(block, 116, 8, 0)
  octal(block, 124, 12, data ? data.length : 0)
  octal(block, 136, 12, mtime)
  block.fill(0x20, 148, 156)
  block.write(data ? '0' : '5', 156, 1, 'ascii')
  block.write('ustar\u000000', 257, 8, 'ascii')
  block.write(prefix, 345, 155, 'utf8')
  let sum = 0
  for (const byte of block) sum += byte
  block.write(`${sum.toString(8).padStart(6, '0')}\u0000 `, 148, 8, 'ascii')
  return block
}

/** A path as ustar holds it: up to 100 bytes, and up to 155 more before a slash. */
function split(entryPath) {
  if (Buffer.byteLength(entryPath) <= 100) return { name: entryPath, prefix: '' }
  const trimmed = entryPath.endsWith('/') ? entryPath.slice(0, -1) : entryPath
  for (let at = trimmed.indexOf('/'); at !== -1; at = trimmed.indexOf('/', at + 1)) {
    const prefix = trimmed.slice(0, at)
    const name = entryPath.slice(at + 1)
    if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100) return { name, prefix }
  }
  throw new Error(`${entryPath} is too long for a ustar archive`)
}

function octal(block, offset, length, value) {
  const text = value.toString(8).padStart(length - 1, '0')
  if (text.length > length - 1) throw new Error(`${value} does not fit a ustar field`)
  block.write(`${text}\u0000`, offset, length, 'ascii')
}
