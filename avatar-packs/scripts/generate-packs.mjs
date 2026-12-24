#!/usr/bin/env node
// Generates the official @kettu-labs Bot avatar packs (linecraft, pixel-bots, clay-buddies).
// Each pack has 6 distinct characters x 5 expressive states = 30 sanitized static SVGs.

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const STATES = ['idle', 'working', 'needs', 'paused', 'done']

function svgWrap(body, { crisp = false } = {}) {
  const render = crisp ? ' shape-rendering="crispEdges"' : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"${render}>\n${body}\n</svg>\n`
}

// ============================================================================
// PACK 1: LINECRAFT CREW (tinted — transparent background, crisp sticker ink)
// ============================================================================

const INK = '#1C2230'
const PAPER = '#FFFFFF'
const SHADE = '#E7EDF6'
const VISOR = '#252E42'
const CYAN = '#0EA5E9'
const ORANGE = '#FA5615'
const GREEN = '#16A34A'
const GOLD = '#F59E0B'
const ROSE = '#F43F5E'

function lineEyes(state, cx1, cx2, cy, r = 4.4, onDark = false) {
  const col = onDark ? '#F8FAFC' : INK
  const hi = onDark ? '#38BDF8' : '#FFFFFF'
  if (state === 'idle') {
    return [
      `<circle cx="${cx1}" cy="${cy}" r="${r}" fill="${col}"/>`,
      `<circle cx="${cx2}" cy="${cy}" r="${r}" fill="${col}"/>`,
      `<circle cx="${cx1 - 1.3}" cy="${cy - 1.4}" r="${r * 0.34}" fill="${hi}"/>`,
      `<circle cx="${cx2 - 1.3}" cy="${cy - 1.4}" r="${r * 0.34}" fill="${hi}"/>`,
    ].join('\n  ')
  }
  if (state === 'working') {
    const c = onDark ? '#38BDF8' : CYAN
    return [
      `<rect x="${cx1 - r - 1}" y="${cy - 2.6}" width="${(r + 1) * 2}" height="5.2" rx="2.6" fill="${c}"/>`,
      `<rect x="${cx2 - r - 1}" y="${cy - 2.6}" width="${(r + 1) * 2}" height="5.2" rx="2.6" fill="${c}"/>`,
      `<path d="M${cx1 - r - 1.5} ${cy - 6.5} L${cx1 + r + 1} ${cy - 4.2} M${cx2 + r + 1.5} ${cy - 6.5} L${cx2 - r - 1} ${cy - 4.2}" stroke="${col}" stroke-width="2.6" stroke-linecap="round"/>`,
    ].join('\n  ')
  }
  if (state === 'needs') {
    return [
      `<circle cx="${cx1}" cy="${cy}" r="${r + 1.1}" fill="${onDark ? '#FFFFFF' : '#FFFFFF'}" stroke="${col}" stroke-width="2.4"/>`,
      `<circle cx="${cx2}" cy="${cy}" r="${r + 1.1}" fill="${onDark ? '#FFFFFF' : '#FFFFFF'}" stroke="${col}" stroke-width="2.4"/>`,
      `<circle cx="${cx1}" cy="${cy - 0.5}" r="${r * 0.5}" fill="${INK}"/>`,
      `<circle cx="${cx2}" cy="${cy - 0.5}" r="${r * 0.5}" fill="${INK}"/>`,
    ].join('\n  ')
  }
  if (state === 'paused') {
    return [
      `<path d="M${cx1 - r - 0.8} ${cy} Q${cx1} ${cy + 5.2} ${cx1 + r + 0.8} ${cy}" fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round"/>`,
      `<path d="M${cx2 - r - 0.8} ${cy} Q${cx2} ${cy + 5.2} ${cx2 + r + 0.8} ${cy}" fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round"/>`,
    ].join('\n  ')
  }
  // done
  return [
    `<path d="M${cx1 - r - 1} ${cy + 1.8} Q${cx1} ${cy - 5.2} ${cx1 + r + 1} ${cy + 1.8}" fill="none" stroke="${onDark ? '#4ADE80' : col}" stroke-width="3" stroke-linecap="round"/>`,
    `<path d="M${cx2 - r - 1} ${cy + 1.8} Q${cx2} ${cy - 5.2} ${cx2 + r + 1} ${cy + 1.8}" fill="none" stroke="${onDark ? '#4ADE80' : col}" stroke-width="3" stroke-linecap="round"/>`,
  ].join('\n  ')
}

function lineMouth(state, cx, cy, onDark = false) {
  const col = onDark ? '#E2E8F0' : INK
  if (state === 'idle') {
    return `<path d="M${cx - 6} ${cy} Q${cx} ${cy + 5} ${cx + 6} ${cy}" fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round"/>`
  }
  if (state === 'working') {
    return `<path d="M${cx - 6.5} ${cy + 1} L${cx + 6.5} ${cy + 1}" fill="none" stroke="${col}" stroke-width="2.8" stroke-linecap="round"/>`
  }
  if (state === 'needs') {
    return `<ellipse cx="${cx}" cy="${cy + 2}" rx="4.2" ry="4.8" fill="${ORANGE}" stroke="${col}" stroke-width="2.2"/>`
  }
  if (state === 'paused') {
    return `<path d="M${cx - 4} ${cy + 2} Q${cx} ${cy + 0.2} ${cx + 4} ${cy + 2}" fill="none" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/>`
  }
  // done
  return `<path d="M${cx - 8} ${cy - 1} Q${cx} ${cy + 8.5} ${cx + 8} ${cy - 1} Z" fill="${GREEN}" stroke="${col}" stroke-width="2.4" stroke-linejoin="round"/>`
}

