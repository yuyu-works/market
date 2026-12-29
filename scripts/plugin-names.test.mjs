// Checks that official plugins packed into the Marketplace do not expose the standalone word
// "Kettu" in user-visible manifests (outside `author`), READMEs, or script string literals.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const REPO = path.resolve(import.meta.dirname, '..')
const PLUGINS_DIR = path.join(REPO, 'plugins')
const OLD_NAME = /\bKettu\b/

/**
 * Documented exceptions for standalone "Kettu" occurrences in packed official plugins.
 * Every entry must name the repo-relative `file`, the exact `match` substring, and a `reason`.
 * Any entry that stops matching fails the test so stale exceptions cannot linger.
 *
 * @type {Array<{ file: string, match: string, reason: string }>}
 */
const EXCEPTIONS = []

const REGEX_PREV_KEYWORDS = new Set([
  'await',
  'case',
  'delete',
  'do',
  'else',
  'in',
  'instanceof',
  'new',
  'of',
  'return',
  'throw',
  'typeof',
  'void',
  'yield',
])

/** Reads the `HELD` plugin keys declared in `scripts/pack.mjs` without executing it. */
function readHeldPlugins() {
  const source = readFileSync(path.join(REPO, 'scripts', 'pack.mjs'), 'utf8')
  const match = source.match(/^const HELD = \{[^}]*\}$/m)
  assert.ok(match, 'expected `const HELD = { ... }` in scripts/pack.mjs')
  return new Set([...match[0].matchAll(/'(plugins\/[^']+)'\s*:/g)].map(([, key]) => key))
}

/**
 * Extracts string literal contents and static template literal chunks from JS source,
 * skipping line/block comments and regex literals and tracking `${...}` brace nesting.
 * @param {string} code
 * @returns {Array<{ line: number, text: string }>}
 */
function extractJsStrings(code) {
  const out = []
  let i = 0
  const n = code.length
  let line = 1
  let prevToken = 'punct'
  let prevIdent = ''
  const templateBraceDepths = []

  const readTemplateChunk = () => {
    const startLine = line
    let buf = ''
    while (i < n) {
      const ch = code[i]
      if (ch === '\\' && i + 1 < n) {
        buf += ch + code[i + 1]
        if (code[i + 1] === '\n') line++
        i += 2
        continue
      }
      if (ch === '`') {
        i++
        out.push({ line: startLine, text: buf })
        prevToken = 'value'
        prevIdent = ''
        return
      }
      if (ch === '$' && code[i + 1] === '{') {
        i += 2
        out.push({ line: startLine, text: buf })
        templateBraceDepths.push(0)
        prevToken = 'punct'
        prevIdent = ''
        return
      }
      if (ch === '\n') line++
      buf += ch
      i++
    }
    out.push({ line: startLine, text: buf })
  }

  while (i < n) {
    const ch = code[i]
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i++
      continue
    }
    if (ch === '\n') {
      line++
      i++
      continue
    }
    if (ch === '/' && code[i + 1] === '/') {
      i += 2
      while (i < n && code[i] !== '\n') i++
      continue
    }
    if (ch === '/' && code[i + 1] === '*') {
      i += 2
      while (i + 1 < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') line++
        i++
      }
      i += 2
      continue
    }
    if (ch === '/' && (prevToken === 'punct' || REGEX_PREV_KEYWORDS.has(prevIdent))) {
      i++
      let inClass = false
      while (i < n) {
        const c = code[i]
        if (c === '\\' && i + 1 < n) {
          i += 2
          continue
        }
        if (c === '[') inClass = true
        else if (c === ']') inClass = false
        else if (c === '/' && !inClass) {
          i++
          break
        } else if (c === '\n') {
          line++
          i++
          break
        }
        i++
      }
      while (i < n && /[a-z]/i.test(code[i])) i++
      prevToken = 'value'
      prevIdent = ''
      continue
    }
    if (ch === "'" || ch === '"') {
      const quote = ch
      const startLine = line
      let buf = ''
      i++
      while (i < n) {
        const c = code[i]
        if (c === '\\' && i + 1 < n) {
          buf += c + code[i + 1]
          if (code[i + 1] === '\n') line++
          i += 2
          continue
        }
        if (c === quote) {
          i++
          break
        }
        if (c === '\n') line++
        buf += c
        i++
      }
      out.push({ line: startLine, text: buf })
      prevToken = 'value'
      prevIdent = ''
      continue
    }
    if (ch === '`') {
      i++
      readTemplateChunk()
      continue
    }
    if (ch === '{') {
      if (templateBraceDepths.length > 0) templateBraceDepths[templateBraceDepths.length - 1]++
      i++
      prevToken = 'punct'
      prevIdent = ''
      continue
    }
    if (ch === '}') {
      i++
      if (templateBraceDepths.length > 0) {
        if (templateBraceDepths[templateBraceDepths.length - 1] === 0) {
          templateBraceDepths.pop()
          readTemplateChunk()
          continue
        }
        templateBraceDepths[templateBraceDepths.length - 1]--
      }
      prevToken = 'punct'
      prevIdent = ''
      continue
    }
    if (/[A-Za-z_$]/.test(ch)) {
      const start = i
      i++
      while (i < n && /[A-Za-z0-9_$]/.test(code[i])) i++
      prevIdent = code.slice(start, i)
      prevToken = 'value'
      continue
    }
    if (/[0-9]/.test(ch)) {
      i++
      while (i < n && /[0-9a-fA-FxXoObBn._]/.test(code[i])) i++
      prevToken = 'value'
      prevIdent = ''
      continue
    }
    if (ch === ')' || ch === ']') {
      prevToken = 'value'
      prevIdent = ''
      i++
      continue
    }
    if ((ch === '+' && code[i + 1] === '+') || (ch === '-' && code[i + 1] === '-')) {
      i += 2
      prevIdent = ''
      continue
    }
    prevToken = 'punct'
    prevIdent = ''
    i++
  }
  return out
}

