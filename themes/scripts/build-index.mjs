// Checks every theme in themes/, formats it, and writes index.json, the catalog Kettu reads.
// Usage: node scripts/build-index.mjs [--check]
//   --check writes nothing and fails when a theme is invalid or unformatted, or index.json is stale.
// The theme checks are Kettu's own (src/shared/themes.ts in KettuAI/Kettu), plus the
// catalog's: an author, a version and a license, and nothing in a file that Kettu would ignore.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const THEMES_DIR = 'themes'
const INDEX_FILE = 'index.json'
const CATALOG_FORMAT = 1
const MAX_THEME_FORMAT = 2
const MAX_BYTES = 256 * 1024
const MODES = ['light', 'dark']
const MAX_OPTIONS = 8
const MAX_OPTION_CHOICES = 12
const MAX_DESCRIPTION = 280
const MAX_OPTION_LABEL = 64
const MAX_OPTION_DESCRIPTION = 160
const MAX_OPTION_UNIT = 8

const TOKENS = new Set([
  'bg-app',
  'bg-sidebar',
  'bg-surface',
  'bg-subtle',
  'bg-code-inline',
  'bg-code-block',
  'bg-hover',
  'bg-selected',
  'bg-raised',
  'queue-back',
  'border-default',
  'border-subtle',
  'border-strong',
  'text-primary',
  'text-secondary',
  'text-tertiary',
  'text-placeholder',
  'text-disabled',
  'icon-default',
  'attention',
  'attention-dot',
  'danger',
  'success',
  'merged',
  'info',
  'warning',
  'link',
  'link-hover',
  'danger-tint',
  'danger-border',
  'success-tint',
  'info-tint',
  'warning-tint',
  'info-tint-hover',
  'focus',
  'selection',
  'edit-ring',
  'edit-selection',
  'primary-from',
  'primary-to',
  'primary-hover-from',
  'primary-hover-to',
  'primary-ring',
  'primary-highlight',
  'primary-foreground',
  'switch-on',
  'switch-thumb',
  'track',
  'control-on',
  'send',
  'scrollbar-thumb',
  'scrim',
  'viewer-scrim',
  'toast',
  'toast-foreground',
  'toast-success',
  'toast-warning',
  'toast-info',
  'toast-muted',
  'tooltip-bg',
  'tooltip-fg',
  'tooltip-border',
  'mark',
  'checker',
  'agent-opencode',
  'agent-pi',
  'agent-other',
  'heat-hue',
  'heat-0',
  'context-1',
  'context-2',
  'context-3',
  'context-4',
  'context-5',
  'context-6',
  'context-7',
  'limit-ok',
  'limit-warn',
  'limit-bad',
  'usage-green',
  'usage-blue',
  'usage-orange',
  'usage-red',
  'syntax-keyword',
  'syntax-string',
  'syntax-number',
  'syntax-function',
  'syntax-type',
  'syntax-comment',
  'diff-add',
  'diff-add-word',
  'diff-del',
  'diff-del-word',
  'code-success',
  'code-danger',
  'code-inline',
  'terminal-background',
  'terminal-foreground',
  'terminal-cursor',
  'terminal-selection',
  'ansi-black',
  'ansi-red',
  'ansi-green',
  'ansi-yellow',
  'ansi-blue',
  'ansi-magenta',
  'ansi-cyan',
  'ansi-white',
  'ansi-bright-black',
  'ansi-bright-red',
  'ansi-bright-green',
  'ansi-bright-yellow',
  'ansi-bright-blue',
  'ansi-bright-magenta',
  'ansi-bright-cyan',
  'ansi-bright-white',
  'message-user-bg',
  'message-user-fg',
  'message-user-border',
  'message-agent-bg',
  'message-agent-fg',
  'message-agent-border',
  'link-underline-color',
  'link-underline-hover-color',
  'link-icon-bg',
  'code-block-header-bg',
  'code-block-header-fg',
  'code-block-border',
  'composer-bg',
  'composer-tray-bg',
  'composer-border',
  'composer-fg',
  'composer-send-bg',
  'composer-send-fg',
  'sidebar-item-fg',
  'sidebar-item-hover-bg',
  'sidebar-item-hover-fg',
  'sidebar-item-active-bg',
  'sidebar-item-active-fg',
  'sidebar-group-fg',
  'tab-track-bg',
  'tab-bg',
  'tab-fg',
  'tab-hover-bg',
  'tab-hover-fg',
  'tab-active-bg',
  'tab-active-fg',
  'tab-indicator',
  'button-secondary-bg',
  'button-secondary-fg',
  'button-secondary-hover-bg',
  'button-outline-bg',
  'button-outline-fg',
  'button-outline-border',
  'button-ghost-fg',
  'button-ghost-hover-bg',
  'button-destructive-bg',
  'button-destructive-fg',
  'switch-off',
  'scrollbar-thumb-hover',
  'scrollbar-track',
  'subagent-bg',
  'subagent-border',
  'subagent-done',
  'subagent-done-bg',
  'subagent-done-border',
  'subagent-stopped',
  'subagent-stopped-bg',
  'subagent-stopped-border',
  'subagent-failed',
  'subagent-failed-bg',
  'subagent-failed-border',
  'status-dot-running',
  'status-dot-active',
  'status-dot-waiting',
  'status-dot-done',
  'status-dot-error',
  'status-dot-warning',
  'status-dot-idle',
  'status-dot-live',
  'status-dot-unread',
])

