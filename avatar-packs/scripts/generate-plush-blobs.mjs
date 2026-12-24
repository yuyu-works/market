#!/usr/bin/env node
// Generates the official @kettu-labs "Plush Blobs" Bot avatar pack (12 original fuzzy plush
// characters x 5 expressive states = 60 crisp 256x256 WebP images, MIT licensed).
// Renders at 512x512 via analytic SDF 3D pillow lighting + multi-pass combed micro-fur fibers +
// sculpted cream wool-felt eyes, then Lanczos-downsamples to 256x256 WebP via cwebp/ffmpeg.

import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACK_DIR = path.join(ROOT, 'packs', 'plush-blobs')
const ASSETS_DIR = path.join(PACK_DIR, 'assets')
const STATES = ['idle', 'working', 'needs', 'paused', 'done']
const SIZE = 512 // Supersampled 2x render size -> downsampled to 256x256 WebP

// ---------------------------------------------------------------------------
// Seeded PRNG + smooth 2D value noise for organic fur flow & felt texture
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function noise2(x, y, seed) {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx)
  const uy = fy * fy * (3 - 2 * fy)
  const a = hash2(ix, iy, seed)
  const b = hash2(ix + 1, iy, seed)
  const c = hash2(ix, iy + 1, seed)
  const d = hash2(ix + 1, iy + 1, seed)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}

function fbm(x, y, seed) {
  return (
    noise2(x, y, seed) * 0.55 +
    noise2(x * 2.13 + 7.1, y * 2.13 - 3.4, seed + 17) * 0.3 +
    noise2(x * 4.31 - 2.2, y * 4.31 + 5.7, seed + 31) * 0.15
  )
}

// ---------------------------------------------------------------------------
// Color utilities
// ---------------------------------------------------------------------------
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}

function mixRgb(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

function rgbToHsl(r, g, b) {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  let h = 0
  let s = 0
  const l = (max + min) / 2
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
    else if (max === g) h = ((b - r) / d + 2) / 6
    else h = ((r - g) / d + 4) / 6
  }
  return [h, s, l]
}

function hslToRgb(h, s, l) {
  h = ((h % 1) + 1) % 1
  s = clamp(s, 0, 1)
  l = clamp(l, 0, 1)
  if (s === 0) {
    const v = l * 255
    return [v, v, v]
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const hue = (t) => {
    t = ((t % 1) + 1) % 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255]
}

// ---------------------------------------------------------------------------
// Analytic Signed Distance Fields (SDF) for our 12 plush shapes (in normalized [-1, 1] units)
// ---------------------------------------------------------------------------
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

function sdCircle(x, y, cx, cy, r) {
  return Math.hypot(x - cx, y - cy) - r
}

function sdBox(x, y, bx, by, r = 0) {
  const qx = Math.abs(x) - bx + r
  const qy = Math.abs(y) - by + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}

function sdSegment(x, y, ax, ay, bx, by) {
  const pax = x - ax
  const pay = y - ay
  const bax = bx - ax
  const bay = by - ay
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1)
  return Math.hypot(pax - bax * h, pay - bay * h)
}

function sdPolygon(x, y, verts) {
  let d = Infinity
  let s = 1
  const n = verts.length
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [vx, vy] = verts[i]
    const [wx, wy] = verts[j]
    const ex = wx - vx
    const ey = wy - vy
    const px = x - vx
    const py = y - vy
    const h = clamp((px * ex + py * ey) / (ex * ex + ey * ey), 0, 1)
    const bx = px - ex * h
    const by = py - ey * h
    d = Math.min(d, bx * bx + by * by)
    const c1 = y >= vy
    const c2 = y < wy
    const c3 = ex * py > ey * px
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s *= -1
  }
  return s * Math.sqrt(d)
}

function regularVerts(sides, r, startDeg, oy = 0) {
  return Array.from({ length: sides }, (_, i) => {
    const a = ((startDeg + (i * 360) / sides) * Math.PI) / 180
    return [Math.cos(a) * r, Math.sin(a) * r + oy]
  })
}

const TRI_VERTS = regularVerts(3, 0.96, -90, 0.16)
const HEX_VERTS = regularVerts(6, 0.86, 0, 0)
const DIA_VERTS = regularVerts(4, 0.92, -90, 0)

function shapeSdf(shapeId, x, y) {
  if (shapeId === 'circle') {
    return Math.hypot(x, y) - 0.92
  }
  if (shapeId === 'squircle') {
    // Smooth superellipse approximation
    const p = 4.2
    const v = Math.pow(Math.abs(x), p) + Math.pow(Math.abs(y), p)
    const r = Math.pow(v, 1 / p)
    return (r - 0.93) * 0.94
  }
  if (shapeId === 'triangle') {
    return sdPolygon(x, y, TRI_VERTS) - 0.24
  }
  if (shapeId === 'hexagon') {
    return sdPolygon(x, y, HEX_VERTS) - 0.17
  }
  if (shapeId === 'diamond') {
    return sdPolygon(x, y, DIA_VERTS) - 0.21
  }
  if (shapeId === 'capsule') {
    return sdSegment(x, y, -0.34, 0, 0.34, 0) - 0.66
  }
  if (shapeId === 'pebble') {
    const a = Math.atan2(y, x)
    const r = Math.hypot(x, y)
    const target = 0.91 * (0.97 + 0.08 * Math.cos(2 * a + 0.45) + 0.045 * Math.cos(3 * a + 2.05))
    return (r - target) * 0.92
  }
  if (shapeId === 'droplet') {
    // Smooth convex rounded teardrop: linear radius taper between top tip circle and bottom belly circle
    const ay = -0.62
    const by = 0.28
    const ra = 0.16
    const rb = 0.68
    const t = clamp((y - ay) / (by - ay), 0, 1)
    const cySeg = ay + (by - ay) * t
    const rSeg = ra + (rb - ra) * Math.pow(t, 0.88)
    return Math.hypot(x, y - cySeg) - rSeg
  }
  if (shapeId === 'ghost') {
    const dome = sdCircle(x, y, 0, -0.1, 0.84)
    const body = sdBox(x, y - 0.26, 0.84, 0.44, 0.06)
    let d = Math.min(dome, body)
    // 3 plump rounded hem lobes
    const l1 = sdCircle(x, y, -0.56, 0.65, 0.28)
    const l2 = sdCircle(x, y, 0.0, 0.67, 0.28)
    const l3 = sdCircle(x, y, 0.56, 0.65, 0.28)
    d = smin(d, l1, 0.08)
    d = smin(d, l2, 0.08)
    d = smin(d, l3, 0.08)
    return d
  }
  if (shapeId === 'cloud') {
    const blobs = [
      [-0.44, 0.16, 0.5],
      [0.44, 0.16, 0.48],
      [0.0, 0.24, 0.58],
      [-0.24, -0.26, 0.45],
      [0.27, -0.21, 0.41],
    ]
    let d = Infinity
    for (const [bx, by, br] of blobs) {
      d = smin(d, sdCircle(x, y, bx, by, br), 0.14)
    }
    return d
  }
  if (shapeId === 'octopus') {
    const head = sdCircle(x, y, 0, -0.18, 0.72)
    let d = head
    const lobes = [
      [-0.72, 0.52, 0.24],
      [-0.25, 0.65, 0.25],
      [0.25, 0.65, 0.25],
      [0.72, 0.52, 0.24],
    ]
    for (const [lx, ly, lr] of lobes) {
      d = smin(d, sdCircle(x, y, lx, ly, lr), 0.14)
    }
    const waist = sdBox(x, y - 0.18, 0.58, 0.34, 0.12)
    return smin(d, waist, 0.12)
  }
  // jellyfish
  const dome = sdCircle(x, y, 0, 0.08, 0.86)
  const clip = y - 0.3
  let d = Math.max(dome, clip - 0.04)
  d = smin(d, sdBox(x, y - 0.08, 0.84, 0.24, 0.16), 0.06)
  // Actually cleanly construct dome + 5 round ruffles
  const upper = Math.max(sdCircle(x, y, 0, 0.16, 0.9), y - 0.28)
  d = upper
  for (let i = 0; i < 5; i++) {
    const rx = -0.68 + i * 0.34
    d = smin(d, sdCircle(x, y, rx, 0.36, 0.22), 0.07)
  }
  return d
}

