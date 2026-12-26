import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

export const AVATAR_SAMPLES = 4
const CELL = 144
const STATES = ['idle', 'working', 'needs', 'paused', 'done']
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

function readPins(root) {
  const file = path.join(root, 'avatars.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
}

// Columns follow avatarPack.sample so the card can use its palette for each face.
// A pack may omit expressions other than idle.
function grid({ avatars, files }) {
  const faces = avatars.manifest.avatars.slice(0, AVATAR_SAMPLES)
  if (faces.length < AVATAR_SAMPLES) throw new Error('the preview needs four avatars')
  const hashes = new Map(files.map((file) => [file.path, file.sha256]))
  return STATES.map((state) => faces.map(({ states }) => hashes.get(states[state] ?? states.idle)))
}

// Native SVG rasterization can differ between CPUs. Render explicitly and pin both the
// ordered inputs and the result so a normal pack uses identical bytes on every platform.
export async function renderAvatarPreviews(client, entries, root) {
  const require = createRequire(path.join(client.root, 'package.json'))
  const { createCanvas, loadImage } = createRequire(require.resolve('pdfjs-dist/package.json'))('@napi-rs/canvas')
  const previous = readPins(root)
  const pins = {}
  mkdirSync(path.join(root, 'avatars'), { recursive: true })
  for (const entry of entries) {
    if (!entry.avatars) continue
    try {
      const rows = grid(entry)
      const sources = sha256(JSON.stringify(rows))
      const file = path.join(root, 'avatars', `${entry.slug}.webp`)
      const pin = previous[entry.slug]
      if (pin?.sources === sources && existsSync(file) && sha256(readFileSync(file)) === pin.sheet) {
        pins[entry.slug] = pin
        continue
      }
      const canvas = createCanvas(AVATAR_SAMPLES * CELL, STATES.length * CELL)
      const context = canvas.getContext('2d')
      for (const [y, row] of rows.entries()) {
        for (const [x, hash] of row.entries()) {
          const image = await loadImage(entry.data.get(hash))
          context.drawImage(image, x * CELL, y * CELL, CELL, CELL)
        }
      }
      const data = canvas.encodeSync('webp', 84)
      pins[entry.slug] = { sources, sheet: sha256(data) }
      writeFileSync(file, data)
    } catch (error) {
      throw new Error(`${entry.key}: ${error.message}`)
    }
  }
  writeFileSync(path.join(root, 'avatars.json'), JSON.stringify(pins, null, 2) + '\n')
}

/** Add only to the blob map. The version's file list and its lock digest stay unchanged. */
export function listingPreviews(root, entry, iconBase, checkPreviewImage) {
  const image = (name) => {
    const file = path.join(root, name)
    if (!existsSync(file)) throw new Error(`${name} is missing`)
    if (statSync(file).size > 512 * 1024) throw new Error(`${name} exceeds the 512 KiB icon limit`)
    const data = readFileSync(file)
    const type = 'image/webp'
    const checked = checkPreviewImage(data, type)
    if (!checked.ok) throw new Error(`${name} ${checked.reason}`)
    if (data.readUInt32LE(4) + 8 !== data.length) throw new Error(`${name} has an invalid WebP length`)
    const hash = sha256(data)
    entry.data.set(hash, data)
    return { url: `${iconBase}/${hash}.webp`, sha256: hash, type, width: checked.width, height: checked.height }
  }
  if (entry.theme) {
    // A CSS-only theme inherits both of the application's color schemes.
    const modes = entry.theme.modes.length ? entry.theme.modes : ['light', 'dark']
    return Object.fromEntries(modes.map((mode) => [mode, image(`themes/${mode}/${entry.slug}.webp`)]))
  }
  const avatars = image(`avatars/${entry.slug}.webp`)
  const pin = readPins(root)[entry.slug]
  if (pin?.sources !== sha256(JSON.stringify(grid(entry))) || pin.sheet !== avatars.sha256) {
    throw new Error('avatar preview is stale or changed, run node scripts/pack.mjs --render-avatars')
  }
  return { avatars }
}
