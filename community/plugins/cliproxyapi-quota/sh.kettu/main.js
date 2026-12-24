// @ts-check
/// <reference path="../node_modules/@kettuai/plugin-api/index.d.ts" />

/**
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ExternalQuotaCardInput} ExternalQuotaCardInput
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ExternalQuotaResponse} ExternalQuotaResponse
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ExternalQuotaWindow} ExternalQuotaWindow
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ListGroup} ListGroup
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ListViewData} ListViewData
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').PageBlock} PageBlock
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').PageFormField} PageFormField
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').PageViewData} PageViewData
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').PluginProviderSummary} PluginProviderSummary
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').SessionInfo} SessionInfo
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').SlotItem} SlotItem
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').UiTone} UiTone
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ViewAction} ViewAction
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ViewBadge} ViewBadge
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ViewRow} ViewRow
 */

'use strict'

const AUTH_FILES_ENDPOINT = '/v0/management/auth-files'
const API_CALL_ENDPOINT = '/v0/management/api-call'

const CODEX_USAGE_URL = 'https://chatgpt.com/backend-api/wham/usage'
const CLAUDE_USAGE_URL = 'https://api.anthropic.com/api/oauth/usage'
const CLAUDE_OAUTH_BETA = 'oauth-2025-04-20'
const GEMINI_USAGE_URL = 'https://cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota'
const DEFAULT_CODEX_USER_AGENT =
  'codex-tui/0.149.1 (Mac OS 26.5.2; arm64) iTerm.app/3.6.11 (codex-tui; 0.149.1)'

/** @type {readonly ChannelProvider[]} */
const CHANNELS = ['codex', 'claude', 'gemini']

const FIVE_HOURS_SECONDS = 18000
const ONE_WEEK_SECONDS = 604800
const ACCOUNT_LIST_TTL_MS = 600000
const ACCOUNT_ERROR_RETRY_MS = 60000
const AUTH_ERROR_COOLDOWN_MS = 300000
const RATE_LIMIT_BACKOFF_SECONDS = 300
const FETCH_TIMEOUT_MS = 7000
const PARALLEL_LIMIT = 3
const MAX_GEMINI_CARD_BUCKETS = 6

const PREFS_STORAGE_KEY = 'account-prefs-v2'
const LEGACY_PREFS_STORAGE_KEY = 'account-prefs-v1'
const CACHE_STORAGE_KEY = 'quota-cache-v2'
const QUOTA_ACCOUNT_HASH_PREFIX = 'kettu:quota-account:v1\0'

/**
 * Strictly supported CPA channels. Antigravity / agy accounts are intentionally never read.
 * @typedef {'codex' | 'claude' | 'gemini'} ChannelProvider
 *
 * @typedef {{
 *   cpaUrl: string
 *   cpaKey: string | null
 *   refreshSeconds: number
 *   aggregationMode: 'average' | 'sum' | 'single'
 *   excludeFree: boolean
 *   ignoreExpired: boolean
 *   usageCardMode: 'summary' | 'all'
 *   statusBarMode: 'auto' | 'always' | 'off'
 *   percentMode: 'remaining' | 'used'
 *   statusBarStyle: 'compact' | 'full'
 *   codexUserAgent: string
 * }} PluginConfig
 *
 * @typedef {{
 *   id: string
 *   provider: ChannelProvider
 *   name: string
 *   authIndex: string
 *   label: string
 *   email: string | null
 *   accountId: string
 *   projectId: string
 *   disabled: boolean
 * }} CpaAccount
 *
 * @typedef {{
 *   id: string
 *   label: string
 *   scope: string
 *   usedPercent: number | null
 *   resetAt: number | null
 *   durationSeconds: number | null
 * }} QuotaWindowEntry
 *
 * @typedef {{
 *   windows: QuotaWindowEntry[]
 *   planType: string | null
 *   updatedAt: number
 *   attemptedAt: number
 *   rateLimited: boolean
 *   error: string | null
 * }} AccountQuotaState
 *
 * @typedef {{
 *   overrides: Record<string, 'include' | 'exclude'>
 *   focusIds: Partial<Record<ChannelProvider, string>>
 * }} AccountPrefs
 *
 * @typedef {{
 *   id: string
 *   label: string
 *   scope: string
 *   usedPercent: number | null
 *   remainingPercent: number | null
 *   sumUsedPercent: number | null
 *   sumRemainingPercent: number | null
 *   resetAt: number | null
 *   count: number
 *   total: number
 *   knownResets: number
 * }} AggregatedWindow
 *
 * @typedef {{
 *   provider: ChannelProvider
 *   mode: 'average' | 'sum' | 'single'
 *   allAccounts: CpaAccount[]
 *   includedAccounts: CpaAccount[]
 *   dedupedAccounts: CpaAccount[]
 *   focusAccount: CpaAccount | null
 *   fiveHour: AggregatedWindow
 *   week: AggregatedWindow
 *   extraWindows: AggregatedWindow[]
 *   modelWindows: AggregatedWindow[]
 *   updatedAt: number
 * }} ChannelAggregate
 */

/** @type {{
 *   endpointKey: string
 *   accounts: CpaAccount[]
 *   accountsAt: number
 *   accountAttemptAt: number
 *   authBlockedUntil: number
 *   quotas: Record<string, AccountQuotaState>
 *   lastError: string | null
 *   hydrated: boolean
 *   matchedProvider: PluginProviderSummary | null
 * }} */
const runtimeState = {
  endpointKey: '',
  accounts: [],
  accountsAt: 0,
  accountAttemptAt: 0,
  authBlockedUntil: 0,
  quotas: {},
  lastError: null,
  hydrated: false,
  matchedProvider: null,
}

/** @type {AccountPrefs | null} */
let cachedPrefs = null

/** @type {Promise<void> | null} */
let inFlightRefresh = null

// ---------------------------------------------------------------------------
// Pure helpers (QuickJS Wasm sandbox has no Node/DOM/URL globals)
// ---------------------------------------------------------------------------

/**
 * @param {string} raw
 * @returns {{ protocol: 'http:' | 'https:'; host: string; origin: string; baseUrl: string } | null}
 */
function parseHttpUrl(raw) {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  const match = /^(https?):\/\/([^/?#]+)([^?#]*)(?:\?[^#]*)?(?:#.*)?$/i.exec(trimmed)
  if (!match) return null
  const protocol = match[1].toLowerCase() === 'https' ? 'https:' : 'http:'
  const authority = match[2]
  if (!authority || authority.indexOf('@') !== -1 || /\s/.test(authority)) return null
  let host = authority.toLowerCase()
  if (protocol === 'http:' && host.endsWith(':80')) host = host.slice(0, -3)
  if (protocol === 'https:' && host.endsWith(':443')) host = host.slice(0, -4)
  if (!host) return null
  const cleanPath = (match[3] || '').replace(/\/+$/, '')
  return {
    protocol,
    host,
    origin: `${protocol}//${host}`,
    baseUrl: `${protocol}//${host}${cleanPath}`,
  }
}

/**
 * @param {string} text
 * @param {string | null} secret
 * @returns {string}
 */
function redact(text, secret) {
  let out = String(text || '')
  if (secret && secret.length >= 4) {
    out = out.split(secret).join('[redacted]')
  }
  return out.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 240)
}

/**
 * @param {unknown} value
 * @returns {Record<string, unknown> | null}
 */
function asRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (value)
    : null
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function asString(value) {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function asNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim())
    if (Number.isFinite(n)) return n
  }
  return null
}

/**
 * @param {number} n
 * @returns {number}
 */
function clampPercent(n) {
  const clamped = Math.max(0, Math.min(100, n))
  return Math.round(clamped * 100) / 100
}

/**
 * @param {unknown} value
 * @returns {number | null}
 */
function parseEpochMs(value) {
  const num = asNumber(value)
  if (num !== null && num > 0) {
    return num < 1e12 ? Math.round(num * 1000) : Math.round(num)
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Date.parse(value.trim())
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return null
}

/**
 * @param {string} text
 * @returns {string}
 */
function shortHash(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * @param {string | undefined | null} locale
 * @returns {boolean}
 */
function isZh(locale) {
  return typeof locale === 'string' && locale.toLowerCase().startsWith('zh')
}

/**
 * Strict allowlist mapping CPA `provider` / `type` values to supported channels.
 * Antigravity / agy accounts are always excluded (returns null).
 * @param {string} raw
 * @returns {ChannelProvider | null}
 */
function normalizeChannelProvider(raw) {
  const p = raw.trim().toLowerCase()
  if (p === 'codex') return 'codex'
  if (p === 'claude' || p === 'anthropic') return 'claude'
  if (p === 'gemini' || p === 'gemini-cli' || p === 'gemini_cli') return 'gemini'
  return null
}

/**
 * @param {ChannelProvider} provider
 * @returns {string}
 */
function channelDisplayName(provider) {
  if (provider === 'claude') return 'Claude'
  if (provider === 'gemini') return 'Gemini'
  return 'Codex'
}

/**
 * @param {string} modelId
 * @returns {string}
 */
function sanitizeWindowSlug(modelId) {
  const slug = modelId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return (slug || 'model').slice(0, 48)
}

/**
 * Shortens Gemini model IDs for tight status bar / subtitle slots.
 * @param {string} modelId
 * @returns {string}
 */
function shortGeminiModelLabel(modelId) {
  const stripped = modelId
    .trim()
    .replace(/^models\//i, '')
    .replace(/^gemini[-_\s]*/i, '')
  if (!stripped) return 'Gemini'
  return stripped
    .replace(/-preview$/i, '')
    .replace(/-exp$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b(pro|flash|lite|ultra)\b/gi, (m) => m.slice(0, 1).toUpperCase() + m.slice(1).toLowerCase())
    .trim()
    .slice(0, 16)
}

/**
 * @param {string} rawKey
 * @returns {string}
 */
function formatClaudeExtraScope(rawKey) {
  const stripped = rawKey.replace(/^(?:seven_day|five_hour)_/i, '')
  return stripped
    .split('_')
    .filter(Boolean)
    .map((w) => w.slice(0, 1).toUpperCase() + w.slice(1))
    .join(' ')
}

/**
 * @param {number | null} resetAt
 * @param {number} now
 * @returns {string | null}
 */
function formatShortCountdown(resetAt, now) {
  if (resetAt === null || !Number.isFinite(resetAt)) return null
  const diffMs = resetAt - now
  if (diffMs <= 0) return null
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000))
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days >= 1) return hours > 0 ? `${days}d${hours}h` : `${days}d`
  if (hours >= 1) return minutes > 0 ? `${hours}h${minutes}m` : `${hours}h`
  return `${totalMinutes}m`
}

/**
 * @param {number | null} resetAt
 * @param {number} now
 * @param {boolean} zh
 * @returns {string}
 */
function formatLongCountdown(resetAt, now, zh) {
  if (resetAt === null || !Number.isFinite(resetAt)) return zh ? '重置未知' : 'reset unknown'
  if (resetAt <= now) return zh ? '已到期，等待刷新' : 'due for refresh'
  const short = formatShortCountdown(resetAt, now)
  if (!short) return zh ? '即将重置' : 'resetting soon'
  return zh ? `${short} 后重置` : `resets in ${short}`
}

/**
 * @param {number | null} value
 * @returns {string}
 */
function formatPercent(value) {
  if (value === null || !Number.isFinite(value)) return '—'
  return `${Math.round(value)}%`
}

/**
 * @param {string | null} planType
 * @returns {string | null}
 */
function normalizePlanType(planType) {
  if (!planType) return null
  const p = planType.trim().toLowerCase()
  return p || null
}

/**
 * @param {string | null} planType
 * @returns {string | null}
 */
function formatPlanBadge(planType) {
  const p = normalizePlanType(planType)
  if (!p) return null
  if (p === 'pro') return 'Pro'
  if (p === 'plus') return 'Plus'
  if (p === 'max') return 'Max'
  if (p === 'team') return 'Team'
  if (p === 'enterprise') return 'Enterprise'
  if (p === 'free') return 'Free'
  return p.slice(0, 1).toUpperCase() + p.slice(1)
}

/**
 * @param {number | null} usedPercent
 * @returns {UiTone}
 */
function toneFromUsed(usedPercent) {
  if (usedPercent === null || !Number.isFinite(usedPercent)) return 'neutral'
  if (usedPercent >= 90) return 'danger'
  if (usedPercent >= 75) return 'warning'
  return 'success'
}