const VALUE_TOKENS = {
  radius: { kind: 'length', min: 0, max: 24 },
  'radius-xs': { kind: 'length', min: 0, max: 12 },
  'radius-sm': { kind: 'length', min: 0, max: 16 },
  'radius-md': { kind: 'length', min: 0, max: 18 },
  'radius-lg': { kind: 'length', min: 0, max: 24 },
  'radius-tile': { kind: 'length', min: 0, max: 24 },
  'radius-xl': { kind: 'length', min: 0, max: 28 },
  'radius-2xl': { kind: 'length', min: 0, max: 32 },
  'radius-card': { kind: 'length', min: 0, max: 32 },
  'radius-modal': { kind: 'length', min: 0, max: 32 },
  'radius-dialog': { kind: 'length', min: 0, max: 32 },
  'radius-segments': { kind: 'length', min: 0, max: 24 },
  'radius-segment': { kind: 'length', min: 0, max: 20 },
  'radius-pill': { kind: 'length', min: 0, max: 9999 },
  hairline: { kind: 'length', min: 0, max: 3 },
  'border-width': { kind: 'length', min: 0, max: 4 },
  'border-width-strong': { kind: 'length', min: 0, max: 4 },
  'border-width-focus': { kind: 'length', min: 0, max: 4 },
  'blur-surface': { kind: 'length', min: 0, max: 40 },
  'blur-sidebar': { kind: 'length', min: 0, max: 40 },
  'blur-overlay': { kind: 'length', min: 0, max: 40 },
  'blur-subtle': { kind: 'length', min: 0, max: 40 },
  'blur-medium': { kind: 'length', min: 0, max: 40 },
  'blur-strong': { kind: 'length', min: 0, max: 40 },
  'type-scale-display': { kind: 'number', min: 0.75, max: 1.5 },
  'type-scale-heading': { kind: 'number', min: 0.8, max: 1.4 },
  'type-scale-small': { kind: 'number', min: 0.8, max: 1.2 },
  'type-scale-caption': { kind: 'number', min: 0.8, max: 1.25 },
  'type-ratio-h1': { kind: 'number', min: 1.05, max: 2.2 },
  'type-ratio-h2': { kind: 'number', min: 1, max: 1.8 },
  'type-ratio-h3': { kind: 'number', min: 0.95, max: 1.5 },
  'type-ratio-prose-muted': { kind: 'number', min: 0.75, max: 1 },
  'line-height-ui': { kind: 'number', min: 1.15, max: 1.8 },
  'line-height-prose': { kind: 'number', min: 1.25, max: 2.1 },
  'line-height-prose-user': { kind: 'number', min: 1.2, max: 2 },
  'line-height-code': { kind: 'number', min: 1.2, max: 2.2 },
  'line-height-heading': { kind: 'number', min: 1.05, max: 1.7 },
  'line-height-title': { kind: 'number', min: 1.05, max: 1.6 },
  'line-height-tight': { kind: 'number', min: 1, max: 1.6 },
  'letter-spacing-ui': { kind: 'number', min: -0.04, max: 0.08 },
  'letter-spacing-prose': { kind: 'number', min: -0.04, max: 0.08 },
  'letter-spacing-heading': { kind: 'number', min: -0.05, max: 0.08 },
  'letter-spacing-title': { kind: 'number', min: -0.06, max: 0.08 },
  'letter-spacing-code': { kind: 'number', min: -0.04, max: 0.1 },
  'weight-normal': { kind: 'number', min: 300, max: 500 },
  'weight-medium': { kind: 'number', min: 400, max: 650 },
  'weight-semibold': { kind: 'number', min: 500, max: 750 },
  'weight-bold': { kind: 'number', min: 600, max: 900 },
  'spacing-scale': { kind: 'number', min: 0.75, max: 1.5 },
  'row-height': { kind: 'length', min: 24, max: 48 },
  'sidebar-row-height': { kind: 'length', min: 24, max: 44 },
  'control-height': { kind: 'length', min: 22, max: 40 },
  'control-height-sm': { kind: 'length', min: 20, max: 36 },
  'control-height-lg': { kind: 'length', min: 28, max: 48 },
  'button-height': { kind: 'length', min: 24, max: 44 },
  'card-header': { kind: 'length', min: 28, max: 56 },
  'top-bar': { kind: 'length', min: 40, max: 68 },
  'sheet-gap': { kind: 'length', min: 0, max: 20 },
  'composer-min': { kind: 'length', min: 40, max: 120 },
  'motion-scale': { kind: 'number', min: 0, max: 3 },
  'motion-easing': {
    kind: 'enum',
    values: [
      'cubic-bezier(0.2, 0.8, 0.2, 1)',
      'cubic-bezier(0.22, 1, 0.36, 1)',
      'cubic-bezier(0.16, 1, 0.3, 1)',
      'cubic-bezier(0.165, 0.84, 0.44, 1)',
      'cubic-bezier(0.4, 0, 0.2, 1)',
      'ease',
      'ease-out',
      'ease-in-out',
      'linear',
    ],
  },
  'motion-none': { kind: 'enum', values: ['off', 'on'] },
  'message-user-radius': { kind: 'length', min: 0, max: 32 },
  'message-user-padding-x': { kind: 'length', min: 0, max: 32 },
  'message-user-padding-y': { kind: 'length', min: 0, max: 24 },
  'message-user-border-width': { kind: 'length', min: 0, max: 4 },
  'message-agent-radius': { kind: 'length', min: 0, max: 32 },
  'message-agent-padding-x': { kind: 'length', min: 0, max: 32 },
  'message-agent-padding-y': { kind: 'length', min: 0, max: 24 },
  'message-agent-border-width': { kind: 'length', min: 0, max: 4 },
  'link-weight': { kind: 'number', min: 300, max: 700 },
  'link-underline': { kind: 'enum', values: ['always', 'hover', 'none'] },
  'link-underline-width': { kind: 'length', min: 0, max: 4 },
  'link-underline-offset': { kind: 'length', min: 0, max: 8 },
  'link-icon-radius': { kind: 'length', min: 0, max: 12 },
  'code-block-radius': { kind: 'length', min: 0, max: 24 },
  'code-block-border-width': { kind: 'length', min: 0, max: 4 },
  'code-block-header-height': { kind: 'length', min: 24, max: 48 },
  'composer-radius': { kind: 'length', min: 0, max: 32 },
  'composer-border-width': { kind: 'length', min: 0, max: 4 },
  'sidebar-item-radius': { kind: 'length', min: 0, max: 20 },
  'tab-height': { kind: 'length', min: 22, max: 44 },
  'tab-radius': { kind: 'length', min: 0, max: 20 },
  'button-radius': { kind: 'length', min: 0, max: 24 },
  'button-radius-sm': { kind: 'length', min: 0, max: 20 },
  'button-font-weight': { kind: 'number', min: 300, max: 700 },
  'switch-width': { kind: 'length', min: 24, max: 48 },
  'switch-height': { kind: 'length', min: 14, max: 28 },
  'switch-radius': { kind: 'length', min: 0, max: 9999 },
  'switch-thumb-radius': { kind: 'length', min: 0, max: 9999 },
  'scrollbar-size': { kind: 'length', min: 4, max: 18 },
  'scrollbar-inset': { kind: 'length', min: 0, max: 6 },
  'scrollbar-radius': { kind: 'length', min: 0, max: 9999 },
  'scrollbar-width': { kind: 'enum', values: ['thin', 'auto', 'none'] },
  'subagent-radius': { kind: 'length', min: 0, max: 24 },
  'status-dot-size': { kind: 'length', min: 4, max: 14 },
  'status-dot-radius': { kind: 'length', min: 0, max: 9999 },
  'status-dot-halo': { kind: 'length', min: 0, max: 8 },
  'terminal-cursor-style': { kind: 'enum', values: ['bar', 'block', 'underline'] },
}