function lineStateOverlay(state) {
  if (state === 'working') {
    return [
      `<path d="M18 32 L26 24 M15 44 L23 41 M103 24 L111 32 M105 41 L113 44" stroke="${CYAN}" stroke-width="3.6" stroke-linecap="round"/>`,
      `<circle cx="104" cy="96" r="10" fill="${CYAN}" stroke="${INK}" stroke-width="3"/>`,
      `<path d="M100 96 L108 96 M104 92 L104 100" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round"/>`,
    ].join('\n  ')
  }
  if (state === 'needs') {
    return [
      `<circle cx="102" cy="27" r="13.5" fill="${ORANGE}" stroke="${INK}" stroke-width="3.2"/>`,
      `<path d="M98.5 23.5 C98.5 20 105.5 20 105.5 23.8 C105.5 26.2 102 26.8 102 29.2" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>`,
      `<circle cx="102" cy="33.6" r="1.8" fill="#FFFFFF"/>`,
    ].join('\n  ')
  }
  if (state === 'paused') {
    return [
      `<path d="M94 26 L105 26 L94 36 L105 36" fill="none" stroke="#FFFFFF" stroke-width="6.8" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="M107 16 L115 16 L107 23 L115 23" fill="none" stroke="#FFFFFF" stroke-width="5.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`,
      `<path d="M94 26 L105 26 L94 36 L105 36" fill="none" stroke="${INK}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="M107 16 L115 16 L107 23 L115 23" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.8"/>`,
    ].join('\n  ')
  }
  if (state === 'done') {
    return [
      `<path d="M24 22 L26.4 28.6 L33 31 L26.4 33.4 L24 40 L21.6 33.4 L15 31 L21.6 28.6 Z" fill="${GOLD}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`,
      `<circle cx="103" cy="28" r="12.5" fill="${GREEN}" stroke="${INK}" stroke-width="3.2"/>`,
      `<path d="M97.2 28.2 L101.2 32.2 L109 24.2" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
    ].join('\n  ')
  }
  return ''
}

function linecraftCharacter(id, state) {
  const halo = `stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"`
  const overlay = lineStateOverlay(state)

  if (id === 'architect') {
    // Boxy retro CRT & drafting compass bot
    const silhouette = `<rect x="24" y="34" width="80" height="68" rx="18"/>`
    return svgWrap(`  <g ${halo} fill="none">
    <path d="M64 16 L50 34 M64 16 L78 34"/>
    ${silhouette}
    <rect x="14" y="56" width="10" height="22" rx="5"/>
    <rect x="104" y="56" width="10" height="22" rx="5"/>
  </g>
  <path d="M64 16 L50 34 M64 16 L78 34" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
  <circle cx="64" cy="16" r="5" fill="${GOLD}" stroke="${INK}" stroke-width="3.2"/>
  <rect x="14" y="56" width="10" height="22" rx="5" fill="${SHADE}" stroke="${INK}" stroke-width="3.6"/>
  <rect x="104" y="56" width="10" height="22" rx="5" fill="${SHADE}" stroke="${INK}" stroke-width="3.6"/>
  <rect x="24" y="34" width="80" height="68" rx="18" fill="${PAPER}" stroke="${INK}" stroke-width="4"/>
  <path d="M26 86 Q64 96 102 86 L102 88 C102 96 94 100 86 100 L42 100 C34 100 26 96 26 88 Z" fill="${SHADE}"/>
  <rect x="34" y="45" width="60" height="40" rx="10" fill="${VISOR}" stroke="${INK}" stroke-width="3.2"/>
  <path d="M40 52 L88 52" stroke="#3B4966" stroke-width="1.5" stroke-dasharray="4 4"/>
  ${lineEyes(state, 51, 77, 63, 4.5, true)}
  ${lineMouth(state, 64, 74, true)}
  <rect x="44" y="92" width="14" height="4.5" rx="2.2" fill="${CYAN}"/>
  <circle cx="80" cy="94" r="2.6" fill="${ORANGE}"/>
  ${overlay}`)
  }

  if (id === 'reviewer') {
    // Owl-goggled inspector bot with twin round spectacles
    return svgWrap(`  <g ${halo} fill="none">
    <path d="M32 34 L25 18 L48 28 M96 34 L103 18 L80 28"/>
    <rect x="24" y="28" width="80" height="76" rx="34"/>
  </g>
  <path d="M32 38 L24 19 L50 30 Z" fill="${SHADE}" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>
  <path d="M96 38 L104 19 L78 30 Z" fill="${SHADE}" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>
  <rect x="24" y="28" width="80" height="76" rx="34" fill="${PAPER}" stroke="${INK}" stroke-width="4"/>
  <ellipse cx="64" cy="90" rx="24" ry="11" fill="${SHADE}"/>
  <circle cx="47" cy="60" r="15.5" fill="#F8FAFC" stroke="${INK}" stroke-width="3.8"/>
  <circle cx="81" cy="60" r="15.5" fill="#F8FAFC" stroke="${INK}" stroke-width="3.8"/>
  <path d="M62.5 60 L65.5 60" stroke="${INK}" stroke-width="3.8"/>
  <path d="M39 51 Q43 48 48 49" fill="none" stroke="${CYAN}" stroke-width="2.4" stroke-linecap="round" opacity="0.65"/>
  <path d="M73 51 Q77 48 82 49" fill="none" stroke="${CYAN}" stroke-width="2.4" stroke-linecap="round" opacity="0.65"/>
  ${lineEyes(state, 47, 81, 61, 4.4, false)}
  <path d="M59 75 L64 81 L69 75 Z" fill="${GOLD}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>
  ${state === 'done' ? `<path d="M55 86 Q64 93 73 86" fill="none" stroke="${GREEN}" stroke-width="3" stroke-linecap="round"/>` : state === 'needs' ? `<circle cx="64" cy="87" r="3.4" fill="${ORANGE}" stroke="${INK}" stroke-width="2"/>` : `<path d="M57 87 Q64 91 71 87" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`}
  ${overlay}`)
  }

  if (id === 'shipper') {
    // Sleek rocket-helmet delivery bot with twin fins and beacon
    return svgWrap(`  <g ${halo} fill="none">
    <path d="M64 14 L64 28"/>
    <path d="M24 72 L13 90 L28 92 Z M104 72 L115 90 L100 92 Z"/>
    <path d="M30 62 C30 34 45 24 64 24 C83 24 98 34 98 62 L98 92 C98 100 91 104 82 104 L46 104 C37 104 30 100 30 92 Z"/>
  </g>
  <line x1="64" y1="15" x2="64" y2="26" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
  <circle cx="64" cy="14" r="5.5" fill="${ORANGE}" stroke="${INK}" stroke-width="3.2"/>
  <path d="M30 70 L14 88 L30 91 Z" fill="${ORANGE}" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round"/>
  <path d="M98 70 L114 88 L98 91 Z" fill="${ORANGE}" stroke="${INK}" stroke-width="3.6" stroke-linejoin="round"/>
  <path d="M30 62 C30 34 45 24 64 24 C83 24 98 34 98 62 L98 92 C98 100 91 104 82 104 L46 104 C37 104 30 100 30 92 Z" fill="${PAPER}" stroke="${INK}" stroke-width="4"/>
  <rect x="40" y="44" width="48" height="34" rx="16" fill="${VISOR}" stroke="${INK}" stroke-width="3.4"/>
  ${lineEyes(state, 53, 75, 60, 4.2, true)}
  ${lineMouth(state, 64, 70, true)}
  <path d="M46 92 L82 92" stroke="${SHADE}" stroke-width="6" stroke-linecap="round"/>
  <path d="M54 104 L58 112 L64 107 L70 112 L74 104" fill="${state === 'working' ? CYAN : GOLD}" stroke="${INK}" stroke-width="2.8" stroke-linejoin="round"/>
  ${overlay}`)
  }

  if (id === 'sentry') {
    // Hexagonal shield-visor guardian bot with radar ears
    return svgWrap(`  <g ${halo} fill="none">
    <path d="M64 18 L100 34 L100 76 C100 92 82 104 64 110 C46 104 28 92 28 76 L28 34 Z"/>
    <circle cx="20" cy="54" r="7"/>
    <circle cx="108" cy="54" r="7"/>
  </g>
  <circle cx="20" cy="54" r="7" fill="${SHADE}" stroke="${INK}" stroke-width="3.6"/>
  <circle cx="108" cy="54" r="7" fill="${SHADE}" stroke="${INK}" stroke-width="3.6"/>
  <path d="M64 18 L100 34 L100 76 C100 92 82 104 64 110 C46 104 28 92 28 76 L28 34 Z" fill="${PAPER}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
  <path d="M64 25 L92 38 L92 74 C92 86 78 96 64 101" fill="none" stroke="${SHADE}" stroke-width="5" stroke-linecap="round"/>
  <rect x="37" y="45" width="54" height="28" rx="9" fill="${VISOR}" stroke="${INK}" stroke-width="3.4"/>
  ${lineEyes(state, 52, 76, 59, 4.3, true)}
  ${lineMouth(state, 64, 83, false)}
  <path d="M58 29 L64 24 L70 29" fill="none" stroke="${GOLD}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
  ${overlay}`)
  }

  if (id === 'scribe') {
    // Cozy beret & fountain-nib mascot with round reading glasses
    return svgWrap(`  <g ${halo} fill="none">
    <ellipse cx="62" cy="30" rx="34" ry="13"/>
    <circle cx="64" cy="68" r="36"/>
  </g>
  <circle cx="64" cy="68" r="36" fill="${PAPER}" stroke="${INK}" stroke-width="4"/>
  <path d="M34 84 Q64 100 94 84 C88 96 77 104 64 104 C51 104 40 96 34 84 Z" fill="${SHADE}"/>
  <path d="M27 38 C28 21 50 16 74 20 C90 22 101 29 97 38 C86 35 44 35 27 38 Z" fill="#6366F1" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round"/>
  <path d="M64 16 L67 10" stroke="${INK}" stroke-width="3.8" stroke-linecap="round"/>
  <circle cx="50" cy="64" r="11" fill="none" stroke="${INK}" stroke-width="3.2"/>
  <circle cx="78" cy="64" r="11" fill="none" stroke="${INK}" stroke-width="3.2"/>
  <path d="M61 64 L67 64" stroke="${INK}" stroke-width="3.2"/>
  ${lineEyes(state, 50, 78, 64, 3.8, false)}
  ${lineMouth(state, 64, 81, false)}
  <ellipse cx="38" cy="75" rx="4.5" ry="2.6" fill="${ROSE}" opacity="0.45"/>
  <ellipse cx="90" cy="75" rx="4.5" ry="2.6" fill="${ROSE}" opacity="0.45"/>
  ${overlay}`)
  }

  // spark: Glass-bulb-domed tinkerer bot with glowing filament & screw base
  const glow = state === 'working' ? '#BAE6FD' : state === 'done' ? '#FEF08A' : state === 'needs' ? '#FED7AA' : '#FFFBEB'
  return svgWrap(`  <g ${halo} fill="none">
    <circle cx="64" cy="54" r="35"/>
    <rect x="46" y="86" width="36" height="22" rx="8"/>
  </g>
  <rect x="46" y="84" width="36" height="22" rx="7" fill="${SHADE}" stroke="${INK}" stroke-width="3.8"/>
  <line x1="48" y1="92" x2="80" y2="92" stroke="${INK}" stroke-width="3"/>
  <line x1="50" y1="99" x2="78" y2="99" stroke="${INK}" stroke-width="3"/>
  <circle cx="64" cy="54" r="35" fill="${glow}" stroke="${INK}" stroke-width="4"/>
  <path d="M40 42 C42 30 52 24 62 24" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round" opacity="0.85"/>
  <path d="M56 84 L56 75 Q64 70 72 75 L72 84" fill="none" stroke="${GOLD}" stroke-width="2.8" stroke-linecap="round"/>
  ${lineEyes(state, 51, 77, 54, 4.4, false)}
  ${lineMouth(state, 64, 65, false)}
  ${overlay}`)
}

// ============================================================================
// PACK 2: PIXEL BOTS (fullBleed — crisp 16x16 logical pixel art on 128x128)
// ============================================================================

function renderPixelGrid(rows, palette) {
  const rects = []
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y]
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      let run = 1
      while (x + run < row.length && row[x + run] === ch) run++
      const fill = palette[ch]
      if (fill) {
        rects.push(`  <rect x="${x * 8}" y="${y * 8}" width="${run * 8}" height="8" fill="${fill}"/>`)
      }
      x += run
    }
  }
  return rects.join('\n')
}

function patchPixels(baseRows, patches) {
  const grid = baseRows.map((r) => r.split(''))
  for (const [y, x, str] of patches) {
    for (let i = 0; i < str.length; i++) {
      if (y >= 0 && y < 16 && x + i >= 0 && x + i < 16) {
        grid[y][x + i] = str[i]
      }
    }
  }
  return grid.map((r) => r.join(''))
}

function pixelStateBadge(state) {
  if (state === 'working') {
    return [
      [1, 13, 'cc'],
      [2, 14, 'c'],
      [2, 1, 'c'],
      [3, 1, 'cc'],
    ]
  }
  if (state === 'needs') {
    return [
      [1, 12, 'ooo'],
      [2, 12, 'owo'],
      [3, 12, 'ooo'],
      [4, 13, 'o'],
    ]
  }
  if (state === 'paused') {
    return [
      [1, 11, 'wwww'],
      [2, 13, 'w'],
      [3, 12, 'w'],
      [4, 11, 'wwww'],
    ]
  }
  if (state === 'done') {
    return [
      [1, 13, 'y'],
      [2, 12, 'yyy'],
      [3, 13, 'y'],
      [2, 2, 'y'],
    ]
  }
  return []
}