/**
 * @param {string} modelId
 * @returns {number}
 */
function geminiModelSortRank(modelId) {
  const lower = modelId.toLowerCase()
  if (lower.includes('pro')) return 0
  if (lower.includes('flash') && !lower.includes('lite')) return 1
  if (lower.includes('flash')) return 2
  return 3
}

// ---------------------------------------------------------------------------
// Config & storage
// ---------------------------------------------------------------------------

/**
 * @returns {Promise<PluginConfig>}
 */
async function loadConfig() {
  const [
    rawUrl,
    rawKey,
    rawRefresh,
    rawMode,
    rawExcludeFree,
    rawIgnoreExpired,
    rawCardMode,
    rawStatusBarMode,
    rawPercentMode,
    rawStyle,
    rawUa,
  ] = await Promise.all([
    kettu.call('settings.get', 'cpaUrl'),
    kettu.call('settings.secret', 'cpaKey'),
    kettu.call('settings.get', 'refreshSeconds'),
    kettu.call('settings.get', 'aggregationMode'),
    kettu.call('settings.get', 'excludeFree'),
    kettu.call('settings.get', 'ignoreExpired'),
    kettu.call('settings.get', 'usageCardMode'),
    kettu.call('settings.get', 'statusBarMode'),
    kettu.call('settings.get', 'percentMode'),
    kettu.call('settings.get', 'statusBarStyle'),
    kettu.call('settings.get', 'codexUserAgent'),
  ])

  const parsedRefresh = Number(rawRefresh)
  const refreshSeconds =
    Number.isFinite(parsedRefresh) && parsedRefresh >= 60 && parsedRefresh <= 3600
      ? Math.round(parsedRefresh)
      : 120

  /** @type {'average' | 'sum' | 'single'} */
  const aggregationMode = rawMode === 'sum' || rawMode === 'single' ? rawMode : 'average'

  /** @type {'summary' | 'all'} */
  const usageCardMode = rawCardMode === 'all' ? 'all' : 'summary'

  /** @type {'auto' | 'always' | 'off'} */
  const statusBarMode =
    rawStatusBarMode === 'always' || rawStatusBarMode === 'codex'
      ? 'always'
      : rawStatusBarMode === 'off'
        ? 'off'
        : 'auto'

  /** @type {'remaining' | 'used'} */
  const percentMode = rawPercentMode === 'used' ? 'used' : 'remaining'

  /** @type {'compact' | 'full'} */
  const statusBarStyle = rawStyle === 'full' ? 'full' : 'compact'

  return {
    cpaUrl: typeof rawUrl === 'string' ? rawUrl.trim() : '',
    cpaKey: typeof rawKey === 'string' && rawKey.trim() !== '' ? rawKey.trim() : null,
    refreshSeconds,
    aggregationMode,
    excludeFree: rawExcludeFree !== false,
    ignoreExpired: rawIgnoreExpired !== false,
    usageCardMode,
    statusBarMode,
    percentMode,
    statusBarStyle,
    codexUserAgent:
      typeof rawUa === 'string' && rawUa.trim() !== '' ? rawUa.trim() : DEFAULT_CODEX_USER_AGENT,
  }
}

/**
 * @returns {Promise<AccountPrefs>}
 */
async function loadPrefs() {
  if (cachedPrefs) return cachedPrefs
  try {
    let raw = await kettu.call('storage.get', PREFS_STORAGE_KEY)
    if (!raw) {
      raw = await kettu.call('storage.get', LEGACY_PREFS_STORAGE_KEY)
    }
    const obj = asRecord(raw)
    /** @type {Record<string, 'include' | 'exclude'>} */
    const overrides = {}
    const rawOverrides = asRecord(obj?.overrides)
    if (rawOverrides) {
      for (const [k, v] of Object.entries(rawOverrides)) {
        if (v === 'include' || v === 'exclude') overrides[k] = v
      }
    }
    /** @type {Partial<Record<ChannelProvider, string>>} */
    const focusIds = {}
    const rawFocusIds = asRecord(obj?.focusIds)
    if (rawFocusIds) {
      for (const ch of CHANNELS) {
        if (typeof rawFocusIds[ch] === 'string' && rawFocusIds[ch]) {
          focusIds[ch] = rawFocusIds[ch]
        }
      }
    }
    if (!focusIds.codex && typeof obj?.focusId === 'string' && obj.focusId) {
      focusIds.codex = obj.focusId
    }
    cachedPrefs = { overrides, focusIds }
  } catch {
    cachedPrefs = { overrides: {}, focusIds: {} }
  }
  return cachedPrefs
}

/**
 * @param {AccountPrefs} prefs
 */
async function savePrefs(prefs) {
  cachedPrefs = prefs
  try {
    await kettu.call('storage.set', PREFS_STORAGE_KEY, prefs)
  } catch {
    // Keep in-memory copy on storage failure.
  }
}

/**
 * @param {string} endpointKey
 */
async function hydrateCache(endpointKey) {
  if (runtimeState.hydrated && runtimeState.endpointKey === endpointKey) return
  runtimeState.hydrated = true
  if (runtimeState.endpointKey && runtimeState.endpointKey !== endpointKey) {
    runtimeState.accounts = []
    runtimeState.accountsAt = 0
    runtimeState.quotas = {}
    runtimeState.lastError = null
  }
  runtimeState.endpointKey = endpointKey
  try {
    const raw = await kettu.call('storage.get', CACHE_STORAGE_KEY)
    const obj = asRecord(raw)
    if (!obj || obj.endpointKey !== endpointKey) return
    if (Array.isArray(obj.accounts)) {
      runtimeState.accounts = /** @type {CpaAccount[]} */ (obj.accounts).filter(
        (a) => a && normalizeChannelProvider(String(a.provider || '')) !== null,
      )
    }
    if (typeof obj.accountsAt === 'number' && Number.isFinite(obj.accountsAt)) {
      runtimeState.accountsAt = obj.accountsAt
    }
    const rawQuotas = asRecord(obj.quotas)
    if (rawQuotas) {
      runtimeState.quotas = /** @type {Record<string, AccountQuotaState>} */ (rawQuotas)
    }
  } catch {
    // Start with empty cache.
  }
}

async function persistCache() {
  try {
    await kettu.call('storage.set', CACHE_STORAGE_KEY, {
      endpointKey: runtimeState.endpointKey,
      accounts: runtimeState.accounts,
      accountsAt: runtimeState.accountsAt,
      quotas: runtimeState.quotas,
    })
  } catch {
    // Non-fatal.
  }
}

// ---------------------------------------------------------------------------
// CPA API client & parsers (strictly Codex, Claude & Gemini CLI only)
// ---------------------------------------------------------------------------

/**
 * @param {string} origin
 * @returns {Promise<PluginProviderSummary | null>}
 */
async function findMatchingProvider(origin) {
  if (!origin) {
    runtimeState.matchedProvider = null
    return null
  }
  try {
    const providers = await kettu.call('providers.list')
    if (!Array.isArray(providers)) return null
    /** @type {PluginProviderSummary[]} */
    const matches = []
    for (const provider of providers) {
      if (!provider || typeof provider !== 'object' || !provider.endpoints) continue
      const urls = Object.values(provider.endpoints)
      const hit = urls.some((rawUrl) => {
        if (typeof rawUrl !== 'string') return false
        const parsed = parseHttpUrl(rawUrl)
        return parsed !== null && parsed.origin === origin
      })
      if (hit) matches.push(provider)
    }
    const chosen = matches.length === 1 ? matches[0] : null
    runtimeState.matchedProvider = chosen
    return chosen
  } catch {
    return null
  }
}

/**
 * @param {string} baseUrl
 * @param {string} endpoint
 * @param {string} key
 * @param {Record<string, unknown> | null} body
 * @returns {Promise<unknown>}
 */
async function cpaRequest(baseUrl, endpoint, key, body) {
  const url = `${baseUrl}${endpoint}`
  /** @type {Record<string, string>} */
  const headers = {
    Authorization: `Bearer ${key}`,
    Accept: 'application/json',
  }
  if (body !== null) {
    headers['Content-Type'] = 'application/json'
  }
  const response = await kettu.call('network.fetch', url, {
    method: body === null ? 'GET' : 'POST',
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
    redirect: 'manual',
    timeoutMs: FETCH_TIMEOUT_MS,
  })

  if (response.status >= 300 && response.status < 400) {
    throw new Error(`CPA 返回了重定向（HTTP ${response.status}），已拒绝转发管理密钥`)
  }
  if (response.status === 401 || response.status === 403) {
    const snippet = redact(response.body, key).slice(0, 120)
    throw Object.assign(
      new Error(
        `CPA 管理密钥无效或无权访问（HTTP ${response.status}${snippet ? `: ${snippet}` : ''}）`,
      ),
      { httpStatus: response.status },
    )
  }
  if (response.status < 200 || response.status >= 300) {
    const snippet = redact(response.body, key).slice(0, 120)
    throw new Error(`CPA 请求失败（HTTP ${response.status}${snippet ? `: ${snippet}` : ''}）`)
  }
  try {
    return JSON.parse(response.body)
  } catch {
    throw new Error('CPA 返回的内容不是有效 JSON')
  }
}

/**
 * Parses `/v0/management/auth-files`, strictly allowing Codex, Claude, and Gemini CLI accounts.
 * Antigravity / agy accounts are always ignored.
 * @param {unknown} payload
 * @returns {CpaAccount[]}
 */
function parseSupportedAccounts(payload) {
  const obj = asRecord(payload)
  if (!obj || !Array.isArray(obj.files)) {
    throw new Error('CPA 账号列表格式不兼容（缺少 files 数组）')
  }
  /** @type {CpaAccount[]} */
  const result = []
  for (const item of obj.files) {
    const file = asRecord(item)
    if (!file) continue
    const authIndex = asString(file.auth_index ?? file.authIndex)
    if (!authIndex) continue
    const provider = normalizeChannelProvider(asString(file.provider) || asString(file.type))
    if (!provider) continue

    const name = asString(file.name) || authIndex
    let tokenObj = asRecord(file.id_token)
    if (!tokenObj && typeof file.id_token === 'string') {
      try {
        tokenObj = asRecord(JSON.parse(file.id_token))
      } catch {
        tokenObj = null
      }
    }
    const metadata = asRecord(file.metadata)
    const attributes = asRecord(file.attributes)
    const emailRaw = asString(file.email)
    const label = emailRaw || asString(file.label) || name
    const accountId = asString(tokenObj?.chatgpt_account_id) || asString(file.account_id)
    const projectId =
      asString(file.project_id ?? file.projectId) ||
      asString(metadata?.project_id ?? metadata?.projectId) ||
      asString(attributes?.project_id ?? attributes?.projectId)
    const disabled = file.disabled === true

    result.push({
      id: shortHash(`${provider}:${name}`),
      provider,
      name,
      authIndex,
      label,
      email: emailRaw || null,
      accountId,
      projectId,
      disabled,
    })
  }
  return result
}

/**
 * @param {unknown} envelope
 * @returns {{ body: Record<string, unknown>; status: number }}
 */
function unwrapApiCall(envelope) {
  const obj = asRecord(envelope)
  if (!obj) {
    throw new Error('CPA api-call 返回格式异常')
  }
  const status = Math.round(asNumber(obj.status_code ?? obj.statusCode) ?? 0)
  if (status < 200 || status >= 300) {
    throw Object.assign(
      new Error(
        status === 401
          ? '账号授权失效，请在 CPA 重新授权'
          : status === 429
            ? '上游查询限流（HTTP 429）'
            : `上游查询失败（HTTP ${status}）`,
      ),
      { upstreamStatus: status },
    )
  }
  let body = obj.body
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      throw new Error('上游返回的 JSON 无法解析')
    }
  }
  const bodyObj = asRecord(body)
  if (!bodyObj) {
    throw new Error('上游返回格式不兼容')
  }
  return { body: bodyObj, status }
}

/**
 * @param {Record<string, unknown>} payload
 * @param {number} now
 * @returns {{ windows: QuotaWindowEntry[]; planType: string | null }}
 */