// ---------------------------------------------------------------------------
// Minimal PNG encoder (for clean pipe into cwebp / ffmpeg)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([len, tag, data, crc])
}
function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4))
  for (let y = 0; y < height; y++) {
    const dst = y * (1 + width * 4)
    raw[dst] = 0
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), dst + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6 // RGBA
  const idat = deflateSync(raw, { level: 6 })
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

// ---------------------------------------------------------------------------
// Plush RGBA Renderer (512x512): 3D pillow shading + 32,000 micro-fur strands + 3D felt eyes
// ---------------------------------------------------------------------------
function blendPixel(buf, w, h, x, y, r, g, b, a) {
  if (x < 0 || x >= w || y < 0 || y >= h || a <= 0.001) return
  const idx = (y * w + x) * 4
  const inv = 1 - a
  buf[idx] = buf[idx] * inv + r * a
  buf[idx + 1] = buf[idx + 1] * inv + g * a
  buf[idx + 2] = buf[idx + 2] * inv + b * a
  buf[idx + 3] = 255
}

// Straight-alpha Porter-Duff compositing for transparent rig body & fuzzy pom-pom layers
function blendPixelAlpha(buf, w, h, x, y, r, g, b, sa) {
  if (x < 0 || x >= w || y < 0 || y >= h || sa <= 0.001) return
  const idx = (y * w + x) * 4
  const da = buf[idx + 3] / 255
  const oa = sa + da * (1 - sa)
  if (oa <= 0.0001) return
  buf[idx] = (r * sa + buf[idx] * da * (1 - sa)) / oa
  buf[idx + 1] = (g * sa + buf[idx + 1] * da * (1 - sa)) / oa
  buf[idx + 2] = (b * sa + buf[idx + 2] * da * (1 - sa)) / oa
  buf[idx + 3] = oa * 255
}

function drawHairStrandAlpha(buf, w, h, x0, y0, x1, y1, cx, cy, r, g, b, baseAlpha, widthPx) {
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const steps = Math.max(4, Math.ceil(dist * 1.45))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const it = 1 - t
    const px = it * it * x0 + 2 * it * t * cx + t * t * x1
    const py = it * it * y0 + 2 * it * t * cy + t * t * y1
    const taper = Math.sin(t * Math.PI) * 0.72 + (1 - t) * 0.28
    const rad = Math.max(0.55, widthPx * (0.45 + 0.55 * taper))
    const alpha = baseAlpha * (0.35 + 0.65 * taper)
    const minX = Math.floor(px - rad - 0.5)
    const maxX = Math.ceil(px + rad + 0.5)
    const minY = Math.floor(py - rad - 0.5)
    const maxY = Math.ceil(py + rad + 0.5)
    for (let yy = minY; yy <= maxY; yy++) {
      for (let xx = minX; xx <= maxX; xx++) {
        const d = Math.hypot(xx + 0.5 - px, yy + 0.5 - py)
        if (d < rad + 0.6) {
          const cov = clamp((rad + 0.6 - d) / 1.1, 0, 1)
          blendPixelAlpha(buf, w, h, xx, yy, r, g, b, alpha * cov)
        }
      }
    }
  }
}

/** Draws a soft tapered curved fur hair strand onto float/byte RGBA buffer. */
function drawHairStrand(buf, w, h, x0, y0, x1, y1, cx, cy, r, g, b, baseAlpha, widthPx) {
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const steps = Math.max(4, Math.ceil(dist * 1.45))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const it = 1 - t
    const px = it * it * x0 + 2 * it * t * cx + t * t * x1
    const py = it * it * y0 + 2 * it * t * cy + t * t * y1
    // Taper gently at root and tip for natural fur softness
    const taper = Math.sin(t * Math.PI) * 0.72 + (1 - t) * 0.28
    const rad = Math.max(0.55, widthPx * (0.45 + 0.55 * taper))
    const alpha = baseAlpha * (0.35 + 0.65 * taper)
    const minX = Math.floor(px - rad - 0.5)
    const maxX = Math.ceil(px + rad + 0.5)
    const minY = Math.floor(py - rad - 0.5)
    const maxY = Math.ceil(py + rad + 0.5)
    for (let yy = minY; yy <= maxY; yy++) {
      for (let xx = minX; xx <= maxX; xx++) {
        const d = Math.hypot(xx + 0.5 - px, yy + 0.5 - py)
        if (d < rad + 0.6) {
          const cov = clamp((rad + 0.6 - d) / 1.1, 0, 1)
          blendPixel(buf, w, h, xx, yy, r, g, b, alpha * cov)
        }
      }
    }
  }
}

/** Computes soft 3D plush fleece color at a given surface point using pillow normal & velvet sheen. */
function plushShade(baseHsl, nx, ny, nz, depthIn, grain) {
  const [bh, bs, bl] = baseHsl
  // Soft warm key light from upper-left-front
  const l1 = clamp(nx * -0.44 + ny * -0.52 + nz * 0.73, 0, 1)
  // Subtle lower-right ambient fill
  const l2 = clamp(nx * 0.45 + ny * 0.5 + nz * 0.35, 0, 1)
  // Soft backlit velvet rim glow strictly near outer silhouette
  const rim = Math.pow(clamp(1 - nz, 0, 1), 2.5)
  // Deep cozy underside ambient occlusion
  const ao = 1 - clamp(ny * 0.5 + 0.14, 0, 0.62) * (1 - nz * 0.65)

  const wrap = 0.36 + 0.64 * Math.pow(l1, 0.9)
  const lightDelta =
    (wrap - 0.72) * 0.32 + rim * 0.12 + l2 * 0.03 - (1 - ao) * 0.18 + (grain - 0.5) * 0.045
  const h = bh + (l1 - 0.5) * -0.012 + (grain - 0.5) * 0.009
  // Keep midtones lush & vivid, deepen saturation in shadows
  const s = clamp(bs + 0.06 + (1 - wrap) * 0.1 - rim * 0.08, 0.16, 0.98)
  const l = clamp(bl - 0.035 + lightDelta + clamp(depthIn * 0.03, 0, 0.03), 0.08, 0.88)
  return hslToRgb(h, s, l)
}

