#!/usr/bin/env node
// Generates the official @kettu-labs "Pop Blobs" Bot avatar pack (12 minimalist flat geometric
// characters x 5 expressive states = 60 sanitized static SVGs, MIT licensed).

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACK_DIR = path.join(ROOT, 'packs', 'pop-blobs')
const ASSETS_DIR = path.join(PACK_DIR, 'assets')
const STATES = ['idle', 'working', 'needs', 'paused', 'done']

const r2 = (n) => Math.round(n * 100) / 100

/** Converts a closed ring of 2D points into a smooth closed cubic Bezier SVG path (Catmull-Rom). */
function closedSmoothPath(points, tension = 1 / 6) {
  const n = points.length
  const parts = [`M${r2(points[0].x)} ${r2(points[0].y)}`]
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]
    const p1 = points[i]
    const p2 = points[(i + 1) % n]
    const p3 = points[(i + 2) % n]
    const c1x = p1.x + (p2.x - p0.x) * tension
    const c1y = p1.y + (p2.y - p0.y) * tension
    const c2x = p2.x - (p3.x - p1.x) * tension
    const c2y = p2.y - (p3.y - p1.y) * tension
    parts.push(`C${r2(c1x)} ${r2(c1y)} ${r2(c2x)} ${r2(c2y)} ${r2(p2.x)} ${r2(p2.y)}`)
  }
  parts.push('Z')
  return parts.join(' ')
}

/** Builds a smooth rounded regular polygon as a closed SVG path using quadratic vertex corners. */
function roundedPolygonPath(sides, radius, cornerFrac, startDeg, cx, cy) {
  const verts = Array.from({ length: sides }, (_, i) => {
    const a = ((startDeg + (i * 360) / sides) * Math.PI) / 180
    return { x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius }
  })
  const parts = []
  for (let i = 0; i < sides; i++) {
    const prev = verts[(i - 1 + sides) % sides]
    const curr = verts[i]
    const next = verts[(i + 1) % sides]
    const ax = curr.x + (prev.x - curr.x) * cornerFrac
    const ay = curr.y + (prev.y - curr.y) * cornerFrac
    const bx = curr.x + (next.x - curr.x) * cornerFrac
    const by = curr.y + (next.y - curr.y) * cornerFrac
    parts.push(i === 0 ? `M${r2(ax)} ${r2(ay)}` : `L${r2(ax)} ${r2(ay)}`)
    parts.push(`Q${r2(curr.x)} ${r2(curr.y)} ${r2(bx)} ${r2(by)}`)
  }
  parts.push('Z')
  return parts.join(' ')
}

/** Samples a polar shape r(theta) into a closed smooth Bezier path. */
function polarPath(samples, cx, cy, rx, ry, radiusFn) {
  const pts = Array.from({ length: samples }, (_, i) => {
    const a = (i / samples) * Math.PI * 2
    const rad = radiusFn(a)
    return { x: cx + Math.cos(a) * rad * rx, y: cy + Math.sin(a) * rad * ry }
  })
  return closedSmoothPath(pts)
}

/** Computes a smooth outer boundary for a union of circles sampled radially from (cx, cy). */
function circleUnionPolarPath(circles, cx, cy, scale, samples = 72) {
  const pts = Array.from({ length: samples }, (_, i) => {
    const a = (i / samples) * Math.PI * 2
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    let best = 0
    for (const c of circles) {
      // Ray (0,0) + t*(dx,dy) intersecting circle at (c.x, c.y) with radius c.r
      const b = dx * c.x + dy * c.y
      const disc = b * b - (c.x * c.x + c.y * c.y - c.r * c.r)
      if (disc >= 0) {
        const t = b + Math.sqrt(disc)
        if (t > best) best = t
      }
    }
    return { x: cx + dx * best * scale, y: cy + dy * best * scale }
  })
  // Light Laplacian smoothing pass so circle junctions stay silky rounded
  const smooth = pts.map((p, i) => {
    const prev = pts[(i - 1 + samples) % samples]
    const next = pts[(i + 1) % samples]
    return {
      x: p.x * 0.56 + (prev.x + next.x) * 0.22,
      y: p.y * 0.56 + (prev.y + next.y) * 0.22,
    }
  })
  return closedSmoothPath(smooth)
}