function parseCodexUsage(payload, now) {
  /** @type {QuotaWindowEntry[]} */
  const windows = []
  const rate = asRecord(payload.rate_limit ?? payload.rateLimit)
  if (rate) {
    for (const kind of ['primary', 'secondary']) {
      const win = asRecord(rate[`${kind}_window`] ?? rate[`${kind}Window`])
      if (!win) continue
      const seconds = asNumber(win.limit_window_seconds ?? win.limitWindowSeconds)
      /** @type {'5h' | 'week' | null} */
      let id = null
      if (seconds === FIVE_HOURS_SECONDS) id = '5h'
      else if (seconds === ONE_WEEK_SECONDS) id = 'week'
      else if (kind === 'primary') id = '5h'
      else if (kind === 'secondary') id = 'week'
      if (!id) continue

      const rawUsed = asNumber(win.used_percent ?? win.usedPercent)
      const usedPercent = rawUsed !== null ? clampPercent(rawUsed) : null

      let resetAt = parseEpochMs(win.reset_at ?? win.resetAt)
      const resetAfter = asNumber(win.reset_after_seconds ?? win.resetAfterSeconds)
      if (resetAt === null && resetAfter !== null && resetAfter > 0) {
        resetAt = now + Math.round(resetAfter * 1000)
      }

      if (!windows.some((w) => w.id === id)) {
        windows.push({
          id,
          label: id === '5h' ? '5h' : '1w',
          scope: '',
          usedPercent,
          resetAt,
          durationSeconds: seconds ?? (id === '5h' ? FIVE_HOURS_SECONDS : ONE_WEEK_SECONDS),
        })
      }
    }
  }
  const planType = normalizePlanType(asString(payload.plan_type ?? payload.planType))
  return { windows, planType }
}

/**
 * Parses Anthropic `/api/oauth/usage` response.
 * @param {Record<string, unknown>} payload
 * @returns {{ windows: QuotaWindowEntry[]; planType: string | null }}
 */
function parseClaudeUsage(payload) {
  /** @type {QuotaWindowEntry[]} */
  const windows = []
  for (const [key, value] of Object.entries(payload)) {
    if (key === 'extra_usage') continue
    const rec = asRecord(value)
    if (!rec || !Object.prototype.hasOwnProperty.call(rec, 'utilization')) continue
    const rawUsed = asNumber(rec.utilization)
    const usedPercent = rawUsed !== null ? clampPercent(rawUsed) : null
    const resetAt = parseEpochMs(rec.resets_at ?? rec.resetsAt)
    const id = key === 'five_hour' ? '5h' : key === 'seven_day' ? 'week' : key
    const durationSeconds =
      id === '5h' ? FIVE_HOURS_SECONDS : id === 'week' ? ONE_WEEK_SECONDS : null
    const scope = id === '5h' || id === 'week' ? '' : formatClaudeExtraScope(key)
    windows.push({
      id,
      label: id === '5h' ? '5h' : id === 'week' ? '1w' : scope || key,
      scope,
      usedPercent,
      resetAt,
      durationSeconds,
    })
  }
  const planType = normalizePlanType(
    asString(payload.plan_type ?? payload.planType ?? payload.tier),
  )
  return { windows, planType }
}

/**
 * Parses Gemini CLI `cloudcode-pa.googleapis.com/v1internal:retrieveUserQuota` response.
 * Deduplicates multiple tokenType buckets for the same modelId by keeping the tightest reading.
 * @param {Record<string, unknown>} payload
 * @returns {{ windows: QuotaWindowEntry[]; planType: string | null }}
 */
function parseGeminiUsage(payload) {
  /** @type {Map<string, QuotaWindowEntry>} */
  const byModel = new Map()

  /**
   * @param {string} modelId
   * @param {number | null} fraction
   * @param {unknown} rawReset
   */
  const recordBucket = (modelId, fraction, rawReset) => {
    const cleanModel = modelId.trim()
    if (!cleanModel) return
    const usedPercent = fraction !== null ? clampPercent(100 - fraction * 100) : null
    const resetAt = parseEpochMs(rawReset)
    const key = cleanModel.toLowerCase()
    const existing = byModel.get(key)
    if (!existing) {
      byModel.set(key, {
        id: key,
        label: cleanModel,
        scope: cleanModel,
        usedPercent,
        resetAt,
        durationSeconds: null,
      })
      return
    }
    const prevUsed = existing.usedPercent ?? -1
    const nextUsed = usedPercent ?? -1
    if (
      nextUsed > prevUsed ||
      (nextUsed === prevUsed &&
        resetAt !== null &&
        (existing.resetAt === null || resetAt < existing.resetAt))
    ) {
      byModel.set(key, {
        id: key,
        label: cleanModel,
        scope: cleanModel,
        usedPercent,
        resetAt,
        durationSeconds: null,
      })
    }
  }

  if (Array.isArray(payload.buckets)) {
    for (const item of payload.buckets) {
      const bucket = asRecord(item)
      if (!bucket) continue
      const modelId = asString(bucket.modelId ?? bucket.model_id)
      const fraction = asNumber(
        bucket.remainingFraction ?? bucket.remaining_fraction ?? bucket.remaining,
      )
      recordBucket(modelId, fraction, bucket.resetTime ?? bucket.reset_time)
    }
  }

  if (byModel.size === 0) {
    const modelsObj = asRecord(payload.models)
    if (modelsObj) {
      for (const [modelKey, rawVal] of Object.entries(modelsObj)) {
        const modelRec = asRecord(rawVal)
        if (!modelRec) continue
        const quota = asRecord(modelRec.quotaInfo ?? modelRec.quota_info)
        if (!quota) continue
        const fraction = asNumber(
          quota.remainingFraction ?? quota.remaining_fraction ?? quota.remaining,
        )
        const displayName = asString(modelRec.displayName ?? modelRec.display_name) || modelKey
        recordBucket(displayName, fraction, quota.resetTime ?? quota.reset_time)
      }
    }
  }

  const windows = Array.from(byModel.values()).sort((a, b) => {
    const diff = geminiModelSortRank(a.scope) - geminiModelSortRank(b.scope)
    return diff !== 0 ? diff : a.scope.localeCompare(b.scope)
  })
  return { windows, planType: null }
}

// ---------------------------------------------------------------------------
// Account selection & per-channel aggregation
// ---------------------------------------------------------------------------

/**
 * @param {CpaAccount} account
 * @param {AccountQuotaState | undefined} quota
 * @param {PluginConfig} cfg
 * @param {AccountPrefs} prefs
 * @returns {{ included: boolean; reason: 'disabled' | 'manual_exclude' | 'manual_include' | 'free' | 'auto' }}
 */
function evaluateAccountSelection(account, quota, cfg, prefs) {
  if (account.disabled) return { included: false, reason: 'disabled' }

  const override = prefs.overrides[account.id]
  if (override === 'exclude') return { included: false, reason: 'manual_exclude' }
  if (override === 'include') return { included: true, reason: 'manual_include' }

  if (cfg.excludeFree && quota) {
    const plan = normalizePlanType(quota.planType)
    if (plan === 'free') return { included: false, reason: 'free' }
    if (
      quota.updatedAt > 0 &&
      !quota.error &&
      (quota.windows.length === 0 || quota.windows.every((w) => w.usedPercent === null))
    ) {
      return { included: false, reason: 'free' }
    }
  }

  return { included: true, reason: 'auto' }
}

/**
 * @param {QuotaWindowEntry | undefined} win
 * @param {AccountQuotaState | undefined} quota
 * @param {PluginConfig} cfg
 * @param {number} now
 * @returns {boolean}
 */
function isWindowValid(win, quota, cfg, now) {
  if (!win || !quota || quota.updatedAt <= 0) return false
  if (win.usedPercent === null || !Number.isFinite(win.usedPercent)) return false
  if (cfg.ignoreExpired && win.resetAt !== null && win.resetAt <= now) return false
  return true
}

/**
 * @param {CpaAccount[]} accounts
 * @returns {CpaAccount[]}
 */
function dedupeChannelAccounts(accounts) {
  /** @type {Map<string, CpaAccount>} */
  const best = new Map()
  for (const acc of accounts) {
    let key = `file:${acc.id}`
    if (acc.provider === 'codex' && acc.accountId) {
      key = `codex:account:${acc.accountId}`
    } else if (acc.provider === 'gemini' && acc.email && acc.projectId) {
      key = `gemini:${acc.email.toLowerCase()}:${acc.projectId}`
    } else if (acc.email) {
      key = `${acc.provider}:email:${acc.email.toLowerCase()}`
    }
    const existing = best.get(key)
    if (!existing) {
      best.set(key, acc)
      continue
    }
    const existingAt = runtimeState.quotas[existing.id]?.updatedAt ?? 0
    const nextAt = runtimeState.quotas[acc.id]?.updatedAt ?? 0
    if (nextAt > existingAt) {
      best.set(key, acc)
    }
  }
  return Array.from(best.values())
}

/**
 * @param {CpaAccount[]} targetAccounts
 * @param {string} id
 * @param {string} label
 * @param {string} scope
 * @param {PluginConfig} cfg
 * @param {number} now
 * @returns {AggregatedWindow}
 */
function aggregateWindowAcross(targetAccounts, id, label, scope, cfg, now) {
  /** @type {number[]} */
  const usedValues = []
  /** @type {number[]} */
  const resets = []
  for (const acc of targetAccounts) {
    const q = runtimeState.quotas[acc.id]
    const w = q?.windows.find((item) => item.id === id)
    if (!isWindowValid(w, q, cfg, now) || !w || w.usedPercent === null) continue
    usedValues.push(w.usedPercent)
    if (w.resetAt !== null && Number.isFinite(w.resetAt)) {
      resets.push(w.resetAt)
    }
  }
  const count = usedValues.length
  if (count === 0) {
    return {
      id,
      label,
      scope,
      usedPercent: null,
      remainingPercent: null,
      sumUsedPercent: null,
      sumRemainingPercent: null,
      resetAt: null,
      count: 0,
      total: targetAccounts.length,
      knownResets: 0,
    }
  }
  const sumUsed = usedValues.reduce((acc, v) => acc + v, 0)
  const avgUsed = clampPercent(sumUsed / count)
  const avgRemaining = clampPercent(100 - avgUsed)
  const sumRemaining = Math.round(usedValues.reduce((acc, v) => acc + (100 - v), 0) * 100) / 100
  return {
    id,
    label,
    scope,
    usedPercent: avgUsed,
    remainingPercent: avgRemaining,
    sumUsedPercent: Math.round(sumUsed * 100) / 100,
    sumRemainingPercent: sumRemaining,
    resetAt: resets.length > 0 ? Math.min(...resets) : null,
    count,
    total: targetAccounts.length,
    knownResets: resets.length,
  }
}

/**
 * @param {ChannelProvider} provider
 * @param {PluginConfig} cfg
 * @param {AccountPrefs} prefs
 * @param {number} now
 * @returns {ChannelAggregate}
 */