/** Renders a fuzzy miniature plush pom-pom sphere (for thinking dots, notify badge, sparkles). */
function drawPlushPomPom(buf, w, h, cx, cy, radius, hexColor, seed) {
  const rng = mulberry32(seed)
  const baseHsl = rgbToHsl(...hexToRgb(hexColor))

  // Soft cast drop shadow
  const shMinX = Math.max(0, Math.floor(cx - radius * 1.45))
  const shMaxX = Math.min(w - 1, Math.ceil(cx + radius * 1.65))
  const shMinY = Math.max(0, Math.floor(cy - radius * 1.3))
  const shMaxY = Math.min(h - 1, Math.ceil(cy + radius * 1.85))
  for (let y = shMinY; y <= shMaxY; y++) {
    for (let x = shMinX; x <= shMaxX; x++) {
      const d = Math.hypot(x - (cx + radius * 0.14), y - (cy + radius * 0.24)) / (radius * 1.18)
      if (d < 1.25) {
        const a = Math.exp(-d * d * 2.8) * 0.16
        blendPixel(buf, w, h, x, y, 22, 24, 38, a)
      }
    }
  }

  // Soft plush core
  const minX = Math.max(0, Math.floor(cx - radius * 1.2))
  const maxX = Math.min(w - 1, Math.ceil(cx + radius * 1.2))
  const minY = Math.max(0, Math.floor(cy - radius * 1.2))
  const maxY = Math.min(h - 1, Math.ceil(cy + radius * 1.2))
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = (x - cx) / radius
      const dy = (y - cy) / radius
      const r2 = dx * dx + dy * dy
      if (r2 < 1.04) {
        const rr = Math.sqrt(r2)
        const alpha = clamp((1.04 - rr) / 0.18, 0, 1)
        const nz = Math.sqrt(Math.max(0.02, 1 - Math.min(r2, 0.99)))
        const grain = fbm(x * 0.14, y * 0.14, seed)
        const [r, g, b] = plushShade(baseHsl, dx * 0.85, dy * 0.85, nz, 1 - rr, grain)
        blendPixel(buf, w, h, x, y, r, g, b, alpha)
      }
    }
  }

  // Fuzzy fringe hairs around the pom-pom
  const count = Math.round(radius * 26)
  for (let i = 0; i < count; i++) {
    const ang = rng() * Math.PI * 2
    const radFrac = Math.pow(rng(), 0.55)
    const sx = cx + Math.cos(ang) * radius * radFrac * 0.96
    const sy = cy + Math.sin(ang) * radius * radFrac * 0.96
    const dir = ang + (rng() - 0.5) * 0.9
    const len = radius * (0.2 + rng() * 0.28)
    const ex = sx + Math.cos(dir) * len
    const ey = sy + Math.sin(dir) * len
    const mx = (sx + ex) * 0.5 + (rng() - 0.5) * 2
    const my = (sy + ey) * 0.5 + (rng() - 0.5) * 2
    const nx = (sx - cx) / radius
    const ny = (sy - cy) / radius
    const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(nx * nx + ny * ny, 0.96)))
    const [r, g, b] = plushShade(baseHsl, nx * 0.85, ny * 0.85, nz, 0.4, rng())
    drawHairStrand(buf, w, h, sx, sy, ex, ey, mx, my, r, g, b, 0.65, 1.3)
  }
}

/** Renders a chunky 3D sculpted cream wool-felt pill eye with soft fur-indentation shadow. */
function drawFeltEye(buf, w, h, cx, cy, ew, eh, rotDeg, seed) {
  const rad = (rotDeg * Math.PI) / 180
  const cos = Math.cos(-rad)
  const sin = Math.sin(-rad)
  const halfW = ew * 0.5
  const halfH = eh * 0.5
  const rCorner = Math.min(halfW, halfH)
  const pad = Math.max(halfW, halfH) + 26

  const minX = Math.max(0, Math.floor(cx - pad))
  const maxX = Math.min(w - 1, Math.ceil(cx + pad))
  const minY = Math.max(0, Math.floor(cy - pad))
  const maxY = Math.min(h - 1, Math.ceil(cy + pad))

  const sdEye = (px, py) => {
    const lx = (px - cx) * cos - (py - cy) * sin
    const ly = (px - cx) * sin + (py - cy) * cos
    const qx = Math.abs(lx) - (halfW - rCorner)
    const qy = Math.abs(ly) - (halfH - rCorner)
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rCorner
  }

  // Pass 1: Soft fur-indentation shadow under and around the felt eye
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const ds = sdEye(x - 4.5, y - 6.5)
      if (ds < 18) {
        const fall = ds <= 0 ? 1 : Math.exp(-(ds * ds) / 68)
        const tight = ds <= 0 ? 1 : Math.exp(-(ds * ds) / 14)
        const a = fall * 0.2 + tight * 0.24
        blendPixel(buf, w, h, x, y, 22, 16, 30, a)
      }
    }
  }

  // Pass 2: Plump warm cream wool-felt body with 3D cushion bevel & organic felt texture
  const bevel = Math.max(6, Math.min(halfW, halfH) * 0.72)
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const d = sdEye(x, y)
      if (d < 1.6) {
        const cov = clamp((1.2 - d) / 2.2, 0, 1)
        // Analytic felt cushion normal via tiny finite difference
        const gx = (sdEye(x + 1.2, y) - sdEye(x - 1.2, y)) / 2.4
        const gy = (sdEye(x, y + 1.2) - sdEye(x, y - 1.2)) / 2.4
        const edgeFrac = clamp(-d / bevel, 0, 1)
        const slope = (1 - edgeFrac) * 0.85
        const nz = Math.sqrt(Math.max(0.15, 1 - slope * slope * 0.85))
        const nx = gx * slope
        const ny = gy * slope
        const light = clamp(nx * -0.52 + ny * -0.62 + nz * 0.72, 0, 1)

        // Subtle warm wool felt grain
        const feltGrain =
          (fbm(x * 0.22, y * 0.22, seed) - 0.5) * 14 +
          (noise2(x * 0.58, y * 0.58, seed + 53) - 0.5) * 9

        // Cream wool palette: warm ivory highlight -> toasted oat rim
        const baseR = 247 - (1 - light) * 44 + feltGrain
        const baseG = 240 - (1 - light) * 48 + feltGrain * 0.94
        const baseB = 224 - (1 - light) * 56 + feltGrain * 0.82
        blendPixel(buf, w, h, x, y, clamp(baseR, 0, 255), clamp(baseG, 0, 255), clamp(baseB, 0, 255), cov)
      }
    }
  }
}

