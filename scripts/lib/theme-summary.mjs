// A theme listing's summary (MarketThemeSummary in the client's src/shared/market-publish.ts), which
// the Marketplace's theme cards draw without downloading the package. Kettu's service worked it
// out; the client has no function that does, so the parts and the contrast check are ported from
// the client's renderer:
//   themePartsOf     src/renderer/src/features/marketplace/theme-hooks.tsx
//   builtinColors    src/renderer/src/features/settings/theme-colors.ts, with cssRules
//   themeColors      the same file
//   themeContrast    the same file
// Everything else comes from the client's own src/shared/themes.ts, which is loaded, not copied.

const SHAPE_TOKEN = /^(?:radius(?:$|[-])|hairline$|border-width|elevation-|blur-)/
const TYPE_TOKEN = /^(?:type-|line-height-|letter-spacing-|weight-)/
const DENSITY_TOKEN =
  /^(?:spacing-scale$|row-height$|sidebar-row-height$|control-height|button-height$|card-header$|top-bar$|sheet-gap$|composer-min$)/

/**
 * Works out summaries with the client loaded: `themes` is src/shared/themes.ts, `tokensCss` the
 * built-in theme's src/renderer/src/styles/tokens.css, and `bundledCodeThemes` the ids of the code
 * themes Shiki bundles.
 */
export function themeSummaries({ themes, tokensCss, bundledCodeThemes }) {
  const {
    contrastIssues,
    parseColor,
    PREVIEW_TOKENS,
    resolveThemeBackgrounds,
    resolveThemeWindow,
    THEME_MODES,
    THEME_TOKENS,
    themeFallbacks,
    themeHasMixPart,
    themeVariant,
  } = themes
  const builtin = builtinColors(tokensCss, { parseColor, THEME_TOKENS })

  function themeColors(theme, mode) {
    const own = (theme ? themeVariant(theme, mode)?.colors : undefined) ?? {}
    const colors = { ...builtin[mode], ...own }
    for (const [token, from] of themeFallbacks(own)) colors[token] = colors[from]
    return colors
  }

  function themeContrast(theme) {
    // A variant that names a bundled or package code theme never draws code in the syntax tokens.
    const ownCode = (mode) => {
      const code = theme ? themeVariant(theme, mode)?.code : undefined
      return (
        code !== undefined &&
        (bundledCodeThemes.has(code) ||
          (code.startsWith('assets/') && code.toLowerCase().endsWith('.json')))
      )
    }
    const activeModes = new Set(
      theme ? THEME_MODES.filter((mode) => theme[mode] !== undefined) : THEME_MODES,
    )
    return contrastIssues(
      { light: themeColors(theme, 'light'), dark: themeColors(theme, 'dark') },
      theme
        ? {
            backgrounds: {
              light: resolveThemeBackgrounds(theme, 'light'),
              dark: resolveThemeBackgrounds(theme, 'dark'),
            },
            window: {
              light: resolveThemeWindow(theme, 'light'),
              dark: resolveThemeWindow(theme, 'dark'),
            },
          }
        : undefined,
    ).filter(
      (issue) =>
        activeModes.has(issue.mode) && !(issue.fg.startsWith('syntax-') && ownCode(issue.mode)),
    )
  }

  function themePartsOf(theme, hasCss) {
    const parts = []
    const hasColors =
      Boolean(theme.light?.colors && Object.keys(theme.light.colors).length > 0) ||
      Boolean(theme.dark?.colors && Object.keys(theme.dark.colors).length > 0)
    if (hasColors) parts.push('colors')
    if (
      theme.fonts &&
      Boolean(
        theme.fonts.ui ||
          theme.fonts.prose ||
          theme.fonts.code ||
          theme.fonts.heading ||
          (theme.fonts.faces && theme.fonts.faces.length > 0),
      )
    ) {
      parts.push('fonts')
    }
    const tokenKeys = Object.keys(theme.tokens ?? {})
    if (theme.window || tokenKeys.some((k) => SHAPE_TOKEN.test(k))) parts.push('shape')
    if (tokenKeys.some((k) => TYPE_TOKEN.test(k))) parts.push('type')
    if (tokenKeys.some((k) => DENSITY_TOKEN.test(k))) parts.push('density')
    if (
      tokenKeys.some((k) => !SHAPE_TOKEN.test(k) && !TYPE_TOKEN.test(k) && !DENSITY_TOKEN.test(k))
    ) {
      parts.push('components')
    }
    if (themeHasMixPart(theme, 'backgrounds')) parts.push('background')
    if (themeHasMixPart(theme, 'fileIcons')) parts.push('icons')
    if (themeHasMixPart(theme, 'sounds')) parts.push('sounds')
    if (themeHasMixPart(theme, 'code')) parts.push('code')
    if (hasCss) parts.push('css')
    return parts
  }

  /**
   * The summary of a checked theme package. The preview holds the colors the theme's own variants
   * set, as the themes catalog's index.json does (themes/scripts/build-index.mjs); the client fills
   * the rest from the built-in theme when it draws a card.
   */
  return function summaryOf(theme, hasCss) {
    const modes = THEME_MODES.filter((mode) => theme[mode] !== undefined)
    const preview = {}
    for (const mode of modes) {
      const colors = theme[mode]?.colors ?? {}
      const shown = PREVIEW_TOKENS.filter((token) => Object.hasOwn(colors, token))
      if (shown.length > 0) preview[mode] = Object.fromEntries(shown.map((t) => [t, colors[t]]))
    }
    const contrast = {}
    for (const mode of modes) contrast[mode] = 0
    for (const issue of themeContrast(theme)) contrast[issue.mode] += 1
    return { modes, preview, parts: themePartsOf(theme, hasCss), contrast, css: hasCss }
  }
}