// The tokens a theme's tile in Kettu draws, so the app can show it before downloading it.
const PREVIEW_TOKENS = [
  'bg-app',
  'bg-sidebar',
  'bg-surface',
  'bg-subtle',
  'bg-selected',
  'border-default',
  'border-subtle',
  'border-strong',
  'primary-from',
  'primary-to',
]

const FIELDS_V1 = [
  'kettuTheme',
  'name',
  'author',
  'version',
  'license',
  'source',
  'fonts',
  'light',
  'dark',
]
const FIELDS_V2 = [...FIELDS_V1, 'description', 'tokens', 'options']

// The faces a theme may choose for each kind of text, all of them shipped with Kettu.
const FONTS_V1 = {
  ui: ['system', 'inter', 'source-serif-4', 'jetbrains-mono'],
  prose: ['system', 'inter', 'source-serif-4', 'jetbrains-mono'],
  code: ['system', 'jetbrains-mono'],
}
const FONTS_V2 = {
  ...FONTS_V1,
  heading: ['system', 'inter', 'source-serif-4', 'jetbrains-mono'],
}

const OPTION_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$/
const LOCALE_KEY = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const CODE_THEME = /^[a-z0-9-]{1,64}$/
const CONTROL = /[\u0000-\u001f\u007f]/
const OPTION_PATCH_KEYS = new Set(['fonts', 'tokens', 'light', 'dark'])
const OPTION_VARIANT_PATCH_KEYS = new Set(['colors', 'tokens', 'code'])
const OPTION_CHOICE_KEYS = new Set(['value', 'label', 'swatch', 'patch'])
const OPTION_COMMON_KEYS = new Set([
  'id',
  'type',
  'label',
  'description',
  'default',
  'choices',
  'whenTrue',
  'whenFalse',
  'min',
  'max',
  'step',
  'unit',
  'target',
])