/** Renders one complete 512x512 plush body buffer (reused/tinted cleanly per state). */
function renderPlushCharacterState(char, state, charIndex) {
  const buf = new Float32Array(SIZE * SIZE * 4)
  const bgRgb = hexToRgb(char.bg)
  const baseHsl = rgbToHsl(...hexToRgb(char.color))
  const seed = 1009 + charIndex * 7919

  // Fill clean, bright studio pastel backdrop with whisper-soft center glow
  for (let y = 0; y < SIZE; y++) {
    const dy = (y - SIZE * 0.48) / SIZE
    for (let x = 0; x < SIZE; x++) {
      const dx = (x - SIZE * 0.48) / SIZE
      const v = clamp(1.005 - (dx * dx + dy * dy) * 0.06, 0.985, 1.008)
      const idx = (y * SIZE + x) * 4
      buf[idx] = clamp(bgRgb[0] * v, 0, 255)
      buf[idx + 1] = clamp(bgRgb[1] * v, 0, 255)
      buf[idx + 2] = clamp(bgRgb[2] * v, 0, 255)
      buf[idx + 3] = 255
    }
  }

  // Pose transform matching Pop Blobs state rhythm
  const cx = (state === 'working' ? 60 : 64) * 4
  const cy = (state === 'working' ? 70 : state === 'paused' ? 68 : state === 'needs' ? 63 : 64) * 4
  const scale = (state === 'working' ? 40.5 : state === 'paused' ? 41.5 : 43.0) * 4
  const sx = state === 'paused' ? 1.045 : 1.0
  const sy = state === 'paused' ? 0.935 : 1.0
  const rotRad = state === 'done' ? (-4.5 * Math.PI) / 180 : 0
  const cosR = Math.cos(-rotRad)
  const sinR = Math.sin(-rotRad)

  const evalSdf = (px, py) => {
    const dx = px - cx
    const dy = py - cy
    const rx = (dx * cosR - dy * sinR) / (scale * sx)
    const ry = (dx * sinR + dy * cosR) / (scale * sy)
    return shapeSdf(char.id, rx, ry) * scale
  }

  // Precompute SDF grid (fast!)
  const sdfGrid = new Float32Array(SIZE * SIZE)
  const gxGrid = new Float32Array(SIZE * SIZE)
  const gyGrid = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      sdfGrid[y * SIZE + x] = evalSdf(x + 0.5, y + 0.5)
    }
  }
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const i = y * SIZE + x
      const gx = (sdfGrid[i + 1] - sdfGrid[i - 1]) * 0.5
      const gy = (sdfGrid[i + SIZE] - sdfGrid[i - SIZE]) * 0.5
      const len = Math.hypot(gx, gy) || 1
      gxGrid[i] = gx / len
      gyGrid[i] = gy / len
    }
  }

  // Smoothly blends spherical dome normal in the pillow core with SDF outward normal near edge,
  // eliminating polygonal medial-axis ridges on triangles/hexagons/diamonds!
  const bevelPx = scale * 0.65
  const surfaceNormalAt = (x, y, idx) => {
    const d = sdfGrid[idx]
    const depth = clamp(-d / bevelPx, 0, 1)
    const domeX = clamp((x - cx) / (scale * 1.15), -0.92, 0.92)
    const domeY = clamp((y - cy) / (scale * 1.15), -0.92, 0.92)
    // Edge weight fades smoothly from 1 at boundary to 0 in core
    const edgeW = Math.pow(1 - depth, 1.65)
    const rawNx = domeX * (1 - edgeW) + gxGrid[idx] * 0.92 * edgeW
    const rawNy = domeY * (1 - edgeW) + gyGrid[idx] * 0.92 * edgeW
    const mag2 = rawNx * rawNx + rawNy * rawNy
    const clampedScale = mag2 > 0.88 ? Math.sqrt(0.88 / mag2) : 1
    const nx = rawNx * clampedScale
    const ny = rawNy * clampedScale
    const nz = Math.sqrt(Math.max(0.08, 1 - (nx * nx + ny * ny)))
    return { nx, ny, nz, depth, d }
  }

  // 1. Soft hue-harmonized studio contact shadow beneath the plush toy
  const shRgb = mixRgb(hexToRgb(char.color), [24, 26, 40], 0.62)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const sxp = clamp(Math.round(x - 6), 0, SIZE - 1)
      const syp = clamp(Math.round(y - 16), 0, SIZE - 1)
      const d = sdfGrid[syp * SIZE + sxp]
      if (d < 36) {
        const fall = d <= 0 ? 1 : Math.exp(-(d * d) / 280)
        blendPixel(buf, SIZE, SIZE, x, y, shRgb[0], shRgb[1], shRgb[2], fall * 0.16)
      }
    }
  }

  // 2. Plump 3D cushion plush undercoat with fine micro-velvet texture
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x
      const d = sdfGrid[i]
      if (d < 4) {
        const edgeNoise = (fbm(x * 0.11, y * 0.11, seed + 5) - 0.5) * 5
        const alpha = clamp((2.2 - d + edgeNoise * 0.45) / 5.0, 0, 1)
        if (alpha <= 0.002) continue
        const { nx, ny, nz, depth } = surfaceNormalAt(x, y, i)
        const grain =
          fbm(x * 0.14, y * 0.14, seed + 13) * 0.65 + noise2(x * 0.45, y * 0.45, seed + 29) * 0.35
        const [r, g, b] = plushShade(baseHsl, nx, ny, nz, depth, grain)
        blendPixel(buf, SIZE, SIZE, x, y, r, g, b, alpha)
      }
    }
  }

  // 3. Multi-pass silky combed plush fleece fibers!
  const rng = mulberry32(seed + 4242)

  const sampleFurColor = (x, y, jitterL, jitterH) => {
    const ix = clamp(Math.round(x), 1, SIZE - 2)
    const iy = clamp(Math.round(y), 1, SIZE - 2)
    const idx = iy * SIZE + ix
    const { nx, ny, nz, depth, d } = surfaceNormalAt(ix, iy, idx)
    const [r, g, b] = plushShade(
      [baseHsl[0] + jitterH, baseHsl[1], clamp(baseHsl[2] + jitterL, 0.06, 0.92)],
      nx,
      ny,
      nz,
      depth,
      0.5,
    )
    return { r, g, b, d, gx: gxGrid[idx], gy: gyGrid[idx], nz }
  }

  // Pass 3A: Soft dense plush outer silhouette fuzz (gentle wispy halo radiating outward)
  let fringePlaced = 0
  let guard = 0
  while (fringePlaced < 10500 && guard < 150000) {
    guard++
    const x = 44 + rng() * (SIZE - 88)
    const y = 44 + rng() * (SIZE - 88)
    const ix = clamp(Math.round(x), 1, SIZE - 2)
    const iy = clamp(Math.round(y), 1, SIZE - 2)
    const d = sdfGrid[iy * SIZE + ix]
    if (d < -22 || d > 3.5) continue
    fringePlaced++

    const gx = gxGrid[iy * SIZE + ix]
    const gy = gyGrid[iy * SIZE + ix]
    const baseAng = Math.atan2(gy, gx)
    const flow = (fbm(x * 0.028, y * 0.028, seed + 77) - 0.5) * 0.72
    const ang = baseAng + flow + (rng() - 0.5) * 0.52
    const len = 6.5 + rng() * 10.5
    const ex = x + Math.cos(ang) * len
    const ey = y + Math.sin(ang) * len
    const bend = (rng() - 0.5) * 3.2
    const mx = (x + ex) * 0.5 - Math.sin(ang) * bend
    const my = (y + ey) * 0.5 + Math.cos(ang) * bend
    const jitterL = (rng() - 0.48) * 0.13 + (d > -6 ? 0.04 : 0)
    const jitterH = (rng() - 0.5) * 0.016
    const { r, g, b } = sampleFurColor(x, y, jitterL, jitterH)
    drawHairStrand(buf, SIZE, SIZE, x, y, ex, ey, mx, my, r, g, b, 0.42 + rng() * 0.28, 0.82 + rng() * 0.65)
  }

  // Pass 3B: Ultra-dense silky combed interior fleece pile (plump velvet softness, zero prickliness)
  let innerPlaced = 0
  guard = 0
  while (innerPlaced < 32000 && guard < 180000) {
    guard++
    const x = 50 + rng() * (SIZE - 100)
    const y = 50 + rng() * (SIZE - 100)
    const ix = clamp(Math.round(x), 1, SIZE - 2)
    const iy = clamp(Math.round(y), 1, SIZE - 2)
    const d = sdfGrid[iy * SIZE + ix]
    if (d > -1.5) continue
    innerPlaced++

    // Gentle brushed-downward + outward plush nap
    const radAng = Math.atan2(y - cy + scale * 0.15, x - cx)
    const normAng = Math.atan2(gyGrid[iy * SIZE + ix], gxGrid[iy * SIZE + ix])
    const edgeMix = clamp((d + 36) / 36, 0, 1)
    const dx = Math.cos(radAng) * (1 - edgeMix) + Math.cos(normAng) * edgeMix
    const dy = Math.sin(radAng) * (1 - edgeMix) + Math.sin(normAng) * edgeMix
    const flow = (fbm(x * 0.024, y * 0.024, seed + 131) - 0.5) * 0.95
    const ang = Math.atan2(dy, dx) + flow + (rng() - 0.5) * 0.44
    const len = 5.5 + rng() * 7.5
    const ex = x + Math.cos(ang) * len
    const ey = y + Math.sin(ang) * len
    const bend = (rng() - 0.5) * 2.4
    const mx = (x + ex) * 0.5 - Math.sin(ang) * bend
    const my = (y + ey) * 0.5 + Math.cos(ang) * bend

    const isHighlight = rng() > 0.5
    const jitterL = isHighlight ? 0.02 + rng() * 0.095 : -(0.03 + rng() * 0.095)
    const jitterH = (rng() - 0.5) * 0.014
    const { r, g, b } = sampleFurColor(x, y, jitterL, jitterH)
    drawHairStrand(buf, SIZE, SIZE, x, y, ex, ey, mx, my, r, g, b, 0.28 + rng() * 0.22, 0.78 + rng() * 0.62)
  }

  // Pass 3C: Delicate gossamer backlit fuzz tips strictly along the rim
  let haloPlaced = 0
  guard = 0
  while (haloPlaced < 5000 && guard < 90000) {
    guard++
    const x = 44 + rng() * (SIZE - 88)
    const y = 44 + rng() * (SIZE - 88)
    const ix = clamp(Math.round(x), 1, SIZE - 2)
    const iy = clamp(Math.round(y), 1, SIZE - 2)
    const d = sdfGrid[iy * SIZE + ix]
    if (d < -8 || d > 4.5) continue
    haloPlaced++

    const ang = Math.atan2(gyGrid[iy * SIZE + ix], gxGrid[iy * SIZE + ix]) + (rng() - 0.5) * 0.68
    const len = 6 + rng() * 11
    const ex = x + Math.cos(ang) * len
    const ey = y + Math.sin(ang) * len
    const mx = (x + ex) * 0.5 + (rng() - 0.5) * 2.5
    const my = (y + ey) * 0.5 + (rng() - 0.5) * 2.5
    const { r, g, b } = sampleFurColor(x, y, 0.06 + rng() * 0.1, (rng() - 0.5) * 0.014)
    drawHairStrand(buf, SIZE, SIZE, x, y, ex, ey, mx, my, r, g, b, 0.3 + rng() * 0.22, 0.6 + rng() * 0.42)
  }

  // 4. Sculpted 3D cream wool-felt eyes & fuzzy plush state props!
  const ex = cx + char.eyeOffsetX * 4
  const ey = cy + char.eyeOffsetY * 4
  const sp = char.eyeSpread * 4
  const es = char.eyeScale ?? 1

  if (state === 'idle') {
    const [r1, r2d] = char.idleTilt
    drawFeltEye(buf, SIZE, SIZE, ex - sp * 0.52, ey, 44 * es, 92 * es, r1, seed + 501)
    drawFeltEye(buf, SIZE, SIZE, ex + sp * 0.52, ey - 4, 38 * es, 85 * es, r2d, seed + 601)
  } else if (state === 'working') {
    // Focused eyes looking up-right + 3 fuzzy floating plush pom-pom dots!
    drawFeltEye(buf, SIZE, SIZE, ex - sp * 0.5 + 12, ey - 10, 42 * es, 72 * es, -13, seed + 502)
    drawFeltEye(buf, SIZE, SIZE, ex + sp * 0.5 + 14, ey - 14, 36 * es, 66 * es, -13, seed + 602)
    drawPlushPomPom(buf, SIZE, SIZE, 316, 78, 17, char.dotLight, seed + 701)
    drawPlushPomPom(buf, SIZE, SIZE, 380, 68, 23, char.color, seed + 702)
    drawPlushPomPom(buf, SIZE, SIZE, 442, 82, 15, char.dotLight, seed + 703)
  } else if (state === 'needs') {
    // Big wide surprised round felt eyes + fuzzy plush notify pom-pom nestled at top-right shoulder
    drawFeltEye(buf, SIZE, SIZE, ex - sp * 0.52 - 3, ey + 5, 64 * es, 74 * es, -8, seed + 503)
    drawFeltEye(buf, SIZE, SIZE, ex + sp * 0.54 - 2, ey - 2, 74 * es, 76 * es, 0, seed + 603)
    const [nx, ny] = char.notifyPos ?? [99, 30]
    drawPlushPomPom(buf, SIZE, SIZE, nx * 4, ny * 4, 32, char.notifyColor, seed + 704)
  } else if (state === 'paused') {
    // Peaceful thick closed felt sleeping eye slits
    drawFeltEye(buf, SIZE, SIZE, ex - sp * 0.52, ey + 20, 68 * es, 25 * es, 5, seed + 504)
    drawFeltEye(buf, SIZE, SIZE, ex + sp * 0.52, ey + 20, 65 * es, 25 * es, -5, seed + 604)
  } else {
    // done: Cheeky wink (plump vertical cream felt pill + chunky horizontal wink bar) + tiny fuzzy pom-pom sparkles
    drawFeltEye(buf, SIZE, SIZE, ex - sp * 0.52, ey - 4, 44 * es, 94 * es, 7, seed + 505)
    drawFeltEye(buf, SIZE, SIZE, ex + sp * 0.54, ey + 6, 72 * es, 24 * es, 8, seed + 605)
    drawPlushPomPom(buf, SIZE, SIZE, 424, 86, 17, char.color, seed + 705)
    drawPlushPomPom(buf, SIZE, SIZE, 456, 134, 11, char.dotLight, seed + 706)
    drawPlushPomPom(buf, SIZE, SIZE, 80, 420, 12, char.dotLight, seed + 707)
  }

  const out = new Uint8Array(SIZE * SIZE * 4)
  for (let i = 0; i < buf.length; i++) out[i] = clamp(Math.round(buf[i]), 0, 255)
  return out
}