function pixelCharacter(id, state) {
  const common = {
    k: '#131826', // dark pixel outline
    w: '#FFFFFF', // pure white highlight
    c: '#38BDF8', // working cyan
    o: '#FA5615', // needs orange
    g: '#4ADE80', // done green
    y: '#FACC15', // star gold
    p: '#F472B6', // cheek pink
  }

  if (id === 'terminal-cat') {
    const pal = {
      ...common,
      '.': '#0F172A',
      ',': '#1E293B',
      b: '#94A3B8',
      l: '#CBD5E1',
      s: '#F8FAFC',
      v: '#0284C7',
    }
    const base = [
      '................',
      '..k..........k..',
      '.kbk........kbk.',
      '.kbbk..kk..kbbk.',
      '.kbbkkkkkkkkbbk.',
      '.kbbbbbbbbbbbbk.',
      '.kbbkkkkkkkkbbk.',
      '.kbkvvvvvvvvkbk.',
      '.kbkvvwwvvwwkbk.',
      '.kbkvvvvvvvvkbk.',
      '.kbbkkkkkkkkbbk.',
      '.kbpbbssbbsspbk.',
      '..kbbbbkbbkbbk..',
      '...kkkkkkkkkk...',
      ',,,..........,,,',
      ',,,,,,,,,,,,,,,,',
    ]
    const eyePatch = {
      idle: [
        [8, 4, 'vvwwvvww'],
        [11, 5, 'bbssbb'],
      ],
      working: [
        [7, 4, 'cccccccc'],
        [8, 4, 'cwwccwwc'],
        [9, 4, 'cccccccc'],
      ],
      needs: [
        [8, 4, 'vwwvvwwv'],
        [9, 4, 'vkkvvkkv'],
        [12, 7, 'oo'],
      ],
      paused: [
        [8, 4, 'vkkvvkkv'],
        [9, 4, 'vvvvvvvv'],
      ],
      done: [
        [7, 4, 'vvgvvvgv'],
        [8, 4, 'vgvgvgvg'],
        [9, 4, 'vvvvvvvv'],
        [12, 6, 'gggg'],
      ],
    }[state]
    const rows = patchPixels(base, [...eyePatch, ...pixelStateBadge(state)])
    return svgWrap(renderPixelGrid(rows, pal), { crisp: true })
  }

  if (id === 'robo-frog') {
    const pal = {
      ...common,
      '.': '#064E3B',
      ',': '#065F46',
      b: '#22C55E',
      l: '#86EFAC',
      d: '#15803D',
      s: '#DCFCE7',
    }
    const base = [
      '................',
      '................',
      '..kkkk....kkkk..',
      '.kwwwwk..kwwwwk.',
      '.kwwkkwkkwkkwwk.',
      '.kwwwwbbbbwwwwk.',
      '..kbbbbbbbbbbk..',
      '.kblbbbbbbbblbk.',
      '.kbbbbbbbbbbbbk.',
      '.kbbpbbbbbbpbbk.',
      '.kbbsskkkkssbbk.',
      '.kdbssssssssbdk.',
      '..kddbbbbbbddk..',
      '...kkkkkkkkkk...',
      ',,,..........,,,',
      ',,,,,,,,,,,,,,,,',
    ]
    const eyePatch = {
      idle: [],
      working: [
        [4, 2, 'cccc'],
        [4, 10, 'cccc'],
        [10, 5, 'kkkkkk'],
      ],
      needs: [
        [3, 2, 'wwww'],
        [4, 2, 'wkkw'],
        [4, 10, 'wkkw'],
        [10, 7, 'oo'],
        [11, 7, 'oo'],
      ],
      paused: [
        [4, 2, 'kkkk'],
        [4, 10, 'kkkk'],
      ],
      done: [
        [3, 3, 'kk'],
        [3, 11, 'kk'],
        [4, 2, 'kwwk'],
        [4, 10, 'kwwk'],
        [10, 5, 'kggggk'],
      ],
    }[state]
    const rows = patchPixels(base, [...eyePatch, ...pixelStateBadge(state)])
    return svgWrap(renderPixelGrid(rows, pal), { crisp: true })
  }

  if (id === 'astro-fox') {
    const pal = {
      ...common,
      '.': '#1E1B4B',
      ',': '#312E81',
      r: '#F97316',
      l: '#FDBA74',
      s: '#FFF7ED',
      h: '#E0E7FF',
      v: '#0F172A',
    }
    const base = [
      '.......y........',
      '...kkkkkkkkkk...',
      '..khhhhhhhhhhk..',
      '.khkrkhhhhkrkhk.',
      '.khkrrkkkkrrkhk.',
      '.khkrrrrrrrrkhk.',
      '.khkrkkrrkkrkhk.',
      '.khkrwkrrwkrkhk.',
      '.khkrrrssrrrkhk.',
      '.khksrrrrrrskhk.',
      '.khkssskkssskhk.',
      '..khksssssskhk..',
      '...kkkkkkkkkk...',
      '..khhhhhhhhhhk..',
      ',,,..........,,,',
      ',,,,,,,,,,,,,,,,',
    ]
    const eyePatch = {
      idle: [],
      working: [
        [6, 5, 'cccccc'],
        [7, 5, 'cwkcwc'],
      ],
      needs: [
        [6, 5, 'wwrrww'],
        [7, 5, 'wkrrkw'],
        [10, 7, 'oo'],
      ],
      paused: [
        [6, 5, 'rrrrrr'],
        [7, 5, 'kkrrkk'],
      ],
      done: [
        [6, 5, 'kgrrgk'],
        [7, 5, 'ggrrgg'],
        [10, 6, 'gggg'],
      ],
    }[state]
    const rows = patchPixels(base, [...eyePatch, ...pixelStateBadge(state)])
    return svgWrap(renderPixelGrid(rows, pal), { crisp: true })
  }

  if (id === 'mecha-duck') {
    const pal = {
      ...common,
      '.': '#FEF3C7',
      ',': '#FDE68A',
      b: '#FACC15',
      l: '#FEF08A',
      d: '#EAB308',
      a: '#F97316',
    }
    const base = [
      '................',
      '......kkk.......',
      '.....kbbbk......',
      '....kkkkkkk.....',
      '...kblbbbbbk....',
      '..kbbbbbbbbbk...',
      '..kbbkkbbkkbk...',
      '..kbbwkbbwkbk...',
      '..kbbbaaaabbk...',
      '..kbbaaaaaabk...',
      '..kbbbddddbbk...',
      '..kdbbbbbbbdk...',
      '...kddddddddk...',
      '....kkkkkkkk....',
      ',,,..........,,,',
      ',,,,,,,,,,,,,,,,',
    ]
    const eyePatch = {
      idle: [],
      working: [
        [6, 4, 'cccccccc'],
        [7, 4, 'cwwccwwc'],
      ],
      needs: [
        [6, 4, 'wwbbww'],
        [7, 4, 'wkbbkw'],
        [9, 6, 'oooo'],
      ],
      paused: [
        [6, 4, 'bbbbbb'],
        [7, 4, 'kkbbkk'],
      ],
      done: [
        [6, 5, 'kbbk'],
        [7, 4, 'kbbkkb'],
        [8, 6, 'aaaa'],
        [9, 6, 'agaa'],
      ],
    }[state]
    const rows = patchPixels(base, [...eyePatch, ...pixelStateBadge(state)])
    return svgWrap(renderPixelGrid(rows, pal), { crisp: true })
  }

  if (id === 'ghost-shell') {
    const pal = {
      ...common,
      '.': '#2E1065',
      ',': '#4C1D95',
      b: '#F5F3FF',
      l: '#DDD6FE',
      d: '#A78BFA',
    }
    const base = [
      '................',
      '................',
      '.....kkkkkk.....',
      '...kkbbbbbbkk...',
      '..kblbbbbbbbbk..',
      '..kbbbbbbbbbbk..',
      '..kbbkkbbkkbbk..',
      '..kbbwkbbwkbbk..',
      '..kbpbbbbbbpbk..',
      '..kbbbbkkbbbbk..',
      '..kbbbbbbbbbbk..',
      '..kdbbbbbbbbdk..',
      '..kdblkdbkdbdk..',
      '..kdk.kdkk.kdk..',
      ',,,..........,,,',
      ',,,,,,,,,,,,,,,,',
    ]
    const eyePatch = {
      idle: [],
      working: [
        [6, 4, 'ccbbcc'],
        [7, 4, 'cwbbwc'],
        [9, 6, 'cccc'],
      ],
      needs: [
        [6, 4, 'kkbbkk'],
        [7, 4, 'kwbbwk'],
        [9, 7, 'oo'],
        [10, 7, 'oo'],
      ],
      paused: [
        [6, 4, 'bbbbbb'],
        [7, 4, 'kkbbkk'],
      ],
      done: [
        [6, 5, 'kbbk'],
        [7, 4, 'kbbkkb'],
        [9, 6, 'gggg'],
      ],
    }[state]
    const rows = patchPixels(base, [...eyePatch, ...pixelStateBadge(state)])
    return svgWrap(renderPixelGrid(rows, pal), { crisp: true })
  }

  // bento-bot
  const pal = {
    ...common,
    '.': '#881337',
    ',': '#9F1239',
    b: '#FDA4AF',
    l: '#FFE4E6',
    d: '#F43F5E',
    v: '#1F2937',
  }
  const base = [
    '.......k........',
    '......kyk.......',
    '.......k........',
    '..kkkkkkkkkkkk..',
    '.kllllllllllllk.',
    '.klkkkkkkkkkklk.',
    '.klkvvvvvvvvklk.',
    '.klkvwwvvwwvklk.',
    '.klkvvvvvvvvklk.',
    '.klkkkkkkkkkklk.',
    '.kbbbbbkkbbbbbk.',
    '.kddddddddddddk.',
    '..kkkkkkkkkkkk..',
    '....kk....kk....',
    ',,,..........,,,',
    ',,,,,,,,,,,,,,,,',
  ]
  const eyePatch = {
    idle: [],
    working: [
      [7, 4, 'cccccccc'],
      [8, 5, 'cwccwc'],
    ],
    needs: [
      [7, 4, 'vwwvvwwv'],
      [8, 4, 'vkkvvkkv'],
      [10, 7, 'oo'],
    ],
    paused: [
      [7, 4, 'vkkvvkkv'],
      [8, 4, 'vvvvvvvv'],
    ],
    done: [
      [7, 4, 'vgvvgvvg'],
      [8, 4, 'vkvvkvvv'],
      [10, 6, 'gggg'],
    ],
  }[state]
  const rows = patchPixels(base, [...eyePatch, ...pixelStateBadge(state)])
  return svgWrap(renderPixelGrid(rows, pal), { crisp: true })
}

// ============================================================================
// PACK 3: CLAY BUDDIES (fullBleed — soft tactile 3D gradient studio companions)
// ============================================================================

function clayFace(state, cy = 66) {
  const cheeks = `<ellipse cx="42" cy="${cy + 9}" rx="6.5" ry="3.8" fill="#FB7185" opacity="0.38"/>
  <ellipse cx="86" cy="${cy + 9}" rx="6.5" ry="3.8" fill="#FB7185" opacity="0.38"/>`

  if (state === 'idle') {
    return `${cheeks}
  <ellipse cx="50" cy="${cy}" rx="5" ry="6.2" fill="#1E2433"/>
  <ellipse cx="78" cy="${cy}" rx="5" ry="6.2" fill="#1E2433"/>
  <circle cx="48.3" cy="${cy - 2.2}" r="1.9" fill="#FFFFFF"/>
  <circle cx="76.3" cy="${cy - 2.2}" r="1.9" fill="#FFFFFF"/>
  <path d="M57 ${cy + 10} Q64 ${cy + 16} 71 ${cy + 10}" fill="none" stroke="#1E2433" stroke-width="3.2" stroke-linecap="round"/>`
  }
  if (state === 'working') {
    return `${cheeks}
  <rect x="37" y="${cy - 8}" width="54" height="17" rx="8.5" fill="#1E293B" opacity="0.92"/>
  <rect x="43" y="${cy - 3}" width="16" height="6" rx="3" fill="#38BDF8"/>
  <rect x="69" y="${cy - 3}" width="16" height="6" rx="3" fill="#38BDF8"/>
  <path d="M58 ${cy + 14} L70 ${cy + 14}" fill="none" stroke="#1E2433" stroke-width="3" stroke-linecap="round"/>
  <circle cx="104" cy="26" r="9" fill="#0EA5E9" opacity="0.92"/>
  <path d="M100 26 L108 26 M104 22 L104 30" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>`
  }
  if (state === 'needs') {
    return `${cheeks}
  <circle cx="50" cy="${cy - 1}" r="6.2" fill="#FFFFFF" stroke="#1E2433" stroke-width="2.6"/>
  <circle cx="78" cy="${cy - 1}" r="6.2" fill="#FFFFFF" stroke="#1E2433" stroke-width="2.6"/>
  <circle cx="50" cy="${cy - 1}" r="3.1" fill="#1E2433"/>
  <circle cx="78" cy="${cy - 1}" r="3.1" fill="#1E2433"/>
  <circle cx="64" cy="${cy + 13}" r="4.8" fill="#FA5615"/>
  <circle cx="103" cy="26" r="12" fill="#FA5615"/>
  <path d="M100 22.5 C100 19.8 106 19.8 106 23 C106 25 103 25.5 103 27.6" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="103" cy="31.5" r="1.6" fill="#FFFFFF"/>`
  }
  if (state === 'paused') {
    return `${cheeks}
  <path d="M43 ${cy} Q50 ${cy + 6} 57 ${cy}" fill="none" stroke="#1E2433" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M71 ${cy} Q78 ${cy + 6} 85 ${cy}" fill="none" stroke="#1E2433" stroke-width="3.2" stroke-linecap="round"/>
  <ellipse cx="64" cy="${cy + 11}" rx="3.4" ry="2.2" fill="#1E2433" opacity="0.6"/>
  <circle cx="98" cy="30" r="8" fill="#FFFFFF" opacity="0.65"/>
  <circle cx="109" cy="19" r="4.5" fill="#FFFFFF" opacity="0.55"/>`
  }
  // done
  return `${cheeks}
  <path d="M43 ${cy + 2} Q50 ${cy - 6} 57 ${cy + 2}" fill="none" stroke="#1E2433" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M71 ${cy + 2} Q78 ${cy - 6} 85 ${cy + 2}" fill="none" stroke="#1E2433" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M55 ${cy + 9} Q64 ${cy + 19} 73 ${cy + 9} Z" fill="#16A34A"/>
  <path d="M102 15 L104.5 22 L111.5 24.5 L104.5 27 L102 34 L99.5 27 L92.5 24.5 L99.5 22 Z" fill="#FACC15"/>
  <path d="M24 23 L25.8 27.6 L30.4 29.4 L25.8 31.2 L24 35.8 L22.2 31.2 L17.6 29.4 L22.2 27.6 Z" fill="#FACC15" opacity="0.85"/>`
}