/** Builds clean analytical SVG paths for each of our 12 geometric characters centered around (cx, cy). */
function shapePath(shapeId, cx, cy, scale = 42) {
  if (shapeId === 'ghost') {
    // Plump arched dome + 3 cozy rounded hem waves
    const w = scale * 0.94
    const topY = cy - scale * 0.96
    const shoulderY = cy - scale * 0.1
    const baseY = cy + scale * 0.78
    const wave = scale * 0.2
    const lx = cx - w
    const rx = cx + w
    const step = (w * 2) / 3
    return [
      `M${r2(lx)} ${r2(shoulderY)}`,
      `C${r2(lx)} ${r2(topY + scale * 0.14)} ${r2(cx - w * 0.56)} ${r2(topY)} ${r2(cx)} ${r2(topY)}`,
      `C${r2(cx + w * 0.56)} ${r2(topY)} ${r2(rx)} ${r2(topY + scale * 0.14)} ${r2(rx)} ${r2(shoulderY)}`,
      `L${r2(rx)} ${r2(baseY)}`,
      `C${r2(rx)} ${r2(baseY + wave * 1.15)} ${r2(rx - step * 0.32)} ${r2(baseY + wave * 1.15)} ${r2(rx - step * 0.52)} ${r2(baseY + wave * 0.35)}`,
      `C${r2(rx - step * 0.75)} ${r2(baseY - wave * 0.3)} ${r2(cx + step * 0.25)} ${r2(baseY - wave * 0.3)} ${r2(cx + step * 0.15)} ${r2(baseY + wave * 0.22)}`,
      `C${r2(cx + step * 0.05)} ${r2(baseY + wave * 1.1)} ${r2(cx - step * 0.05)} ${r2(baseY + wave * 1.1)} ${r2(cx - step * 0.15)} ${r2(baseY + wave * 0.22)}`,
      `C${r2(cx - step * 0.25)} ${r2(baseY - wave * 0.3)} ${r2(lx + step * 0.75)} ${r2(baseY - wave * 0.3)} ${r2(lx + step * 0.52)} ${r2(baseY + wave * 0.35)}`,
      `C${r2(lx + step * 0.32)} ${r2(baseY + wave * 1.15)} ${r2(lx)} ${r2(baseY + wave * 1.15)} ${r2(lx)} ${r2(baseY)}`,
      'Z',
    ].join(' ')
  }

  if (shapeId === 'squircle') {
    const exp = 4.2
    return polarPath(48, cx, cy, scale * 1.01, scale * 1.01, (a) => {
      const c = Math.abs(Math.cos(a))
      const s = Math.abs(Math.sin(a))
      return 1 / Math.pow(Math.pow(c, exp) + Math.pow(s, exp), 1 / exp)
    })
  }

  if (shapeId === 'triangle') {
    return roundedPolygonPath(3, scale * 1.32, 0.28, -90, cx, cy + scale * 0.2)
  }

  if (shapeId === 'hexagon') {
    return roundedPolygonPath(6, scale * 1.07, 0.24, 0, cx, cy)
  }

  if (shapeId === 'circle') {
    const r = scale * 0.98
    return `M${r2(cx - r)} ${r2(cy)} A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx + r)} ${r2(cy)} A${r2(r)} ${r2(r)} 0 1 0 ${r2(cx - r)} ${r2(cy)} Z`
  }

  if (shapeId === 'cloud') {
    return circleUnionPolarPath(
      [
        { x: -0.46, y: 0.16, r: 0.54 },
        { x: 0.46, y: 0.16, r: 0.52 },
        { x: 0.0, y: 0.26, r: 0.62 },
        { x: -0.25, y: -0.28, r: 0.48 },
        { x: 0.28, y: -0.22, r: 0.44 },
      ],
      cx,
      cy + scale * 0.04,
      scale * 1.04,
      44,
    )
  }

  if (shapeId === 'octopus') {
    return circleUnionPolarPath(
      [
        { x: 0, y: -0.22, r: 0.76 },
        { x: -0.42, y: 0.08, r: 0.36 },
        { x: 0.42, y: 0.08, r: 0.36 },
        { x: -0.78, y: 0.56, r: 0.25 },
        { x: -0.27, y: 0.7, r: 0.25 },
        { x: 0.27, y: 0.7, r: 0.25 },
        { x: 0.78, y: 0.56, r: 0.25 },
      ],
      cx,
      cy - scale * 0.03,
      scale * 1.04,
      52,
    )
  }

  if (shapeId === 'droplet') {
    const s = scale
    const topY = cy - s * 1.02
    const botY = cy + s * 0.94
    const maxW = s * 0.92
    const bellyY = cy + s * 0.34
    return [
      `M${r2(cx)} ${r2(topY)}`,
      `C${r2(cx + s * 0.18)} ${r2(topY)} ${r2(cx + maxW)} ${r2(cy - s * 0.18)} ${r2(cx + maxW)} ${r2(bellyY)}`,
      `C${r2(cx + maxW)} ${r2(botY - s * 0.12)} ${r2(cx + s * 0.52)} ${r2(botY)} ${r2(cx)} ${r2(botY)}`,
      `C${r2(cx - s * 0.52)} ${r2(botY)} ${r2(cx - maxW)} ${r2(botY - s * 0.12)} ${r2(cx - maxW)} ${r2(bellyY)}`,
      `C${r2(cx - maxW)} ${r2(cy - s * 0.18)} ${r2(cx - s * 0.18)} ${r2(topY)} ${r2(cx)} ${r2(topY)}`,
      'Z',
    ].join(' ')
  }

  if (shapeId === 'jellyfish') {
    const w = scale * 1.0
    const domeTop = cy - scale * 0.84
    const rimY = cy + scale * 0.28
    const tentacleDip = scale * 0.34
    const lx = cx - w
    const rx = cx + w
    const count = 5
    const seg = (w * 2) / count
    const waves = []
    for (let i = 0; i < count; i++) {
      const x1 = rx - i * seg
      const x2 = x1 - seg
      const xm = (x1 + x2) / 2
      const lift = i < count - 1 ? rimY - scale * 0.04 : rimY
      waves.push(`Q${r2(xm)} ${r2(rimY + tentacleDip)} ${r2(x2)} ${r2(lift)}`)
    }
    return [
      `M${r2(lx)} ${r2(rimY)}`,
      `C${r2(lx)} ${r2(domeTop + scale * 0.06)} ${r2(cx - w * 0.58)} ${r2(domeTop)} ${r2(cx)} ${r2(domeTop)}`,
      `C${r2(cx + w * 0.58)} ${r2(domeTop)} ${r2(rx)} ${r2(domeTop + scale * 0.06)} ${r2(rx)} ${r2(rimY)}`,
      ...waves,
      'Z',
    ].join(' ')
  }

  if (shapeId === 'pebble') {
    return polarPath(36, cx, cy, scale * 1.0, scale * 0.96, (a) => {
      return 0.96 + 0.085 * Math.cos(2 * a + 0.45) + 0.045 * Math.cos(3 * a + 2.05)
    })
  }

  if (shapeId === 'diamond') {
    return roundedPolygonPath(4, scale * 1.15, 0.28, -90, cx, cy)
  }

  // capsule
  const w = scale * 1.04
  const h = scale * 0.72
  return `M${r2(cx - w + h)} ${r2(cy - h)} H${r2(cx + w - h)} A${r2(h)} ${r2(h)} 0 0 1 ${r2(cx + w - h)} ${r2(cy + h)} H${r2(cx - w + h)} A${r2(h)} ${r2(h)} 0 0 1 ${r2(cx - w + h)} ${r2(cy - h)} Z`
}