const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/** A string of 1 to `max` characters, without control characters or spaces around it. */
const isText = (value, max) =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= max &&
  value === value.trim() &&
  !CONTROL.test(value)

/** Kettu's id for a name: lowercase ASCII letters and digits, each other run a dash. */
function themeId(name) {
  const slug = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '')
  return slug || `theme-${createHash('sha256').update(name).digest('hex').slice(0, 8)}`
}

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/

/** One component: a number with an optional unit, or `none`. */
function component(part) {
  if (part === 'none') return { value: 0, unit: '' }
  const number = NUMBER.exec(part)?.[0]
  if (number === undefined) return null
  const unit = part.slice(number.length)
  if (!['', '%', 'deg', 'rad', 'grad', 'turn'].includes(unit)) return null
  return Number.isFinite(Number(number)) ? { unit } : null
}

const isAmount = (part) => !!part && (part.unit === '' || part.unit === '%')
const isHue = (part) => !!part && part.unit !== '%'

/** Whether Kettu reads `value` as a color: hex, rgb(), hsl(), oklch(), oklab() or transparent. */
function isColor(value) {
  const source = value.trim().toLowerCase()
  if (source === 'transparent') return true
  if (/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(source)) return true
  const call = /^(rgba?|hsla?|oklch|oklab)\(([\d\sa-z.%+,/-]*)\)$/.exec(source)
  if (!call) return false
  const [, name, args = ''] = call
  let parts
  let alpha
  if (args.includes(',')) {
    if (args.includes('/')) return false
    parts = args.split(',').map((part) => part.trim())
    if (parts.length === 4) alpha = parts.pop()
  } else {
    const [main = '', slashed, extra] = args.split('/')
    if (extra !== undefined) return false
    parts = main.trim().split(/\s+/)
    alpha = slashed?.trim()
  }
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) return false
  if (alpha !== undefined && !isAmount(component(alpha))) return false
  const [x, y, z] = parts.map(component)
  if (name.startsWith('hsl')) return isHue(x) && isAmount(y) && isAmount(z)
  if (name === 'oklch') return isAmount(x) && isAmount(y) && isHue(z)
  return isAmount(x) && isAmount(y) && isAmount(z)
}