function clayCharacter(id, state) {
  const shadow = `<ellipse cx="64" cy="108" rx="34" ry="8" fill="#000000" opacity="0.13"/>`

  if (id === 'mochi') {
    return svgWrap(`  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFF1E6"/><stop offset="100%" stop-color="#FDE2CF"/>
    </linearGradient>
    <radialGradient id="body" cx="38%" cy="30%" r="72%">
      <stop offset="0%" stop-color="#FFFFFF"/><stop offset="68%" stop-color="#FFF5EA"/><stop offset="100%" stop-color="#E7CFC0"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" fill="url(#bg)"/>
  ${shadow}
  <path d="M64 38 C64 24 75 18 82 22 C80 31 72 36 64 38 Z" fill="#4ADE80"/>
  <path d="M64 38 C61 27 51 22 46 26 C49 33 56 37 64 38 Z" fill="#22C55E"/>
  <path d="M24 78 C24 48 41 34 64 34 C87 34 104 48 104 78 C104 97 89 106 64 106 C39 106 24 97 24 78 Z" fill="url(#body)"/>
  <ellipse cx="45" cy="49" rx="11" ry="6" transform="rotate(-24 45 49)" fill="#FFFFFF" opacity="0.85"/>
  ${clayFace(state, 70)}`)
  }

  if (id === 'pebble') {
    return svgWrap(`  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E6F4EC"/><stop offset="100%" stop-color="#CBE7D8"/>
    </linearGradient>
    <radialGradient id="body" cx="35%" cy="28%" r="75%">
      <stop offset="0%" stop-color="#99C2AE"/><stop offset="60%" stop-color="#6B9E87"/><stop offset="100%" stop-color="#477360"/>
    </radialGradient>
    <radialGradient id="cap" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#D1EAE0"/><stop offset="100%" stop-color="#89B5A0"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" fill="url(#bg)"/>
  ${shadow}
  <ellipse cx="64" cy="31" rx="17" ry="9.5" fill="url(#cap)"/>
  <ellipse cx="64" cy="72" rx="41" ry="34" fill="url(#body)"/>
  <ellipse cx="44" cy="53" rx="11" ry="5.5" transform="rotate(-22 44 53)" fill="#FFFFFF" opacity="0.38"/>
  ${clayFace(state, 70)}`)
  }

  if (id === 'ember') {
    return svgWrap(`  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFF3E0"/><stop offset="100%" stop-color="#FFD8B8"/>
    </linearGradient>
    <radialGradient id="body" cx="40%" cy="32%" r="74%">
      <stop offset="0%" stop-color="#FDE047"/><stop offset="48%" stop-color="#FB923C"/><stop offset="100%" stop-color="#EA580C"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" fill="url(#bg)"/>
  ${shadow}
  <path d="M64 18 C79 34 100 52 100 76 C100 96 84 107 64 107 C44 107 28 96 28 76 C28 54 46 39 56 26 C57 34 61 36 64 18 Z" fill="url(#body)"/>
  <ellipse cx="49" cy="56" rx="8" ry="13" transform="rotate(14 49 56)" fill="#FFFFFF" opacity="0.38"/>
  ${clayFace(state, 73)}`)
  }

  if (id === 'cloud') {
    return svgWrap(`  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#E0F2FE"/><stop offset="100%" stop-color="#BAE6FD"/>
    </linearGradient>
    <radialGradient id="body" cx="38%" cy="28%" r="75%">
      <stop offset="0%" stop-color="#FFFFFF"/><stop offset="68%" stop-color="#F0F9FF"/><stop offset="100%" stop-color="#CBD5E1"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" fill="url(#bg)"/>
  ${shadow}
  <line x1="64" y1="22" x2="64" y2="38" stroke="#38BDF8" stroke-width="4.5" stroke-linecap="round"/>
  <circle cx="64" cy="20" r="6" fill="#0EA5E9"/>
  <path d="M35 96 C22 96 18 85 20 75 C18 62 28 52 40 53 C44 40 57 34 70 38 C81 36 93 44 95 56 C106 58 111 69 108 80 C107 90 98 96 87 96 Z" fill="url(#body)"/>
  <ellipse cx="48" cy="51" rx="10" ry="5" transform="rotate(-18 48 51)" fill="#FFFFFF" opacity="0.9"/>
  ${clayFace(state, 69)}`)
  }

  if (id === 'berry') {
    return svgWrap(`  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#FFE4EC"/><stop offset="100%" stop-color="#FBCFE8"/>
    </linearGradient>
    <radialGradient id="body" cx="36%" cy="30%" r="75%">
      <stop offset="0%" stop-color="#FB7185"/><stop offset="62%" stop-color="#E11D48"/><stop offset="100%" stop-color="#9F1239"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" fill="url(#bg)"/>
  ${shadow}
  <path d="M40 36 C48 25 58 24 64 31 C70 24 80 25 88 36 C77 38 70 38 64 41 C58 38 51 38 40 36 Z" fill="#22C55E"/>
  <rect x="61" y="19" width="6" height="14" rx="3" fill="#15803D"/>
  <path d="M28 65 C28 43 44 35 64 35 C84 35 100 43 100 65 C100 92 84 107 64 107 C44 107 28 92 28 65 Z" fill="url(#body)"/>
  <ellipse cx="45" cy="51" rx="9" ry="5" transform="rotate(-28 45 51)" fill="#FFFFFF" opacity="0.35"/>
  ${clayFace(state, 68)}`)
  }

  // orbit: Ringed mini-planet buddy
  return svgWrap(`  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#EDE9FE"/><stop offset="100%" stop-color="#C7D2FE"/>
    </linearGradient>
    <radialGradient id="body" cx="36%" cy="28%" r="75%">
      <stop offset="0%" stop-color="#A5B4FC"/><stop offset="60%" stop-color="#6366F1"/><stop offset="100%" stop-color="#3730A3"/>
    </radialGradient>
  </defs>
  <rect width="128" height="128" fill="url(#bg)"/>
  ${shadow}
  <ellipse cx="64" cy="70" rx="54" ry="15" transform="rotate(-16 64 70)" fill="none" stroke="#F59E0B" stroke-width="9" opacity="0.5"/>
  <circle cx="64" cy="66" r="37" fill="url(#body)"/>
  <ellipse cx="47" cy="46" rx="10" ry="5.5" transform="rotate(-25 47 46)" fill="#FFFFFF" opacity="0.38"/>
  <path d="M13 84 C32 95 96 76 115 55" fill="none" stroke="#FBBF24" stroke-width="8.5" stroke-linecap="round"/>
  ${clayFace(state, 62)}`)
}

// ============================================================================
// DECLARATIVE ZERO-SCRIPT MOTION RIG BUILDERS (linecraft, pixel-bots, clay-buddies)
// ============================================================================

function linecraftAccents() {
  return {
    working: [
      {
        o: [64, 34],
        anim: 'flicker',
        speed: 6.5,
        amp: 2,
        shapes: [
          { k: 'path', d: 'M18 32 L26 24 M15 44 L23 41 M103 24 L111 32 M105 41 L113 44', fill: 'none', stroke: CYAN, sw: 3.6 },
        ],
      },
      {
        o: [104, 96],
        anim: 'spin',
        speed: 8.5,
        amp: 1.5,
        shapes: [
          { k: 'circle', cx: 104, cy: 96, r: 10, fill: CYAN, stroke: INK, sw: 3 },
          { k: 'path', d: 'M100 96 L108 96 M104 92 L104 100', fill: 'none', stroke: '#FFFFFF', sw: 2.8 },
        ],
      },
    ],
    needs: [
      {
        o: [102, 27],
        anim: 'pulse',
        speed: 8.0,
        amp: 2.6,
        shapes: [
          { k: 'circle', cx: 102, cy: 27, r: 13.5, fill: ORANGE, stroke: INK, sw: 3.2 },
          { k: 'path', d: 'M98.5 23.5 C98.5 20 105.5 20 105.5 23.8 C105.5 26.2 102 26.8 102 29.2', fill: 'none', stroke: '#FFFFFF', sw: 3 },
          { k: 'circle', cx: 102, cy: 33.6, r: 1.8, fill: '#FFFFFF' },
        ],
      },
    ],
    paused: [
      {
        o: [99, 31],
        anim: 'drift',
        speed: 5.6,
        amp: 2.6,
        shapes: [
          { k: 'path', d: 'M94 26 L105 26 L94 36 L105 36', fill: 'none', stroke: '#FFFFFF', sw: 6.8 },
          { k: 'path', d: 'M94 26 L105 26 L94 36 L105 36', fill: 'none', stroke: INK, sw: 3.2 },
        ],
      },
      {
        o: [111, 20],
        anim: 'drift',
        delay: 0.2,
        speed: 5.6,
        amp: 2.2,
        shapes: [
          { k: 'path', d: 'M107 16 L115 16 L107 23 L115 23', fill: 'none', stroke: '#FFFFFF', sw: 5.6, op: 0.85 },
          { k: 'path', d: 'M107 16 L115 16 L107 23 L115 23', fill: 'none', stroke: INK, sw: 2.4, op: 0.85 },
        ],
      },
    ],
    done: [
      {
        o: [24, 31],
        anim: 'spin',
        speed: 6.2,
        amp: 2.4,
        shapes: [
          { k: 'path', d: 'M24 22 L26.4 28.6 L33 31 L26.4 33.4 L24 40 L21.6 33.4 L15 31 L21.6 28.6 Z', fill: GOLD, stroke: INK, sw: 2.2 },
        ],
      },
      {
        o: [103, 28],
        anim: 'pulse',
        speed: 6.8,
        amp: 2.0,
        shapes: [
          { k: 'circle', cx: 103, cy: 28, r: 12.5, fill: GREEN, stroke: INK, sw: 3.2 },
          { k: 'path', d: 'M97.2 28.2 L101.2 32.2 L109 24.2', fill: 'none', stroke: '#FFFFFF', sw: 3.2 },
        ],
      },
    ],
  }
}

function linecraftBodyMotion() {
  return {
    pose: {
      working: { ty: -0.8 },
      needs: { ty: -2.0, rot: -3.0 },
      paused: { ty: 3.0, rot: 2.0, sy: 0.96, sx: 1.02 },
      done: { ty: -1.8 },
    },
    loop: {
      idle: { bobY: 1.4, rot: 1.4, scaleY: -0.015, freq: 2.6 },
      working: { bobY: 0.9, rot: 1.8, scaleY: 0.014, freq: 14.0 },
      needs: { hop: 4.2, rot: 2.4, scaleY: 0.04, freq: 6.0 },
      paused: { bobY: 0.8, scaleY: 0.012, freq: 2.0 },
      done: { hop: 6.2, rot: 4.0, scaleY: 0.055, freq: 6.4 },
    },
  }
}