function computeChannelAggregate(provider, cfg, prefs, now) {
  const allAccounts = runtimeState.accounts.filter((a) => a.provider === provider)
  const includedAccounts = allAccounts.filter(
    (acc) => evaluateAccountSelection(acc, runtimeState.quotas[acc.id], cfg, prefs).included,
  )
  const dedupedAccounts = dedupeChannelAccounts(includedAccounts)

  /** @type {CpaAccount | null} */
  let focusAccount = null
  if (cfg.aggregationMode === 'single') {
    const savedFocusId = prefs.focusIds[provider] ?? null
    focusAccount =
      dedupedAccounts.find((a) => a.id === savedFocusId) ??
      allAccounts.find((a) => a.id === savedFocusId && !a.disabled) ??
      dedupedAccounts[0] ??
      null
  }

  const targetAccounts =
    cfg.aggregationMode === 'single' ? (focusAccount ? [focusAccount] : []) : dedupedAccounts

  const fiveHour = aggregateWindowAcross(targetAccounts, '5h', '5h', '', cfg, now)
  const week = aggregateWindowAcross(targetAccounts, 'week', '1w', '', cfg, now)

  /** @type {AggregatedWindow[]} */
  const extraWindows = []
  /** @type {AggregatedWindow[]} */
  const modelWindows = []

  if (provider === 'claude') {
    /** @type {Map<string, { label: string; scope: string }>} */
    const seenExtra = new Map()
    for (const acc of targetAccounts) {
      const q = runtimeState.quotas[acc.id]
      if (!q) continue
      for (const w of q.windows) {
        if (w.id === '5h' || w.id === 'week') continue
        if (!isWindowValid(w, q, cfg, now)) continue
        if (!seenExtra.has(w.id)) {
          seenExtra.set(w.id, { label: w.label, scope: w.scope })
        }
      }
    }
    for (const [id, meta] of seenExtra.entries()) {
      const aggWin = aggregateWindowAcross(targetAccounts, id, meta.label, meta.scope, cfg, now)
      if (aggWin.usedPercent !== null) extraWindows.push(aggWin)
    }
  } else if (provider === 'gemini') {
    /** @type {Map<string, string>} */
    const seenModels = new Map()
    for (const acc of targetAccounts) {
      const q = runtimeState.quotas[acc.id]
      if (!q) continue
      for (const w of q.windows) {
        if (!isWindowValid(w, q, cfg, now)) continue
        if (!seenModels.has(w.id)) {
          seenModels.set(w.id, w.scope || w.label)
        }
      }
    }
    const orderedModels = Array.from(seenModels.entries()).sort((a, b) => {
      const diff = geminiModelSortRank(a[1]) - geminiModelSortRank(b[1])
      return diff !== 0 ? diff : a[1].localeCompare(b[1])
    })
    for (const [id, scope] of orderedModels) {
      const aggWin = aggregateWindowAcross(targetAccounts, id, scope, scope, cfg, now)
      if (aggWin.usedPercent !== null) modelWindows.push(aggWin)
    }
  }

  let updatedAt = 0
  for (const acc of targetAccounts) {
    const u = runtimeState.quotas[acc.id]?.updatedAt ?? 0
    if (u > updatedAt) updatedAt = u
  }

  return {
    provider,
    mode: cfg.aggregationMode,
    allAccounts,
    includedAccounts,
    dedupedAccounts,
    focusAccount,
    fiveHour,
    week,
    extraWindows,
    modelWindows,
    updatedAt,
  }
}

/**
 * Returns channels that have at least one account registered in CPA.
 * @returns {ChannelProvider[]}
 */
function activeChannelsInCpa() {
  return CHANNELS.filter((ch) => runtimeState.accounts.some((a) => a.provider === ch))
}

/**
 * @param {ChannelAggregate} agg
 * @returns {boolean}
 */
function channelHasAnyQuota(agg) {
  if (agg.provider === 'gemini') return agg.modelWindows.length > 0
  return (
    agg.fiveHour.usedPercent !== null ||
    agg.week.usedPercent !== null ||
    agg.extraWindows.length > 0
  )
}

/**
 * @param {ChannelAggregate} agg
 * @returns {number | null}
 */
function channelTightestUsed(agg) {
  /** @type {number[]} */
  const vals = []
  if (agg.provider === 'gemini') {
    for (const w of agg.modelWindows) {
      if (w.usedPercent !== null) vals.push(w.usedPercent)
    }
  } else {
    if (agg.fiveHour.usedPercent !== null) vals.push(agg.fiveHour.usedPercent)
    if (agg.week.usedPercent !== null) vals.push(agg.week.usedPercent)
    for (const w of agg.extraWindows) {
      if (w.usedPercent !== null) vals.push(w.usedPercent)
    }
  }
  return vals.length > 0 ? Math.max(...vals) : null
}

// ---------------------------------------------------------------------------
// Refresh pipeline
// ---------------------------------------------------------------------------

/**
 * @param {AccountQuotaState | undefined} prev
 * @param {PluginConfig} cfg
 * @param {number} now
 * @param {boolean} force
 * @returns {boolean}
 */
function isAccountQuotaDue(prev, cfg, now, force) {
  if (force || !prev || prev.attemptedAt <= 0) return true
  const ttlSec = prev.rateLimited
    ? Math.max(RATE_LIMIT_BACKOFF_SECONDS, cfg.refreshSeconds)
    : cfg.refreshSeconds
  return now - prev.attemptedAt >= ttlSec * 1000
}

/**
 * @param {string} baseUrl
 * @param {string} key
 * @param {CpaAccount} account
 * @param {PluginConfig} cfg
 * @param {number} now
 */
async function fetchAccountQuota(baseUrl, key, account, cfg, now) {
  const prev = runtimeState.quotas[account.id]
  /** @type {Record<string, string>} */
  const header = {
    Authorization: 'Bearer $TOKEN$',
  }

  try {
    /** @type {{ windows: QuotaWindowEntry[]; planType: string | null }} */
    let parsed

    if (account.provider === 'codex') {
      header['User-Agent'] = cfg.codexUserAgent || DEFAULT_CODEX_USER_AGENT
      if (account.accountId) {
        header['Chatgpt-Account-Id'] = account.accountId
      }
      const envelope = await cpaRequest(baseUrl, API_CALL_ENDPOINT, key, {
        auth_index: account.authIndex,
        method: 'GET',
        url: CODEX_USAGE_URL,
        header,
      })
      const { body } = unwrapApiCall(envelope)
      parsed = parseCodexUsage(body, now)
    } else if (account.provider === 'claude') {
      header['anthropic-beta'] = CLAUDE_OAUTH_BETA
      const envelope = await cpaRequest(baseUrl, API_CALL_ENDPOINT, key, {
        auth_index: account.authIndex,
        method: 'GET',
        url: CLAUDE_USAGE_URL,
        header,
      })
      const { body } = unwrapApiCall(envelope)
      parsed = parseClaudeUsage(body)
    } else if (account.provider === 'gemini') {
      if (!account.projectId) {
        throw new Error('Gemini CLI 缺少 project_id，请在 CPA 中补齐')
      }
      header['Content-Type'] = 'application/json'
      const envelope = await cpaRequest(baseUrl, API_CALL_ENDPOINT, key, {
        auth_index: account.authIndex,
        method: 'POST',
        url: GEMINI_USAGE_URL,
        header,
        data: JSON.stringify({ project: account.projectId }),
      })
      const { body } = unwrapApiCall(envelope)
      parsed = parseGeminiUsage(body)
    } else {
      return
    }

    runtimeState.quotas[account.id] = {
      windows: parsed.windows,
      planType: parsed.planType ?? prev?.planType ?? null,
      updatedAt: now,
      attemptedAt: now,
      rateLimited: false,
      error: null,
    }
  } catch (err) {
    const status = /** @type {any} */ (err)?.upstreamStatus ?? 0
    const detail = redact(err instanceof Error ? err.message : String(err), key)
    runtimeState.quotas[account.id] = {
      windows: prev?.windows ?? [],
      planType: prev?.planType ?? null,
      updatedAt: prev?.updatedAt ?? 0,
      attemptedAt: now,
      rateLimited: status === 429,
      error: detail || '查询失败',
    }
  }
}

/**
 * @param {{ force?: boolean; probeAll?: boolean; now?: number }} [options]
 */
async function refreshData(options) {
  if (inFlightRefresh) {
    await inFlightRefresh
    if (!options?.force && !options?.probeAll) return
  }

  const run = async () => {
    const now = options?.now ?? Date.now()
    const force = options?.force === true
    const probeAll = options?.probeAll === true
    const cfg = await loadConfig()
    const parsedUrl = parseHttpUrl(cfg.cpaUrl)
    if (!parsedUrl || !cfg.cpaKey) {
      runtimeState.lastError = !parsedUrl
        ? '请先在插件设置中填写有效的 CPA 服务地址'
        : '请先填写 CPA 管理密钥'
      await updatePluginStatusLine(cfg, runtimeState.lastError)
      return
    }

    await hydrateCache(parsedUrl.baseUrl)
    const prefs = await loadPrefs()
    await findMatchingProvider(parsedUrl.origin)

    const inAuthCooldown = !force && !probeAll && runtimeState.authBlockedUntil > now
    const inErrorRetry =
      !force &&
      !probeAll &&
      runtimeState.lastError !== null &&
      runtimeState.accountAttemptAt > 0 &&
      now - runtimeState.accountAttemptAt < ACCOUNT_ERROR_RETRY_MS

    if (inAuthCooldown || inErrorRetry) {
      return
    }

    const accountsDue =
      force ||
      probeAll ||
      runtimeState.accountsAt <= 0 ||
      now - runtimeState.accountsAt >= ACCOUNT_LIST_TTL_MS

    if (accountsDue) {
      runtimeState.accountAttemptAt = now
      try {
        const rawAccounts = await cpaRequest(parsedUrl.baseUrl, AUTH_FILES_ENDPOINT, cfg.cpaKey, null)
        runtimeState.accounts = parseSupportedAccounts(rawAccounts)
        runtimeState.accountsAt = now
        runtimeState.authBlockedUntil = 0
        runtimeState.lastError = null
      } catch (err) {
        const status = /** @type {any} */ (err)?.httpStatus ?? 0
        if (status === 401 || status === 403) {
          runtimeState.authBlockedUntil = now + AUTH_ERROR_COOLDOWN_MS
        }
        runtimeState.lastError = redact(err instanceof Error ? err.message : String(err), cfg.cpaKey)
        await updatePluginStatusLine(cfg, runtimeState.lastError)
        return
      }
    }

    const toQuery = runtimeState.accounts.filter((acc) => {
      if (acc.disabled) return false
      const prev = runtimeState.quotas[acc.id]
      if (!probeAll) {
        const sel = evaluateAccountSelection(acc, prev, cfg, prefs)
        if (!sel.included) return false
      }
      return isAccountQuotaDue(prev, cfg, now, force || probeAll)
    })

    if (toQuery.length > 0) {
      let cursor = 0
      const workers = []
      const count = Math.min(PARALLEL_LIMIT, toQuery.length)
      for (let i = 0; i < count; i += 1) {
        workers.push(
          (async () => {
            while (cursor < toQuery.length) {
              const acc = toQuery[cursor]
              cursor += 1
              if (!acc) break
              await fetchAccountQuota(parsedUrl.baseUrl, cfg.cpaKey || '', acc, cfg, now)
            }
          })(),
        )
      }
      await Promise.all(workers)
      await persistCache()
    } else if (accountsDue) {
      await persistCache()
    }

    await updatePluginStatusLine(cfg, null)
  }

  inFlightRefresh = run()
  try {
    await inFlightRefresh
  } finally {
    inFlightRefresh = null
  }
}

/**
 * @param {ChannelAggregate} agg
 * @param {PluginConfig} cfg
 * @param {boolean} zh
 * @returns {string}
 */
function formatChannelSummaryInline(agg, cfg, zh) {
  if (agg.provider === 'gemini') {
    if (agg.modelWindows.length === 0) return zh ? '暂无数据' : 'No data'
    const top = agg.modelWindows.slice(0, 2).map((w) => {
      const pct = formatWindowMetric(w, cfg.aggregationMode, cfg.percentMode)
      return `${shortGeminiModelLabel(w.scope)} ${pct}`
    })
    return top.join(' · ')
  }
  const fiveStr = formatWindowMetric(agg.fiveHour, cfg.aggregationMode, cfg.percentMode)
  const weekStr = formatWindowMetric(agg.week, cfg.aggregationMode, cfg.percentMode)
  return `5h ${fiveStr} · 1w ${weekStr}`
}

/**
 * @param {PluginConfig} cfg
 * @param {string | null} error
 */
async function updatePluginStatusLine(cfg, error) {
  try {
    const locale = await kettu.call('app.locale')
    const zh = isZh(locale)
    if (error) {
      await kettu.call('status.set', (zh ? `异常 · ${error}` : `Error · ${error}`).slice(0, 120))
      return
    }
    const prefs = await loadPrefs()
    const now = Date.now()
    const channels = activeChannelsInCpa()
    if (channels.length === 0) {
      await kettu.call(
        'status.set',
        zh ? '已连接 · 未发现 Codex/Claude/Gemini 账号' : 'Connected · No supported accounts',
      )
      return
    }
    const parts = channels.map((ch) => {
      const agg = computeChannelAggregate(ch, cfg, prefs, now)
      return `${channelDisplayName(ch)} ${formatChannelSummaryInline(agg, cfg, zh)}`
    })
    await kettu.call('status.set', parts.join(' | ').slice(0, 120))
  } catch {
    // Non-fatal.
  }
}

// ---------------------------------------------------------------------------
// External quota card builder (Plan Ring & Usage page)
// ---------------------------------------------------------------------------

/**
 * @param {number | null} usedPercent
 * @returns {'ok' | 'warning' | 'reached'}
 */
function windowState(usedPercent) {
  if (usedPercent === null || !Number.isFinite(usedPercent)) return 'ok'
  if (usedPercent >= 100) return 'reached'
  if (usedPercent >= 90) return 'warning'
  return 'ok'
}