/** The custom properties each rule sets, by its selector, under an at-rule's prelude if any. */
function cssRules(css) {
  const rules = new Map()
  const visit = (text, within) => {
    let at = 0
    for (;;) {
      const open = text.indexOf('{', at)
      if (open < 0) return
      let depth = 1
      let close = open + 1
      for (; close < text.length && depth > 0; close++) {
        if (text[close] === '{') depth++
        else if (text[close] === '}') depth--
      }
      const prelude = text.slice(at, open).replace(/\s+/g, ' ').trim()
      const body = text.slice(open + 1, close - 1)
      if (prelude.startsWith('@')) {
        visit(body, `${prelude} `)
      } else {
        const declarations = new Map()
        for (const [, name, value] of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
          declarations.set(name, value.replace(/\s+/g, ' ').trim())
        }
        rules.set(within + prelude, declarations)
      }
      at = close
    }
  }
  visit(css.replace(/\/\*[\s\S]*?\*\//g, ''), '')
  return rules
}

/** Every token a theme may set, in each mode, as tokens.css gives it; the roles' references followed. */
function builtinColors(css, { parseColor, THEME_TOKENS }) {
  const rules = cssRules(css)
  const rule = (selector) => {
    const found = rules.get(selector)
    if (!found) throw new Error(`tokens.css has no ${selector} rule`)
    return found
  }
  const light = rule(":root, [data-theme='light']")
  const roles = rule(':root, [data-theme]')
  const modes = { light, dark: new Map([...light, ...rule("[data-theme='dark']")]) }
  const value = (mode, token) => {
    const found = modes[mode].get(token) ?? roles.get(token)
    const reference = found && /^var\(--([\w-]+)\)$/.exec(found)?.[1]
    if (reference) return value(mode, reference)
    if (!found || !parseColor(found)) throw new Error(`tokens.css gives --${token} no color`)
    return found
  }
  const colors = (mode) => Object.fromEntries(THEME_TOKENS.map((token) => [token, value(mode, token)]))
  return { light: colors('light'), dark: colors('dark') }
}