function buildLinecraftRig(id) {
  const { pose, loop } = linecraftBodyMotion()
  const shadow = { cx: 64, cy: 111, rx: 32, ry: 5.8, fill: '#1C2230', op: 0.12 }
  const accents = linecraftAccents()

  if (id === 'architect') {
    return {
      v: 1,
      box: [0, 0, 128, 128],
      shadow,
      body: {
        o: [64, 102],
        pose,
        loop,
        shapes: [
          { k: 'rect', x: 24, y: 34, w: 80, h: 68, rx: 18, fill: 'none', stroke: '#FFFFFF', sw: 9, op: 0.72 },
          { k: 'rect', x: 24, y: 34, w: 80, h: 68, rx: 18, fill: PAPER, stroke: INK, sw: 4 },
          { k: 'path', d: 'M26 86 Q64 96 102 86 L102 88 C102 96 94 100 86 100 L42 100 C34 100 26 96 26 88 Z', fill: SHADE },
          { k: 'rect', x: 34, y: 45, w: 60, h: 40, rx: 10, fill: VISOR, stroke: INK, sw: 3.2 },
          { k: 'rect', x: 44, y: 92, w: 14, h: 4.5, rx: 2.2, fill: CYAN },
          { k: 'circle', cx: 80, cy: 94, r: 2.6, fill: ORANGE },
        ],
      },
      parts: [
        {
          id: 'antenna',
          o: [64, 34],
          layer: 'back',
          lag: 0.08,
          pose: { needs: { rot: -7 }, paused: { rot: 11 } },
          loop: {
            idle: { rot: 5, freq: 2.6 },
            working: { rot: 8.5, freq: 13.0 },
            needs: { rot: 7, freq: 9.0 },
            paused: { rot: 2, freq: 2.0 },
            done: { rot: 11, freq: 12.0 },
          },
          shapes: [
            { k: 'path', d: 'M64 16 L50 34 M64 16 L78 34', fill: 'none', stroke: '#FFFFFF', sw: 9, op: 0.72 },
            { k: 'path', d: 'M64 16 L50 34 M64 16 L78 34', fill: 'none', stroke: INK, sw: 4 },
            { k: 'circle', cx: 64, cy: 16, r: 5, fill: GOLD, stroke: INK, sw: 3.2 },
          ],
        },
        {
          id: 'ears',
          o: [64, 67],
          layer: 'back',
          lag: 0.06,
          loop: { idle: { bobY: -0.8, freq: 2.6 }, working: { bobY: -1.4, freq: 14 }, done: { bobY: -2, freq: 6.4 } },
          shapes: [
            { k: 'rect', x: 14, y: 56, w: 10, h: 22, rx: 5, fill: SHADE, stroke: INK, sw: 3.6 },
            { k: 'rect', x: 104, y: 56, w: 10, h: 22, rx: 5, fill: SHADE, stroke: INK, sw: 3.6 },
          ],
        },
      ],
      face: {
        kind: 'dual-arc',
        style: 'linecraft',
        lx: 51,
        rx: 77,
        cy: 63,
        r: 4.5,
        onDark: true,
        mouth: { cx: 64, cy: 74, onDark: true },
        scanline: { x1: 40, x2: 88, y: 52 },
      },
      accents,
    }
  }

  if (id === 'reviewer') {
    return {
      v: 1,
      box: [0, 0, 128, 128],
      shadow,
      body: {
        o: [64, 104],
        pose,
        loop,
        shapes: [
          { k: 'rect', x: 24, y: 28, w: 80, h: 76, rx: 34, fill: 'none', stroke: '#FFFFFF', sw: 9, op: 0.7 },
          { k: 'rect', x: 24, y: 28, w: 80, h: 76, rx: 34, fill: PAPER, stroke: INK, sw: 4 },
          { k: 'ellipse', cx: 64, cy: 90, rx: 24, ry: 11, fill: SHADE },
          { k: 'circle', cx: 47, cy: 60, r: 15.5, fill: '#F8FAFC', stroke: INK, sw: 3.8 },
          { k: 'circle', cx: 81, cy: 60, r: 15.5, fill: '#F8FAFC', stroke: INK, sw: 3.8 },
          { k: 'path', d: 'M62.5 60 L65.5 60', stroke: INK, sw: 3.8 },
          { k: 'path', d: 'M39 51 Q43 48 48 49 M73 51 Q77 48 82 49', fill: 'none', stroke: CYAN, sw: 2.4, op: 0.65 },
          { k: 'path', d: 'M59 75 L64 81 L69 75 Z', fill: GOLD, stroke: INK, sw: 2.6 },
        ],
      },
      parts: [
        {
          id: 'earL',
          o: [38, 34],
          layer: 'back',
          lag: 0.08,
          pose: { needs: { rot: -10 }, paused: { rot: 14, sy: 0.72 } },
          loop: { idle: { rot: -3, freq: 2.6 }, working: { rot: -7, freq: 11 }, done: { rot: -10, freq: 10 } },
          shapes: [{ k: 'path', d: 'M32 38 L24 19 L50 30 Z', fill: SHADE, stroke: INK, sw: 3.8 }],
        },
        {
          id: 'earR',
          o: [90, 34],
          layer: 'back',
          lag: 0.08,
          pose: { needs: { rot: 10 }, paused: { rot: -14, sy: 0.72 } },
          loop: { idle: { rot: 3, freq: 2.6 }, working: { rot: 7, freq: 11 }, done: { rot: 10, freq: 10 } },
          shapes: [{ k: 'path', d: 'M96 38 L104 19 L78 30 Z', fill: SHADE, stroke: INK, sw: 3.8 }],
        },
      ],
      face: { kind: 'dual-arc', style: 'linecraft', lx: 47, rx: 81, cy: 61, r: 4.4, mouth: { cx: 64, cy: 86 } },
      accents,
    }
  }

  if (id === 'shipper') {
    return {
      v: 1,
      box: [0, 0, 128, 128],
      shadow,
      body: {
        o: [64, 104],
        pose,
        loop,
        shapes: [
          { k: 'path', d: 'M30 62 C30 34 45 24 64 24 C83 24 98 34 98 62 L98 92 C98 100 91 104 82 104 L46 104 C37 104 30 100 30 92 Z', fill: 'none', stroke: '#FFFFFF', sw: 9, op: 0.7 },
          { k: 'path', d: 'M30 62 C30 34 45 24 64 24 C83 24 98 34 98 62 L98 92 C98 100 91 104 82 104 L46 104 C37 104 30 100 30 92 Z', fill: PAPER, stroke: INK, sw: 4 },
          { k: 'rect', x: 40, y: 44, w: 48, h: 34, rx: 16, fill: VISOR, stroke: INK, sw: 3.4 },
          { k: 'path', d: 'M46 92 L82 92', fill: 'none', stroke: SHADE, sw: 6 },
        ],
      },
      parts: [
        {
          id: 'beacon',
          o: [64, 26],
          layer: 'back',
          lag: 0.08,
          loop: { idle: { rot: 4, freq: 2.6 }, working: { rot: 9, freq: 14 }, done: { rot: 11, freq: 11 } },
          shapes: [
            { k: 'path', d: 'M64 15 L64 26', stroke: INK, sw: 4 },
            { k: 'circle', cx: 64, cy: 14, r: 5.5, fill: ORANGE, stroke: INK, sw: 3.2 },
          ],
        },
        {
          id: 'fins',
          o: [64, 82],
          layer: 'back',
          lag: 0.07,
          loop: { working: { scaleY: 0.08, freq: 14 }, done: { scaleY: 0.1, freq: 9 } },
          shapes: [
            { k: 'path', d: 'M30 70 L14 88 L30 91 Z', fill: ORANGE, stroke: INK, sw: 3.6 },
            { k: 'path', d: 'M98 70 L114 88 L98 91 Z', fill: ORANGE, stroke: INK, sw: 3.6 },
          ],
        },
        {
          id: 'flame',
          o: [64, 104],
          layer: 'back',
          pose: { paused: { sy: 0.4, op: 0.4 }, working: { sy: 1.3 } },
          loop: { working: { scaleY: 0.25, freq: 20 }, done: { scaleY: 0.22, freq: 16 }, idle: { scaleY: 0.08, freq: 5 } },
          shapes: [{ k: 'path', d: 'M54 104 L58 112 L64 107 L70 112 L74 104 Z', fill: GOLD, stroke: INK, sw: 2.8 }],
        },
      ],
      face: { kind: 'dual-arc', style: 'linecraft', lx: 53, rx: 75, cy: 60, r: 4.2, onDark: true, mouth: { cx: 64, cy: 70, onDark: true } },
      accents,
    }
  }

  if (id === 'sentry') {
    return {
      v: 1,
      box: [0, 0, 128, 128],
      shadow,
      body: {
        o: [64, 108],
        pose,
        loop,
        shapes: [
          { k: 'path', d: 'M64 18 L100 34 L100 76 C100 92 82 104 64 110 C46 104 28 92 28 76 L28 34 Z', fill: 'none', stroke: '#FFFFFF', sw: 9, op: 0.7 },
          { k: 'path', d: 'M64 18 L100 34 L100 76 C100 92 82 104 64 110 C46 104 28 92 28 76 L28 34 Z', fill: PAPER, stroke: INK, sw: 4 },
          { k: 'path', d: 'M64 25 L92 38 L92 74 C92 86 78 96 64 101', fill: 'none', stroke: SHADE, sw: 5 },
          { k: 'rect', x: 37, y: 45, w: 54, h: 28, rx: 9, fill: VISOR, stroke: INK, sw: 3.4 },
          { k: 'path', d: 'M58 29 L64 24 L70 29', fill: 'none', stroke: GOLD, sw: 3.4 },
        ],
      },
      parts: [
        {
          id: 'radars',
          o: [64, 54],
          layer: 'back',
          lag: 0.08,
          loop: { idle: { bobY: -1, freq: 2.6 }, working: { bobY: -2, freq: 12 }, needs: { bobY: -2.4, freq: 7 } },
          shapes: [
            { k: 'circle', cx: 20, cy: 54, r: 7, fill: SHADE, stroke: INK, sw: 3.6 },
            { k: 'circle', cx: 108, cy: 54, r: 7, fill: SHADE, stroke: INK, sw: 3.6 },
          ],
        },
      ],
      face: { kind: 'dual-arc', style: 'linecraft', lx: 52, rx: 76, cy: 59, r: 4.3, onDark: true, mouth: { cx: 64, cy: 83 } },
      accents,
    }
  }

  if (id === 'scribe') {
    return {
      v: 1,
      box: [0, 0, 128, 128],
      shadow,
      body: {
        o: [64, 104],
        pose,
        loop,
        shapes: [
          { k: 'circle', cx: 64, cy: 68, r: 36, fill: 'none', stroke: '#FFFFFF', sw: 9, op: 0.7 },
          { k: 'circle', cx: 64, cy: 68, r: 36, fill: PAPER, stroke: INK, sw: 4 },
          { k: 'path', d: 'M34 84 Q64 100 94 84 C88 96 77 104 64 104 C51 104 40 96 34 84 Z', fill: SHADE },
          { k: 'circle', cx: 50, cy: 64, r: 11, fill: 'none', stroke: INK, sw: 3.2 },
          { k: 'circle', cx: 78, cy: 64, r: 11, fill: 'none', stroke: INK, sw: 3.2 },
          { k: 'path', d: 'M61 64 L67 64', stroke: INK, sw: 3.2 },
        ],
      },
      parts: [
        {
          id: 'beret',
          o: [64, 34],
          lag: 0.08,
          pose: { needs: { ty: -2.5, rot: -6 }, paused: { ty: 1.5, rot: 4 } },
          loop: { idle: { rot: 3, freq: 2.6 }, working: { rot: 5, freq: 10 }, done: { bobY: -2, rot: 7, freq: 8 } },
          shapes: [
            { k: 'path', d: 'M27 38 C28 21 50 16 74 20 C90 22 101 29 97 38 C86 35 44 35 27 38 Z', fill: '#6366F1', stroke: INK, sw: 3.8 },
            { k: 'path', d: 'M64 16 L67 10', stroke: INK, sw: 3.8 },
          ],
        },
      ],
      face: { kind: 'dual-arc', style: 'linecraft', lx: 50, rx: 78, cy: 64, r: 3.8, cheeks: { lx: 38, rx: 90, cy: 75 }, mouth: { cx: 64, cy: 81 } },
      accents,
    }
  }

  // spark
  return {
    v: 1,
    box: [0, 0, 128, 128],
    shadow,
    body: {
      o: [64, 106],
      pose,
      loop,
      shapes: [
        { k: 'rect', x: 46, y: 84, w: 36, h: 22, rx: 7, fill: SHADE, stroke: INK, sw: 3.8 },
        { k: 'path', d: 'M48 92 L80 92 M50 99 L78 99', stroke: INK, sw: 3 },
        { k: 'circle', cx: 64, cy: 54, r: 35, fill: '#FFFBEB', stroke: INK, sw: 4 },
        { k: 'path', d: 'M40 42 C42 30 52 24 62 24', fill: 'none', stroke: '#FFFFFF', sw: 4.5, op: 0.85 },
        { k: 'path', d: 'M56 84 L56 75 Q64 70 72 75 L72 84', fill: 'none', stroke: GOLD, sw: 2.8 },
      ],
    },
    face: { kind: 'dual-arc', style: 'linecraft', lx: 51, rx: 77, cy: 54, r: 4.4, mouth: { cx: 64, cy: 65 } },
    accents,
  }
}