/** Renders a rounded pill eye rotated around its center. */
function pillEye(cx, cy, w, h, rotDeg, fill) {
  const rx = Math.min(w, h) / 2
  const transform = rotDeg ? ` transform="rotate(${r2(rotDeg)} ${r2(cx)} ${r2(cy)})"` : ''
  return `<rect x="${r2(cx - w / 2)}" y="${r2(cy - h / 2)}" width="${r2(w)}" height="${r2(h)}" rx="${r2(rx)}" fill="${fill}"${transform}/>`
}

/**
 * Generates expressive cutout eyes & state accents in the minimalist flat geometric style.
 * Leaves the top-left corner uncluttered so Kettu's native >=28px status mark stays readable.
 */
function renderFaceAndState(char, state, cx, cy, eyeFill, paperBg) {
  const ex = cx + char.eyeOffsetX
  const ey = cy + char.eyeOffsetY
  const sp = char.eyeSpread

  if (state === 'idle') {
    // Iconic tilted attentive pill eyes with subtle 3/4 gaze perspective
    const [r1, r2d] = char.idleTilt
    return [
      pillEye(ex - sp * 0.54, ey, 11.4, 23.5, r1, eyeFill),
      pillEye(ex + sp * 0.54, ey - 1.2, 9.6, 21.8, r2d, eyeFill),
    ].join('\n  ')
  }

  if (state === 'working') {
    // Focused upward-right gaze + 3 crisp graduated thinking dots floating at upper-right
    const eyes = [
      pillEye(ex - sp * 0.5 + 3.0, ey - 3.0, 10.6, 17.5, -14, eyeFill),
      pillEye(ex + sp * 0.5 + 3.6, ey - 4.0, 9.2, 16.0, -14, eyeFill),
    ]
    const dots = [
      `<circle cx="79" cy="21" r="6.8" fill="${paperBg}"/>`,
      `<circle cx="96" cy="18" r="8.4" fill="${paperBg}"/>`,
      `<circle cx="112" cy="22" r="6.2" fill="${paperBg}"/>`,
      `<circle cx="79" cy="21" r="4.5" fill="${char.color}" opacity="0.54"/>`,
      `<circle cx="96" cy="18" r="6.0" fill="${char.color}"/>`,
      `<circle cx="112" cy="22" r="4.1" fill="${char.color}" opacity="0.46"/>`,
    ]
    return [...eyes, ...dots].join('\n  ')
  }

  if (state === 'needs') {
    // Wide surprised round cutout eyes looking slightly right + notched notify badge on top-right shoulder
    const eyeScale = char.eyeScale ?? 1
    const eyes = [
      pillEye(ex - sp * 0.52 - 0.8, ey + 1.5, 16.2 * eyeScale, 18.6 * eyeScale, -8, eyeFill),
      pillEye(ex + sp * 0.54 - 0.5, ey - 0.5, 18.6 * eyeScale, 19.0 * eyeScale, 0, eyeFill),
    ]
    const [nx, ny] = char.notifyPos ?? [99, 30]
    const badge = [
      `<circle cx="${nx}" cy="${ny}" r="13.4" fill="${paperBg}"/>`,
      `<circle cx="${nx}" cy="${ny}" r="8.8" fill="${char.notifyColor}"/>`,
    ]
    return [...eyes, ...badge].join('\n  ')
  }

  if (state === 'paused') {
    // Peaceful closed sleepy eye slits resting lower on the face
    return [
      pillEye(ex - sp * 0.52, ey + 5.0, 17.2, 6.2, 5, eyeFill),
      pillEye(ex + sp * 0.52, ey + 5.0, 16.4, 6.2, -5, eyeFill),
    ].join('\n  ')
  }

  // done: Iconic cheeky wink (one tall joyful pill + one horizontal wink bar) + joyful accent sparkles
  return [
    pillEye(ex - sp * 0.52, ey - 1.0, 11.4, 24.0, 7, eyeFill),
    pillEye(ex + sp * 0.54, ey + 1.5, 18.2, 5.6, 8, eyeFill),
    `<circle cx="106" cy="22" r="4.6" fill="${char.color}" opacity="0.86"/>`,
    `<circle cx="114" cy="34" r="3.0" fill="${char.color}" opacity="0.52"/>`,
    `<circle cx="20" cy="105" r="3.4" fill="${char.color}" opacity="0.46"/>`,
  ].join('\n  ')
}