function checkFonts(rawFonts, isV2, prefix = 'fonts') {
  if (!isRecord(rawFonts)) throw new Error(`${prefix} is not an object`)
  const allowed = isV2 ? FONTS_V2 : FONTS_V1
  for (const [role, face] of Object.entries(rawFonts)) {
    if (!Object.hasOwn(allowed, role)) throw new Error(`${prefix}.${role} is not text Kettu sets`)
    if (!allowed[role].includes(face)) {
      throw new Error(`${prefix}.${role} is not one of ${allowed[role].join(', ')}`)
    }
  }
}

function checkColors(rawColors, prefix) {
  if (!isRecord(rawColors)) throw new Error(`${prefix} is not an object`)
  for (const [token, value] of Object.entries(rawColors)) {
    const path = `${prefix}.${token}`
    if (!TOKENS.has(token)) throw new Error(`${path} is not a token Kettu knows`)
    if (!isText(value, 100) || !isColor(value)) throw new Error(`${path} is not a color`)
  }
}

function checkValueTokens(rawTokens, prefix) {
  if (!isRecord(rawTokens)) throw new Error(`${prefix} is not an object`)
  for (const [token, value] of Object.entries(rawTokens)) {
    const path = `${prefix}.${token}`
    const spec = VALUE_TOKENS[token]
    if (!spec) throw new Error(`${path} is not a value token Kettu knows`)
    if (spec.kind === 'length') {
      const px =
        typeof value === 'number'
          ? value
          : typeof value === 'string' && /^-?\d+(?:\.\d+)?px$/.test(value.trim())
            ? Number(value.trim().slice(0, -2))
            : NaN
      if (!Number.isFinite(px) || px < spec.min || px > spec.max) {
        throw new Error(`${path} must be a number in [${spec.min}, ${spec.max}]`)
      }
    } else if (spec.kind === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < spec.min || value > spec.max) {
        throw new Error(`${path} must be a number in [${spec.min}, ${spec.max}]`)
      }
    } else if (spec.kind === 'enum') {
      if (typeof value !== 'string' || !spec.values.includes(value)) {
        throw new Error(`${path} must be one of ${spec.values.join(', ')}`)
      }
    }
  }
}

function checkLocalizedText(rawText, maxLen, path) {
  if (typeof rawText === 'string') {
    if (!isText(rawText, maxLen)) throw new Error(`${path} must be 1 to ${maxLen} characters`)
    return
  }
  if (!isRecord(rawText)) throw new Error(`${path} must be a string or locale map`)
  const entries = Object.entries(rawText)
  if (entries.length === 0) throw new Error(`${path} must have at least one locale entry`)
  for (const [locale, text] of entries) {
    if (!LOCALE_KEY.test(locale)) throw new Error(`${path}.${locale} is not a valid locale key`)
    if (!isText(text, maxLen)) throw new Error(`${path}.${locale} must be 1 to ${maxLen} characters`)
  }
}