function buildPixelRig(id) {
  const common = { k: '#131826', w: '#FFFFFF', c: '#38BDF8', o: '#FA5615', g: '#4ADE80', y: '#FACC15', p: '#F472B6' }
  const specs = {
    'terminal-cat': {
      bg: '#0F172A',
      floor: '#1E293B',
      pal: { ...common, b: '#94A3B8', l: '#CBD5E1', s: '#F8FAFC', v: '#0284C7' },
      rows: [
        '................',
        '..k..........k..',
        '.kbk........kbk.',
        '.kbbk..kk..kbbk.',
        '.kbbkkkkkkkkbbk.',
        '.kbbbbbbbbbbbbk.',
        '.kbbkkkkkkkkbbk.',
        '.kbkvvvvvvvvkbk.',
        '.kbkvvwwvvwwkbk.',
        '.kbkvvvvvvvvkbk.',
        '.kbbkkkkkkkkbbk.',
        '.kbpbbssbbsspbk.',
        '..kbbbbkbbkbbk..',
        '...kkkkkkkkkk...',
      ],
      visor: { x: 32, y: 56, w: 64, h: 24, fill: '#38BDF8', glint: '#FFFFFF' },
      blink: { rects: [[32, 64, 64, 8, '#0284C7'], [40, 64, 16, 8, '#131826'], [72, 64, 16, 8, '#131826']] },
      states: {
        idle: [[8, 4, 'vvwwvvww'], [11, 5, 'bbssbb']],
        working: [[7, 4, 'cccccccc'], [8, 4, 'cwwccwwc'], [9, 4, 'cccccccc']],
        needs: [[8, 4, 'vwwvvwwv'], [9, 4, 'vkkvvkkv'], [12, 7, 'oo']],
        paused: [[8, 4, 'vkkvvkkv'], [9, 4, 'vvvvvvvv']],
        done: [[7, 4, 'vvgvvvgv'], [8, 4, 'vgvgvgvg'], [9, 4, 'vvvvvvvv'], [12, 6, 'gggg']],
      },
    },
    'robo-frog': {
      bg: '#064E3B',
      floor: '#065F46',
      pal: { ...common, b: '#22C55E', l: '#86EFAC', d: '#15803D', s: '#DCFCE7' },
      rows: [
        '................',
        '................',
        '..kkkk....kkkk..',
        '.kwwwwk..kwwwwk.',
        '.kwwkkwkkwkkwwk.',
        '.kwwwwbbbbwwwwk.',
        '..kbbbbbbbbbbk..',
        '.kblbbbbbbbblbk.',
        '.kbbbbbbbbbbbbk.',
        '.kbbpbbbbbbpbbk.',
        '.kbbsskkkkssbbk.',
        '.kdbssssssssbdk.',
        '..kddbbbbbbddk..',
        '...kkkkkkkkkk...',
      ],
      visor: { x: 16, y: 32, w: 96, h: 8, fill: '#38BDF8', glint: '#FFFFFF' },
      blink: { rects: [[16, 32, 32, 8, '#131826'], [80, 32, 32, 8, '#131826']] },
      states: {
        idle: [],
        working: [[4, 2, 'cccc'], [4, 10, 'cccc'], [10, 5, 'kkkkkk']],
        needs: [[3, 2, 'wwww'], [4, 2, 'wkkw'], [4, 10, 'wkkw'], [10, 7, 'oo'], [11, 7, 'oo']],
        paused: [[4, 2, 'kkkk'], [4, 10, 'kkkk']],
        done: [[3, 3, 'kk'], [3, 11, 'kk'], [4, 2, 'kwwk'], [4, 10, 'kwwk'], [10, 5, 'kggggk']],
      },
    },
    'astro-fox': {
      bg: '#1E1B4B',
      floor: '#312E81',
      pal: { ...common, r: '#F97316', l: '#FDBA74', s: '#FFF7ED', h: '#E0E7FF', v: '#0F172A' },
      rows: [
        '................',
        '...kkkkkkkkkk...',
        '..khhhhhhhhhhk..',
        '.khkrkhhhhkrkhk.',
        '.khkrrkkkkrrkhk.',
        '.khkrrrrrrrrkhk.',
        '.khkrkkrrkkrkhk.',
        '.khkrwkrrwkrkhk.',
        '.khkrrrssrrrkhk.',
        '.khksrrrrrrskhk.',
        '.khkssskkssskhk.',
        '..khksssssskhk..',
        '...kkkkkkkkkk...',
        '..khhhhhhhhhhk..',
      ],
      visor: { x: 40, y: 48, w: 48, h: 16, fill: '#38BDF8', glint: '#FFFFFF' },
      blink: { rects: [[40, 48, 48, 8, '#F97316'], [40, 56, 16, 8, '#131826'], [72, 56, 16, 8, '#131826']] },
      states: {
        idle: [],
        working: [[6, 5, 'cccccc'], [7, 5, 'cwkcwc']],
        needs: [[6, 5, 'wwrrww'], [7, 5, 'wkrrkw'], [10, 7, 'oo']],
        paused: [[6, 5, 'rrrrrr'], [7, 5, 'kkrrkk']],
        done: [[6, 5, 'kgrrgk'], [7, 5, 'ggrrgg'], [10, 6, 'gggg']],
      },
    },
    'mecha-duck': {
      bg: '#FEF3C7',
      floor: '#FDE68A',
      pal: { ...common, b: '#FACC15', l: '#FEF08A', d: '#EAB308', a: '#F97316' },
      rows: [
        '................',
        '......kkk.......',
        '.....kbbbk......',
        '....kkkkkkk.....',
        '...kblbbbbbk....',
        '..kbbbbbbbbbk...',
        '..kbbkkbbkkbk...',
        '..kbbwkbbwkbk...',
        '..kbbbaaaabbk...',
        '..kbbaaaaaabk...',
        '..kbbbddddbbk...',
        '..kdbbbbbbbdk...',
        '...kddddddddk...',
        '....kkkkkkkk....',
      ],
      visor: { x: 32, y: 48, w: 64, h: 16, fill: '#38BDF8', glint: '#FFFFFF' },
      blink: { rects: [[32, 48, 56, 8, '#FACC15'], [32, 56, 16, 8, '#131826'], [64, 56, 16, 8, '#131826']] },
      states: {
        idle: [],
        working: [[6, 4, 'cccccccc'], [7, 4, 'cwwccwwc']],
        needs: [[6, 4, 'wwbbww'], [7, 4, 'wkbbkw'], [9, 6, 'oooo']],
        paused: [[6, 4, 'bbbbbb'], [7, 4, 'kkbbkk']],
        done: [[6, 5, 'kbbk'], [7, 4, 'kbbkkb'], [8, 6, 'aaaa'], [9, 6, 'agaa']],
      },
    },
    'ghost-shell': {
      bg: '#2E1065',
      floor: '#4C1D95',
      pal: { ...common, b: '#F5F3FF', l: '#DDD6FE', d: '#A78BFA' },
      rows: [
        '................',
        '................',
        '.....kkkkkk.....',
        '...kkbbbbbbkk...',
        '..kblbbbbbbbbk..',
        '..kbbbbbbbbbbk..',
        '..kbbkkbbkkbbk..',
        '..kbbwkbbwkbbk..',
        '..kbpbbbbbbpbk..',
        '..kbbbbkkbbbbk..',
        '..kbbbbbbbbbbk..',
        '..kdbbbbbbbbdk..',
        '..kdblkdbkdbdk..',
        '..kdk.kdkk.kdk..',
      ],
      visor: { x: 32, y: 48, w: 64, h: 16, fill: '#38BDF8', glint: '#FFFFFF' },
      blink: { rects: [[32, 48, 56, 8, '#F5F3FF'], [32, 56, 16, 8, '#131826'], [64, 56, 16, 8, '#131826']] },
      states: {
        idle: [],
        working: [[6, 4, 'ccbbcc'], [7, 4, 'cwbbwc'], [9, 6, 'cccc']],
        needs: [[6, 4, 'kkbbkk'], [7, 4, 'kwbbwk'], [9, 7, 'oo'], [10, 7, 'oo']],
        paused: [[6, 4, 'bbbbbb'], [7, 4, 'kkbbkk']],
        done: [[6, 5, 'kbbk'], [7, 4, 'kbbkkb'], [9, 6, 'gggg']],
      },
    },
    'bento-bot': {
      bg: '#881337',
      floor: '#9F1239',
      pal: { ...common, b: '#FDA4AF', l: '#FFE4E6', d: '#F43F5E', v: '#1F2937' },
      rows: [
        '.......k........',
        '......kyk.......',
        '.......k........',
        '..kkkkkkkkkkkk..',
        '.kllllllllllllk.',
        '.klkkkkkkkkkklk.',
        '.klkvvvvvvvvklk.',
        '.klkvwwvvwwvklk.',
        '.klkvvvvvvvvklk.',
        '.klkkkkkkkkkklk.',
        '.kbbbbbkkbbbbbk.',
        '.kddddddddddddk.',
        '..kkkkkkkkkkkk..',
        '....kk....kk....',
      ],
      visor: { x: 32, y: 56, w: 64, h: 16, fill: '#38BDF8', glint: '#FFFFFF' },
      blink: { rects: [[32, 56, 64, 8, '#1F2937'], [40, 56, 16, 8, '#131826'], [72, 56, 16, 8, '#131826']] },
      states: {
        idle: [],
        working: [[7, 4, 'cccccccc'], [8, 5, 'cwccwc']],
        needs: [[7, 4, 'vwwvvwwv'], [8, 4, 'vkkvvkkv'], [10, 7, 'oo']],
        paused: [[7, 4, 'vkkvvkkv'], [8, 4, 'vvvvvvvv']],
        done: [[7, 4, 'vgvvgvvg'], [8, 4, 'vkvvkvvv'], [10, 6, 'gggg']],
      },
    },
  }
  const sp = specs[id]
  return {
    v: 1,
    box: [0, 0, 128, 128],
    crisp: true,
    bg: sp.bg,
    backdrop: [
      { k: 'rect', x: 56, y: 2, w: 6, h: 6, fill: '#FACC15', op: 0.9 },
      { k: 'rect', x: 8, y: 8, w: 4, h: 4, fill: '#FFFFFF', op: 0.45 },
      { k: 'rect', x: 116, y: 4, w: 4, h: 4, fill: '#FFFFFF', op: 0.4 },
      { k: 'rect', x: 0, y: 112, w: 128, h: 16, fill: sp.floor },
    ],
    shadow: { cx: 64, cy: 116, rx: 36, ry: 4, fill: sp.bg, op: 0.85 },
    body: {
      o: [64, 108],
      shapes: [{ k: 'pixels', rows: sp.rows, palette: sp.pal, cell: 8 }],
      pose: {
        idle: { sx: 0.94, sy: 0.94, ty: 1.0 },
        working: { sx: 0.94, sy: 0.94, ty: 0.5 },
        needs: { sx: 0.94, sy: 0.94, ty: 0.2 },
        paused: { sx: 0.95, sy: 0.92, ty: 3.2, rot: 1.6 },
        done: { sx: 0.94, sy: 0.94, ty: 0.2 },
      },
      loop: {
        idle: { bobY: 2.0, rot: 1.5, freq: 2.6 },
        working: { bobY: 1.6, rot: 1.8, freq: 8.5 },
        needs: { hop: 3.2, rot: 2.2, scaleY: 0.03, freq: 6.0 },
        paused: { bobY: 0.9, freq: 2.0 },
        done: { hop: 3.8, rot: 3.2, scaleY: 0.038, freq: 6.5 },
      },
    },
    face: {
      kind: 'pixel-face',
      cell: 8,
      palette: sp.pal,
      blink: sp.blink,
      visor: sp.visor,
      states: sp.states,
    },
    accents: {
      working: [
        {
          o: [64, 24],
          anim: 'flicker',
          speed: 7.5,
          amp: 2,
          shapes: [
            { k: 'rect', x: 8, y: 16, w: 8, h: 8, fill: '#38BDF8' },
            { k: 'rect', x: 8, y: 24, w: 16, h: 8, fill: '#38BDF8' },
            { k: 'rect', x: 104, y: 8, w: 16, h: 8, fill: '#38BDF8' },
            { k: 'rect', x: 112, y: 16, w: 8, h: 8, fill: '#38BDF8' },
          ],
        },
      ],
      needs: [
        {
          o: [108, 20],
          anim: 'pulse',
          speed: 7.2,
          amp: 3.2,
          shapes: [
            { k: 'rect', x: 96, y: 8, w: 24, h: 24, fill: '#FA5615' },
            { k: 'rect', x: 104, y: 16, w: 8, h: 8, fill: '#FFFFFF' },
            { k: 'rect', x: 104, y: 32, w: 8, h: 8, fill: '#FA5615' },
          ],
        },
      ],
      paused: [
        {
          o: [100, 20],
          anim: 'drift',
          speed: 5.5,
          amp: 2.5,
          shapes: [
            { k: 'rect', x: 88, y: 8, w: 24, h: 6, fill: '#FFFFFF' },
            { k: 'rect', x: 102, y: 14, w: 6, h: 6, fill: '#FFFFFF' },
            { k: 'rect', x: 95, y: 20, w: 6, h: 6, fill: '#FFFFFF' },
            { k: 'rect', x: 88, y: 26, w: 24, h: 6, fill: '#FFFFFF' },
          ],
        },
      ],
      done: [
        {
          o: [108, 20],
          anim: 'burst',
          speed: 10,
          amp: 2.4,
          shapes: [
            { k: 'rect', x: 104, y: 8, w: 8, h: 24, fill: '#FACC15' },
            { k: 'rect', x: 96, y: 16, w: 24, h: 8, fill: '#FACC15' },
          ],
        },
        {
          o: [20, 18],
          anim: 'burst',
          delay: 0.08,
          speed: 10,
          amp: 2.0,
          shapes: [{ k: 'rect', x: 16, y: 14, w: 8, h: 8, fill: '#FACC15' }],
        },
      ],
    },
  }
}