const CHARACTERS = [
  {
    id: 'ghost',
    en: 'Bloop Ghost',
    zh: '小幽灵',
    color: '#8B5CF6',
    bg: '#F4F0FF',
    notifyColor: '#2563EB',
    eyeOffsetX: 6,
    eyeOffsetY: -2,
    eyeSpread: 22,
    idleTilt: [-13, -11],
  },
  {
    id: 'squircle',
    en: 'Mint Cube',
    zh: '青方圆',
    color: '#10B99E',
    bg: '#ECFDF8',
    notifyColor: '#F97316',
    eyeOffsetX: 5,
    eyeOffsetY: 0,
    eyeSpread: 23,
    idleTilt: [8, 9],
  },
  {
    id: 'triangle',
    en: 'Sunny Peak',
    zh: '暖三角',
    color: '#F59E0B',
    bg: '#FFF8EB',
    notifyColor: '#2563EB',
    eyeOffsetX: 3,
    eyeOffsetY: 16,
    eyeSpread: 19,
    eyeScale: 0.88,
    notifyPos: [89, 44],
    idleTilt: [14, 15],
  },
  {
    id: 'hexagon',
    en: 'Coral Hex',
    zh: '珊瑚六边',
    color: '#F45B69',
    bg: '#FFF1F3',
    notifyColor: '#2563EB',
    eyeOffsetX: 5,
    eyeOffsetY: 1,
    eyeSpread: 23,
    idleTilt: [-10, -8],
  },
  {
    id: 'circle',
    en: 'Cobalt Orb',
    zh: '钴蓝圆团',
    color: '#3B82F6',
    bg: '#EFF6FF',
    notifyColor: '#FA5615',
    eyeOffsetX: 6,
    eyeOffsetY: -1,
    eyeSpread: 23,
    idleTilt: [-9, -8],
  },
  {
    id: 'cloud',
    en: 'Puff Cloud',
    zh: '棉花云',
    color: '#6390F8',
    bg: '#F0F5FF',
    notifyColor: '#FA5615',
    eyeOffsetX: 4,
    eyeOffsetY: 6,
    eyeSpread: 22,
    idleTilt: [7, 8],
  },
  {
    id: 'octopus',
    en: 'Sprout Octo',
    zh: '青芽章鱼',
    color: '#22C55E',
    bg: '#EEFCF3',
    notifyColor: '#FA5615',
    eyeOffsetX: 5,
    eyeOffsetY: -6,
    eyeSpread: 21,
    idleTilt: [-11, -9],
  },
  {
    id: 'droplet',
    en: 'Aqua Drop',
    zh: '晴空水滴',
    color: '#06B6D4',
    bg: '#ECFEFF',
    notifyColor: '#FA5615',
    eyeOffsetX: 4,
    eyeOffsetY: 14,
    eyeSpread: 20,
    eyeScale: 0.9,
    notifyPos: [91, 42],
    idleTilt: [10, 11],
  },
  {
    id: 'jellyfish',
    en: 'Berry Jelly',
    zh: '莓果水母',
    color: '#EC4899',
    bg: '#FDF2F8',
    notifyColor: '#2563EB',
    eyeOffsetX: 5,
    eyeOffsetY: -8,
    eyeSpread: 22,
    idleTilt: [-12, -10],
  },
  {
    id: 'pebble',
    en: 'Tangerine',
    zh: '橘子石',
    color: '#F97316',
    bg: '#FFF5ED',
    notifyColor: '#2563EB',
    eyeOffsetX: 5,
    eyeOffsetY: 0,
    eyeSpread: 22,
    idleTilt: [9, 10],
  },
  {
    id: 'diamond',
    en: 'Iris Kite',
    zh: '鸢尾菱晶',
    color: '#6366F1',
    bg: '#F1F2FF',
    notifyColor: '#FA5615',
    eyeOffsetX: 3,
    eyeOffsetY: 2,
    eyeSpread: 19,
    eyeScale: 0.88,
    notifyPos: [91, 38],
    idleTilt: [-8, -6],
  },
  {
    id: 'capsule',
    en: 'Ink Pill',
    zh: '曜石胶囊',
    color: '#1E2433',
    bg: '#F2F4F8',
    notifyColor: '#FA5615',
    eyeOffsetX: 6,
    eyeOffsetY: 0,
    eyeSpread: 24,
    notifyPos: [99, 36],
    idleTilt: [6, 7],
  },
]