/**
 * @param {ChannelProvider} provider
 * @param {string} email
 * @returns {Promise<string | null>}
 */
async function hashAccountEmail(provider, email) {
  const clean = email.trim().toLowerCase()
  if (!clean) return null
  try {
    const digest = await kettu.call('crypto.sha256', {
      data: `${QUOTA_ACCOUNT_HASH_PREFIX}${provider}\0${clean}`,
    })
    return digest && typeof digest.hex === 'string' ? digest.hex.toLowerCase() : null
  } catch {
    return null
  }
}

/**
 * Shortens an account email/label for compact two-column Plan Ring popover cards so titles stay
 * readable without ellipsis or exposing full email domains.
 * @param {CpaAccount} account
 * @param {CpaAccount[]} peers
 * @returns {string}
 */
function shortAccountCardTitle(account, peers) {
  const raw = (account.label || account.name || account.id).trim()
  const at = raw.indexOf('@')
  if (at > 0) {
    const local = raw.slice(0, at)
    const domainHead = raw.slice(at + 1).split('.')[0] || ''
    const hasCollision = peers.some(
      (p) =>
        p.id !== account.id &&
        (p.label || '').trim().toLowerCase().startsWith(`${local.toLowerCase()}@`),
    )
    const candidate = hasCollision && domainHead ? `${local}@${domainHead}` : local
    return candidate.length > 18 ? `${candidate.slice(0, 17)}…` : candidate
  }
  const clean = raw.replace(/\.json$/i, '')
  return clean.length > 18 ? `${clean.slice(0, 17)}…` : clean
}

/**
 * Builds Kettu-compatible `ExternalQuotaWindow[]` for one channel summary.
 * When multiple channels are active on the same CLIProxyAPI provider, attaches model-family
 * scopes (`models`) so Kettu routes each model unambiguously to its own channel card.
 * @param {ChannelAggregate} agg
 * @param {boolean} scopeByFamily
 * @param {boolean} zh
 * @param {number} now
 * @returns {ExternalQuotaWindow[]}
 */
function buildSummaryLimits(agg, scopeByFamily, zh, now) {
  /** @type {ExternalQuotaWindow[]} */
  const limits = []
  const observedAt = agg.updatedAt || now

  if (agg.provider === 'gemini') {
    for (const w of agg.modelWindows.slice(0, MAX_GEMINI_CARD_BUCKETS)) {
      if (w.usedPercent === null) continue
      const modelId = w.scope || w.label
      const models = /gemini/i.test(modelId) ? [modelId] : [modelId, 'gemini']
      limits.push({
        window: `${sanitizeWindowSlug(modelId)}_usage`,
        label: `${zh ? '用量' : 'Usage'} · ${modelId}`,
        usedPercent: w.usedPercent,
        resetsAt: w.resetAt,
        state: windowState(w.usedPercent),
        observedAt,
        models,
      })
    }
    return limits
  }

  const familyModels =
    scopeByFamily
      ? agg.provider === 'claude'
        ? ['claude']
        : ['codex', 'gpt']
      : undefined

  if (agg.fiveHour.usedPercent !== null) {
    limits.push({
      window: 'five_hour',
      label: zh ? '5 小时' : '5-hour',
      usedPercent: agg.fiveHour.usedPercent,
      resetsAt: agg.fiveHour.resetAt,
      state: windowState(agg.fiveHour.usedPercent),
      observedAt,
      ...(familyModels ? { models: familyModels } : {}),
    })
  }
  if (agg.week.usedPercent !== null) {
    limits.push({
      window: 'seven_day',
      label: zh ? '每周' : 'Weekly',
      usedPercent: agg.week.usedPercent,
      resetsAt: agg.week.resetAt,
      state: windowState(agg.week.usedPercent),
      observedAt,
      ...(familyModels ? { models: familyModels } : {}),
    })
  }

  if (agg.provider === 'claude') {
    for (const extra of agg.extraWindows.slice(0, 4)) {
      if (extra.usedPercent === null) continue
      const scope = extra.scope || formatClaudeExtraScope(extra.id)
      const isFive = extra.id.startsWith('five_hour_')
      const isSeven = extra.id.startsWith('seven_day_')
      const winId = isFive || isSeven ? extra.id : `${sanitizeWindowSlug(extra.id)}_usage`
      const prefix = isFive ? (zh ? '5 小时' : '5-hour') : isSeven ? (zh ? '每周' : 'Weekly') : zh ? '用量' : 'Usage'
      const models = scope ? [scope.toLowerCase()] : ['claude']
      limits.push({
        window: winId,
        label: scope ? `${prefix} · ${scope}` : prefix,
        usedPercent: extra.usedPercent,
        resetsAt: extra.resetAt,
        state: windowState(extra.usedPercent),
        observedAt,
        models,
      })
    }
  }

  return limits
}

/**
 * Builds Kettu-compatible `ExternalQuotaWindow[]` for one individual account card.
 * @param {CpaAccount} acc
 * @param {AccountQuotaState} q
 * @param {PluginConfig} cfg
 * @param {boolean} zh
 * @param {number} now
 * @returns {ExternalQuotaWindow[]}
 */
function buildAccountLimits(acc, q, cfg, zh, now) {
  /** @type {ExternalQuotaWindow[]} */
  const limits = []
  const observedAt = q.updatedAt || now

  if (acc.provider === 'gemini') {
    for (const w of q.windows.slice(0, MAX_GEMINI_CARD_BUCKETS)) {
      if (!isWindowValid(w, q, cfg, now) || w.usedPercent === null) continue
      const modelId = w.scope || w.label
      const models = /gemini/i.test(modelId) ? [modelId] : [modelId, 'gemini']
      limits.push({
        window: `${sanitizeWindowSlug(modelId)}_usage`,
        label: `${zh ? '用量' : 'Usage'} · ${modelId}`,
        usedPercent: w.usedPercent,
        resetsAt: w.resetAt,
        state: windowState(w.usedPercent),
        observedAt,
        models,
      })
    }
    return limits
  }

  const w5 = q.windows.find((w) => w.id === '5h')
  const ww = q.windows.find((w) => w.id === 'week')
  if (isWindowValid(w5, q, cfg, now) && w5 && w5.usedPercent !== null) {
    limits.push({
      window: 'five_hour',
      label: zh ? '5 小时' : '5-hour',
      usedPercent: w5.usedPercent,
      resetsAt: w5.resetAt,
      state: windowState(w5.usedPercent),
      observedAt,
    })
  }
  if (isWindowValid(ww, q, cfg, now) && ww && ww.usedPercent !== null) {
    limits.push({
      window: 'seven_day',
      label: zh ? '每周' : 'Weekly',
      usedPercent: ww.usedPercent,
      resetsAt: ww.resetAt,
      state: windowState(ww.usedPercent),
      observedAt,
    })
  }
  if (acc.provider === 'claude') {
    for (const extra of q.windows) {
      if (extra.id === '5h' || extra.id === 'week') continue
      if (!isWindowValid(extra, q, cfg, now) || extra.usedPercent === null) continue
      const scope = extra.scope || formatClaudeExtraScope(extra.id)
      const isFive = extra.id.startsWith('five_hour_')
      const isSeven = extra.id.startsWith('seven_day_')
      const winId = isFive || isSeven ? extra.id : `${sanitizeWindowSlug(extra.id)}_usage`
      const prefix = isFive ? (zh ? '5 小时' : '5-hour') : isSeven ? (zh ? '每周' : 'Weekly') : zh ? '用量' : 'Usage'
      limits.push({
        window: winId,
        label: scope ? `${prefix} · ${scope}` : prefix,
        usedPercent: extra.usedPercent,
        resetsAt: extra.resetAt,
        state: windowState(extra.usedPercent),
        observedAt,
        ...(scope ? { models: [scope.toLowerCase()] } : {}),
      })
    }
  }
  return limits
}

/**
 * @param {number} now
 * @param {boolean} force
 * @returns {Promise<ExternalQuotaResponse>}
 */
async function buildExternalQuotaResponse(now, force) {
  const cfg = await loadConfig()
  const parsedUrl = parseHttpUrl(cfg.cpaUrl)
  if (!parsedUrl || !cfg.cpaKey) {
    return { version: 1, cards: [] }
  }

  await refreshData({ force, now })
  const prefs = await loadPrefs()
  const locale = await kettu.call('app.locale')
  const zh = isZh(locale)
  const provider = runtimeState.matchedProvider

  const channels = activeChannelsInCpa()
  if (channels.length === 0) {
    if (runtimeState.lastError) {
      return {
        version: 1,
        nextRefreshSeconds: cfg.refreshSeconds,
        cards: [
          {
            id: 'cpa-error',
            title: zh ? 'CLIProxyAPI 异常' : 'CLIProxyAPI Error',
            brand: 'codex',
            limits: [],
            state: 'error',
            error: runtimeState.lastError,
            observedAt: now,
            route: null,
          },
        ],
      }
    }
    return { version: 1, nextRefreshSeconds: cfg.refreshSeconds, cards: [] }
  }

  const modeLabel =
    cfg.aggregationMode === 'sum'
      ? zh
        ? '累加'
        : 'Sum'
      : cfg.aggregationMode === 'single'
        ? zh
          ? '单账号'
          : 'Single'
        : zh
          ? '平均'
          : 'Avg'

  const scopeByFamily = channels.length > 1

  /** @type {ExternalQuotaCardInput[]} */
  const cards = []

  for (const ch of channels) {
    const agg = computeChannelAggregate(ch, cfg, prefs, now)
    const chName = channelDisplayName(ch)
    const summaryLimits = buildSummaryLimits(agg, scopeByFamily, zh, now)
    const accountCount =
      cfg.aggregationMode === 'single' ? (agg.focusAccount ? 1 : 0) : agg.dedupedAccounts.length

    let summaryTitle =
      cfg.aggregationMode === 'sum'
        ? zh
          ? `${chName} 合计`
          : `${chName} Total`
        : zh
          ? `${chName} 汇总`
          : `${chName} Summary`
    if (cfg.aggregationMode === 'single' && agg.focusAccount) {
      summaryTitle = shortAccountCardTitle(agg.focusAccount, agg.dedupedAccounts)
    }

    const firstAccountError =
      summaryLimits.length === 0
        ? (agg.dedupedAccounts
            .map((a) => runtimeState.quotas[a.id]?.error ?? null)
            .find((e) => e !== null) ?? null)
        : null
    const cardError = runtimeState.lastError || firstAccountError

    cards.push({
      id: `${ch}-summary`,
      title: summaryTitle.slice(0, 80),
      brand: ch,
      tier:
        cfg.aggregationMode === 'single'
          ? formatPlanBadge(
              agg.focusAccount ? (runtimeState.quotas[agg.focusAccount.id]?.planType ?? null) : null,
            )
          : modeLabel,
      pooled: cfg.aggregationMode === 'single' ? null : { count: Math.max(1, accountCount) },
      limits: summaryLimits,
      state: cardError ? 'error' : summaryLimits.length > 0 ? 'ready' : 'stale',
      error: cardError,
      observedAt: agg.updatedAt || now,
      route: provider ? { providerId: provider.id, active: true } : null,
    })

    if (cfg.usageCardMode === 'all') {
      for (const acc of agg.dedupedAccounts) {
        const q = runtimeState.quotas[acc.id]
        if (!q) continue
        const accLimits = buildAccountLimits(acc, q, cfg, zh, now)
        const identityHash = acc.email ? await hashAccountEmail(ch, acc.email) : null
        cards.push({
          id: `${ch}-${acc.id}`,
          title: shortAccountCardTitle(acc, agg.dedupedAccounts),
          brand: ch,
          tier: formatPlanBadge(q.planType),
          accountIdentityHash: identityHash,
          limits: accLimits,
          state: q.error ? 'error' : accLimits.length > 0 ? 'ready' : 'stale',
          error: q.error,
          observedAt: q.updatedAt || now,
          route: null,
        })
      }
    }
  }

  return {
    version: 1,
    nextRefreshSeconds: cfg.refreshSeconds,
    cards,
  }
}

// ---------------------------------------------------------------------------
// Composer status bar item (`statusbar.item`)
// ---------------------------------------------------------------------------

/**
 * @param {AggregatedWindow} win
 * @param {'average' | 'sum' | 'single'} mode
 * @param {'remaining' | 'used'} percentMode
 * @returns {string}
 */