function clayAccents() {
  return {
    working: [
      {
        o: [104, 26],
        anim: 'spin',
        speed: 8.5,
        amp: 2.0,
        shapes: [
          { k: 'circle', cx: 104, cy: 26, r: 9.5, fill: '#0EA5E9', op: 0.94 },
          { k: 'path', d: 'M100 26 L108 26 M104 22 L104 30', fill: 'none', stroke: '#FFFFFF', sw: 2.6 },
        ],
      },
    ],
    needs: [
      {
        o: [103, 26],
        anim: 'pulse',
        speed: 7.5,
        amp: 2.8,
        shapes: [
          { k: 'circle', cx: 103, cy: 26, r: 12, fill: '#FA5615' },
          { k: 'path', d: 'M100 22.5 C100 19.8 106 19.8 106 23 C106 25 103 25.5 103 27.6', fill: 'none', stroke: '#FFFFFF', sw: 2.6 },
          { k: 'circle', cx: 103, cy: 31.5, r: 1.6, fill: '#FFFFFF' },
        ],
      },
    ],
    paused: [
      {
        o: [98, 32],
        anim: 'drift',
        speed: 5.2,
        amp: 2.8,
        shapes: [{ k: 'circle', cx: 98, cy: 32, r: 8, fill: '#FFFFFF', op: 0.72 }],
      },
      {
        o: [109, 20],
        anim: 'drift',
        delay: 0.2,
        speed: 5.2,
        amp: 2.4,
        shapes: [{ k: 'circle', cx: 109, cy: 20, r: 4.6, fill: '#FFFFFF', op: 0.6 }],
      },
    ],
    done: [
      {
        o: [102, 24.5],
        anim: 'spin',
        speed: 6.5,
        amp: 2.6,
        shapes: [{ k: 'path', d: 'M102 15 L104.5 22 L111.5 24.5 L104.5 27 L102 34 L99.5 27 L92.5 24.5 L99.5 22 Z', fill: '#FACC15' }],
      },
      {
        o: [24, 29.4],
        anim: 'spin',
        delay: 0.06,
        speed: 7.5,
        amp: 2.2,
        shapes: [{ k: 'path', d: 'M24 23 L25.8 27.6 L30.4 29.4 L25.8 31.2 L24 35.8 L22.2 31.2 L17.6 29.4 L22.2 27.6 Z', fill: '#FACC15', op: 0.88 }],
      },
    ],
  }
}