function checkSwatch(rawSwatch, path) {
  if (typeof rawSwatch === 'string') {
    if (!isText(rawSwatch, 100) || !isColor(rawSwatch)) throw new Error(`${path} is not a color`)
    return
  }
  if (!isRecord(rawSwatch)) throw new Error(`${path} must be a color or { light, dark }`)
  const keys = Object.keys(rawSwatch)
  if (keys.length !== 2 || !Object.hasOwn(rawSwatch, 'light') || !Object.hasOwn(rawSwatch, 'dark')) {
    throw new Error(`${path} must specify both light and dark colors`)
  }
  if (!isText(rawSwatch.light, 100) || !isColor(rawSwatch.light)) {
    throw new Error(`${path}.light is not a color`)
  }
  if (!isText(rawSwatch.dark, 100) || !isColor(rawSwatch.dark)) {
    throw new Error(`${path}.dark is not a color`)
  }
}

function checkOptionPatch(rawPatch, path) {
  if (!isRecord(rawPatch)) throw new Error(`${path} must be an object`)
  for (const key of Object.keys(rawPatch)) {
    if (!OPTION_PATCH_KEYS.has(key)) throw new Error(`${path} has an unsupported field: ${key}`)
  }
  if (rawPatch.fonts !== undefined) checkFonts(rawPatch.fonts, true, `${path}.fonts`)
  if (rawPatch.tokens !== undefined) checkValueTokens(rawPatch.tokens, `${path}.tokens`)
  for (const mode of MODES) {
    if (rawPatch[mode] === undefined) continue
    const variant = rawPatch[mode]
    const vPath = `${path}.${mode}`
    if (!isRecord(variant)) throw new Error(`${vPath} must be an object`)
    for (const key of Object.keys(variant)) {
      if (!OPTION_VARIANT_PATCH_KEYS.has(key)) {
        throw new Error(`${vPath} has an unsupported field: ${key}`)
      }
    }
    if (variant.colors !== undefined) checkColors(variant.colors, `${vPath}.colors`)
    if (variant.tokens !== undefined) checkValueTokens(variant.tokens, `${vPath}.tokens`)
    if (variant.code !== undefined && variant.code !== null) {
      if (typeof variant.code !== 'string' || !CODE_THEME.test(variant.code)) {
        throw new Error(`${vPath}.code is not a Shiki theme id`)
      }
    }
  }
}