function formatWindowMetric(win, mode, percentMode) {
  const val =
    mode === 'sum'
      ? percentMode === 'used'
        ? win.sumUsedPercent
        : win.sumRemainingPercent
      : percentMode === 'used'
        ? win.usedPercent
        : win.remainingPercent
  return formatPercent(val)
}

/**
 * Resolves which supported CPA channel matches the active session's model or agent.
 * @param {SessionInfo | undefined} session
 * @returns {ChannelProvider | null}
 */
function detectSessionChannel(session) {
  if (!session) return null
  const model = typeof session.model === 'string' ? session.model.toLowerCase() : ''
  if (model) {
    const modelTail = model.includes('/') ? model.slice(model.lastIndexOf('/') + 1) : model
    if (/(?:claude|opus|sonnet|haiku|fable)/i.test(modelTail)) return 'claude'
    if (/gemini/i.test(modelTail)) return 'gemini'
    if (/(?:gpt|codex|chatgpt|openai|\bo1\b|\bo3\b|\bo4\b)/i.test(modelTail)) return 'codex'
  }
  const agent = typeof session.agent === 'string' ? session.agent.toLowerCase() : ''
  if (agent === 'codex' || agent.startsWith('codex~')) return 'codex'
  if (agent === 'claude' || agent === 'claude-code' || agent.startsWith('claude~')) return 'claude'
  if (agent === 'gemini' || agent === 'gemini-cli' || agent.startsWith('gemini~')) return 'gemini'
  return null
}

/**
 * @param {SessionInfo | undefined} session
 * @param {PluginProviderSummary | null} provider
 * @returns {boolean}
 */
function isUsingMatchedProvider(session, provider) {
  if (!session || !provider) return false
  if (typeof session.model === 'string' && session.model.startsWith('kettu-provider:')) {
    return session.model.startsWith(`kettu-provider:${provider.id}/`)
  }
  return false
}

/**
 * @param {AggregatedWindow[]} windows
 * @param {string | null | undefined} model
 * @returns {AggregatedWindow[]}
 */
function pickGeminiStatusWindows(windows, model) {
  if (windows.length === 0) return []
  const modelLower = typeof model === 'string' ? model.toLowerCase() : ''
  const modelTail = modelLower.includes('/') ? modelLower.slice(modelLower.lastIndexOf('/') + 1) : modelLower
  if (modelTail) {
    const exact = windows.find(
      (w) =>
        modelTail === w.scope.toLowerCase() ||
        modelTail.includes(w.scope.toLowerCase()) ||
        w.scope.toLowerCase().includes(modelTail),
    )
    if (exact) {
      const rest = windows.filter((w) => w.id !== exact.id)
      return rest.length > 0 ? [exact, rest[0]] : [exact]
    }
  }
  return [...windows]
    .sort((a, b) => (b.usedPercent ?? -1) - (a.usedPercent ?? -1))
    .slice(0, 2)
}

/**
 * @param {SessionInfo | undefined} session
 * @param {string} locale
 * @returns {Promise<(SlotItem & { refreshSeconds?: number }) | null>}
 */
async function buildStatusBarItem(session, locale) {
  const cfg = await loadConfig()
  if (cfg.statusBarMode === 'off') return null

  const channel = detectSessionChannel(session)
  if (!channel) return null

  const zh = isZh(locale)
  const parsedUrl = parseHttpUrl(cfg.cpaUrl)
  if (!parsedUrl || !cfg.cpaKey) {
    if (channel !== 'codex') return null
    return {
      text: zh ? 'CPA 未配置' : 'CPA setup needed',
      detail: zh
        ? '请在 Marketplace 的本插件页面填写 CPA 地址与管理密钥'
        : 'Configure CPA URL and management key in plugin settings',
      tone: 'warning',
      icon: 'alert',
      refreshSeconds: 60,
    }
  }

  const now = Date.now()
  await refreshData({ now })

  if (cfg.statusBarMode === 'auto' && isUsingMatchedProvider(session, runtimeState.matchedProvider)) {
    return null
  }

  const prefs = await loadPrefs()
  const agg = computeChannelAggregate(channel, cfg, prefs, now)

  if (agg.allAccounts.length === 0 && !runtimeState.lastError) {
    return null
  }

  if (runtimeState.lastError && !channelHasAnyQuota(agg)) {
    return {
      text: zh ? 'CPA 异常' : 'CPA error',
      detail: runtimeState.lastError,
      tone: 'danger',
      icon: 'alert',
      refreshSeconds: 60,
    }
  }

  const modeTag =
    cfg.aggregationMode === 'sum'
      ? zh
        ? '累加'
        : 'Sum'
      : cfg.aggregationMode === 'single'
        ? zh
          ? '单账号'
          : 'Single'
        : zh
          ? '平均'
          : 'Avg'
  const pctWord =
    cfg.percentMode === 'used' ? (zh ? '已用' : 'used') : zh ? '剩余' : 'left'
  const chName = channelDisplayName(channel)

  let text
  let value
  let detail
  const tightestUsed = channelTightestUsed(agg)

  if (channel === 'gemini') {
    const picked = pickGeminiStatusWindows(agg.modelWindows, session?.model)
    if (picked.length === 0) {
      text = 'Gemini —'
      value = ''
      detail = zh
        ? `CPA Gemini（${modeTag} · ${agg.dedupedAccounts.length}号）· 暂无可用模型额度 · 点击管理账号`
        : `CPA Gemini (${modeTag} · ${agg.dedupedAccounts.length} acct) · No model quota yet · Click to manage`
    } else if (picked.length === 1) {
      const w0 = picked[0]
      const v0 = formatWindowMetric(w0, cfg.aggregationMode, cfg.percentMode)
      const cd0 = formatShortCountdown(w0.resetAt, now)
      text = shortGeminiModelLabel(w0.scope)
      value = cfg.statusBarStyle === 'full' && cd0 ? `${v0} (${cd0})` : v0
      detail = zh
        ? `CPA Gemini（${modeTag} · ${agg.dedupedAccounts.length}号 · ${pctWord}）· ${w0.scope} ${v0}（${formatLongCountdown(w0.resetAt, now, true)}）· 点击管理账号`
        : `CPA Gemini (${modeTag} · ${agg.dedupedAccounts.length} acct · ${pctWord}) · ${w0.scope} ${v0} (${formatLongCountdown(w0.resetAt, now, false)}) · Click to manage`
    } else {
      const [w0, w1] = picked
      const v0 = formatWindowMetric(w0, cfg.aggregationMode, cfg.percentMode)
      const v1 = formatWindowMetric(w1, cfg.aggregationMode, cfg.percentMode)
      const cd0 = formatShortCountdown(w0.resetAt, now)
      const cd1 = formatShortCountdown(w1.resetAt, now)
      text =
        cfg.statusBarStyle === 'full' && cd0
          ? `${shortGeminiModelLabel(w0.scope)} ${v0} (${cd0})`
          : `${shortGeminiModelLabel(w0.scope)} ${v0}`
      value =
        cfg.statusBarStyle === 'full' && cd1
          ? `${shortGeminiModelLabel(w1.scope)} ${v1} (${cd1})`
          : `${shortGeminiModelLabel(w1.scope)} ${v1}`
      detail = zh
        ? `CPA Gemini（${modeTag} · ${agg.dedupedAccounts.length}号 · ${pctWord}）· ${w0.scope} ${v0} · ${w1.scope} ${v1} · 点击管理账号`
        : `CPA Gemini (${modeTag} · ${agg.dedupedAccounts.length} acct · ${pctWord}) · ${w0.scope} ${v0} · ${w1.scope} ${v1} · Click to manage`
    }
  } else {
    const fiveVal = formatWindowMetric(agg.fiveHour, cfg.aggregationMode, cfg.percentMode)
    const weekVal = formatWindowMetric(agg.week, cfg.aggregationMode, cfg.percentMode)
    const fiveCd = formatShortCountdown(agg.fiveHour.resetAt, now)
    const weekCd = formatShortCountdown(agg.week.resetAt, now)

    if (cfg.statusBarStyle === 'full') {
      text = fiveCd ? `5h ${fiveVal} (${fiveCd})` : `5h ${fiveVal}`
      value = weekCd ? `1w ${weekVal} (${weekCd})` : `1w ${weekVal}`
    } else {
      text = `5h ${fiveVal}`
      value = `1w ${weekVal}`
    }
    detail = zh
      ? `CPA ${chName}（${modeTag} · ${agg.dedupedAccounts.length}号 · ${pctWord}）· 5h ${fiveVal}（${formatLongCountdown(agg.fiveHour.resetAt, now, true)}）· 1w ${weekVal}（${formatLongCountdown(agg.week.resetAt, now, true)}）· 点击管理账号`
      : `CPA ${chName} (${modeTag} · ${agg.dedupedAccounts.length} acct · ${pctWord}) · 5h ${fiveVal} (${formatLongCountdown(agg.fiveHour.resetAt, now, false)}) · 1w ${weekVal} (${formatLongCountdown(agg.week.resetAt, now, false)}) · Click to manage`
  }

  const progress =
    tightestUsed === null
      ? undefined
      : cfg.percentMode === 'used'
        ? Math.round(tightestUsed)
        : Math.round(100 - tightestUsed)

  return {
    text: text.slice(0, 80),
    ...(value ? { value: value.slice(0, 24) } : {}),
    detail: detail.slice(0, 200),
    tone: toneFromUsed(tightestUsed),
    icon: 'chart',
    ...(progress !== undefined ? { progress } : {}),
    open: { view: 'accounts' },
    refreshSeconds: 60,
  }
}

// ---------------------------------------------------------------------------
// Declarative views (`accounts` pane list & `status` plugin page)
// ---------------------------------------------------------------------------

/**
 * Formats one account's quota metrics for checkboxes and list subtitles.
 * @param {CpaAccount} acc
 * @param {AccountQuotaState | undefined} q
 * @param {PluginConfig} cfg
 * @param {number} now
 * @param {boolean} zh
 * @returns {{ summary: string | null; end: string | undefined; usedMax: number | null }}
 */
function formatAccountQuotaSummary(acc, q, cfg, now, zh) {
  if (!q) return { summary: null, end: undefined, usedMax: null }
  if (acc.provider === 'gemini') {
    const valid = q.windows.filter((w) => isWindowValid(w, q, cfg, now) && w.usedPercent !== null)
    if (valid.length === 0) {
      return { summary: q.error ? q.error : null, end: undefined, usedMax: null }
    }
    const usedMax = Math.max(...valid.map((w) => w.usedPercent ?? 0))
    const parts = valid.slice(0, 3).map((w) => {
      const val = formatPercent(
        cfg.percentMode === 'used' ? w.usedPercent : 100 - (w.usedPercent ?? 0),
      )
      const cd = formatShortCountdown(w.resetAt, now)
      return `${shortGeminiModelLabel(w.scope)} ${val}${cd ? ` (${cd})` : ''}`
    })
    const first = valid[0]
    const firstVal = formatPercent(
      cfg.percentMode === 'used' ? first.usedPercent : 100 - (first.usedPercent ?? 0),
    )
    return {
      summary: parts.join(' · '),
      end: `${shortGeminiModelLabel(first.scope)} ${firstVal}`,
      usedMax,
    }
  }

  const w5 = q.windows.find((w) => w.id === '5h')
  const ww = q.windows.find((w) => w.id === 'week')
  const valid5 = isWindowValid(w5, q, cfg, now) && w5 && w5.usedPercent !== null
  const validW = isWindowValid(ww, q, cfg, now) && ww && ww.usedPercent !== null
  if (!valid5 && !validW) {
    return { summary: q.error ? q.error : null, end: undefined, usedMax: null }
  }
  const val5 =
    valid5 && w5 && w5.usedPercent !== null
      ? formatPercent(cfg.percentMode === 'used' ? w5.usedPercent : 100 - w5.usedPercent)
      : '—'
  const valW =
    validW && ww && ww.usedPercent !== null
      ? formatPercent(cfg.percentMode === 'used' ? ww.usedPercent : 100 - ww.usedPercent)
      : '—'
  const cd5 = valid5 && w5 ? formatShortCountdown(w5.resetAt, now) : null
  const cdW = validW && ww ? formatShortCountdown(ww.resetAt, now) : null
  const usedMax = Math.max(
    valid5 && w5 && w5.usedPercent !== null ? w5.usedPercent : 0,
    validW && ww && ww.usedPercent !== null ? ww.usedPercent : 0,
  )
  return {
    summary: `5h ${val5}${cd5 ? ` (${cd5})` : ''} · 1w ${valW}${cdW ? ` (${cdW})` : ''}`,
    end: `${val5} / ${valW}`,
    usedMax,
  }
}