function buildClayRig(id) {
  const jellyPose = {
    working: { sy: 0.97, sx: 1.015 },
    needs: { sy: 1.03, sx: 0.985 },
    paused: { sy: 0.87, sx: 1.08, ty: 2.0 },
    done: { sy: 1.02, sx: 0.99 },
  }
  const jellyLoop = {
    idle: { scaleY: 0.032, rot: 1.5, freq: 2.6 },
    working: { scaleY: 0.024, rot: 2.2, freq: 8.0 },
    needs: { hop: 6.0, scaleY: 0.072, rot: 2.8, freq: 5.8 },
    paused: { scaleY: 0.024, freq: 2.0 },
    done: { hop: 8.8, scaleY: 0.09, rot: 5.0, freq: 6.4 },
  }
  const shadow = { cx: 64, cy: 108, rx: 34, ry: 8, fill: '#000000', op: 0.13 }
  const accents = clayAccents()
  const clayFaceDef = (cy, clipD) => ({
    kind: 'dual-arc',
    style: 'clay',
    lx: 50,
    rx: 78,
    cy,
    r: 5,
    cheeks: { lx: 42, rx: 86, cy: cy + 9 },
    mouth: { cx: 64, cy: cy + 10 },
    goggles: { x: 37, y: cy - 8, w: 54, h: 17, ...(clipD ? { clipD } : {}) },
  })

  if (id === 'mochi') {
    const domeD = 'M24 78 C24 48 41 34 64 34 C87 34 104 48 104 78 C104 97 89 106 64 106 C39 106 24 97 24 78 Z'
    return {
      v: 1,
      box: [0, 0, 128, 128],
      bg: { linear: ['#FFF1E6', '#FDE2CF'] },
      defs: [{ id: 'body', kind: 'radial', cx: 38, cy: 30, r: 72, stops: [{ at: 0, color: '#FFFFFF' }, { at: 68, color: '#FFF5EA' }, { at: 100, color: '#E7CFC0' }] }],
      shadow: { ...shadow, fill: '#8C4E32', op: 0.14 },
      body: {
        o: [64, 106],
        pose: jellyPose,
        loop: jellyLoop,
        shapes: [
          { k: 'path', d: domeD, fill: 'url(#body)' },
          { k: 'ellipse', cx: 45, cy: 49, rx: 11, ry: 6, rot: -24, fill: '#FFFFFF', op: 0.85 },
        ],
      },
      parts: [
        {
          id: 'leafR',
          o: [64, 38],
          layer: 'back',
          lag: 0.085,
          pose: { needs: { rot: 12 }, paused: { rot: 16 }, done: { rot: 10 } },
          loop: { idle: { rot: -7, freq: 2.6 }, working: { rot: -8, freq: 8 }, done: { rot: 13, freq: 6.4 } },
          shapes: [{ k: 'path', d: 'M64 38 C64 24 75 18 82 22 C80 31 72 36 64 38 Z', fill: '#4ADE80' }],
        },
        {
          id: 'leafL',
          o: [64, 38],
          layer: 'back',
          lag: 0.085,
          pose: { needs: { rot: -12 }, paused: { rot: -14 }, done: { rot: -10 } },
          loop: { idle: { rot: 6.5, freq: 2.6 }, working: { rot: 7.5, freq: 8 }, done: { rot: -12, freq: 6.4 } },
          shapes: [{ k: 'path', d: 'M64 38 C61 27 51 22 46 26 C49 33 56 37 64 38 Z', fill: '#22C55E' }],
        },
      ],
      face: clayFaceDef(70, domeD),
      accents,
    }
  }

  if (id === 'pebble') {
    return {
      v: 1,
      box: [0, 0, 128, 128],
      bg: { linear: ['#E6F4EC', '#CBE7D8'] },
      defs: [
        { id: 'body', kind: 'radial', cx: 35, cy: 28, r: 75, stops: [{ at: 0, color: '#99C2AE' }, { at: 60, color: '#6B9E87' }, { at: 100, color: '#477360' }] },
        { id: 'cap', kind: 'radial', cx: 35, cy: 30, r: 70, stops: [{ at: 0, color: '#D1EAE0' }, { at: 100, color: '#89B5A0' }] },
      ],
      shadow,
      body: {
        o: [64, 106],
        pose: jellyPose,
        loop: jellyLoop,
        shapes: [
          { k: 'ellipse', cx: 64, cy: 72, rx: 41, ry: 34, fill: 'url(#body)' },
          { k: 'ellipse', cx: 44, cy: 53, rx: 11, ry: 5.5, rot: -22, fill: '#FFFFFF', op: 0.38 },
        ],
      },
      parts: [
        {
          id: 'cap',
          o: [64, 38],
          layer: 'back',
          lag: 0.09,
          pose: { needs: { ty: -4, rot: -6 }, paused: { ty: 3 }, done: { ty: -5 } },
          loop: { idle: { bobY: -1.4, rot: 3, freq: 2.6 }, working: { bobY: -2, rot: 5, freq: 8 }, done: { hop: 4, rot: 8, freq: 6.4 } },
          shapes: [{ k: 'ellipse', cx: 64, cy: 31, rx: 17, ry: 9.5, fill: 'url(#cap)' }],
        },
      ],
      face: clayFaceDef(70),
      accents,
    }
  }

  if (id === 'ember') {
    const flameD = 'M64 18 C79 34 100 52 100 76 C100 96 84 107 64 107 C44 107 28 96 28 76 C28 54 46 39 56 26 C57 34 61 36 64 18 Z'
    return {
      v: 1,
      box: [0, 0, 128, 128],
      bg: { linear: ['#FFF3E0', '#FFD8B8'] },
      defs: [{ id: 'body', kind: 'radial', cx: 40, cy: 32, r: 74, stops: [{ at: 0, color: '#FDE047' }, { at: 48, color: '#FB923C' }, { at: 100, color: '#EA580C' }] }],
      shadow,
      body: {
        o: [64, 107],
        pose: jellyPose,
        loop: {
          idle: { scaleY: 0.045, rot: 2.6, freq: 3.6 },
          working: { scaleY: 0.06, rot: 4.0, freq: 11.0 },
          needs: { hop: 6.2, scaleY: 0.08, rot: 3.5, freq: 6.2 },
          paused: { scaleY: 0.025, freq: 2.0 },
          done: { hop: 9.0, scaleY: 0.1, rot: 5.5, freq: 6.8 },
        },
        shapes: [
          { k: 'path', d: flameD, fill: 'url(#body)' },
          { k: 'ellipse', cx: 49, cy: 56, rx: 8, ry: 13, rot: 14, fill: '#FFFFFF', op: 0.38 },
        ],
      },
      face: clayFaceDef(73, flameD),
      accents,
    }
  }

  if (id === 'cloud') {
    const cloudD = 'M35 96 C22 96 18 85 20 75 C18 62 28 52 40 53 C44 40 57 34 70 38 C81 36 93 44 95 56 C106 58 111 69 108 80 C107 90 98 96 87 96 Z'
    return {
      v: 1,
      box: [0, 0, 128, 128],
      bg: { linear: ['#E0F2FE', '#BAE6FD'] },
      defs: [{ id: 'body', kind: 'radial', cx: 38, cy: 28, r: 75, stops: [{ at: 0, color: '#FFFFFF' }, { at: 68, color: '#F0F9FF' }, { at: 100, color: '#CBD5E1' }] }],
      shadow,
      body: {
        o: [64, 96],
        pose: jellyPose,
        loop: jellyLoop,
        shapes: [
          { k: 'path', d: cloudD, fill: 'url(#body)' },
          { k: 'ellipse', cx: 48, cy: 51, rx: 10, ry: 5, rot: -18, fill: '#FFFFFF', op: 0.9 },
        ],
      },
      parts: [
        {
          id: 'ant',
          o: [64, 38],
          layer: 'back',
          lag: 0.085,
          pose: { paused: { rot: 14 } },
          loop: { idle: { rot: 6, freq: 2.6 }, working: { rot: 10, freq: 11 }, done: { rot: 13, freq: 10 } },
          shapes: [
            { k: 'path', d: 'M64 22 L64 38', stroke: '#38BDF8', sw: 4.5 },
            { k: 'circle', cx: 64, cy: 20, r: 6, fill: '#0EA5E9' },
          ],
        },
      ],
      face: clayFaceDef(69, cloudD),
      accents,
    }
  }

  if (id === 'berry') {
    const berryD = 'M28 65 C28 43 44 35 64 35 C84 35 100 43 100 65 C100 92 84 107 64 107 C44 107 28 92 28 65 Z'
    return {
      v: 1,
      box: [0, 0, 128, 128],
      bg: { linear: ['#FFE4EC', '#FBCFE8'] },
      defs: [{ id: 'body', kind: 'radial', cx: 36, cy: 30, r: 75, stops: [{ at: 0, color: '#FB7185' }, { at: 62, color: '#E11D48' }, { at: 100, color: '#9F1239' }] }],
      shadow,
      body: {
        o: [64, 107],
        pose: jellyPose,
        loop: jellyLoop,
        shapes: [
          { k: 'path', d: berryD, fill: 'url(#body)' },
          { k: 'ellipse', cx: 45, cy: 51, rx: 9, ry: 5, rot: -28, fill: '#FFFFFF', op: 0.35 },
        ],
      },
      parts: [
        {
          id: 'crown',
          o: [64, 36],
          lag: 0.08,
          loop: { idle: { rot: 4, freq: 2.6 }, working: { rot: 7, freq: 9 }, done: { rot: 10, freq: 8 } },
          shapes: [
            { k: 'rect', x: 61, y: 19, w: 6, h: 14, rx: 3, fill: '#15803D' },
            { k: 'path', d: 'M40 36 C48 25 58 24 64 31 C70 24 80 25 88 36 C77 38 70 38 64 41 C58 38 51 38 40 36 Z', fill: '#22C55E' },
          ],
        },
      ],
      face: clayFaceDef(68, berryD),
      accents,
    }
  }

  // orbit
  return {
    v: 1,
    box: [0, 0, 128, 128],
    bg: { linear: ['#EDE9FE', '#C7D2FE'] },
    defs: [{ id: 'body', kind: 'radial', cx: 36, cy: 28, r: 75, stops: [{ at: 0, color: '#A5B4FC' }, { at: 60, color: '#6366F1' }, { at: 100, color: '#3730A3' }] }],
    shadow,
    body: {
      o: [64, 68],
      pose: { working: { rot: -4 }, paused: { ty: 4, sy: 0.94, sx: 1.04 }, done: { rot: -5 } },
      loop: {
        idle: { bobY: 2.6, rot: 2.0, freq: 2.4 },
        working: { bobY: 2.2, rot: 4.0, freq: 7.5 },
        needs: { hop: 5.5, rot: 3.5, freq: 5.8 },
        paused: { bobY: 1.0, freq: 2.0 },
        done: { hop: 7.5, rot: 6.0, freq: 6.4 },
      },
      shapes: [
        { k: 'circle', cx: 64, cy: 66, r: 37, fill: 'url(#body)' },
        { k: 'ellipse', cx: 47, cy: 46, rx: 10, ry: 5.5, rot: -25, fill: '#FFFFFF', op: 0.38 },
      ],
    },
    parts: [
      {
        id: 'ringBack',
        o: [64, 70],
        layer: 'back',
        lag: 0.08,
        loop: { idle: { rot: 4, freq: 2.4 }, working: { rot: 9, freq: 7.5 }, done: { rot: 12, freq: 6.4 } },
        shapes: [{ k: 'ellipse', cx: 64, cy: 70, rx: 54, ry: 15, rot: -16, fill: 'none', stroke: '#F59E0B', sw: 9, op: 0.5 }],
      },
      {
        id: 'ringFront',
        o: [64, 70],
        lag: 0.08,
        loop: { idle: { rot: 4, freq: 2.4 }, working: { rot: 9, freq: 7.5 }, done: { rot: 12, freq: 6.4 } },
        shapes: [{ k: 'path', d: 'M13 84 C32 95 96 76 115 55', fill: 'none', stroke: '#FBBF24', sw: 8.5 }],
      },
    ],
    face: clayFaceDef(62),
    accents,
  }
}

// ============================================================================
// WRITE ALL 3 PACKS
// ============================================================================

const PACK_DEFS = [
  {
    id: 'linecraft',
    version: '1.1.0',
    name: 'Linecraft Crew',
    description: 'Crisp ink-and-paper desk bots with 5-state expressions and declarative motion rigs.',
    locales: {
      'zh-CN': {
        name: '线稿工坊',
        description: '干净利落的纸墨线稿机器人，支持 5 状态连续形变动效并自动适配 Kettu 全套 8 色板。',
      },
    },
    license: 'MIT',
    mode: 'tinted',
    render: linecraftCharacter,
    buildRig: buildLinecraftRig,
    avatars: [
      { id: 'architect', name: 'Architect', zh: '架构师', palette: 'indigo' },
      { id: 'reviewer', name: 'Reviewer', zh: '审查员', palette: 'sage' },
      { id: 'shipper', name: 'Shipper', zh: '发布官', palette: 'fox' },
      { id: 'sentry', name: 'Sentry', zh: '哨兵', palette: 'amber' },
      { id: 'scribe', name: 'Scribe', zh: '记录员', palette: 'plum' },
      { id: 'spark', name: 'Spark', zh: '灵感机', palette: 'cyan' },
    ],
  },
  {
    id: 'pixel-bots',
    version: '1.1.0',
    name: 'Pixel Bots',
    description: 'Retro 16-bit studio sprites with full-bleed pixel backdrops and animated visor rigs.',
    locales: {
      'zh-CN': {
        name: '像素小队',
        description: '复古掌机风 16×16 像素角色小队，全画幅场景配 5 状态常驻悬浮与护目镜扫描动效。',
      },
    },
    license: 'MIT',
    mode: 'fullBleed',
    render: pixelCharacter,
    buildRig: buildPixelRig,
    avatars: [
      { id: 'terminal-cat', name: 'TermiCat', zh: '终端猫' },
      { id: 'robo-frog', name: 'HopBot', zh: '青蛙机' },
      { id: 'astro-fox', name: 'AstroFox', zh: '宇航狐' },
      { id: 'mecha-duck', name: 'QuackOS', zh: '像素鸭' },
      { id: 'ghost-shell', name: 'ShellGhost', zh: '幽灵壳' },
      { id: 'bento-bot', name: 'BentoBot', zh: '便当机' },
    ],
  },
  {
    id: 'clay-buddies',
    version: '1.1.0',
    name: 'Clay Buddies',
    description: 'Soft tactile studio companions with warm clay gradients and squishy jelly motion rigs.',
    locales: {
      'zh-CN': {
        name: '软陶伙伴',
        description: '温润柔和的软陶桌面小伙伴，自带渐变光影与果冻挤压拉伸、护目镜滑落常驻动效。',
      },
    },
    license: 'MIT',
    mode: 'fullBleed',
    render: clayCharacter,
    buildRig: buildClayRig,
    avatars: [
      { id: 'mochi', name: 'Mochi', zh: '麻薯' },
      { id: 'pebble', name: 'Pebble', zh: '鹅卵石' },
      { id: 'ember', name: 'Ember', zh: '小火苗' },
      { id: 'cloud', name: 'Nimbus', zh: '云朵' },
      { id: 'berry', name: 'Berry', zh: '浆果' },
      { id: 'orbit', name: 'Orbit', zh: '小行星' },
    ],
  },
]

for (const pack of PACK_DEFS) {
  const packDir = path.join(ROOT, 'packs', pack.id)
  const assetsDir = path.join(packDir, 'assets')
  mkdirSync(assetsDir, { recursive: true })

  const manifestAvatars = []
  for (const av of pack.avatars) {
    const states = {}
    for (const st of STATES) {
      const rel = `assets/${av.id}-${st}.svg`
      writeFileSync(path.join(packDir, rel), pack.render(av.id, st), 'utf8')
      states[st] = rel
    }
    manifestAvatars.push({
      id: av.id,
      name: { en: av.name, 'zh-CN': av.zh },
      mode: pack.mode,
      ...(av.palette ? { defaultPalette: av.palette } : {}),
      states,
      rig: pack.buildRig(av.id),
    })
  }

  const manifest = {
    format: 1,
    id: pack.id,
    version: pack.version,
    name: pack.name,
    description: pack.description,
    locales: pack.locales,
    license: pack.license,
    avatars: manifestAvatars,
  }
  writeFileSync(path.join(packDir, 'avatars.json'), `${JSON.stringify(manifest)}\n`, 'utf8')

  const readme = `# ${pack.name}\n\n${pack.description}\n\n- **Kind**: Bot avatar pack (\`avatar-pack\`, format 1)\n- **Mode**: \`${pack.mode}\`\n- **Avatars**: ${pack.avatars.length} characters × 5 states (\`idle\`, \`working\`, \`needs\`, \`paused\`, \`done\`)\n- **License**: ${pack.license}\n`
  writeFileSync(path.join(packDir, 'README.md'), readme, 'utf8')
}

console.log(`Generated ${PACK_DEFS.length} packs (${PACK_DEFS.reduce((n, p) => n + p.avatars.length * 5, 0)} SVGs) into ${path.join(ROOT, 'packs')}`)