/** Renders a transparent eyeless 512x512 fuzzy plush body layer for declarative 60fps rig motion. */
function renderTransparentPlushBody(char, charIndex) {
  const buf = new Float32Array(SIZE * SIZE * 4)
  const baseHsl = rgbToHsl(...hexToRgb(char.color))
  const seed = 1009 + charIndex * 7919
  const cx = 256
  const cy = 256
  const scale = 43.0 * 4

  const sdfGrid = new Float32Array(SIZE * SIZE)
  const gxGrid = new Float32Array(SIZE * SIZE)
  const gyGrid = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      sdfGrid[y * SIZE + x] = shapeSdf(char.id, (x + 0.5 - cx) / scale, (y + 0.5 - cy) / scale) * scale
    }
  }
  for (let y = 1; y < SIZE - 1; y++) {
    for (let x = 1; x < SIZE - 1; x++) {
      const i = y * SIZE + x
      const gx = (sdfGrid[i + 1] - sdfGrid[i - 1]) * 0.5
      const gy = (sdfGrid[i + SIZE] - sdfGrid[i - SIZE]) * 0.5
      const len = Math.hypot(gx, gy) || 1
      gxGrid[i] = gx / len
      gyGrid[i] = gy / len
    }
  }

  const bevelPx = scale * 0.65
  const surfaceNormalAt = (x, y, idx) => {
    const d = sdfGrid[idx]
    const depth = clamp(-d / bevelPx, 0, 1)
    const domeX = clamp((x - cx) / (scale * 1.15), -0.92, 0.92)
    const domeY = clamp((y - cy) / (scale * 1.15), -0.92, 0.92)
    const edgeW = Math.pow(1 - depth, 1.65)
    const rawNx = domeX * (1 - edgeW) + gxGrid[idx] * 0.92 * edgeW
    const rawNy = domeY * (1 - edgeW) + gyGrid[idx] * 0.92 * edgeW
    const mag2 = rawNx * rawNx + rawNy * rawNy
    const clampedScale = mag2 > 0.88 ? Math.sqrt(0.88 / mag2) : 1
    const nx = rawNx * clampedScale
    const ny = rawNy * clampedScale
    const nz = Math.sqrt(Math.max(0.08, 1 - (nx * nx + ny * ny)))
    return { nx, ny, nz, depth }
  }

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x
      const d = sdfGrid[i]
      if (d < 4) {
        const edgeNoise = (fbm(x * 0.11, y * 0.11, seed + 5) - 0.5) * 5
        const alpha = clamp((2.2 - d + edgeNoise * 0.45) / 5.0, 0, 1)
        if (alpha <= 0.002) continue
        const { nx, ny, nz, depth } = surfaceNormalAt(x, y, i)
        const grain =
          fbm(x * 0.14, y * 0.14, seed + 13) * 0.65 + noise2(x * 0.45, y * 0.45, seed + 29) * 0.35
        const [r, g, b] = plushShade(baseHsl, nx, ny, nz, depth, grain)
        blendPixelAlpha(buf, SIZE, SIZE, x, y, r, g, b, alpha)
      }
    }
  }

  const rng = mulberry32(seed + 4242)
  const sampleFurColor = (x, y, jitterL, jitterH) => {
    const ix = clamp(Math.round(x), 1, SIZE - 2)
    const iy = clamp(Math.round(y), 1, SIZE - 2)
    const idx = iy * SIZE + ix
    const { nx, ny, nz, depth } = surfaceNormalAt(ix, iy, idx)
    const [r, g, b] = plushShade(
      [baseHsl[0] + jitterH, baseHsl[1], clamp(baseHsl[2] + jitterL, 0.06, 0.92)],
      nx,
      ny,
      nz,
      depth,
      0.5,
    )
    return { r, g, b }
  }

  let placed = 0
  let guard = 0
  while (placed < 10500 && guard < 150000) {
    guard++
    const x = 44 + rng() * (SIZE - 88)
    const y = 44 + rng() * (SIZE - 88)
    const ix = clamp(Math.round(x), 1, SIZE - 2)
    const iy = clamp(Math.round(y), 1, SIZE - 2)
    const d = sdfGrid[iy * SIZE + ix]
    if (d < -22 || d > 3.5) continue
    placed++
    const baseAng = Math.atan2(gyGrid[iy * SIZE + ix], gxGrid[iy * SIZE + ix])
    const ang = baseAng + (fbm(x * 0.028, y * 0.028, seed + 77) - 0.5) * 0.72 + (rng() - 0.5) * 0.52
    const len = 6.5 + rng() * 10.5
    const ex = x + Math.cos(ang) * len
    const ey = y + Math.sin(ang) * len
    const bend = (rng() - 0.5) * 3.2
    const mx = (x + ex) * 0.5 - Math.sin(ang) * bend
    const my = (y + ey) * 0.5 + Math.cos(ang) * bend
    const { r, g, b } = sampleFurColor(x, y, (rng() - 0.48) * 0.13 + (d > -6 ? 0.04 : 0), (rng() - 0.5) * 0.016)
    drawHairStrandAlpha(buf, SIZE, SIZE, x, y, ex, ey, mx, my, r, g, b, 0.42 + rng() * 0.28, 0.82 + rng() * 0.65)
  }

  placed = 0
  guard = 0
  while (placed < 32000 && guard < 180000) {
    guard++
    const x = 50 + rng() * (SIZE - 100)
    const y = 50 + rng() * (SIZE - 100)
    const ix = clamp(Math.round(x), 1, SIZE - 2)
    const iy = clamp(Math.round(y), 1, SIZE - 2)
    const d = sdfGrid[iy * SIZE + ix]
    if (d > -1.5) continue
    placed++
    const radAng = Math.atan2(y - cy + scale * 0.15, x - cx)
    const normAng = Math.atan2(gyGrid[iy * SIZE + ix], gxGrid[iy * SIZE + ix])
    const edgeMix = clamp((d + 36) / 36, 0, 1)
    const dx = Math.cos(radAng) * (1 - edgeMix) + Math.cos(normAng) * edgeMix
    const dy = Math.sin(radAng) * (1 - edgeMix) + Math.sin(normAng) * edgeMix
    const ang = Math.atan2(dy, dx) + (fbm(x * 0.024, y * 0.024, seed + 131) - 0.5) * 0.95 + (rng() - 0.5) * 0.44
    const len = 5.5 + rng() * 7.5
    const ex = x + Math.cos(ang) * len
    const ey = y + Math.sin(ang) * len
    const bend = (rng() - 0.5) * 2.4
    const mx = (x + ex) * 0.5 - Math.sin(ang) * bend
    const my = (y + ey) * 0.5 + Math.cos(ang) * bend
    const jitterL = rng() > 0.5 ? 0.02 + rng() * 0.095 : -(0.03 + rng() * 0.095)
    const { r, g, b } = sampleFurColor(x, y, jitterL, (rng() - 0.5) * 0.014)
    drawHairStrandAlpha(buf, SIZE, SIZE, x, y, ex, ey, mx, my, r, g, b, 0.28 + rng() * 0.22, 0.78 + rng() * 0.62)
  }

  placed = 0
  guard = 0
  while (placed < 5000 && guard < 90000) {
    guard++
    const x = 44 + rng() * (SIZE - 88)
    const y = 44 + rng() * (SIZE - 88)
    const ix = clamp(Math.round(x), 1, SIZE - 2)
    const iy = clamp(Math.round(y), 1, SIZE - 2)
    const d = sdfGrid[iy * SIZE + ix]
    if (d < -8 || d > 4.5) continue
    placed++
    const ang = Math.atan2(gyGrid[iy * SIZE + ix], gxGrid[iy * SIZE + ix]) + (rng() - 0.5) * 0.68
    const len = 6 + rng() * 11
    const ex = x + Math.cos(ang) * len
    const ey = y + Math.sin(ang) * len
    const mx = (x + ex) * 0.5 + (rng() - 0.5) * 2.5
    const my = (y + ey) * 0.5 + (rng() - 0.5) * 2.5
    const { r, g, b } = sampleFurColor(x, y, 0.06 + rng() * 0.1, (rng() - 0.5) * 0.014)
    drawHairStrandAlpha(buf, SIZE, SIZE, x, y, ex, ey, mx, my, r, g, b, 0.3 + rng() * 0.22, 0.6 + rng() * 0.42)
  }

  const out = new Uint8Array(SIZE * SIZE * 4)
  for (let i = 0; i < buf.length; i++) out[i] = clamp(Math.round(buf[i]), 0, 255)
  return out
}