/**
 * Formats one account option label for the PluginHome account checkboxes.
 * @param {CpaAccount} acc
 * @param {AccountQuotaState | undefined} q
 * @param {PluginConfig} cfg
 * @param {number} now
 * @param {boolean} zh
 * @returns {string}
 */
function formatAccountChoiceLabel(acc, q, cfg, now, zh) {
  const tags = []
  const plan = formatPlanBadge(q?.planType ?? null)
  if (plan) tags.push(plan)
  const info = formatAccountQuotaSummary(acc, q, cfg, now, zh)
  if (info.usedMax !== null && info.end) {
    tags.push(acc.provider === 'gemini' ? info.end : `5h / 1w ${info.end}`)
  } else if (q?.error) {
    tags.push(q.rateLimited ? '429' : zh ? '异常' : 'Error')
  }
  return tags.length > 0 ? `${acc.label}（${tags.join(' · ')}）` : acc.label
}

/**
 * @param {string} locale
 * @returns {Promise<ListViewData>}
 */
async function buildAccountsView(locale) {
  const zh = isZh(locale)
  const cfg = await loadConfig()
  const parsedUrl = parseHttpUrl(cfg.cpaUrl)
  if (!parsedUrl || !cfg.cpaKey) {
    return {
      rows: [],
      empty: {
        title: zh ? '尚未配置 CPA 连接' : 'CPA connection not configured',
        description: zh
          ? '请在 Marketplace 的本插件页面填写「CPA 服务地址」和「CPA 管理密钥」。'
          : 'Enter your CPA server URL and management key on this plugin page in Marketplace.',
      },
    }
  }

  const now = Date.now()
  await refreshData({ now })
  const prefs = await loadPrefs()
  const channels = activeChannelsInCpa()

  const modeLabel =
    cfg.aggregationMode === 'sum'
      ? zh
        ? '累加'
        : 'Sum'
      : cfg.aggregationMode === 'single'
        ? zh
          ? '单账号'
          : 'Single'
        : zh
          ? '平均'
          : 'Average'
  const pctLabel = cfg.percentMode === 'used' ? (zh ? '已用' : 'Used') : zh ? '剩余' : 'Left'

  /** @type {ListGroup[]} */
  const groups = [{ id: 'summary', title: zh ? '各渠道当前汇总' : 'Channel Summaries' }]
  /** @type {ViewRow[]} */
  const rows = []

  let totalIncluded = 0
  /** @type {ViewRow[]} */
  const includedRows = []
  /** @type {ViewRow[]} */
  const excludedRows = []

  for (const ch of channels) {
    const agg = computeChannelAggregate(ch, cfg, prefs, now)
    totalIncluded += agg.dedupedAccounts.length
    const chName = channelDisplayName(ch)
    const tightestUsed = channelTightestUsed(agg)
    const hasAny = channelHasAnyQuota(agg)

    /** @type {ViewBadge[]} */
    const summaryBadges = [
      { text: chName, tone: 'info' },
      { text: modeLabel, tone: 'neutral' },
      { text: pctLabel, tone: 'neutral' },
    ]
    if (runtimeState.matchedProvider) {
      summaryBadges.push({
        text: `${zh ? '已关联' : 'Linked'}: ${runtimeState.matchedProvider.name}`,
        tone: 'success',
      })
    }
    if (runtimeState.lastError) {
      summaryBadges.push({ text: zh ? '连接异常' : 'Error', tone: 'danger' })
    }

    let subtitle
    if (runtimeState.lastError) {
      subtitle = runtimeState.lastError
    } else if (ch === 'gemini') {
      subtitle =
        agg.modelWindows.length > 0
          ? agg.modelWindows
              .slice(0, 4)
              .map(
                (w) =>
                  `${w.scope}：${formatWindowMetric(w, cfg.aggregationMode, cfg.percentMode)}（${formatLongCountdown(w.resetAt, now, zh)}，有效 ${w.count}/${w.total}）`,
              )
              .join('\n')
          : zh
            ? `暂无有效模型额度（参与 ${agg.dedupedAccounts.length}/${agg.allAccounts.length} 号）`
            : `No active model quotas (${agg.dedupedAccounts.length}/${agg.allAccounts.length} accounts)`
    } else {
      subtitle = zh
        ? `5h：${formatLongCountdown(agg.fiveHour.resetAt, now, true)}（有效 ${agg.fiveHour.count}/${agg.fiveHour.total}）\n1w：${formatLongCountdown(agg.week.resetAt, now, true)}（有效 ${agg.week.count}/${agg.week.total}）`
        : `5h: ${formatLongCountdown(agg.fiveHour.resetAt, now, false)} (${agg.fiveHour.count}/${agg.fiveHour.total})\n1w: ${formatLongCountdown(agg.week.resetAt, now, false)} (${agg.week.count}/${agg.week.total})`
    }

    rows.push({
      id: `summary-${ch}`,
      group: 'summary',
      icon: 'chart',
      title: `${chName} · ${formatChannelSummaryInline(agg, cfg, zh)}`,
      subtitle,
      badges: summaryBadges.slice(0, 4),
      ...(hasAny && tightestUsed !== null
        ? {
            progress: {
              done:
                cfg.percentMode === 'used'
                  ? Math.round(tightestUsed)
                  : Math.round(100 - tightestUsed),
              total: 100,
              tone: toneFromUsed(tightestUsed),
            },
          }
        : {}),
      actions: [
        {
          id: 'refresh',
          label: zh ? '立即刷新' : 'Refresh now',
          icon: 'reload',
        },
      ],
    })

    for (const acc of agg.allAccounts) {
      const q = runtimeState.quotas[acc.id]
      const sel = evaluateAccountSelection(acc, q, cfg, prefs)
      const info = formatAccountQuotaSummary(acc, q, cfg, now, zh)

      /** @type {ViewBadge[]} */
      const badges = [{ text: chName, tone: 'info' }]
      const planBadge = formatPlanBadge(q?.planType ?? null)
      if (planBadge) {
        badges.push({ text: planBadge, tone: planBadge === 'Free' ? 'neutral' : 'info' })
      }
      if (cfg.aggregationMode === 'single' && agg.focusAccount?.id === acc.id) {
        badges.push({ text: zh ? '当前焦点' : 'Focus', tone: 'success' })
      }
      if (sel.reason === 'disabled') {
        badges.push({ text: zh ? 'CPA 已禁用' : 'Disabled', tone: 'neutral' })
      } else if (sel.reason === 'free') {
        badges.push({ text: zh ? '自动排除' : 'Auto-excluded', tone: 'neutral' })
      } else if (sel.reason === 'manual_exclude') {
        badges.push({ text: zh ? '已手动排除' : 'Excluded', tone: 'neutral' })
      }
      if (q?.error) {
        badges.push({ text: q.rateLimited ? '429' : zh ? '异常' : 'Error', tone: 'danger' })
      }

      /** @type {ViewAction[]} */
      const rowActions = []
      if (!acc.disabled) {
        rowActions.push({
          id: sel.included ? `exclude:${acc.id}` : `include:${acc.id}`,
          label: sel.included
            ? zh
              ? '从统计中排除'
              : 'Exclude from aggregation'
            : zh
              ? '纳入统计'
              : 'Include in aggregation',
          icon: sel.included ? 'trash' : 'check',
        })
        rowActions.push({
          id: `focus:${ch}:${acc.id}`,
          label: zh ? `设为 ${chName} 单账号焦点` : `Set as ${chName} focus`,
          icon: 'star',
        })
      }

      /** @type {ViewRow} */
      const row = {
        id: `acc-${acc.id}`,
        group: sel.included ? 'included' : 'excluded',
        icon: sel.included ? 'check' : 'user',
        title: acc.label,
        subtitle: info.summary || (zh ? '尚未拉取额度' : 'Not fetched yet'),
        badges: badges.slice(0, 4),
        end: info.end,
        ...(info.usedMax !== null
          ? {
              progress: {
                done:
                  cfg.percentMode === 'used'
                    ? Math.round(info.usedMax)
                    : Math.round(100 - info.usedMax),
                total: 100,
                tone: toneFromUsed(info.usedMax),
              },
            }
          : {}),
        ...(rowActions.length > 0 ? { actions: rowActions } : {}),
      }

      if (sel.included) includedRows.push(row)
      else excludedRows.push(row)
    }
  }

  if (includedRows.length > 0) {
    groups.push({
      id: 'included',
      title: zh ? '参与统计的账号（点击可排除）' : 'Included accounts (click to exclude)',
      end: String(includedRows.length),
    })
  }
  if (excludedRows.length > 0) {
    groups.push({
      id: 'excluded',
      title: zh
        ? '未参与 / 已排除 / 禁用账号（点击可纳入）'
        : 'Excluded / Free / Disabled (click to include)',
      end: String(excludedRows.length),
    })
  }

  rows.push(...includedRows, ...excludedRows)

  /** @type {ViewAction[]} */
  const viewActions = [
    { id: 'refresh', label: zh ? '立即刷新' : 'Refresh', icon: 'reload', primary: true },
    { id: 'probe-all', label: zh ? '探测全部账号' : 'Probe all accounts', icon: 'search' },
  ]
  if (Object.keys(prefs.overrides).length > 0) {
    viewActions.push({
      id: 'reset-overrides',
      label: zh ? '恢复自动筛选' : 'Reset manual picks',
      icon: 'settings',
    })
  }

  return {
    scope: [
      `${zh ? '模式' : 'Mode'}: ${modeLabel}`,
      `${zh ? '参与' : 'Active'}: ${totalIncluded}/${runtimeState.accounts.length}`,
    ],
    groups,
    rows,
    actions: viewActions,
    refreshSeconds: 60,
    empty: {
      title: zh
        ? 'CPA 中未找到 Codex / Claude / Gemini 账号'
        : 'No Codex, Claude, or Gemini accounts found in CPA',
      description: zh
        ? '请确认 CPA 管理后台已接入 Codex、Claude 或 Gemini CLI 渠道账号。'
        : 'Make sure at least one Codex, Claude, or Gemini CLI account is configured in CPA.',
    },
  }
}

/**
 * Builds the PluginHome page: live multi-channel status + Plan Ring hint + per-channel checkboxes.
 * @param {string} locale
 * @returns {Promise<PageViewData>}
 */
