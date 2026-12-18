// YUYU_CODE_DIR=<client checkout> node --test scripts/themes.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { openClient } from './lib/client.mjs'
import { themeSummaries } from './lib/theme-summary.mjs'

const repo = path.resolve(import.meta.dirname, '..')
const client = openClient(process.env.YUYU_CODE_DIR ?? path.join(repo, '..', 'yuyu-code'))
const themes = await client.load('src/shared/themes.ts')
const { applyThemeOptions } = await client.load('src/shared/theme-tweaks.ts')
const { bundledThemesInfo } = await client.loadPackage('shiki/themes')
const summaryOf = themeSummaries({
  themes,
  tokensCss: client.read('src/renderer/src/styles/tokens.css'),
  bundledCodeThemes: new Set(bundledThemesInfo.map((info) => info.id)),
})

const read = (file) => readFileSync(path.join(repo, 'themes', file), 'utf8')
const ours = JSON.parse(read('index.json')).themes.filter((item) => item.author === 'yuyu-works')
const packages = readdirSync(path.join(repo, 'themes', 'packages')).sort().map((name) => {
  const file = `packages/${name}/theme.json`
  return { name: JSON.parse(read(file)).name, file }
})
for (const item of [...ours, ...packages]) {
  test(`${item.name} keeps text and code legible across its options`, () => {
    const result = themes.parseThemeFile(read(item.file))
    assert.ok(result.ok, JSON.stringify(result.error))
    // The catalog accepts a source URL for attribution. The renderer ignores it.
    assert.deepEqual(result.ignored.filter((key) => key !== 'source'), [])
    const { theme } = result
    const variants = (theme.options ?? []).reduce((states, option) => {
      let values = [false, true]
      if (option.type === 'choice') values = option.choices.map((c) => c.value)
      if (option.type === 'range') values = [option.min, option.default, option.max]
      return states.flatMap((state) => values.map((value) => ({ ...state, [option.id]: value })))
    }, [{}])
    for (const options of variants) {
      const applied = applyThemeOptions(theme, options)
      const { contrast } = summaryOf(applied, false)
      assert.deepEqual(contrast, { light: 0, dark: 0 }, JSON.stringify(options))
      // Include comments, which the client's standard contrast groups skip.
      for (const mode of ['light', 'dark']) {
        const colors = applied[mode].colors
        const color = (key) => themes.parseColor(colors[key])
        for (const role of ['keyword', 'string', 'number', 'function', 'type', 'comment']) {
          for (const bg of ['bg-app', 'bg-code-block']) {
            const ratio = themes.contrastRatio(color(`syntax-${role}`), color(bg))
            assert.ok(ratio >= 4.5, `${mode} ${role} on ${bg}: ${ratio} ${JSON.stringify(options)}`)
          }
        }
      }
    }
  })
}