/** Renders a standalone 128x128 transparent fuzzy plush pom-pom sprite. */
function renderTransparentPomPom(hexColor, seed) {
  const S = 128
  const cx = 64
  const cy = 64
  const radius = 36
  const buf = new Float32Array(S * S * 4)
  const rng = mulberry32(seed)
  const baseHsl = rgbToHsl(...hexToRgb(hexColor))

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - cx) / radius
      const dy = (y - cy) / radius
      const r2 = dx * dx + dy * dy
      if (r2 < 1.05) {
        const rr = Math.sqrt(r2)
        const alpha = clamp((1.05 - rr) / 0.18, 0, 1)
        const nz = Math.sqrt(Math.max(0.02, 1 - Math.min(r2, 0.99)))
        const grain = fbm(x * 0.14, y * 0.14, seed)
        const [r, g, b] = plushShade(baseHsl, dx * 0.85, dy * 0.85, nz, 1 - rr, grain)
        blendPixelAlpha(buf, S, S, x, y, r, g, b, alpha)
      }
    }
  }
  const count = Math.round(radius * 32)
  for (let i = 0; i < count; i++) {
    const ang = rng() * Math.PI * 2
    const radFrac = Math.pow(rng(), 0.55)
    const sx = cx + Math.cos(ang) * radius * radFrac * 0.96
    const sy = cy + Math.sin(ang) * radius * radFrac * 0.96
    const dir = ang + (rng() - 0.5) * 0.9
    const len = radius * (0.22 + rng() * 0.28)
    const ex = sx + Math.cos(dir) * len
    const ey = sy + Math.sin(dir) * len
    const mx = (sx + ex) * 0.5 + (rng() - 0.5) * 2
    const my = (sy + ey) * 0.5 + (rng() - 0.5) * 2
    const nx = (sx - cx) / radius
    const ny = (sy - cy) / radius
    const nz = Math.sqrt(Math.max(0.08, 1 - Math.min(nx * nx + ny * ny, 0.96)))
    const [r, g, b] = plushShade(baseHsl, nx * 0.85, ny * 0.85, nz, 0.4, rng())
    drawHairStrandAlpha(buf, S, S, sx, sy, ex, ey, mx, my, r, g, b, 0.65, 1.4)
  }
  const out = new Uint8Array(S * S * 4)
  for (let i = 0; i < buf.length; i++) out[i] = clamp(Math.round(buf[i]), 0, 255)
  return out
}

