#!/usr/bin/env node
// Keeps the community items in step with their authors.
//
//   node scripts/carried.mjs [--json]                            what is behind
//   node scripts/carried.mjs update <item> [--to <version>]      move a theme to a newer version
//        [--allow <path>]... [--leave-out <path>]... [--dry-run]
//
// <item> is its folder, such as community/themes/neon. An update checks every file against its
// SHA-256, merges the author's changes with ours and writes SOURCE.md. It stops, with nothing
// written, when a person has to decide: README.en.md, "Follow the authors", says when.
//
// The Kettu version the client is built on comes from the checkout in $YUYU_CODE_DIR, or --kettu.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { listCarried, marketReader, Stop, updateCarried } from './lib/carried.mjs'

const REPO = path.resolve(import.meta.dirname, '..')
const usage = `Usage: node scripts/carried.mjs [--json] [--kettu <version>]
       node scripts/carried.mjs update <item> [--to <version>] [--allow <path>]... [--leave-out <path>]... [--dry-run] [--kettu <version>]`

function clientKettu() {
  const file = path.join(process.env.YUYU_CODE_DIR ?? '', 'src/shared/yuyu/kettu-version.ts')
  if (!process.env.YUYU_CODE_DIR || !existsSync(file)) return undefined
  return /KETTU_VERSION = '([^']+)'/.exec(readFileSync(file, 'utf8'))?.[1]
}

function line(row) {
  const said = [`${row.key}  ${row.ours}`]
  if (row.problem) return `${said[0]}  could not check: ${row.problem}`
  if (row.gone) return `${said[0]}  gone from the Kettu Marketplace`
  if (row.behind) said.push(`-> ${row.latest}`)
  if (row.licenseChanged) said.push(`license was ${row.license}, now ${row.latestLicense ?? 'not stated'};`)
  if (row.publisherChanged) said.push('another publisher now;')
  if (row.behind && row.minKettuVersion) {
    said.push(`needs Kettu ${row.minKettuVersion}${row.needsNewerClient ? ', newer than the client' : ''};`)
  }
  if (row.behind && row.byHand) said.push(`by hand: ${row.byHand}`)
  return said.join('  ')
}

class Usage extends Error {}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean', default: false },
      to: { type: 'string' },
      kettu: { type: 'string', default: clientKettu() },
      allow: { type: 'string', multiple: true, default: [] },
      'leave-out': { type: 'string', multiple: true, default: [] },
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
  const [command, item, ...rest] = positionals
  if (values.help) return console.log(usage)
  const market = marketReader()
  if (!command) {
    const rows = await listCarried(REPO, market, { kettu: values.kettu })
    if (rows.some((row) => row.problem)) process.exitCode = 1
    if (values.json) return console.log(JSON.stringify(rows, null, 2))
    const shown = rows.filter(
      (row) => row.behind || row.problem || row.gone || row.licenseChanged || row.publisherChanged,
    )
    for (const row of shown) console.log(line(row))
    return console.log(`${rows.length} community items, ${rows.filter((row) => row.behind).length} behind.`)
  }
  if (command !== 'update' || !item || rest.length > 0) throw new Usage('Unknown command')
  const key = path.relative(REPO, path.resolve(REPO, item)).split(path.sep).join('/')
  if (execFileSync('git', ['-C', REPO, 'status', '--porcelain', '--', key], { encoding: 'utf8' }) !== '') {
    throw new Stop(`${key} has uncommitted changes`)
  }
  const done = await updateCarried(REPO, key, market, {
    to: values.to,
    kettu: values.kettu,
    allow: values.allow,
    leaveOut: values['leave-out'],
    dryRun: values['dry-run'],
  })
  if (done.upToDate) return console.log(`${key} is at ${done.from} already.`)
  console.log(`${key}: ${done.from} -> ${done.version}${values['dry-run'] ? ', nothing written' : ''}`)
  for (const [label, names] of [
    ['Added', done.added],
    ['Changed', done.changed],
    ['Removed', done.dropped],
    ['Left out', done.leftOut],
  ]) {
    if (names.length > 0) console.log(`${label}: ${names.join(', ')}`)
  }
  for (const name of done.commentsLost) {
    console.log(`${name} is the author's as it is: our changes were to comments only. Make them again.`)
  }
  if (done.kettuUnknown) console.log(`It needs Kettu ${done.minKettuVersion}. Check that the client is not older.`)
  console.log(
    'Now look at what was added and changed, for brands and other people’s work too, read "Changes" and "Review" in SOURCE.md again, run node scripts/pack.mjs --lock, and see the theme in the client, light and dark.',
  )
}

try {
  await main()
} catch (error) {
  if (error instanceof Stop) {
    console.error(`Stopped, nothing was written:\n${error.message.replace(/^/gm, '  ')}`)
    process.exitCode = 1
  } else if (error instanceof Usage || error.code?.startsWith('ERR_PARSE_ARGS')) {
    console.error(`${error.message}\n${usage}`)
    process.exitCode = 2
  } else {
    console.error(error.message)
    process.exitCode = 1
  }
}
