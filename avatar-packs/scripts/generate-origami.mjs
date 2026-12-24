#!/usr/bin/env node
// Generates the official @kettu-labs "Origami Animals" Bot avatar pack (12 folded-paper animals x
// 5 expressive static states = 60 sanitized SVGs + zero-script declarative motion rigs, tinted mode, MIT).

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PACK_DIR = path.join(ROOT, 'packs', 'origami')
const ASSETS_DIR = path.join(PACK_DIR, 'assets')
const STATES = ['idle', 'working', 'needs', 'paused', 'done']

// Exact Kettu paper palette base hexes and fixed origami paints
const PAPER_HEX = {
  fox: '#fa5615',
  slate: '#5d6e84',
  sage: '#2e9e64',
  indigo: '#4f5be6',
  amber: '#f2a516',
  rose: '#e8457a',
  cyan: '#169cb8',
  plum: '#9455d0',
}

const FIXED = {
  light: '#ffffff',
  warm: '#fff3c4',
  ink: '#1c1b18',
  w: '#fffaf4',
  w2: '#efe5da',
  spout: '#8fb5ff',
  beak: '#f5b000',
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function mixHex(hexA, pctA, hexB) {
  const [ar, ag, ab] = hexToRgb(hexA)
  const [br, bg, bb] = hexToRgb(hexB)
  const t = pctA / 100
  const r = Math.round(ar * t + br * (1 - t))
  const g = Math.round(ag * t + bg * (1 - t))
  const b = Math.round(ab * t + bb * (1 - t))
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

function buildTones(palette) {
  const c = PAPER_HEX[palette]
  return {
    l: mixHex(c, 66, FIXED.light),
    ml: mixHex(c, 84, FIXED.warm),
    m: c,
    md: mixHex(c, 86, FIXED.ink),
    d: mixHex(c, 72, FIXED.ink),
    dd: mixHex(c, 58, FIXED.ink),
    w: FIXED.w,
    w2: FIXED.w2,
    ink: FIXED.ink,
    beak: FIXED.beak,
    spout: FIXED.spout,
  }
}

const p = (tone, pts) => ({ k: 'poly', tone, pts })
const line = (kind, d) => ({ k: 'line', kind, d })
const drop = (cx, cy, r) => ({ k: 'drop', cx, cy, r })
const part = (name, o, ...kids) => ({ k: 'part', name, o, kids })
const eyes = (at, r) => ({ k: 'eyes', at, r })

// All 12 folded-paper animals ordered so the first 4 showcase a vivid signature quartet
const ANIMALS = [
  {
    id: 'fox',
    en: 'Fox',
    zh: '狐狸',
    palette: 'fox',
    fit: 0.92,
    at: [52, 55],
    pose: [60, 86],
    nodes: [
      p('md', '44,58 66,62 62,86 42,86'),
      part(
        'tail',
        [42, 80],
        p('w', '8,42 15,21 34,30'),
        p('m', '8,42 34,30 42,52 52,84'),
        p('ml', '8,42 52,84 24,84'),
        p('md', '8,42 52,84 36,70'),
      ),
      p('w', '52,58 68,62 76,56 74,86 54,86'),
      p('w2', '68,62 76,56 74,86 66,86'),
      line('pleat', 'M62 70 L58 83 M68 68 L64 84'),
      part(
        'head',
        [66, 62],
        part('earL', [49, 40], p('md', '47,21 56,32 50,40'), p('d', '47,21 50,40 41,47')),
        part('earR', [84, 40], p('md', '89,21 75,32 84,40'), p('d', '89,21 84,40 92,47')),
        p('ml', '40,48 56,32 68,62'),
        p('m', '56,32 75,32 68,62'),
        p('md', '75,32 92,48 68,62'),
        eyes(
          [
            [58, 50],
            [78, 50],
          ],
          2.1,
        ),
      ),
    ],
  },
  {
    id: 'owl',
    en: 'Owl',
    zh: '猫头鹰',
    palette: 'indigo',
    fit: 0.92,
    at: [53, 55],
    pose: [46, 86],
    nodes: [
      part('wingL', [30, 44], p('dd', '22,44 40,60 32,86'), p('md', '22,44 32,86 10,79')),
      p('w', '56,45 73,57 73,80 66,86 32,86 40,60'),
      line('pleat', 'M52 66 L46 84 M60 64 L55 84 M67 64 L63 84'),
      part('wingR', [76, 46], p('md', '80,44 78,78 72,80 72,56')),
      part(
        'head',
        [52, 46],
        p('md', '18,18 38,28 66,28 86,16 76,36 28,38'),
        p('l', '30,38 48,36 52,46 40,52 26,46'),
        p('l', '52,36 74,36 80,46 70,54 56,46'),
        p('m', '26,46 40,52 40,60 22,44'),
        p('beak', '53,45 61,45 57,52'),
        eyes(
          [
            [46, 42],
            [68, 42],
          ],
          2.1,
        ),
      ),
    ],
  },
  {
    id: 'whale',
    en: 'Whale',
    zh: '鲸鱼',
    palette: 'plum',
    fit: 0.9,
    at: [54, 58],
    pose: [50, 80],
    nodes: [
      part(
        'spout',
        [70, 37],
        line('spout', 'M70 35 V22 M67 35 Q63 29 59 26 M73 35 Q77 29 81 26'),
        drop(58, 24, 1.6),
        drop(82, 24, 1.6),
        drop(70, 19, 1.8),
      ),
      part(
        'tail',
        [26, 56],
        p('m', '20.6,35.6 28,35.4 30,51.6 15,58.6'),
        p('l', '11,21 24.4,26.4 20.6,35.6'),
        p('m', '24.4,26.4 39,21.4 30.6,34'),
        p('md', '20.6,35.6 24.4,26.4 30.6,34 28,36'),
      ),
      p('md', '15,58.6 54.6,37 40,72.6 30.4,78.2'),
      p('ml', '54.6,37 79,37 89.4,47.6 89.4,59 40,72.6'),
      p('w', '89.4,59 72.6,79.4 30.4,78.2 40,72.6'),
      line('pleat', 'M81 61.3 L73 79 M71 64.1 L61 79 M61 66.8 L50 78.8'),
      eyes(
        [
          [65.4, 51.6],
          [83.4, 51.6],
        ],
        2.3,
      ),
    ],
  },
  {
    id: 'turtle',
    en: 'Turtle',
    zh: '海龟',
    palette: 'sage',
    fit: 0.92,
    at: [52, 48],
    pose: [50, 76],
    nodes: [
      part('flipBL', [24, 64], p('m', '8,62 22,57 26,61 14,63'), p('md', '8,80 20,66 31,67 23,76')),
      part('flipFL', [60, 60], p('md', '56,58 66,58 54,74 43,84')),
      part('flipFR', [72, 58], p('d', '68,58 76,56 86,76 76,72')),
      part(
        'head',
        [64, 52],
        p('m', '58,56 66,38 74,46 70,56'),
        p('ml', '68,32 86,30 92,38 88,46 74,46 66,38'),
        p('w', '74,46 88,46 80,51'),
        eyes(
          [
            [79, 37],
            [88, 37],
          ],
          2.1,
        ),
      ),
      p('w', '20,57 62,55 56,63 30,66'),
      line('pleat', 'M36 58 L33 64 M46 57 L43 64 M55 57 L52 62'),
      p('d', '10,50 19,36 26,48'),
      p('m', '19,36 34,26 40,40 26,48'),
      p('ml', '34,26 54,26 58,36 40,40'),
      p('md', '54,26 66,30 72,40 58,36'),
      p('m', '26,48 40,40 58,36 62,48 44,52'),
      p('md', '58,36 72,40 68,52 62,48'),
      p('d', '10,50 26,48 44,52 62,48 68,52 62,57 20,58'),
    ],
  },
  {
    id: 'penguin',
    en: 'Penguin',
    zh: '企鹅',
    palette: 'cyan',
    fit: 0.92,
    at: [53, 55],
    pose: [50, 86],
    nodes: [
      p('md', '26,38 49,21 52,34 42,52 38,86 22,86 22,64'),
      p('m', '49,21 70,21 81,33 52,34'),
      p('w', '52,34 81,33 78,62 70,86 40,86 42,52'),
      p('w2', '42,52 52,62 48,86 40,86'),
      line('pleat', 'M58 68 L53 84 M65 66 L60 84'),
      part('flipL', [30, 46], p('m', '10,72 26,42 36,56')),
      part('flipR', [71, 57], p('m', '70,54 83,75 68,75')),
      p('beak', '62,40 70,40 66,44'),
      eyes(
        [
          [52, 40],
          [78, 40],
        ],
        2.1,
      ),
    ],
  },
  {
    id: 'elephant',
    en: 'Elephant',
    zh: '大象',
    palette: 'slate',
    fit: 0.93,
    at: [51, 52],
    pose: [50, 94],
    nodes: [
      part(
        'earL',
        [36, 34],
        p('ml', '6,40 20,16 36,20 35,40'),
        p('m', '6,40 35,40 37,56 22,62'),
        p('md', '6,40 22,62 9,55'),
      ),
      part(
        'earR',
        [64, 34],
        p('m', '94,40 80,16 64,20 65,40'),
        p('md', '94,40 65,40 63,56 78,62'),
        p('d', '94,40 78,62 91,55'),
      ),
      p('md', '33,62 50,58 49,92 30,92 27,80'),
      p('m', '50,58 67,62 73,80 71,92 51,92'),
      p('w', '29,86 38,92 28,92'),
      p('w', '64,86 72,92 62,92'),
      p('l', '36,20 50,16 52,38 38,50'),
      p('ml', '50,16 64,20 52,38'),
      p('md', '64,20 67,46 52,38'),
      p('m', '38,50 52,38 67,46 60,60 44,60'),
      eyes(
        [
          [44, 42],
          [60, 42],
        ],
        2.1,
      ),
      part(
        'trunk',
        [52, 56],
        p('l', '46,56 57,55 60,72 52,76'),
        p('ml', '52,76 60,72 72,70 75,76 62,80'),
        line('curl', 'M74 73 q6 -3 5 -9 q-1 -5 -6 -3 q-3 2 0 5'),
      ),
    ],
  },
  {
    id: 'rabbit',
    en: 'Rabbit',
    zh: '兔子',
    palette: 'rose',
    fit: 0.88,
    at: [51, 50],
    pose: [51, 94],
    nodes: [
      part('earL', [43, 40], p('m', '33,3 44,13 47,40 39,40'), p('w', '35,9 42,15 44,33 40,28')),
      part('earR', [59, 40], p('md', '70,3 60,13 56,40 64,40'), p('w', '68,9 61,15 59,33 63,28')),
      p('m', '36,62 51,62 51,94 34,94 29,80'),
      p('md', '51,62 66,62 73,80 68,94 51,94'),
      p('w', '45,64 57,64 56,80 51,90 46,80'),
      p('w', '33,88 42,94 32,94'),
      p('w', '60,88 70,94 59,94'),
      p('m', '41,36 61,36 51,54'),
      p('ml', '41,36 32,50 43,62 51,54'),
      p('md', '61,36 70,50 59,62 51,54'),
      p('d', '43,62 51,54 59,62 51,65'),
      p('w', '48,55 54,55 51,59'),
      eyes(
        [
          [42, 49],
          [60, 49],
        ],
        2.1,
      ),
    ],
  },
  {
    id: 'bear',
    en: 'Bear',
    zh: '小熊',
    palette: 'amber',
    fit: 0.92,
    at: [52, 55],
    pose: [51, 92],
    nodes: [
      p('m', '34,58 51,62 48,92 32,92 28,70'),
      p('md', '51,62 68,58 74,70 70,92 54,92'),
      p('d', '40,58 62,58 51,74'),
      part(
        'legL',
        [26, 76],
        p('m', '12,72 28,70 32,90 20,92 12,82'),
        p('w', '16,78 26,78 29,88 21,91 15,85'),
      ),
      part(
        'legR',
        [78, 76],
        p('md', '90,72 74,70 70,90 82,92 90,82'),
        p('w', '86,78 76,78 73,88 81,91 87,85'),
      ),
      part(
        'head',
        [51, 58],
        part(
          'earL',
          [29, 24],
          p('m', '20,17 26,11 36,12 38,22 30,29 21,27'),
          p('w', '27,18 34,18 31,25'),
        ),
        part(
          'earR',
          [73, 24],
          p('md', '82,17 76,11 66,12 64,22 72,29 81,27'),
          p('w', '75,18 68,18 71,25'),
        ),
        p('ml', '36,14 66,14 51,40'),
        p('m', '36,14 24,26 24,46 38,58 51,40'),
        p('md', '66,14 78,26 78,46 64,58 51,40'),
        p('w', '41,47 51,41 61,47 58,56 51,59 44,56'),
        p('ink', '47,45 55,45 51,50'),
        eyes(
          [
            [40, 38],
            [62, 38],
          ],
          2.1,
        ),
      ),
    ],
  },
  {
    id: 'lion',
    en: 'Lion',
    zh: '小狮子',
    palette: 'amber',
    fit: 0.92,
    at: [52, 54],
    pose: [51, 92],
    nodes: [
      part('tail', [24, 86], p('md', '16,72 21,72 26,86 22,88'), p('m', '8,61 19,62 21,72 13,73')),
      p('m', '36,66 51,72 46,92 28,92 30,82'),
      p('md', '51,72 66,66 72,82 74,92 56,92'),
      p('ml', '44,68 58,68 51,86'),
      p('w', '30,86 44,86 46,92 28,92'),
      p('w', '56,86 70,86 74,92 56,92'),
      part(
        'head',
        [51, 66],
        part(
          'mane',
          [51, 40],
          p('d', '30,13 51,8 51,40'),
          p('md', '51,8 71,13 51,40'),
          p('d', '71,13 84,28 51,40'),
          p('md', '84,28 88,48 51,40'),
          p('d', '88,48 78,62 51,40'),
          p('md', '78,62 62,68 51,40'),
          p('d', '62,68 51,72 40,68 51,40'),
          p('md', '40,68 24,62 51,40'),
          p('d', '24,62 14,48 51,40'),
          p('md', '14,48 16,28 51,40'),
          p('d', '16,28 30,13 51,40'),
        ),
        p('w', '26,24 36,25 27,33'),
        p('w', '66,25 76,24 75,32'),
        p('l', '36,26 66,26 51,46'),
        p('l', '36,26 28,38 30,54 51,46'),
        p('ml', '66,26 74,38 71,54 51,46'),
        p('l', '30,54 40,62 51,64 51,46'),
        p('ml', '71,54 62,62 51,64 51,46'),
        p('w', '40,56 51,50 62,56 58,62 51,64 44,62'),
        p('dd', '47,49 55,49 51,53'),
        eyes(
          [
            [40, 43],
            [62, 43],
          ],
          2.1,
        ),
      ),
    ],
  },
  {
    id: 'snail',
    en: 'Snail',
    zh: '蜗牛',
    palette: 'fox',
    fit: 0.92,
    at: [52, 51],
    pose: [50, 82],
    nodes: [
      part(
        'neck',
        [66, 80],
        p('ml', '60,52 74,34 80,44 70,80 56,80'),
        p('w', '80,44 86,44 76,82 68,82'),
        p('ml', '74,32 88,30 92,34 92,42 78,42'),
        eyes(
          [
            [80, 36],
            [89, 36],
          ],
          1.9,
        ),
      ),
      p('m', '40,78 76,78 74,82 40,82'),
      part(
        'shell',
        [35, 53],
        p('md', '8,46 28,24 52,24 62,36 62,66 50,82 22,82 8,66'),
        p('d', '8,66 22,82 50,82 35,53'),
        line(
          'spiral',
          'M20 70 L20 50 L32 38 L50 38 L56 50 L52 66 L38 70 L30 62 L32 52 L42 48 L46 56 L40 60',
        ),
      ),
    ],
  },
  {
    id: 'bat',
    en: 'Bat',
    zh: '蝙蝠',
    palette: 'plum',
    fit: 0.93,
    at: [50, 50],
    pose: [52, 80],
    nodes: [
      part(
        'wingL',
        [44, 48],
        p('ml', '4,42 29,29 14,50'),
        p('d', '29,29 20,67 14,50'),
        p('m', '29,29 44,48 34,60 20,67'),
        p('md', '44,48 53,80 34,60'),
      ),
      part(
        'wingR',
        [56, 48],
        p('m', '96,42 71,29 86,50'),
        p('dd', '71,29 80,67 86,50'),
        p('md', '71,29 56,48 66,60 80,67'),
        p('d', '56,48 47,80 66,60'),
      ),
      p('w', '46,51 62,51 53,80'),
      p('w2', '53,51 62,51 53,80'),
      part('earL', [44, 34], p('m', '41,24 48,33 40,40')),
      part('earR', [62, 34], p('md', '66,23 67,40 58,33')),
      p('l', '39,40 46,33 60,33 67,40 66,51 40,51'),
      eyes(
        [
          [47, 43],
          [60, 43],
        ],
        1.9,
      ),
    ],
  },
  {
    id: 'lamb',
    en: 'Lamb',
    zh: '小羊',
    palette: 'cyan',
    fit: 0.92,
    at: [52, 53],
    pose: [51, 92],
    nodes: [
      part('legL', [35, 78], p('md', '30,77 40,78 40,92 32,92')),
      part('legM', [49, 82], p('m', '44,82 54,82 52,92 45,92')),
      part('legR', [70, 78], p('md', '64,78 76,78 72,92 66,92')),
      part(
        'wool',
        [53, 68],
        p('w', '22,56 28,50 38,56 62,56 74,50 84,56 86,68 74,78 60,80 40,80 24,76 20,66'),
        p('w2', '62,56 74,50 84,56 86,68 74,78 60,80 66,66'),
        p('w2', '24,76 20,66 32,68 40,80'),
      ),
      part(
        'earL',
        [31, 42],
        p('m', '12,41 21,34 31,38 30,45 18,47'),
        p('dd', '24,40 31,38 30,45 19,47'),
      ),
      part(
        'earR',
        [69, 42],
        p('md', '88,41 79,34 69,38 70,45 82,47'),
        p('dd', '76,40 69,38 70,45 81,47'),
      ),
      p('w', '24,26 30,16 52,12 66,15 74,26 72,36 62,40 40,40 24,36'),
      p('w2', '52,12 66,15 74,26 72,36 62,40 54,28'),
      p('m', '32,38 46,40 50,62 38,58 34,50'),
      p('md', '46,40 56,40 68,38 66,52 62,58 50,62'),
      p('w', '46,53 54,53 50,57'),
      eyes(
        [
          [40, 45],
          [59, 45],
        ],
        2.1,
      ),
    ],
  },
]

// Static peak-frame transforms per animal and state (each transform applied around part pivot `o`).
// Every state produces an unmistakable static silhouette even in stationary 38px sidebar rows.
const STATE_TRANSFORMS = {
  whale: {
    idle: { spout: { hide: true } },
    working: { body: { rot: -4, ty: -2 }, tail: { rot: 16 }, spout: { sy: 1.05 } },
    needs: { body: { ty: -3 }, tail: { rot: 10 }, spout: { sx: 1.24, sy: 1.28 } },
    paused: { body: { ty: 5, rot: 4 }, tail: { rot: -24 }, spout: { hide: true } },
    done: { body: { ty: -5, rot: -3 }, tail: { rot: 18 }, spout: { sx: 1.18, sy: 1.24 } },
  },
  fox: {
    idle: {},
    working: { head: { rot: 8 }, earL: { rot: -10 }, earR: { rot: 12 }, tail: { rot: 15 } },
    needs: { body: { ty: -3 }, head: { rot: -10 }, earL: { sx: 1.12, sy: 1.14 }, earR: { sx: 1.12, sy: 1.14 } },
    paused: { head: { rot: 7, ty: 2 }, earL: { sy: 0.45 }, earR: { sy: 0.45 }, tail: { rot: 26 } },
    done: { body: { ty: -4 }, head: { rot: -6 }, tail: { rot: 18 } },
  },
  owl: {
    idle: {},
    working: { wingL: { rot: 20 }, wingR: { rot: -18 }, head: { rot: 9 } },
    needs: { body: { ty: -3 }, head: { rot: -14 }, wingL: { rot: 10 }, wingR: { rot: -10 } },
    paused: { head: { ty: 3, rot: 5 }, wingL: { sx: 0.88 }, wingR: { sx: 0.88 } },
    done: { body: { ty: -4 }, wingL: { rot: 22 }, wingR: { rot: -22 }, head: { rot: -6 } },
  },
  turtle: {
    idle: {},
    working: { body: { rot: -4, ty: -2 }, flipFL: { rot: 24 }, flipFR: { rot: -18 }, flipBL: { rot: 16 } },
    needs: { head: { tx: 3, ty: -4, rot: -10 }, flipFL: { rot: 12 } },
    paused: { head: { tx: -10, ty: 4, sx: 0.7, sy: 0.7 }, flipFL: { sx: 0.55, sy: 0.55 }, flipFR: { sx: 0.55, sy: 0.55 }, flipBL: { sx: 0.55, sy: 0.55 } },
    done: { body: { ty: -4 }, head: { tx: 3, ty: -5, rot: -8 }, flipFL: { rot: 20 }, flipFR: { rot: -16 } },
  },
  penguin: {
    idle: {},
    working: { body: { rot: -6, ty: -1 }, flipL: { rot: 28 }, flipR: { rot: -26 } },
    needs: { body: { ty: -3 }, flipL: { rot: 46 }, flipR: { rot: -46 } },
    paused: { body: { ty: 3 }, flipL: { rot: -12, sx: 0.9, sy: 0.9 }, flipR: { rot: 10, sx: 0.9, sy: 0.9 } },
    done: { body: { ty: -5, rot: -4 }, flipL: { rot: 42 }, flipR: { rot: -42 } },
  },
  elephant: {
    idle: {},
    working: { trunk: { rot: -24 }, earL: { sx: 1.12 }, earR: { sx: 1.12 } },
    needs: { body: { ty: -2 }, trunk: { rot: -40 }, earL: { sx: 1.1 }, earR: { sx: 1.1 } },
    paused: { trunk: { rot: 10, sx: 0.92, sy: 0.92 }, earL: { sx: 0.75 }, earR: { sx: 0.75 } },
    done: { body: { ty: -4 }, trunk: { rot: -34 }, earL: { sx: 1.12 }, earR: { sx: 1.12 } },
  },
  rabbit: {
    idle: {},
    working: { body: { ty: -1.5, rot: -2.5 }, earL: { rot: -10 }, earR: { rot: 14 } },
    needs: { body: { ty: -1.5 }, earL: { sx: 1.06, sy: 1.06, rot: -5 }, earR: { sx: 1.06, sy: 1.06, rot: 5 } },
    paused: { body: { ty: 3 }, earL: { rot: -22, sy: 0.5 }, earR: { rot: 22, sy: 0.5 } },
    done: { body: { ty: -2.5 }, earL: { rot: -9, sy: 1.05 }, earR: { rot: 9, sy: 1.05 } },
  },
  bear: {
    idle: {},
    working: { head: { rot: 7 }, legL: { rot: 18 }, legR: { rot: -14 } },
    needs: { body: { ty: -3 }, head: { rot: -9 }, earL: { sx: 1.12, sy: 1.12 }, earR: { sx: 1.12, sy: 1.12 } },
    paused: { head: { rot: 9, ty: 2 }, legL: { rot: -8 }, legR: { rot: 8 } },
    done: { body: { ty: -4 }, head: { rot: -5 }, legL: { rot: 22 }, legR: { rot: -22 } },
  },
  lion: {
    idle: {},
    working: { mane: { sx: 1.08, sy: 1.08 }, head: { rot: 6 }, tail: { rot: 22 } },
    needs: { body: { ty: -2 }, head: { rot: -9 }, mane: { sx: 1.09, sy: 1.09 } },
    paused: { mane: { sx: 0.94, sy: 0.94 }, head: { rot: 8, ty: 2 }, tail: { rot: -30 } },
    done: { body: { ty: -4 }, mane: { sx: 1.12, sy: 1.12 }, tail: { rot: 20 } },
  },
  snail: {
    idle: {},
    working: { body: { ty: -1 }, neck: { sy: 1.14, rot: 7 }, shell: { rot: 5 } },
    needs: { neck: { sy: 1.16, rot: -8 } },
    paused: { neck: { tx: -14, sx: 0.55, sy: 0.55 } },
    done: { body: { ty: -3 }, neck: { sy: 1.15, rot: -5 } },
  },
  bat: {
    idle: {},
    working: { body: { ty: -2 }, wingL: { rot: -16 }, wingR: { rot: 16 } },
    needs: { body: { ty: -2 }, wingL: { rot: -12 }, wingR: { rot: 12 }, earL: { sx: 1.16, sy: 1.16 }, earR: { sx: 1.16, sy: 1.16 } },
    paused: { body: { ty: 3 }, wingL: { sx: 0.38 }, wingR: { sx: 0.38 }, earL: { sy: 0.6 }, earR: { sy: 0.6 } },
    done: { body: { ty: -3.5 }, wingL: { rot: -20 }, wingR: { rot: 20 } },
  },
  lamb: {
    idle: {},
    working: { body: { ty: -3 }, wool: { sx: 1.06, sy: 1.06 }, legL: { rot: 14 }, legR: { rot: -14 } },
    needs: { body: { ty: -3 }, earL: { rot: 16 }, earR: { rot: -16 } },
    paused: { body: { ty: 7 }, legL: { sy: 0.35 }, legM: { sy: 0.35 }, legR: { sy: 0.35 }, earL: { rot: -22 }, earR: { rot: 22 } },
    done: { body: { ty: -5 }, wool: { sx: 1.08, sy: 1.08 }, earL: { rot: 14 }, earR: { rot: -14 } },
  },
}

const r2 = (n) => Math.round(n * 100) / 100

function transformAttr(spec, pivot) {
  if (!spec) return ''
  const [ox, oy] = pivot
  const ops = []
  if (spec.tx || spec.ty) ops.push(`translate(${r2(spec.tx ?? 0)} ${r2(spec.ty ?? 0)})`)
  if (spec.rot || spec.sx || spec.sy) {
    ops.push(`translate(${r2(ox)} ${r2(oy)})`)
    if (spec.rot) ops.push(`rotate(${r2(spec.rot)})`)
    if (spec.sx !== undefined || spec.sy !== undefined) {
      ops.push(`scale(${r2(spec.sx ?? 1)} ${r2(spec.sy ?? 1)})`)
    }
    ops.push(`translate(${r2(-ox)} ${r2(-oy)})`)
  }
  return ops.length > 0 ? ` transform="${ops.join(' ')}"` : ''
}

function renderEyes(node, state) {
  const r = node.r
  const sw = r2(r * 0.68)
  return node.at
    .map(([x, y]) => {
      if (state === 'paused') {
        return `<path d="M${r2(x - r * 1.1)} ${r2(y - r * 0.08)} Q${r2(x)} ${r2(y + r * 1.05)} ${r2(x + r * 1.1)} ${r2(y - r * 0.08)}" fill="none" stroke="${FIXED.ink}" stroke-width="${sw}" stroke-linecap="round"/>`
      }
      if (state === 'done') {
        return `<path d="M${r2(x - r * 1.15)} ${r2(y + r * 0.55)} Q${r2(x)} ${r2(y - r * 1.0)} ${r2(x + r * 1.15)} ${r2(y + r * 0.55)}" fill="none" stroke="${FIXED.ink}" stroke-width="${sw}" stroke-linecap="round"/>`
      }
      if (state === 'working') {
        return `<ellipse cx="${r2(x + 0.45)}" cy="${r2(y)}" rx="${r2(r * 1.08)}" ry="${r2(r * 0.66)}" fill="${FIXED.ink}"/>`
      }
      if (state === 'needs') {
        return `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r * 1.32)}" fill="${FIXED.ink}"/>`
      }
      return `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="${FIXED.ink}"/>`
    })
    .join('\n    ')
}

function renderNodes(nodes, tones, state, stateMap, indent = '    ') {
  const out = []
  for (const node of nodes) {
    if (node.k === 'poly') {
      const col = tones[node.tone]
      out.push(`${indent}<polygon points="${node.pts}" fill="${col}" stroke="${col}" stroke-width="0.55" stroke-linejoin="round"/>`)
    } else if (node.k === 'line') {
      if (node.kind === 'pleat') {
        out.push(`${indent}<path d="${node.d}" fill="none" stroke="${tones.w2}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`)
      } else if (node.kind === 'curl') {
        out.push(`${indent}<path d="${node.d}" fill="none" stroke="${tones.ml}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`)
      } else if (node.kind === 'spiral') {
        out.push(`${indent}<path d="${node.d}" fill="none" stroke="${tones.ml}" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>`)
      } else if (node.kind === 'spout') {
        out.push(`${indent}<path d="${node.d}" fill="none" stroke="${tones.spout}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`)
      }
    } else if (node.k === 'drop') {
      out.push(`${indent}<circle cx="${node.cx}" cy="${node.cy}" r="${node.r}" fill="${tones.spout}"/>`)
    } else if (node.k === 'eyes') {
      out.push(`${indent}${renderEyes(node, state)}`)
    } else if (node.k === 'part') {
      const spec = stateMap[node.name]
      if (spec?.hide) continue
      const tf = transformAttr(spec, node.o)
      const inner = renderNodes(node.kids, tones, state, stateMap, `${indent}  `)
      out.push(`${indent}<g${tf}>\n${inner}\n${indent}</g>`)
    }
  }
  return out.join('\n')
}

// Subtle top-right folded-paper state accents so stationary sidebar avatars show state at a glance
// while keeping the top-left corner clear for Kettu's native >=28px status mark.
function origamiStateAccent(state, accentColor) {
  if (state === 'working') {
    return [
      `  <polygon points="84,12 88.2,16.2 84,20.4 79.8,16.2" fill="${accentColor}" opacity="0.92"/>`,
      `  <polygon points="91.5,19 94.3,21.8 91.5,24.6 88.7,21.8" fill="${accentColor}" opacity="0.58"/>`,
      `  <polygon points="75.5,17 78.1,19.6 75.5,22.2 72.9,19.6" fill="${accentColor}" opacity="0.48"/>`,
    ].join('\n')
  }
  if (state === 'needs') {
    return [
      `  <polygon points="87,6 95,14 87,22 79,14" fill="#fa5615" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>`,
      `  <circle cx="87" cy="14" r="2.0" fill="#ffffff"/>`,
    ].join('\n')
  }
  if (state === 'paused') {
    return [
      `  <path d="M77 14 L84 14 L77 21 L84 21" fill="none" stroke="#ffffff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`,
      `  <path d="M77 14 L84 14 L77 21 L84 21" fill="none" stroke="#5d6e84" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>`,
      `  <path d="M87 8.5 L92 8.5 L87 13.5 L92 13.5" fill="none" stroke="#5d6e84" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.72"/>`,
    ].join('\n')
  }
  if (state === 'done') {
    return [
      `  <polygon points="85,9 89.2,14.8 95,19 89.2,23.2 85,29 80.8,23.2 75,19 80.8,14.8" fill="#16a34a" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/>`,
      `  <polygon points="73,10 75.6,12.6 73,15.2 70.4,12.6" fill="#f5b000"/>`,
    ].join('\n')
  }
  return ''
}

function renderAnimalSvg(animal, state) {
  const tones = buildTones(animal.palette)
  const stateMap = STATE_TRANSFORMS[animal.id]?.[state] ?? {}
  const fit = animal.fit
  const [tx, ty] = animal.at
  const v = 100 / fit
  const x0 = 50 - (tx * v) / 100
  const y0 = 50 - (ty * v) / 100
  const bodyTf = transformAttr(stateMap.body, animal.pose)
  const body = renderNodes(animal.nodes, tones, state, stateMap, '    ')
  const accent = origamiStateAccent(state, tones.m)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="128" height="128">
  <svg x="0" y="0" width="100" height="100" viewBox="${r2(x0)} ${r2(y0)} ${r2(v)} ${r2(v)}">
  <g${bodyTf}>
${body}
  </g>
  </svg>
${accent ? `${accent}\n` : ''}</svg>\n`
}

rmSync(ASSETS_DIR, { recursive: true, force: true })
mkdirSync(ASSETS_DIR, { recursive: true })

for (const animal of ANIMALS) {
  for (const state of STATES) {
    const file = path.join(ASSETS_DIR, `${animal.id}-${state}.svg`)
    writeFileSync(file, renderAnimalSvg(animal, state), 'utf8')
  }
}

// Builds a compact, zero-script declarative AvatarRig JSON for any of the 12 origami animals.
// Uses `paper:<tone>` tokens so Kettu dynamically recolors the animated animal across all 8 palettes.
function buildOrigamiRig(animal) {
  const stateMap = STATE_TRANSFORMS[animal.id] ?? {}
  const fit = animal.fit
  const [tx, ty] = animal.at
  const v = r2(100 / fit)
  const x0 = r2(50 - (tx * v) / 100)
  const y0 = r2(50 - (ty * v) / 100)

  let face = null

  function convertNodes(nodes, parentPartId) {
    const shapes = []
    const parts = []
    for (const node of nodes) {
      if (node.k === 'poly') {
        shapes.push({ k: 'poly', pts: node.pts, fill: `paper:${node.tone}`, stroke: `paper:${node.tone}`, sw: 0.55 })
      } else if (node.k === 'line') {
        const stroke =
          node.kind === 'pleat' ? 'paper:w2' : node.kind === 'spout' ? 'paper:spout' : 'paper:ml'
        const sw =
          node.kind === 'pleat' ? 1.3 : node.kind === 'spiral' ? 4.6 : 2.6
        shapes.push({ k: 'path', d: node.d, fill: 'none', stroke, sw })
      } else if (node.k === 'drop') {
        shapes.push({ k: 'circle', cx: node.cx, cy: node.cy, r: node.r, fill: 'paper:spout' })
      } else if (node.k === 'eyes') {
        const [[lx, ly], [rx]] = node.at
        face = {
          kind: 'dual-arc',
          style: 'origami',
          lx,
          rx,
          cy: ly,
          r: node.r,
          ...(parentPartId ? { parentPart: parentPartId } : {}),
        }
      } else if (node.k === 'part') {
        const sub = convertNodes(node.kids, node.name)
        const pose = {}
        for (const st of STATES) {
          const sp = stateMap[st]?.[node.name]
          if (!sp) continue
          const entry = {}
          if (sp.tx) entry.tx = sp.tx
          if (sp.ty) entry.ty = sp.ty
          if (sp.rot) entry.rot = sp.rot
          if (sp.sx !== undefined) entry.sx = sp.sx
          if (sp.sy !== undefined) entry.sy = sp.sy
          if (sp.hide) entry.op = 0
          if (Object.keys(entry).length > 0) pose[st] = entry
        }
        // Organic per-part continuous loop keyed by anatomical role
        const nm = node.name
        const isWingL = nm === 'wingL' || nm === 'flipL' || nm === 'flipFL' || nm === 'flipBL'
        const isWingR = nm === 'wingR' || nm === 'flipR' || nm === 'flipFR'
        const isHead = nm === 'head' || nm === 'neck'
        const isTail = nm === 'tail' || nm === 'trunk'
        const isEar = nm === 'earL' || nm === 'earR'
        const loop = {}
        if (isWingL) {
          loop.idle = { rot: -2.6, freq: 2.6 }
          loop.working = { rot: 14, freq: 14.5 }
          loop.needs = { rot: 10, freq: 6.8 }
          loop.done = { rot: 13, freq: 12.5 }
        } else if (isWingR) {
          loop.idle = { rot: 2.6, freq: 2.6 }
          loop.working = { rot: -14, freq: 14.5 }
          loop.needs = { rot: -10, freq: 6.8 }
          loop.done = { rot: -13, freq: 12.5 }
        } else if (isHead) {
          loop.idle = { rot: 4.2, freq: 2.1 }
          loop.working = { rot: 3.0, freq: 7.5 }
          loop.needs = { rot: 3.5, freq: 5.2 }
          loop.paused = { rot: 1.4, freq: 2.0 }
          loop.done = { rot: 4.0, freq: 6.4 }
        } else if (isTail) {
          loop.idle = { rot: 4.5, freq: 2.4 }
          loop.working = { rot: 14, freq: 13.0 }
          loop.needs = { rot: 9, freq: 7.0 }
          loop.done = { rot: 15, freq: 11.5 }
        } else if (isEar) {
          const sign = nm.endsWith('L') ? -1 : 1
          loop.idle = { rot: sign * 3.5, freq: 2.8 }
          loop.working = { rot: sign * 6.5, freq: 9.0 }
          loop.needs = { rot: sign * 8.0, freq: 6.5 }
          loop.done = { rot: sign * 7.0, freq: 9.5 }
        } else if (nm === 'spout') {
          loop.working = { scaleY: 0.14, freq: 10.0 }
          loop.needs = { scaleY: 0.16, freq: 8.0 }
          loop.done = { scaleY: 0.15, freq: 9.0 }
        } else {
          loop.working = { rot: 7, freq: 10.0 }
          loop.done = { rot: 8, freq: 10.0 }
        }
        parts.push({
          id: node.name,
          o: node.o,
          lag: 0.08,
          shapes: sub.shapes,
          ...(Object.keys(pose).length > 0 ? { pose } : {}),
          ...(Object.keys(loop).length > 0 ? { loop } : {}),
          ...(sub.parts.length > 0 ? { parts: sub.parts } : {}),
        })
      }
    }
    return { shapes, parts }
  }

  const root = convertNodes(animal.nodes, null)
  const bodyPose = {
    paused: { ty: 2.6, rot: 2.2, sy: 0.955, sx: 1.024, desat: 0.56 },
  }
  for (const st of STATES) {
    const bp = stateMap[st]?.body
    if (!bp) continue
    bodyPose[st] = {
      ...(bodyPose[st] ?? {}),
      ...(bp.tx ? { tx: bp.tx } : {}),
      ...(bp.ty ? { ty: bp.ty } : {}),
      ...(bp.rot ? { rot: bp.rot } : {}),
    }
  }
  const bodyLoop = {
    idle: { bobY: 1.1, rot: 1.5, scaleY: -0.014, freq: 2.6 },
    working: { bobY: 1.4, rot: 2.2, scaleY: 0.02, freq: 7.8 },
    needs: { hop: 3.4, rot: 2.0, scaleY: 0.04, freq: 6.4 },
    paused: { bobY: 0.8, scaleY: 0.014, freq: 2.0 },
    done: { hop: 4.2, rot: 4.2, scaleY: 0.055, freq: 6.4 },
  }

  // World-space origami accents positioned cleanly in the upper-right of the animal's viewBox
  const ax = r2(x0 + v * 0.85)
  const ay = r2(y0 + v * 0.16)
  const accents = {
    working: [
      {
        o: [ax, ay],
        anim: 'bob',
        speed: 7.2,
        amp: 2.0,
        shapes: [{ k: 'poly', pts: `${ax},${ay - 4.2} ${ax + 4.2},${ay} ${ax},${ay + 4.2} ${ax - 4.2},${ay}`, fill: 'paper:m' }],
      },
      {
        o: [r2(ax + 7.5), r2(ay + 5.5)],
        anim: 'bob',
        delay: 0.08,
        speed: 7.2,
        amp: 2.0,
        shapes: [{ k: 'poly', pts: `${r2(ax + 7.5)},${r2(ay + 2.7)} ${r2(ax + 10.3)},${r2(ay + 5.5)} ${r2(ax + 7.5)},${r2(ay + 8.3)} ${r2(ax + 4.7)},${r2(ay + 5.5)}`, fill: 'paper:m', op: 0.62 }],
      },
      {
        o: [r2(ax - 8.5), r2(ay + 3.4)],
        anim: 'bob',
        delay: 0.16,
        speed: 7.2,
        amp: 1.8,
        shapes: [{ k: 'poly', pts: `${r2(ax - 8.5)},${r2(ay + 0.8)} ${r2(ax - 5.9)},${r2(ay + 3.4)} ${r2(ax - 8.5)},${r2(ay + 6.0)} ${r2(ax - 11.1)},${r2(ay + 3.4)}`, fill: 'paper:m', op: 0.48 }],
      },
    ],
    needs: [
      {
        o: [r2(ax + 1), r2(ay - 1)],
        anim: 'pulse',
        speed: 8.2,
        amp: 2.2,
        shapes: [
          { k: 'poly', pts: `${r2(ax + 1)},${r2(ay - 9)} ${r2(ax + 9)},${r2(ay - 1)} ${r2(ax + 1)},${r2(ay + 7)} ${r2(ax - 7)},${r2(ay - 1)}`, fill: '#fa5615', stroke: '#ffffff', sw: 1.8 },
          { k: 'circle', cx: r2(ax + 1), cy: r2(ay - 1), r: 2.0, fill: '#ffffff' },
        ],
      },
    ],
    paused: [
      {
        o: [r2(ax - 4), r2(ay + 2)],
        anim: 'drift',
        speed: 5.8,
        amp: 2.4,
        shapes: [
          { k: 'path', d: `M${r2(ax - 8)} ${r2(ay - 1)} L${r2(ax - 1)} ${r2(ay - 1)} L${r2(ax - 8)} ${r2(ay + 6)} L${r2(ax - 1)} ${r2(ay + 6)}`, fill: 'none', stroke: '#ffffff', sw: 4.2, op: 0.86 },
          { k: 'path', d: `M${r2(ax - 8)} ${r2(ay - 1)} L${r2(ax - 1)} ${r2(ay - 1)} L${r2(ax - 8)} ${r2(ay + 6)} L${r2(ax - 1)} ${r2(ay + 6)}`, fill: 'none', stroke: '#5d6e84', sw: 2.1 },
        ],
      },
      {
        o: [r2(ax + 4), r2(ay - 4)],
        anim: 'drift',
        delay: 0.2,
        speed: 5.8,
        amp: 2.2,
        shapes: [
          { k: 'path', d: `M${r2(ax + 2)} ${r2(ay - 6.5)} L${r2(ax + 7)} ${r2(ay - 6.5)} L${r2(ax + 2)} ${r2(ay - 1.5)} L${r2(ax + 7)} ${r2(ay - 1.5)}`, fill: 'none', stroke: '#5d6e84', sw: 1.65, op: 0.78 },
        ],
      },
    ],
    done: [
      {
        o: [r2(ax + 2.5), r2(ay - 1.5)],
        anim: 'spin',
        speed: 4.5,
        amp: 2.4,
        shapes: [
          {
            k: 'poly',
            pts: `${r2(ax + 2.5)},${r2(ay - 10.5)} ${r2(ax + 6.4)},${r2(ay - 5.2)} ${r2(ax + 11.5)},${r2(ay - 1.5)} ${r2(ax + 6.4)},${r2(ay + 2.2)} ${r2(ax + 2.5)},${r2(ay + 7.5)} ${r2(ax - 1.4)},${r2(ay + 2.2)} ${r2(ax - 6.5)},${r2(ay - 1.5)} ${r2(ax - 1.4)},${r2(ay - 5.2)}`,
            fill: '#16a34a',
            stroke: '#ffffff',
            sw: 1.8,
          },
        ],
      },
      {
        o: [r2(ax - 11), r2(ay - 4)],
        anim: 'spin',
        speed: 6.5,
        amp: 2.6,
        shapes: [
          { k: 'poly', pts: `${r2(ax - 11)},${r2(ay - 6.6)} ${r2(ax - 8.4)},${r2(ay - 4)} ${r2(ax - 11)},${r2(ay - 1.4)} ${r2(ax - 13.6)},${r2(ay - 4)}`, fill: '#f5b000' },
        ],
      },
    ],
  }

  return {
    v: 1,
    box: [x0, y0, v, v],
    shadow: { cx: r2(x0 + v * 0.5), cy: r2(y0 + v * 0.89), rx: 21, ry: 4.2, fill: 'paper:dd', op: 0.13 },
    body: {
      o: animal.pose,
      shapes: root.shapes,
      pose: bodyPose,
      loop: bodyLoop,
    },
    ...(root.parts.length > 0 ? { parts: root.parts } : {}),
    ...(face ? { face } : {}),
    accents,
  }
}

const manifest = {
  format: 1,
  id: 'origami',
  version: '1.1.0',
  name: 'Origami Animals',
  description: 'Kettu’s signature twelve folded-paper animals with 5 states and declarative motion rigs.',
  locales: {
    'zh-CN': {
      name: '折纸动物',
      description: 'Kettu 标志性 12 只折纸动物官方头像包，内置 5 状态与零脚本声明式骨骼常驻动效，自动适配 8 色板。',
    },
  },
  license: 'MIT',
  avatars: ANIMALS.map((a) => ({
    id: a.id,
    name: { en: a.en, 'zh-CN': a.zh },
    mode: 'tinted',
    defaultPalette: a.palette,
    states: Object.fromEntries(STATES.map((s) => [s, `assets/${a.id}-${s}.svg`])),
    rig: buildOrigamiRig(a),
  })),
}

writeFileSync(path.join(PACK_DIR, 'avatars.json'), `${JSON.stringify(manifest)}\n`, 'utf8')
writeFileSync(
  path.join(PACK_DIR, 'README.md'),
  `# Origami Animals (折纸动物)\n\nKettu’s signature twelve folded-paper animals packaged as the official reference Bot avatar pack.\n\n- **Kind**: Bot avatar pack (\`avatar-pack\`, format 1)\n- **Mode**: \`tinted\` (transparent background; pairs with all 8 Kettu palettes in light & dark themes)\n- **Avatars**: 12 folded-paper animals × 5 static state poses (\`idle\`, \`working\`, \`needs\`, \`paused\`, \`done\`)\n- **License**: MIT\n`,
  'utf8',
)

console.log(`Generated origami: ${ANIMALS.length} animals x ${STATES.length} states = ${ANIMALS.length * STATES.length} SVGs`)