function pomAssetName(hex) {
  return `assets/pom-${hex.slice(1).toLowerCase()}.webp`
}

function pomSprite(hex, cx, cy, rad) {
  const sz = Math.round(rad * 3.55 * 100) / 100
  return {
    k: 'sprite',
    asset: pomAssetName(hex),
    x: Math.round((cx - sz * 0.5) * 100) / 100,
    y: Math.round((cy - sz * 0.5) * 100) / 100,
    w: sz,
    h: sz,
  }
}

function buildPlushRig(char) {
  const [nx, ny] = char.notifyPos ?? [99, 30]
  return {
    v: 1,
    box: [0, 0, 128, 128],
    bg: { radial: ['#FFFFFF', char.bg] },
    shadow: { cx: 65, cy: 110, rx: 35, ry: 7, fill: char.color, op: 0.16 },
    body: {
      o: [64, 64],
      shapes: [{ k: 'sprite', asset: `assets/${char.id}-body.webp`, x: 0, y: 0, w: 128, h: 128 }],
      pose: {
        working: { tx: -4.0, ty: 5.2, sx: 0.945, sy: 0.945, rot: -2.5 },
        needs: { ty: -1.2, sx: 1.01, sy: 1.02 },
        paused: { ty: 4.6, sx: 1.045, sy: 0.92, desat: 0.34 },
        done: { ty: -0.8, rot: -5.0 },
      },
      loop: {
        idle: { bobY: 1.4, rot: 1.8, scaleY: -0.02, freq: 2.6 },
        working: { bobY: 1.5, rot: 2.0, scaleY: 0.024, freq: 6.8 },
        needs: { hop: 4.0, rot: 2.4, scaleY: 0.05, freq: 5.8 },
        paused: { bobY: 0.9, scaleY: 0.02, freq: 2.1 },
        done: { hop: 6.0, rot: 4.2, scaleY: 0.065, freq: 6.2 },
      },
    },
    face: {
      kind: 'felt-morph',
      ex: 64 + char.eyeOffsetX,
      ey: 64 + char.eyeOffsetY,
      sp: char.eyeSpread,
      ...(char.eyeScale ? { eyeScale: char.eyeScale } : {}),
      idleTilt: char.idleTilt,
    },
    accents: {
      working: [
        { o: [79, 19.5], anim: 'bob', delay: 0, speed: 7.6, amp: 2.6, shapes: [pomSprite(char.dotLight, 79, 19.5, 4.4)] },
        { o: [95, 17], anim: 'bob', delay: 0.06, speed: 7.6, amp: 3.0, shapes: [pomSprite(char.color, 95, 17, 5.8)] },
        { o: [110.5, 20.5], anim: 'bob', delay: 0.12, speed: 7.6, amp: 2.4, shapes: [pomSprite(char.dotLight, 110.5, 20.5, 3.9)] },
      ],
      needs: [
        { o: [nx, ny], anim: 'pulse', speed: 8.2, amp: 2.2, shapes: [pomSprite(char.notifyColor, nx, ny, 8.2)] },
      ],
      done: [
        { o: [106, 21.5], anim: 'burst', delay: 0, speed: 9.5, amp: 2.5, shapes: [pomSprite(char.color, 106, 21.5, 4.4)] },
        { o: [114, 33.5], anim: 'burst', delay: 0.05, speed: 9.5, amp: 2.0, shapes: [pomSprite(char.dotLight, 114, 33.5, 2.9)] },
        { o: [20, 105], anim: 'burst', delay: 0.1, speed: 9.5, amp: 1.5, shapes: [pomSprite(char.dotLight, 20, 105, 3.2)] },
      ],
    },
  }
}