function renderSvg(char, state) {
  const cx = state === 'working' ? 60 : 64
  const cy = state === 'working' ? 69 : state === 'paused' ? 68 : state === 'needs' ? 63 : 64
  const scale = state === 'working' ? 40 : state === 'paused' ? 41 : 43
  const body = shapePath(char.id, cx, cy, scale)
  const bodyTransform =
    state === 'paused'
      ? ` transform="translate(${cx} ${cy + 6}) scale(1.04 0.94) translate(${-cx} ${-(cy + 6)})"`
      : state === 'done'
        ? ` transform="rotate(-4 ${cx} ${cy})"`
        : ''
  const face = renderFaceAndState(char, state, cx, cy, '#FFFFFF', char.bg)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <rect width="128" height="128" fill="${char.bg}"/>
  <path d="${body}" fill="${char.color}"${bodyTransform}/>
  ${face}
</svg>\n`
}

rmSync(ASSETS_DIR, { recursive: true, force: true })
mkdirSync(ASSETS_DIR, { recursive: true })

for (const char of CHARACTERS) {
  for (const state of STATES) {
    const file = path.join(ASSETS_DIR, `${char.id}-${state}.svg`)
    writeFileSync(file, renderSvg(char, state), 'utf8')
  }
}

function buildPopRig(char) {
  const [nx, ny] = char.notifyPos ?? [99, 30]
  const bodyShape =
    char.id === 'ghost' || char.id === 'jellyfish'
      ? {
          k: 'wave',
          kind: char.id === 'ghost' ? 'ghost' : 'jelly',
          cx: 64,
          cy: 64,
          scale: 43,
          fill: char.color,
        }
      : { k: 'path', d: shapePath(char.id, 64, 64, 43), fill: char.color }

  return {
    v: 1,
    box: [0, 0, 128, 128],
    bg: char.bg,
    shadow: { cx: 64, cy: 112, rx: 30, ry: 6, fill: char.color, op: 0.13 },
    body: {
      o: [64, 78],
      shapes: [bodyShape],
      pose: {
        working: { tx: -4.2, ty: 5.2, sx: 0.94, sy: 0.94, rot: -3.0 },
        needs: { ty: -1.0, sx: 1.01, sy: 1.02 },
        paused: { ty: 5.5, sx: 1.06, sy: 0.91, desat: 0.28 },
        done: { ty: -1.0, rot: -5.2 },
      },
      loop: {
        idle: { bobY: 2.2, rot: 2.0, scaleY: -0.022, freq: 2.6 },
        working: { bobY: 1.8, rot: 2.2, scaleY: 0.025, freq: 6.4 },
        needs: { hop: 4.2, rot: 2.5, scaleY: 0.055, freq: 5.8 },
        paused: { bobY: 0.9, scaleY: 0.018, freq: 2.2 },
        done: { hop: 6.2, rot: 4.5, scaleY: 0.07, freq: 6.2 },
      },
    },
    face: {
      kind: 'pill-morph',
      fill: '#FFFFFF',
      ex: 64 + char.eyeOffsetX,
      ey: 64 + char.eyeOffsetY,
      sp: char.eyeSpread,
      ...(char.eyeScale ? { eyeScale: char.eyeScale } : {}),
      idleTilt: char.idleTilt,
    },
    accents: {
      working: [
        {
          o: [79, 21],
          anim: 'bob',
          delay: 0,
          speed: 7.8,
          amp: 2.8,
          shapes: [
            { k: 'circle', cx: 79, cy: 21, r: 6.8, fill: char.bg },
            { k: 'circle', cx: 79, cy: 21, r: 4.5, fill: char.color, op: 0.54 },
          ],
        },
        {
          o: [96, 18],
          anim: 'bob',
          delay: 0.06,
          speed: 7.8,
          amp: 3.2,
          shapes: [
            { k: 'circle', cx: 96, cy: 18, r: 8.4, fill: char.bg },
            { k: 'circle', cx: 96, cy: 18, r: 6.0, fill: char.color },
          ],
        },
        {
          o: [112, 22],
          anim: 'bob',
          delay: 0.12,
          speed: 7.8,
          amp: 2.5,
          shapes: [
            { k: 'circle', cx: 112, cy: 22, r: 6.2, fill: char.bg },
            { k: 'circle', cx: 112, cy: 22, r: 4.1, fill: char.color, op: 0.46 },
          ],
        },
      ],
      needs: [
        {
          o: [nx, ny],
          anim: 'pulse',
          speed: 8.2,
          amp: 2.2,
          shapes: [
            { k: 'circle', cx: nx, cy: ny, r: 13.4, fill: char.bg },
            { k: 'circle', cx: nx, cy: ny, r: 8.8, fill: char.notifyColor },
          ],
        },
      ],
      done: [
        {
          o: [106, 22],
          anim: 'burst',
          delay: 0,
          speed: 9.5,
          amp: 2.5,
          shapes: [{ k: 'circle', cx: 106, cy: 22, r: 4.6, fill: char.color, op: 0.86 }],
        },
        {
          o: [114, 34],
          anim: 'burst',
          delay: 0.05,
          speed: 9.5,
          amp: 2.0,
          shapes: [{ k: 'circle', cx: 114, cy: 34, r: 3.0, fill: char.color, op: 0.54 }],
        },
        {
          o: [20, 105],
          anim: 'burst',
          delay: 0.09,
          speed: 9.5,
          amp: 1.5,
          shapes: [{ k: 'circle', cx: 20, cy: 105, r: 3.4, fill: char.color, op: 0.48 }],
        },
      ],
    },
  }
}

const manifest = {
  format: 1,
  id: 'pop-blobs',
  version: '1.1.0',
  name: 'Pop Blobs',
  description: 'Bold minimalist geometric shapes with continuous morphing cutout eyes and 5-state motion rigs.',
  locales: {
    'zh-CN': {
      name: '几何萌团',
      description: '极简高饱和几何萌物，标志性镂空白眼支持连续形变与 5 状态骨骼常驻动效。',
    },
  },
  license: 'MIT',
  avatars: CHARACTERS.map((c) => ({
    id: c.id,
    name: { en: c.en, 'zh-CN': c.zh },
    mode: 'fullBleed',
    states: Object.fromEntries(STATES.map((s) => [s, `assets/${c.id}-${s}.svg`])),
    rig: buildPopRig(c),
  })),
}

writeFileSync(path.join(PACK_DIR, 'avatars.json'), `${JSON.stringify(manifest)}\n`, 'utf8')
writeFileSync(
  path.join(PACK_DIR, 'README.md'),
  `# Pop Blobs (几何萌团)\n\nBold minimalist geometric Bot avatars with cutout eyes and 5-state expressions.\n\n- **Kind**: Bot avatar pack (\`avatar-pack\`, format 1)\n- **Mode**: \`fullBleed\`\n- **Avatars**: 12 geometric characters × 5 states (\`idle\`, \`working\`, \`needs\`, \`paused\`, \`done\`)\n- **License**: MIT\n`,
  'utf8',
)

console.log(`Generated pop-blobs: ${CHARACTERS.length} characters x ${STATES.length} states = ${CHARACTERS.length * STATES.length} SVGs`)
