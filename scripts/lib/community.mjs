// What community/<kind>/<name>/SOURCE.md says of an item somebody else wrote: its front matter names
// the publisher, the author, the license and the exact source, which the pack puts in the listing.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const HANDLE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/
// Handles that read as ours or as the upstream project's official publisher.
const RESERVED = new Set(['yuyu-works', 'yuyu', 'yuyu-code', 'anzhiyu', 'kettu', 'kettu-labs', 'official'])
// Licenses that let us hand out copies, as SPDX names them.
const LICENSES = new Set([
  'MIT', 'MIT-0', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'CC0-1.0', 'CC-BY-4.0',
  'Unlicense', 'MPL-2.0', 'GPL-2.0-only', 'GPL-3.0-only', 'GPL-3.0-or-later', 'AGPL-3.0-only',
  'AGPL-3.0-or-later',
])
const ABOUT_CHARS = 4000

/** The item's source, or null after telling `fail` what is wrong. */
export function readSource(dir, fail) {
  const file = path.join(dir, 'SOURCE.md')
  if (!existsSync(file)) return fail('has no SOURCE.md'), null
  if (!existsSync(path.join(dir, 'LICENSE'))) return fail('has no LICENSE'), null
  const head = /^---\n([\s\S]*?)\n---\n/.exec(readFileSync(file, 'utf8'))?.[1]
  if (!head) return fail('SOURCE.md has no front matter'), null
  const fields = {}
  for (const line of head.split('\n')) {
    const at = line.indexOf(': ')
    if (at > 0) fields[line.slice(0, at)] = line.slice(at + 2).trim()
  }
  const wrong = []
  if (!HANDLE.test(fields.handle ?? '')) wrong.push('handle')
  if (RESERVED.has(fields.handle)) wrong.push('handle (an official one)')
  if (!fields.author) wrong.push('author')
  if (!LICENSES.has(fields.license)) wrong.push('license')
  if (!/^https:\/\/\S+$/.test(fields.source ?? '')) wrong.push('source')
  if (!fields.version) wrong.push('version')
  // A repository is pinned by its commit; a package published without one by its files' digest.
  if (!/^[0-9a-f]{40}$/.test(fields.commit ?? '') && !/^[0-9a-f]{64}$/.test(fields.snapshot ?? '')) {
    wrong.push('commit or snapshot')
  }
  if (wrong.length > 0) return fail(`SOURCE.md has no usable ${wrong.join(', ')}`), null
  return fields
}

/** The listing's texts with a closing line that says who wrote the item and under what license. */
export function withCredit({ description, about, locales }, origin) {
  const { author, handle, license, source, version } = origin
  const english = `Community item. By ${author} (@${handle}), version ${version} under ${license}. Carried over by yuyu-works, not published here by the author. Source: ${source}`
  const chinese = `社区条目。作者 ${author}（@${handle}），原版 ${version}，${license} 许可。由 yuyu-works 搬运，不是作者本人在这里发布的。来源：${source}`
  const add = (text, credit) => {
    const room = ABOUT_CHARS - credit.length - 2
    const body = text.length > room ? `${text.slice(0, room - 1).trimEnd()}…` : text
    return `${body}\n\n${credit}`
  }
  const credited = {}
  for (const [lang, entry] of Object.entries(locales ?? {})) {
    const own = entry.about ?? entry.description ?? about ?? description
    credited[lang] = { ...entry, about: add(own, lang.startsWith('zh') ? chinese : english) }
  }
  return {
    about: add(about ?? description, english),
    ...(locales ? { locales: credited } : {}),
  }
}