const CHARACTERS = [
  {
    id: 'ghost',
    en: 'Velvet Ghost',
    zh: '绒绒幽灵',
    color: '#7C4DFF',
    dotLight: '#B794F6',
    bg: '#F4F0FF',
    notifyColor: '#2563EB',
    eyeOffsetX: 6,
    eyeOffsetY: -2,
    eyeSpread: 22,
    idleTilt: [-11, -9],
  },
  {
    id: 'squircle',
    en: 'Moss Cushion',
    zh: '青苔方枕',
    color: '#0EA58C',
    dotLight: '#5EEAD4',
    bg: '#ECFDF8',
    notifyColor: '#F97316',
    eyeOffsetX: 5,
    eyeOffsetY: 0,
    eyeSpread: 23,
    idleTilt: [8, 9],
  },
  {
    id: 'triangle',
    en: 'Honey Puff',
    zh: '蜂蜜三角',
    color: '#F59E0B',
    dotLight: '#FCD34D',
    bg: '#FFF8EB',
    notifyColor: '#2563EB',
    eyeOffsetX: 3,
    eyeOffsetY: 11,
    eyeSpread: 19,
    eyeScale: 0.94,
    notifyPos: [92, 42],
    idleTilt: [14, 15],
  },
  {
    id: 'hexagon',
    en: 'Coral Plush',
    zh: '珊瑚毛球',
    color: '#EF475A',
    dotLight: '#FDA4AF',
    bg: '#FFF1F3',
    notifyColor: '#2563EB',
    eyeOffsetX: 5,
    eyeOffsetY: 1,
    eyeSpread: 23,
    idleTilt: [-10, -8],
  },
  {
    id: 'circle',
    en: 'Sky Pom',
    zh: '晴蓝绒球',
    color: '#3B82F6',
    dotLight: '#93C5FD',
    bg: '#EFF6FF',
    notifyColor: '#FA5615',
    eyeOffsetX: 6,
    eyeOffsetY: -1,
    eyeSpread: 23,
    idleTilt: [-9, -8],
  },
  {
    id: 'cloud',
    en: 'Cotton Cloud',
    zh: '软棉云团',
    color: '#6390F8',
    dotLight: '#A5C0FC',
    bg: '#F0F5FF',
    notifyColor: '#FA5615',
    eyeOffsetX: 4,
    eyeOffsetY: 6,
    eyeSpread: 22,
    idleTilt: [7, 8],
  },
  {
    id: 'octopus',
    en: 'Matcha Octo',
    zh: '抹茶章鱼',
    color: '#22C55E',
    dotLight: '#86EFAC',
    bg: '#EEFCF3',
    notifyColor: '#FA5615',
    eyeOffsetX: 5,
    eyeOffsetY: -6,
    eyeSpread: 21,
    idleTilt: [-11, -9],
  },
  {
    id: 'droplet',
    en: 'Dew Drop',
    zh: '露珠绒滴',
    color: '#06B6D4',
    dotLight: '#67E8F9',
    bg: '#ECFEFF',
    notifyColor: '#FA5615',
    eyeOffsetX: 4,
    eyeOffsetY: 14,
    eyeSpread: 20,
    eyeScale: 0.9,
    notifyPos: [92, 42],
    idleTilt: [10, 11],
  },
  {
    id: 'jellyfish',
    en: 'Peony Jelly',
    zh: '莓绒水母',
    color: '#EC4899',
    dotLight: '#F9A8D4',
    bg: '#FDF2F8',
    notifyColor: '#2563EB',
    eyeOffsetX: 5,
    eyeOffsetY: -8,
    eyeSpread: 22,
    idleTilt: [-12, -10],
  },
  {
    id: 'pebble',
    en: 'Apricot Wool',
    zh: '杏橘绒石',
    color: '#F97316',
    dotLight: '#FDBA74',
    bg: '#FFF5ED',
    notifyColor: '#2563EB',
    eyeOffsetX: 5,
    eyeOffsetY: 0,
    eyeSpread: 22,
    idleTilt: [9, 10],
  },
  {
    id: 'diamond',
    en: 'Iris Gem',
    zh: '紫绒菱晶',
    color: '#6366F1',
    dotLight: '#A5B4FC',
    bg: '#F1F2FF',
    notifyColor: '#FA5615',
    eyeOffsetX: 3,
    eyeOffsetY: 2,
    eyeSpread: 19,
    eyeScale: 0.88,
    notifyPos: [92, 38],
    idleTilt: [-8, -6],
  },
  {
    id: 'capsule',
    en: 'Charcoal Felt',
    zh: '炭黑毛毡',
    color: '#2B3242',
    dotLight: '#64748B',
    bg: '#F2F4F8',
    notifyColor: '#FA5615',
    eyeOffsetX: 6,
    eyeOffsetY: 0,
    eyeSpread: 24,
    notifyPos: [99, 36],
    idleTilt: [6, 7],
  },
]

const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.slice(7)
const rigOnly = process.argv.includes('--rig-only')
const selectedChars = onlyArg
  ? CHARACTERS.filter((c) => onlyArg.split(',').includes(c.id))
  : CHARACTERS

const tmpDir = path.join(os.tmpdir(), `kettu-plush-build-${process.pid}`)
mkdirSync(tmpDir, { recursive: true })
if (!onlyArg && !rigOnly) rmSync(ASSETS_DIR, { recursive: true, force: true })
mkdirSync(ASSETS_DIR, { recursive: true })

try {
  let maxKb = 0
  let totalKb = 0
  for (let idx = 0; idx < selectedChars.length; idx++) {
    const char = selectedChars[idx]
    const charIndex = CHARACTERS.findIndex((c) => c.id === char.id)
    if (!rigOnly) {
      for (const state of STATES) {
        const rgba = renderPlushCharacterState(char, state, charIndex)
        const tmpPng = path.join(tmpDir, `${char.id}-${state}.png`)
        const outWebp = path.join(ASSETS_DIR, `${char.id}-${state}.webp`)
        writeFileSync(tmpPng, encodePng(SIZE, SIZE, rgba))
        // High-quality Lanczos downsample 512 -> 256 WebP
        execFileSync('cwebp', ['-quiet', '-q', '88', '-m', '6', '-resize', '256', '256', tmpPng, '-o', outWebp])
        const kb = statSync(outWebp).size / 1024
        if (kb > maxKb) maxKb = kb
        totalKb += kb
      }
    }
    // Render transparent eyeless 256x256 fuzzy body layer for declarative rig motion
    const bodyRgba = renderTransparentPlushBody(char, charIndex)
    const bodyPng = path.join(tmpDir, `${char.id}-body.png`)
    const bodyWebp = path.join(ASSETS_DIR, `${char.id}-body.webp`)
    writeFileSync(bodyPng, encodePng(SIZE, SIZE, bodyRgba))
    execFileSync('cwebp', ['-quiet', '-q', '88', '-alpha_q', '92', '-m', '6', '-resize', '256', '256', bodyPng, '-o', bodyWebp])
    const bkb = statSync(bodyWebp).size / 1024
    if (bkb > maxKb) maxKb = bkb
    totalKb += bkb
    console.log(`Rendered ${char.id} (${idx + 1}/${selectedChars.length})`)
  }

  // Render deduplicated 128x128 transparent fuzzy plush pom-pom sprites
  const pomColors = new Set()
  for (const c of selectedChars) {
    pomColors.add(c.color)
    pomColors.add(c.dotLight)
    pomColors.add(c.notifyColor)
  }
  let pSeed = 7701
  for (const hex of pomColors) {
    const pomRgba = renderTransparentPomPom(hex, pSeed++)
    const pomPng = path.join(tmpDir, `pom-${hex.slice(1).toLowerCase()}.png`)
    const pomWebp = path.join(PACK_DIR, pomAssetName(hex))
    writeFileSync(pomPng, encodePng(128, 128, pomRgba))
    execFileSync('cwebp', ['-quiet', '-q', '86', '-alpha_q', '90', '-m', '6', pomPng, '-o', pomWebp])
    totalKb += statSync(pomWebp).size / 1024
  }
  console.log(`Rendered ${pomColors.size} shared fuzzy pom-pom sprites`)

  if (!onlyArg) {
    const manifest = {
      format: 1,
      id: 'plush-blobs',
      version: '1.1.0',
      name: 'Plush Blobs',
      description: 'Tactile fuzzy plush companions with 3D cream felt eyes and continuous motion rigs.',
      locales: {
        'zh-CN': {
          name: '毛绒萌团',
          description: '软乎乎的毛绒质感几何小伙伴，奶油毛毡双眼支持 5 状态连续形变与毛绒绒球常驻动效。',
        },
      },
      license: 'MIT',
      avatars: CHARACTERS.map((c) => ({
        id: c.id,
        name: { en: c.en, 'zh-CN': c.zh },
        mode: 'fullBleed',
        states: Object.fromEntries(STATES.map((s) => [s, `assets/${c.id}-${s}.webp`])),
        rig: buildPlushRig(c),
      })),
    }
    writeFileSync(path.join(PACK_DIR, 'avatars.json'), `${JSON.stringify(manifest)}\n`, 'utf8')
    writeFileSync(
      path.join(PACK_DIR, 'README.md'),
      `# Plush Blobs (毛绒萌团)\n\nOriginal fuzzy plush geometric Bot avatars with sculpted cream wool-felt eyes, 5-state expressions, and zero-script declarative motion rigs.\n\n- **Kind**: Bot avatar pack (\`avatar-pack\`, format 1 + declarative \`rig\`)\n- **Mode**: \`fullBleed\` (256×256 WebP)\n- **Avatars**: 12 plush characters × 5 states + transparent plush body & pom-pom rig layers\n- **License**: MIT\n`,
      'utf8',
    )
  }
  console.log(`Done plush-blobs: max=${maxKb.toFixed(1)} KB, added=${totalKb.toFixed(1)} KB`)
} finally {
  rmSync(tmpDir, { recursive: true, force: true })
}