/**
 * Collects all strings from a JSON value, skipping the top-level `author` field.
 * @param {unknown} value
 * @param {string} at
 * @param {Array<{ where: string, text: string }>} out
 */
function collectJsonStrings(value, at, out) {
  if (typeof value === 'string') {
    out.push({ where: at, text: value })
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => collectJsonStrings(item, `${at}[${index}]`, out))
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (at === '' && key === 'author') continue
      collectJsonStrings(child, at ? `${at}.${key}` : key, out)
    }
  }
}

/**
 * Scans a list of `{ file, kind, content }` entries and returns unexpected hits and stale exceptions.
 * @param {Array<{ file: string, kind: 'manifest' | 'readme' | 'script', content: string }>} entries
 * @param {Array<{ file: string, match: string, reason: string }>} exceptions
 */
function scanEntries(entries, exceptions) {
  const hits = new Map(exceptions.map((entry, index) => [index, 0]))
  const unexpected = []
  const invalid = []

  exceptions.forEach((entry, index) => {
    if (!entry.file || !entry.match || !entry.reason?.trim()) {
      invalid.push(`exception #${index} must specify file, match, and a non-empty reason`)
    }
  })

  const checkText = (file, where, text) => {
    if (!OLD_NAME.test(text)) return
    let covered = false
    exceptions.forEach((entry, index) => {
      if (entry.file === file && text.includes(entry.match)) {
        hits.set(index, (hits.get(index) ?? 0) + 1)
        covered = true
      }
    })
    if (!covered) unexpected.push(`${file} (${where}): ${text.trim()}`)
  }

  for (const { file, kind, content } of entries) {
    if (kind === 'manifest') {
      const strings = []
      collectJsonStrings(JSON.parse(content), '', strings)
      for (const { where, text } of strings) checkText(file, where, text)
    } else if (kind === 'readme') {
      content.split('\n').forEach((line, idx) => checkText(file, `line ${idx + 1}`, line))
    } else if (kind === 'script') {
      for (const { line, text } of extractJsStrings(content)) checkText(file, `line ${line}`, text)
    }
  }

  const stale = exceptions
    .map((entry, index) => ({ entry, count: hits.get(index) ?? 0 }))
    .filter(({ count }) => count === 0)
    .map(({ entry }) => `${entry.file} (${entry.match}): exception no longer matches`)

  return { unexpected, stale, invalid }
}

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  const files = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...walk(full))
    else files.push(full)
  }
  return files
}