function checkOptions(rawOptions) {
  if (!Array.isArray(rawOptions) || rawOptions.length === 0 || rawOptions.length > MAX_OPTIONS) {
    throw new Error(`options must be an array of 1 to ${MAX_OPTIONS} entries`)
  }
  const seenIds = new Set()
  for (let i = 0; i < rawOptions.length; i++) {
    const opt = rawOptions[i]
    const path = `options[${i}]`
    if (!isRecord(opt)) throw new Error(`${path} must be an object`)
    for (const key of Object.keys(opt)) {
      if (!OPTION_COMMON_KEYS.has(key)) throw new Error(`${path} has an unsupported field: ${key}`)
    }
    if (typeof opt.id !== 'string' || !OPTION_ID.test(opt.id) || seenIds.has(opt.id)) {
      throw new Error(`${path}.id is invalid or duplicated`)
    }
    seenIds.add(opt.id)
    checkLocalizedText(opt.label, MAX_OPTION_LABEL, `${path}.label`)
    if (opt.description !== undefined) {
      checkLocalizedText(opt.description, MAX_OPTION_DESCRIPTION, `${path}.description`)
    }
    if (opt.type === 'choice') {
      if (
        !Array.isArray(opt.choices) ||
        opt.choices.length === 0 ||
        opt.choices.length > MAX_OPTION_CHOICES
      ) {
        throw new Error(`${path}.choices must be an array of 1 to ${MAX_OPTION_CHOICES} items`)
      }
      const seenValues = new Set()
      for (let j = 0; j < opt.choices.length; j++) {
        const choice = opt.choices[j]
        const cPath = `${path}.choices[${j}]`
        if (!isRecord(choice)) throw new Error(`${cPath} must be an object`)
        for (const key of Object.keys(choice)) {
          if (!OPTION_CHOICE_KEYS.has(key)) {
            throw new Error(`${cPath} has an unsupported field: ${key}`)
          }
        }
        if (
          typeof choice.value !== 'string' ||
          !OPTION_ID.test(choice.value) ||
          seenValues.has(choice.value)
        ) {
          throw new Error(`${cPath}.value is invalid or duplicated`)
        }
        seenValues.add(choice.value)
        checkLocalizedText(choice.label, MAX_OPTION_LABEL, `${cPath}.label`)
        if (choice.swatch !== undefined) checkSwatch(choice.swatch, `${cPath}.swatch`)
        if (choice.patch !== undefined) checkOptionPatch(choice.patch, `${cPath}.patch`)
      }
      if (typeof opt.default !== 'string' || !seenValues.has(opt.default)) {
        throw new Error(`${path}.default must match one of its choice values`)
      }
    } else if (opt.type === 'toggle') {
      if (typeof opt.default !== 'boolean') throw new Error(`${path}.default must be a boolean`)
      if (opt.whenTrue !== undefined) checkOptionPatch(opt.whenTrue, `${path}.whenTrue`)
      if (opt.whenFalse !== undefined) checkOptionPatch(opt.whenFalse, `${path}.whenFalse`)
    } else if (opt.type === 'range') {
      if (typeof opt.target !== 'string' || !opt.target.startsWith('tokens.')) {
        throw new Error(`${path}.target must reference a numeric tokens.<name>`)
      }
      const token = opt.target.slice('tokens.'.length)
      const spec = VALUE_TOKENS[token]
      if (!spec || (spec.kind !== 'length' && spec.kind !== 'number')) {
        throw new Error(`${path}.target is not a numeric value token`)
      }
      if (typeof opt.min !== 'number' || !Number.isFinite(opt.min) || opt.min < spec.min) {
        throw new Error(`${path}.min is out of bounds`)
      }
      if (
        typeof opt.max !== 'number' ||
        !Number.isFinite(opt.max) ||
        opt.max > spec.max ||
        opt.max <= opt.min
      ) {
        throw new Error(`${path}.max is out of bounds`)
      }
      if (
        typeof opt.default !== 'number' ||
        !Number.isFinite(opt.default) ||
        opt.default < opt.min ||
        opt.default > opt.max
      ) {
        throw new Error(`${path}.default must be within [min, max]`)
      }
      if (
        opt.step !== undefined &&
        (typeof opt.step !== 'number' || !Number.isFinite(opt.step) || opt.step <= 0)
      ) {
        throw new Error(`${path}.step must be a positive number`)
      }
      if (opt.unit !== undefined && !isText(opt.unit, MAX_OPTION_UNIT)) {
        throw new Error(`${path}.unit must be 1 to ${MAX_OPTION_UNIT} characters`)
      }
    } else {
      throw new Error(`${path}.type must be choice, toggle, or range`)
    }
  }
}