async function buildStatusView(locale) {
  const zh = isZh(locale)
  const cfg = await loadConfig()
  const parsedUrl = parseHttpUrl(cfg.cpaUrl)
  const configured = Boolean(parsedUrl && cfg.cpaKey)

  if (configured) {
    await refreshData({ now: Date.now() })
  }

  const prefs = await loadPrefs()
  const now = Date.now()
  const channels = activeChannelsInCpa()

  /** @type {PageBlock[]} */
  const blocks = []

  if (runtimeState.lastError) {
    blocks.push({
      type: 'notice',
      tone: 'danger',
      title: zh ? 'CPA 连接异常' : 'CPA connection error',
      text: runtimeState.lastError,
    })
  } else if (!configured) {
    blocks.push({
      type: 'notice',
      tone: 'warning',
      title: zh ? '待配置 CPA 连接' : 'CPA setup needed',
      text: zh
        ? '请在下方「CPA 连接」填写服务地址与管理密钥。'
        : 'Enter your CPA server URL and management key in the settings below.',
    })
  } else {
    blocks.push({
      type: 'notice',
      tone: 'info',
      title: zh ? '如何开启左下角用量主圆环' : 'How to enable the bottom-left Plan Ring',
      text: zh
        ? '由于 Kettu 限制插件不能代开主圆环开关，请前往左侧「用量」页，在「CLIProxyAPI 用量显示」右上角打开一次「计入主圆环」即可永久生效。'
        : 'Plugins cannot toggle the Plan Ring switch automatically. Open Kettu Usage page once and enable "Include in ring" on the CLIProxyAPI Usage Display section.',
    })
  }

  /** @type {Array<{ label: string; value: string; tone?: UiTone }>} */
  const statusItems = [
    {
      label: zh ? '连接状态' : 'Connection',
      value: !configured
        ? zh
          ? '待配置'
          : 'Setup needed'
        : runtimeState.lastError
          ? zh
            ? '异常'
            : 'Error'
          : zh
            ? '已连接'
            : 'Connected',
      tone: !configured ? 'warning' : runtimeState.lastError ? 'danger' : 'success',
    },
    {
      label: zh ? '关联模型服务商' : 'Linked Provider',
      value: runtimeState.matchedProvider
        ? `${runtimeState.matchedProvider.name} (${runtimeState.matchedProvider.id})`
        : zh
          ? '未匹配到同源服务商'
          : 'No matching origin',
    },
  ]

  let totalIncluded = 0
  for (const ch of channels) {
    const agg = computeChannelAggregate(ch, cfg, prefs, now)
    totalIncluded += agg.dedupedAccounts.length
    const chName = channelDisplayName(ch)
    statusItems.push({
      label: zh ? `${chName} 汇总` : `${chName} summary`,
      value: `${formatChannelSummaryInline(agg, cfg, zh)}（${agg.dedupedAccounts.length}/${agg.allAccounts.length}）`,
    })
  }

  if (channels.length === 0 && configured && !runtimeState.lastError) {
    statusItems.push({
      label: zh ? '已发现账号' : 'Accounts',
      value: zh ? '未找到 Codex / Claude / Gemini 账号' : 'No supported accounts found',
    })
  } else if (channels.length > 0) {
    statusItems.push({
      label: zh ? '参与统计总计' : 'Included total',
      value: zh
        ? `${totalIncluded} / ${runtimeState.accounts.length} 个账号`
        : `${totalIncluded} / ${runtimeState.accounts.length} accounts`,
    })
  }

  blocks.push({
    type: 'fields',
    title: zh ? '当前状态' : 'Status',
    items: statusItems,
  })

  if (configured && channels.length > 0) {
    /** @type {PageFormField[]} */
    const formFields = []

    for (const ch of channels) {
      const agg = computeChannelAggregate(ch, cfg, prefs, now)
      const enabled = agg.allAccounts.filter((a) => !a.disabled)
      if (enabled.length === 0) continue
      const chName = channelDisplayName(ch)
      const options = enabled.slice(0, 50).map((acc) => ({
        value: acc.id,
        label: formatAccountChoiceLabel(acc, runtimeState.quotas[acc.id], cfg, now, zh),
      }))
      const selected = enabled
        .filter((acc) => evaluateAccountSelection(acc, runtimeState.quotas[acc.id], cfg, prefs).included)
        .map((acc) => acc.id)

      formFields.push({
        key: `selected_${ch}`,
        type: 'choices',
        label: zh ? `参与统计的 ${chName} 账号` : `${chName} accounts included in aggregation`,
        description: zh
          ? '取消勾选不需要或未开通订阅的账号，被排除的账号不再发查询请求。'
          : 'Uncheck idle or unsubscribed accounts to exclude them from polling and averages.',
        options,
        value: selected,
      })

      if (cfg.aggregationMode === 'single') {
        formFields.push({
          key: `focus_${ch}`,
          type: 'choice',
          label: zh ? `${chName} 单账号焦点` : `${chName} focus account (Single mode)`,
          options,
          value: agg.focusAccount?.id ?? enabled[0]?.id ?? '',
        })
      }
    }

    if (formFields.length > 0) {
      blocks.push({
        type: 'form',
        id: 'account-picker',
        title: zh ? '选择参与统计的账号' : 'Select accounts',
        fields: formFields,
        submit: {
          id: 'save-accounts',
          label: zh ? '保存账号选择' : 'Save selection',
          icon: 'check',
          primary: true,
        },
        actions: [
          {
            id: 'reset-overrides',
            label: zh ? '恢复自动筛选' : 'Reset to auto',
            icon: 'settings',
          },
        ],
      })
    }
  }

  blocks.push({
    type: 'buttons',
    actions: [
      {
        id: 'refresh',
        label: zh ? '立即刷新用量' : 'Refresh now',
        icon: 'reload',
      },
      {
        id: 'open-accounts',
        label: zh ? '查看各账号详细倒计时' : 'Open detailed account panel',
        icon: 'list',
        open: { view: 'accounts' },
      },
    ],
  })

  return { blocks }
}

// ---------------------------------------------------------------------------
// Lifecycle listeners & hooks
// ---------------------------------------------------------------------------

kettu.on('quota.read', async (req) => {
  return await buildExternalQuotaResponse(req.now || Date.now(), req.force === true)
})

kettu.on('slot.item', async (req) => {
  if (req.id !== 'cpa-quota') return null
  return await buildStatusBarItem(req.session, req.locale)
})

kettu.on('view.data', async (req) => {
  if (req.view === 'accounts') return await buildAccountsView(req.locale)
  if (req.view === 'status') return await buildStatusView(req.locale)
  return undefined
})

kettu.on('view.action', async (req) => {
  const zh = isZh(req.locale)
  if (req.action === 'refresh') {
    await refreshData({ force: true, now: Date.now() })
    await kettu.call('quota.invalidate').catch(() => null)
    await kettu.call('views.refresh').catch(() => null)
    return {
      notice: runtimeState.lastError
        ? zh
          ? `刷新失败：${runtimeState.lastError}`
          : `Refresh failed: ${runtimeState.lastError}`
        : zh
          ? '已刷新 CLIProxyAPI 用量。'
          : 'Refreshed CLIProxyAPI usage.',
    }
  }

  if (req.action === 'probe-all') {
    await refreshData({ force: true, probeAll: true, now: Date.now() })
    await kettu.call('quota.invalidate').catch(() => null)
    await kettu.call('views.refresh').catch(() => null)
    return {
      notice: zh
        ? `已探测全部 ${runtimeState.accounts.length} 个账号。`
        : `Probed all ${runtimeState.accounts.length} accounts.`,
    }
  }

  if (req.action === 'save-accounts') {
    const prefs = await loadPrefs()
    /** @type {Record<string, 'include' | 'exclude'>} */
    const nextOverrides = { ...prefs.overrides }
    /** @type {Partial<Record<ChannelProvider, string>>} */
    const nextFocusIds = { ...prefs.focusIds }
    let totalPicked = 0

    for (const ch of CHANNELS) {
      const fieldKey = `selected_${ch}`
      if (req.values && Object.prototype.hasOwnProperty.call(req.values, fieldKey)) {
        const rawSelected = req.values[fieldKey]
        const picked = new Set(
          Array.isArray(rawSelected) ? rawSelected.filter((v) => typeof v === 'string') : [],
        )
        totalPicked += picked.size
        for (const acc of runtimeState.accounts) {
          if (acc.provider !== ch || acc.disabled) continue
          nextOverrides[acc.id] = picked.has(acc.id) ? 'include' : 'exclude'
        }
      }
      const focusKey = `focus_${ch}`
      const rawFocus = req.values?.[focusKey]
      if (typeof rawFocus === 'string' && rawFocus.trim() !== '') {
        nextFocusIds[ch] = rawFocus.trim()
      }
    }

    await savePrefs({ overrides: nextOverrides, focusIds: nextFocusIds })
    await refreshData({ now: Date.now() })
    await kettu.call('quota.invalidate').catch(() => null)
    await kettu.call('views.refresh').catch(() => null)
    return {
      notice: zh
        ? `已保存：当前共选中 ${totalPicked} 个账号参与统计。`
        : `Saved: ${totalPicked} accounts selected.`,
    }
  }

  if (req.action === 'reset-overrides') {
    const prefs = await loadPrefs()
    await savePrefs({ ...prefs, overrides: {} })
    await kettu.call('quota.invalidate').catch(() => null)
    await kettu.call('views.refresh').catch(() => null)
    return {
      notice: zh
        ? '已恢复自动筛选（自动排除 Free 账号）。'
        : 'Reset to automatic account filtering.',
    }
  }

  if (req.action.startsWith('exclude:') || req.action.startsWith('include:')) {
    const isExclude = req.action.startsWith('exclude:')
    const accountId = req.action.slice(8)
    const prefs = await loadPrefs()
    const nextOverrides = {
      ...prefs.overrides,
      [accountId]: /** @type {'include' | 'exclude'} */ (isExclude ? 'exclude' : 'include'),
    }
    await savePrefs({ ...prefs, overrides: nextOverrides })
    if (!isExclude) {
      await refreshData({ now: Date.now() })
    }
    await kettu.call('quota.invalidate').catch(() => null)
    await kettu.call('views.refresh').catch(() => null)
    return {
      notice: isExclude
        ? zh
          ? '已从统计中排除该账号。'
          : 'Excluded account from aggregation.'
        : zh
          ? '已将该账号纳入统计。'
          : 'Included account in aggregation.',
    }
  }

  if (req.action.startsWith('focus:')) {
    const rest = req.action.slice(6)
    const colon = rest.indexOf(':')
    /** @type {ChannelProvider | null} */
    let provider = null
    let accountId = rest
    if (colon > 0) {
      provider = normalizeChannelProvider(rest.slice(0, colon))
      accountId = rest.slice(colon + 1)
    }
    if (!provider) {
      provider = runtimeState.accounts.find((a) => a.id === accountId)?.provider ?? 'codex'
    }
    const prefs = await loadPrefs()
    await savePrefs({
      ...prefs,
      focusIds: { ...prefs.focusIds, [provider]: accountId },
    })
    await kettu.call('quota.invalidate').catch(() => null)
    await kettu.call('views.refresh').catch(() => null)
    return {
      notice: zh
        ? `已设为 ${channelDisplayName(provider)} 单账号模式焦点。`
        : `Set as ${channelDisplayName(provider)} focus account.`,
    }
  }

  return undefined
})

kettu.on('action.run', async (req) => {
  const locale = await kettu.call('app.locale')
  const zh = isZh(locale)

  if (req.action === 'manage') {
    return { open: { view: 'accounts' } }
  }

  if (req.action === 'refresh') {
    await refreshData({ force: true, now: Date.now() })
    await kettu.call('quota.invalidate').catch(() => null)
    await kettu.call('views.refresh').catch(() => null)
    if (runtimeState.lastError) {
      return {
        error: zh ? `刷新失败：${runtimeState.lastError}` : `Refresh failed: ${runtimeState.lastError}`,
      }
    }
    return { notice: zh ? '已刷新 CLIProxyAPI 用量。' : 'Refreshed CLIProxyAPI usage.' }
  }

  if (req.action === 'test') {
    const cfg = await loadConfig()
    const parsedUrl = parseHttpUrl(cfg.cpaUrl)
    if (!parsedUrl || !cfg.cpaKey) {
      return {
        error: zh
          ? '请先在插件设置中填写 CPA 服务地址与管理密钥。'
          : 'Please configure CPA server URL and management key first.',
      }
    }
    try {
      const raw = await cpaRequest(parsedUrl.baseUrl, AUTH_FILES_ENDPOINT, cfg.cpaKey, null)
      const accounts = parseSupportedAccounts(raw)
      const counts = CHANNELS.map((ch) => ({
        name: channelDisplayName(ch),
        count: accounts.filter((a) => a.provider === ch).length,
      })).filter((c) => c.count > 0)
      const countSummary =
        counts.length > 0
          ? counts.map((c) => `${c.name} ${c.count}`).join(' / ')
          : zh
            ? '0 个受支持账号'
            : '0 supported accounts'
      const provider = await findMatchingProvider(parsedUrl.origin)
      const providerHint = provider
        ? zh
          ? `，已自动关联模型服务商 ${provider.name}`
          : `, auto-linked provider ${provider.name}`
        : ''
      return {
        notice: zh
          ? `连接成功：发现 ${countSummary}${providerHint}。`
          : `Connected: found ${countSummary}${providerHint}.`,
      }
    } catch (err) {
      const detail = redact(err instanceof Error ? err.message : String(err), cfg.cpaKey)
      return { error: zh ? `连接失败：${detail}` : `Connection failed: ${detail}` }
    }
  }

  return undefined
})

kettu.on('settings.changed', async (ev) => {
  if (ev.key === 'cpaUrl' || ev.key === 'cpaKey') {
    runtimeState.accountsAt = 0
    runtimeState.accountAttemptAt = 0
    runtimeState.authBlockedUntil = 0
    runtimeState.lastError = null
    runtimeState.hydrated = false
  }
  await kettu.call('quota.invalidate').catch(() => null)
  await kettu.call('views.refresh').catch(() => null)
})