function collectPackedOfficialPluginFiles() {
  const held = readHeldPlugins()
  const names = readdirSync(PLUGINS_DIR)
    .filter((name) => existsSync(path.join(PLUGINS_DIR, name, 'plugin.json')) && !held.has(`plugins/${name}`))
    .sort()
  assert.ok(names.length > 0, 'expected non-HELD official plugins')

  const entries = []
  for (const name of names) {
    const dir = path.join(PLUGINS_DIR, name)
    for (const full of walk(dir).sort()) {
      const base = path.basename(full)
      const rel = path.relative(REPO, full).split(path.sep).join('/')
      if (base === 'plugin.json') {
        entries.push({ file: rel, kind: 'manifest', content: readFileSync(full, 'utf8') })
      } else if (/^README.*\.md$/.test(base)) {
        entries.push({ file: rel, kind: 'readme', content: readFileSync(full, 'utf8') })
      } else if (/\.(?:js|mjs)$/.test(base)) {
        entries.push({ file: rel, kind: 'script', content: readFileSync(full, 'utf8') })
      }
    }
  }
  return entries
}

test('packed official plugins do not expose standalone "Kettu" outside documented exceptions', () => {
  const { unexpected, stale, invalid } = scanEntries(collectPackedOfficialPluginFiles(), EXCEPTIONS)
  assert.deepEqual(invalid, [], `Invalid exceptions:\n${invalid.join('\n')}`)
  assert.deepEqual(unexpected, [], `Unexpected standalone "Kettu" references:\n${unexpected.join('\n')}`)
  assert.deepEqual(stale, [], `Stale exceptions (remove them):\n${stale.join('\n')}`)
})

test('scanner skips author and comments, enforces exceptions, and flags stale exceptions', () => {
  const files = [
    {
      file: 'plugins/demo/plugin.json',
      kind: /** @type {const} */ ('manifest'),
      content: JSON.stringify({
        name: 'demo',
        author: { name: 'Kettu' },
        description: 'Works with Yuyu Code',
        extensions: { 'sh.kettu': { script: './sh.kettu/main.js' } },
      }),
    },
    {
      file: 'plugins/demo/sh.kettu/main.js',
      kind: /** @type {const} */ ('script'),
      content: [
        '// Kettu comment is ignored',
        '/* Kettu block comment is ignored */',
        'const re = /Kettu/;',
        'const ok = `uses ${"kettu-bots"} and ${kettu.call("x")}`;',
        'const bad = `open ${"Yuyu Code"} or Kettu`;',
      ].join('\n'),
    },
  ]

  const withoutException = scanEntries(files, [])
  assert.equal(withoutException.unexpected.length, 1)
  assert.match(withoutException.unexpected[0], /plugins\/demo\/sh\.kettu\/main\.js \(line 5\)/)

  const withException = scanEntries(files, [
    { file: 'plugins/demo/sh.kettu/main.js', match: 'or Kettu', reason: 'fixture test exception' },
  ])
  assert.deepEqual(withException, { unexpected: [], stale: [], invalid: [] })

  const withStale = scanEntries(files, [
    { file: 'plugins/demo/sh.kettu/main.js', match: 'or Kettu', reason: 'fixture test exception' },
    { file: 'plugins/demo/README.md', match: 'Kettu', reason: 'no longer present' },
  ])
  assert.deepEqual(withStale.unexpected, [])
  assert.equal(withStale.stale.length, 1)
  assert.match(withStale.stale[0], /plugins\/demo\/README\.md/)
})