/** Checks one theme file's parsed JSON; answers with its index entry or throws its first problem. */
function checkTheme(fileName, raw) {
  if (!isRecord(raw)) throw new Error('is not a JSON object')
  const format = raw.kettuTheme
  if (typeof format !== 'number' || !Number.isInteger(format) || format < 1 || format > MAX_THEME_FORMAT) {
    throw new Error(`needs "kettuTheme": 1 or ${MAX_THEME_FORMAT}`)
  }
  const isV2 = format >= 2
  const allowedFields = isV2 ? FIELDS_V2 : FIELDS_V1
  const unknown = Object.keys(raw).find((key) => !allowedFields.includes(key))
  if (unknown !== undefined) throw new Error(`has a field Kettu does not read: ${unknown}`)

  if (!isText(raw.name, 64)) throw new Error('needs a name of 1 to 64 characters')
  const id = themeId(raw.name)
  if (id === 'kettu') throw new Error("takes the built-in theme's name")
  if (fileName !== `${id}.json`) throw new Error(`should be named ${id}.json, after its name`)
  if (!isText(raw.author, 100)) throw new Error('needs an author')
  if (!isText(raw.version, 32) || !VERSION.test(raw.version)) {
    throw new Error('needs a version, such as 1.0.0')
  }
  if (!isText(raw.license, 64)) throw new Error('needs a license, such as MIT')
  const source = typeof raw.source === 'string' ? URL.parse(raw.source) : null
  if (raw.source !== undefined && source?.protocol !== 'https:') {
    throw new Error('has a source that is not an https URL')
  }
  if (raw.description !== undefined && !isText(raw.description, MAX_DESCRIPTION)) {
    throw new Error(`description must be 1 to ${MAX_DESCRIPTION} characters`)
  }
  if (raw.fonts !== undefined) checkFonts(raw.fonts, isV2)
  if (raw.tokens !== undefined) checkValueTokens(raw.tokens, 'tokens')
  if (raw.options !== undefined) checkOptions(raw.options)

  const allowedVariantKeys = isV2 ? new Set(['colors', 'tokens', 'code']) : new Set(['colors', 'code'])
  const preview = {}
  for (const mode of MODES) {
    const variant = raw[mode]
    if (!isRecord(variant)) throw new Error(`needs a ${mode} variant`)
    const extra = Object.keys(variant).find((key) => !allowedVariantKeys.has(key))
    if (extra !== undefined) throw new Error(`has a field Kettu does not read: ${mode}.${extra}`)
    const code = variant.code
    if (code !== undefined && (typeof code !== 'string' || !CODE_THEME.test(code))) {
      throw new Error(`${mode}.code is not a Shiki theme id`)
    }
    const colors = variant.colors ?? {}
    checkColors(colors, `${mode}.colors`)
    if (variant.tokens !== undefined) checkValueTokens(variant.tokens, `${mode}.tokens`)
    const shown = PREVIEW_TOKENS.filter((token) => Object.hasOwn(colors, token))
    preview[mode] = Object.fromEntries(shown.map((token) => [token, colors[token]]))
  }

  return {
    id,
    name: raw.name,
    author: raw.author,
    version: raw.version,
    license: raw.license,
    file: `${THEMES_DIR}/${fileName}`,
    preview,
  }
}

const args = process.argv.slice(2)
if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
  console.error('Usage: node scripts/build-index.mjs [--check]')
  process.exit(2)
}
const check = args[0] === '--check'

const problems = []
const themes = []
for (const fileName of readdirSync(join(ROOT, THEMES_DIR)).sort()) {
  const path = join(ROOT, THEMES_DIR, fileName)
  try {
    if (!fileName.endsWith('.json')) throw new Error('is not a .json file')
    let bytes = readFileSync(path)
    if (bytes.length > MAX_BYTES) throw new Error(`is larger than ${MAX_BYTES / 1024} KB`)
    let raw
    try {
      raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    } catch {
      throw new Error('is not UTF-8 JSON')
    }
    const entry = checkTheme(fileName, raw)
    // Two spaces, LF and a final newline, so the bytes Kettu downloads match their hash here.
    const formatted = Buffer.from(`${JSON.stringify(raw, null, 2)}\n`)
    if (!formatted.equals(bytes)) {
      if (check) throw new Error('is not formatted; run node scripts/build-index.mjs')
      writeFileSync(path, formatted)
      bytes = formatted
    }
    const { preview, ...fields } = entry
    themes.push({ ...fields, sha256: createHash('sha256').update(bytes).digest('hex'), preview })
  } catch (error) {
    problems.push(`${THEMES_DIR}/${fileName} ${error.message}`)
  }
}

const index = `${JSON.stringify({ kettuCatalog: CATALOG_FORMAT, themes }, null, 2)}\n`
if (problems.length === 0 && check) {
  let current = null
  try {
    current = readFileSync(join(ROOT, INDEX_FILE), 'utf8')
  } catch {
    // A missing index is out of date too.
  }
  if (current !== index) problems.push(`${INDEX_FILE} is out of date; run node scripts/build-index.mjs`)
}
if (problems.length > 0) {
  for (const problem of problems) console.error(problem)
  process.exit(1)
}
if (!check) writeFileSync(join(ROOT, INDEX_FILE), index)
console.log(`${check ? 'Checked' : 'Wrote'} ${INDEX_FILE}: ${themes.length} themes`)
