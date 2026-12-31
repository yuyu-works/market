// @ts-check
/// <reference path="../node_modules/@kettuai/plugin-api/index.d.ts" />

/**
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').FetchInit} FetchInit
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').FetchResponse} FetchResponse
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').DetailViewData} DetailViewData
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').PageViewData} PageViewData
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').PageBlock} PageBlock
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').ViewBadge} ViewBadge
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendLayer} PluginMemoryLayer
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendErrorCode} PluginMemoryErrorCode
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendScope} PluginMemoryScope
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendSource} PluginMemorySource
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendDraft} PluginMemoryDraft
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendEntry} PluginMemoryEntry
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendStatusResult} PluginMemoryBackendStatus
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendSessionContextRequest} PluginMemoryBackendSessionContextRequest
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendContextEntry} PluginMemoryBackendSessionContextEntry
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendSessionContextResult} PluginMemoryBackendSessionContextResult
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendListRequest} PluginMemoryBackendListRequest
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendListResult} PluginMemoryBackendListResult
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendGetRequest} PluginMemoryBackendGetRequest
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendCreateRequest} PluginMemoryBackendCreateRequest
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendWriteResult} PluginMemoryBackendWriteResult
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendUpdateRequest} PluginMemoryBackendUpdateRequest
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendDeleteRequest} PluginMemoryBackendDeleteRequest
 * @typedef {import('../node_modules/@kettuai/plugin-api/index.d.ts').MemoryBackendDeleteResult} PluginMemoryBackendDeleteResult
 */

// Hindsight pluggable memory backend, reflect tool, nebula graph & mental models plugin for Kettu.
// Supports Hindsight Cloud (https://api.hindsight.ai) and self-hosted Hindsight servers.
// Runs strictly inside Kettu's QuickJS WebAssembly sandbox (no Node/Web globals).

'use strict'

const DEFAULT_ENDPOINT = 'https://api.hindsight.ai'
const HINDSIGHT_CLOUD_HOST = 'api.hindsight.ai'
const DEFAULT_BANK_ID = 'default'
const DEFAULT_BANK_TEMPLATE = 'kettu-{layer}-{scope}'
const DEFAULT_CONTEXT_LIMIT = 20
const DEFAULT_RECALL_BUDGET = 'mid'
const DEFAULT_RECALL_TYPES = 'all'
const DEFAULT_RECALL_MIN_SCORE = 0.2

const PROJECT_TAG_PREFIX = 'project:'
const BOT_TAG_PREFIX = 'bot:'

const MEMORY_ID_RE = /^[A-Za-z0-9._:/-]{1,128}$/
const PATH_TRAVERSAL_RE = /(?:^|\/)\.\.(?:\/|$)/
const WINDOWS_ABS_PATH_RE = /^[A-Za-z]:[\\/]|^\\\\/
const UNSAFE_HEADER_RE = /[\r\n\u0000-\u001f\u007f]/

const MAX_TITLE_CHARS = 80
const MAX_DESCRIPTION_CHARS = 200
const MAX_BODY_CHARS = 8000
const MAX_SOURCE_CHARS = 128
const MAX_SUMMARY_CHARS = 500
const MAX_ERROR_MESSAGE_CHARS = 500
const MAX_LIST_LIMIT = 100
const MAX_GRAPH_LIMIT = 400
const MAX_GRAPH_EDGES = 1500
const MAX_STREAM_CHARS = 8 * 1024 * 1024

const DEFAULT_FETCH_TIMEOUT_MS = 15000
const STATUS_FETCH_TIMEOUT_MS = 4500
const CONTEXT_FETCH_TIMEOUT_MS = 1400
const MIN_RETRY_TIMEOUT_MS = 1000
const GRAPH_FETCH_TIMEOUT_MS = 25000
const TOOL_REFLECT_TIMEOUT_MS = 28000
const UI_REFLECT_TIMEOUT_MS = 90000

/** @type {{ ok: boolean; at: number; summary: string; elapsedMs?: number; stats?: Record<string, unknown> | null } | null} */
let lastCheckResult = null

// ---------------------------------------------------------------------------
// Structured error helper
// ---------------------------------------------------------------------------

class HindsightError extends Error {
  /**
   * @param {PluginMemoryErrorCode} code
   * @param {string} message
   * @param {number} [status]
   */
  constructor(code, message, status) {
    super(code + ': ' + message)
    this.name = 'HindsightError'
    this.code = code
    this.rawMessage = message
    this.status = status
  }
}

/**
 * @param {string} text
 * @param {string | null | undefined} secret
 * @returns {string}
 */
function redactSecret(text, secret) {
  if (!secret || secret.length < 4 || !text) return text
  return text.split(secret).join('[REDACTED]')
}

/**
 * @param {unknown} err
 * @param {string | null} [secretToRedact]
 * @returns {HindsightError}
 */
function toHindsightError(err, secretToRedact) {
  if (err instanceof HindsightError) return err
  let msg = err instanceof Error ? err.message : String(err || 'Unknown error')
  if (secretToRedact) {
    msg = redactSecret(msg, secretToRedact)
  }
  if (/timeout|timed out|abort|超时/i.test(msg)) {
    return new HindsightError('timeout', msg)
  }
  if (/not among the domains|permission|origin/i.test(msg)) {
    return new HindsightError('needs_setup', msg)
  }
  return new HindsightError('failed', msg)
}

/**
 * Detects transient socket/TLS disconnects (such as a cold proxy tunnel or keep-alive reset)
 * that are safe to retry once on idempotent GET requests.
 * @param {unknown} err
 * @returns {boolean}
 */
function isTransientDisconnectError(err) {
  const msg = err instanceof Error ? err.message : String(err || '')
  if (!msg) return false
  if (
    /timeout|timed out|abort|超时|not among the domains|permission|origin|larger than|256\s*kb|econnrefused|enotfound|certificate/i.test(
      msg,
    )
  ) {
    return false
  }
  return /socket disconnected|before secure tls|econnreset|socket hang up|epipe|unexpected eof|connection reset|closed before|premature close|broken pipe/i.test(
    msg,
  )
}

// ---------------------------------------------------------------------------
// Pure-JS text, UTF-8 byte length, and URL helpers (QuickJS Wasm safe)
// ---------------------------------------------------------------------------

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** @param {string} value @returns {boolean} */
function hasUnsafeChars(value) {
  return UNSAFE_HEADER_RE.test(value)
}

/**
 * Counts UTF-8 byte length without TextEncoder or Buffer.
 * @param {string} str
 * @returns {number}
 */
function utf8ByteLength(str) {
  let bytes = 0
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code < 0x80) {
      bytes += 1
    } else if (code < 0x800) {
      bytes += 2
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4
        i++
      } else {
        bytes += 3
      }
    } else {
      bytes += 3
    }
  }
  return bytes
}

/**
 * Slices a string to at most `max` UTF-16 code units without splitting a surrogate pair.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function safeSlice(text, max) {
  if (text.length <= max) return text
  if (max <= 0) return ''
  let end = max
  const last = text.charCodeAt(end - 1)
  if (last >= 0xd800 && last <= 0xdbff) {
    end -= 1
  }
  return text.slice(0, end)
}

/**
 * Truncates text cleanly with an ellipsis when longer than `max`.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function truncateClean(text, max) {
  if (text.length <= max) return text
  if (max <= 1) return safeSlice(text, max)
  const budget = max - 1
  const raw = safeSlice(text, budget)
  const lastSpace = raw.lastIndexOf(' ')
  if (lastSpace >= Math.floor(budget * 0.55)) {
    return raw.slice(0, lastSpace).trimEnd() + '…'
  }
  return raw.trimEnd() + '…'
}

/**
 * Collapses whitespace/newlines to a single line and enforces a hard max length.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function oneLine(text, max) {
  const collapsed = String(text || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return truncateClean(collapsed, max)
}

/**
 * Normalizes line endings and clamps body length.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function clampBody(text, max) {
  const normalized = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()
  return safeSlice(normalized, max)
}

/**
 * @typedef {{
 *   scheme: 'http' | 'https'
 *   hostname: string
 *   port: string
 *   host: string
 *   origin: string
 *   basePath: string
 *   rootPath: string
 *   isCloud: boolean
 *   normalizedFromMcp: boolean
 * }} ParsedEndpoint
 */

/**
 * Parses an HTTP/HTTPS endpoint URL without relying on the Web URL global.
 * @param {string} raw
 * @returns {ParsedEndpoint}
 */
function parseEndpointUrl(raw) {
  const trimmed = String(raw || '').trim()
  if (trimmed.indexOf('\\') !== -1 || trimmed.indexOf('?') !== -1 || trimmed.indexOf('#') !== -1) {
    throw new HindsightError(
      'invalid_params',
      'Hindsight Endpoint URL must not contain backslashes, query strings, or fragments.',
    )
  }
  const match = /^(https?):\/\/([^/?#\\]+)([^?#\\]*)$/i.exec(trimmed)
  if (!match) {
    throw new HindsightError(
      'invalid_params',
      'Invalid Hindsight Endpoint URL. Expected http:// or https:// followed by a host.',
    )
  }
  const scheme = /** @type {'http' | 'https'} */ (match[1].toLowerCase())
  const authority = match[2]
  if (authority.indexOf('@') !== -1) {
    throw new HindsightError(
      'invalid_params',
      'Hindsight Endpoint URL must not contain embedded userinfo credentials.',
    )
  }

  let hostname = ''
  let port = ''
  if (authority.startsWith('[')) {
    const closeIdx = authority.indexOf(']')
    if (closeIdx === -1) {
      throw new HindsightError('invalid_params', 'Invalid IPv6 host in Hindsight Endpoint URL.')
    }
    hostname = authority.slice(0, closeIdx + 1).toLowerCase()
    const rest = authority.slice(closeIdx + 1)
    if (rest.startsWith(':')) port = rest.slice(1)
    else if (rest !== '') {
      throw new HindsightError('invalid_params', 'Invalid host in Hindsight Endpoint URL.')
    }
  } else {
    const colonIdx = authority.lastIndexOf(':')
    if (colonIdx !== -1) {
      hostname = authority.slice(0, colonIdx).toLowerCase()
      port = authority.slice(colonIdx + 1)
    } else {
      hostname = authority.toLowerCase()
    }
  }

  if (!hostname || hasUnsafeChars(hostname) || /\s/.test(hostname)) {
    throw new HindsightError('invalid_params', 'Missing or invalid host in Hindsight Endpoint URL.')
  }
  if (port !== '' && (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)) {
    throw new HindsightError('invalid_params', 'Invalid port in Hindsight Endpoint URL.')
  }

  const isDefaultPort =
    (scheme === 'https' && port === '443') || (scheme === 'http' && port === '80')
  const normalizedPort = isDefaultPort ? '' : port
  const host = normalizedPort ? hostname + ':' + normalizedPort : hostname
  const origin = scheme + '://' + host

  const rawPath = (match[3] || '').replace(/\/+$/, '')
  const segments = rawPath.split('/').filter(Boolean)
  for (let i = 0; i < segments.length; i++) {
    if (segments[i] === '.' || segments[i] === '..') {
      throw new HindsightError(
        'invalid_params',
        'Hindsight Endpoint URL path must not contain "." or ".." segments.',
      )
    }
  }
  const basePath = rawPath === '' || rawPath === '/' ? '' : rawPath
  // Strip trailing /mcp (or /mcp/<bank>) and /v1 or /v1/default so REST API routes resolve cleanly.
  const withoutMcp = basePath.replace(/\/mcp(?:\/[^/]+)?$/i, '')
  const normalizedFromMcp = withoutMcp !== basePath
  const rootPath = withoutMcp.replace(/\/v1(?:\/default)?$/i, '')
  const isCloud = hostname === HINDSIGHT_CLOUD_HOST

  return {
    scheme,
    hostname,
    port: normalizedPort,
    host,
    origin,
    basePath,
    rootPath,
    isCloud,
    normalizedFromMcp,
  }
}

/**
 * Builds an RFC 3986 query string supporting scalar and repeated array parameters.
 * @param {Record<string, string | number | boolean | string[] | undefined | null>} params
 * @returns {string}
 */
function buildQueryString(params) {
  /** @type {string[]} */
  const parts = []
  const keys = Object.keys(params)
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]
    const v = params[k]
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(v)) {
      for (let j = 0; j < v.length; j++) {
        const item = v[j]
        if (item !== undefined && item !== null && item !== '') {
          parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(item)))
        }
      }
    } else {
      parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)))
    }
  }
  return parts.length > 0 ? '?' + parts.join('&') : ''
}

// ---------------------------------------------------------------------------
// Configuration reading & validation
// ---------------------------------------------------------------------------

/**
 * @typedef {{
 *   endpoint: ParsedEndpoint
 *   apiKey: string | null
 *   bankStrategy: 'single_bank_tagged' | 'per_scope_bank'
 *   bankId: string
 *   bankIdTemplate: string
 *   botTagMapRaw: string
 *   botTagMap: Record<string, string[]>
 *   botMappedTags: Record<string, boolean>
 *   recallBudget: 'low' | 'mid' | 'high'
 *   recallTypes: string[] | null
 *   recallTypesRaw: string
 *   contextLimit: number
 *   recallMinScore: number
 * }} HindsightConfig
 */

/**
 * Validates a Hindsight bank ID (no slashes, no control chars, <= 128 chars).
 * @param {string} raw
 * @param {string} [fieldLabel]
 * @returns {string}
 */
function validateBankId(raw, fieldLabel) {
  const id = String(raw || '').trim()
  const label = fieldLabel || 'Bank ID'
  if (!id) {
    throw new HindsightError('needs_setup', label + ' is not configured.')
  }
  if (hasUnsafeChars(id) || id.indexOf('/') !== -1 || id.indexOf('\\') !== -1 || id === '.' || id === '..') {
    throw new HindsightError('invalid_params', label + ' contains invalid path or control characters.')
  }
  if (id.length > 128) {
    throw new HindsightError('invalid_params', label + ' must be at most 128 characters.')
  }
  return id
}

/**
 * Sanitizes an arbitrary scope identifier into a safe Hindsight bank ID segment.
 * @param {string} raw
 * @returns {string}
 */
function sanitizeBankSegment(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return safeSlice(cleaned || 'default', 64)
}

/**
 * Normalizes a human-readable scope name (Unicode-safe) into a clean Hindsight tag segment.
 * @param {string} raw
 * @returns {string}
 */
function normalizeTagSegment(raw) {
  const cleaned = String(raw || '')
    .replace(/[\r\n\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\\/]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
  return safeSlice(cleaned, 80)
}

/**
 * Normalizes an explicit external Hindsight tag value (preserves colons like `grok:ops`).
 * @param {string} raw
 * @returns {string}
 */
function normalizeCustomTag(raw) {
  const cleaned = String(raw || '')
    .replace(/[\r\n\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/\s+/g, '-')
  return safeSlice(cleaned, 96)
}

/**
 * Parses `botTagMap` setting (`nameOrId=tag1|tag2, ...`) into a case-insensitive lookup table.
 * @param {string} raw
 * @returns {{ map: Record<string, string[]>; allTags: Record<string, boolean> }}
 */
function parseBotTagMap(raw) {
  /** @type {Record<string, string[]>} */
  const map = Object.create(null)
  /** @type {Record<string, boolean>} */
  const allTags = Object.create(null)
  const text = String(raw || '').trim()
  if (!text) return { map, allTags }

  const entries = text.split(/[\r\n,;]+/)
  for (let i = 0; i < entries.length; i++) {
    const line = entries[i].trim()
    if (!line) continue
    const eqIdx = line.indexOf('=')
    if (eqIdx <= 0) continue
    const rawKey = line.slice(0, eqIdx).trim()
    const rawVal = line.slice(eqIdx + 1).trim()
    if (!rawKey || !rawVal) continue

    const keyLower = rawKey.toLowerCase()
    const normKey = normalizeTagSegment(rawKey).toLowerCase()
    const targetTags = rawVal
      .split('|')
      .map(normalizeCustomTag)
      .filter(Boolean)
    if (targetTags.length === 0) continue

    const keysToBind = normKey && normKey !== keyLower ? [keyLower, normKey] : [keyLower]
    for (let k = 0; k < keysToBind.length; k++) {
      const bindKey = keysToBind[k]
      if (!map[bindKey]) map[bindKey] = []
      for (let t = 0; t < targetTags.length; t++) {
        const tag = targetTags[t]
        if (!map[bindKey].includes(tag)) map[bindKey].push(tag)
        allTags[tag] = true
      }
    }
  }
  return { map, allTags }
}

/**
 * Deduplicates a list of non-empty strings while preserving order.
 * @param {string[]} items
 * @returns {string[]}
 */
function uniqueStrings(items) {
  /** @type {string[]} */
  const out = []
  /** @type {Record<string, boolean>} */
  const seen = Object.create(null)
  for (let i = 0; i < items.length; i++) {
    const val = items[i]
    if (!val || seen[val]) continue
    seen[val] = true
    out.push(val)
  }
  return out
}

/**
 * Parses `recallTypes` setting into a Hindsight `types` list (or `null` for all).
 * @param {string} raw
 * @returns {string[] | null}
 */
function parseRecallTypes(raw) {
  const value = String(raw || DEFAULT_RECALL_TYPES).trim().toLowerCase()
  if (!value || value === 'all') return null
  const parts = value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s === 'observation' || s === 'world' || s === 'experience')
  return parts.length > 0 ? parts : null
}

/**
 * Reads and validates plugin settings and secrets.
 * @returns {Promise<HindsightConfig>}
 */
async function readConfig() {
  const endpointRaw = String((await kettu.call('settings.get', 'endpoint')) || '').trim()
  const bankStrategyRaw = String((await kettu.call('settings.get', 'bankStrategy')) || 'single_bank_tagged').trim()
  const bankIdRaw = String((await kettu.call('settings.get', 'bankId')) || DEFAULT_BANK_ID).trim()
  const bankIdTemplateRaw = String((await kettu.call('settings.get', 'bankIdTemplate')) || DEFAULT_BANK_TEMPLATE).trim()
  const botTagMapRaw = String((await kettu.call('settings.get', 'botTagMap')) || '').trim()
  const recallBudgetRaw = String((await kettu.call('settings.get', 'recallBudget')) || DEFAULT_RECALL_BUDGET).trim()
  const recallTypesRaw = String((await kettu.call('settings.get', 'recallTypes')) || DEFAULT_RECALL_TYPES).trim()
  const contextLimitRaw = String((await kettu.call('settings.get', 'contextLimit')) || String(DEFAULT_CONTEXT_LIMIT)).trim()
  const recallMinScoreRaw = String((await kettu.call('settings.get', 'recallMinScore')) || '').trim()
  const apiKeySecret = await kettu.call('settings.secret', 'apiKey')
  const apiKey = apiKeySecret && String(apiKeySecret).trim() ? String(apiKeySecret).trim() : null

  if (!endpointRaw) {
    throw new HindsightError('needs_setup', 'Hindsight Endpoint URL is not configured.')
  }
  const endpoint = parseEndpointUrl(endpointRaw)

  if (endpoint.isCloud && !apiKey) {
    throw new HindsightError(
      'needs_setup',
      'Hindsight API Key is required for Hindsight Cloud (api.hindsight.ai).',
    )
  }
  if (apiKey && hasUnsafeChars(apiKey)) {
    throw new HindsightError('invalid_params', 'Hindsight API Key contains invalid control characters.')
  }

  const bankId = validateBankId(bankIdRaw, 'Primary Bank ID')
  const bankStrategy = bankStrategyRaw === 'per_scope_bank' ? 'per_scope_bank' : 'single_bank_tagged'
  const bankIdTemplate = bankIdTemplateRaw || DEFAULT_BANK_TEMPLATE
  const parsedBotMap = parseBotTagMap(botTagMapRaw)
  const recallBudget =
    recallBudgetRaw === 'low' || recallBudgetRaw === 'high' ? recallBudgetRaw : 'mid'
  const recallTypes = parseRecallTypes(recallTypesRaw)

  const parsedLimit = parseInt(contextLimitRaw, 10)
  const contextLimit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.min(MAX_LIST_LIMIT, parsedLimit)
      : DEFAULT_CONTEXT_LIMIT

  let recallMinScore = DEFAULT_RECALL_MIN_SCORE
  if (recallMinScoreRaw !== '') {
    const parsedScore = Number(recallMinScoreRaw)
    if (Number.isFinite(parsedScore) && parsedScore >= 0 && parsedScore <= 1) {
      recallMinScore = parsedScore
    }
  }

  return {
    endpoint,
    apiKey,
    bankStrategy,
    bankId,
    bankIdTemplate,
    botTagMapRaw,
    botTagMap: parsedBotMap.map,
    botMappedTags: parsedBotMap.allTags,
    recallBudget,
    recallTypes,
    recallTypesRaw: recallTypesRaw || DEFAULT_RECALL_TYPES,
    contextLimit,
    recallMinScore,
  }
}

// ---------------------------------------------------------------------------
// Scope validation & Hindsight Bank / Tag mapping (zero local paths)
// ---------------------------------------------------------------------------

/** @param {string} value @returns {boolean} */
function looksLikeFilesystemPath(value) {
  return value.startsWith('/') || value.startsWith('~') || WINDOWS_ABS_PATH_RE.test(value)
}

/** @param {string} value @returns {boolean} */
function isValidExternalId(value) {
  return MEMORY_ID_RE.test(value) && !PATH_TRAVERSAL_RE.test(value)
}

/**
 * Validates and normalizes an incoming PluginMemoryScope.
 * @param {unknown} raw
 * @returns {PluginMemoryScope}
 */
function normalizeScope(raw) {
  if (!isObject(raw)) {
    throw new HindsightError('invalid_params', 'Memory scope must be an object.')
  }
  if (raw.layer === 'global') {
    return { layer: 'global' }
  }
  if (raw.layer === 'project') {
    const projectKey = typeof raw.projectKey === 'string' ? raw.projectKey.trim() : ''
    if (!projectKey || hasUnsafeChars(projectKey) || looksLikeFilesystemPath(projectKey)) {
      throw new HindsightError('invalid_params', 'Project scope requires a portable projectKey.')
    }
    const projectName =
      typeof raw.projectName === 'string' && raw.projectName.trim()
        ? oneLine(raw.projectName, 200)
        : ''
    return { layer: 'project', projectKey, projectName }
  }
  if (raw.layer === 'bot') {
    const botId = typeof raw.botId === 'string' ? raw.botId.trim() : ''
    if (!botId || hasUnsafeChars(botId)) {
      throw new HindsightError('invalid_params', 'Bot scope requires a valid botId.')
    }
    const botName =
      typeof raw.botName === 'string' && raw.botName.trim() ? oneLine(raw.botName, 200) : ''
    return { layer: 'bot', botId, botName }
  }
  throw new HindsightError('invalid_params', 'Unsupported memory layer: ' + String(raw.layer))
}

/**
 * Validates an external memory entry ID.
 * @param {unknown} rawId
 * @returns {string}
 */
function validateMemoryId(rawId) {
  const id = typeof rawId === 'string' ? rawId.trim() : ''
  if (!id || !isValidExternalId(id) || id === '.' || id === '..') {
    throw new HindsightError('invalid_params', 'Invalid memory entry ID.')
  }
  return id
}

/**
 * Validates a write draft (`title`, `description`, `body`).
 * @param {unknown} rawDraft
 * @returns {PluginMemoryDraft}
 */
function validateDraft(rawDraft) {
  if (!isObject(rawDraft)) {
    throw new HindsightError('invalid_params', 'Memory draft must be an object.')
  }
  const title = typeof rawDraft.title === 'string' ? oneLine(rawDraft.title, MAX_TITLE_CHARS) : ''
  const description =
    typeof rawDraft.description === 'string'
      ? oneLine(rawDraft.description, MAX_DESCRIPTION_CHARS)
      : ''
  const body = typeof rawDraft.body === 'string' ? clampBody(rawDraft.body, MAX_BODY_CHARS) : ''

  if (!title) {
    throw new HindsightError('invalid_params', 'Memory draft title must not be empty.')
  }
  if (!body && !description) {
    throw new HindsightError('invalid_params', 'Memory draft body must not be empty.')
  }
  return {
    title,
    description: description || oneLine(body, MAX_DESCRIPTION_CHARS) || title,
    body: body || description || title,
  }
}

/**
 * Normalizes an optional memory source object.
 * @param {unknown} rawSource
 * @returns {PluginMemorySource}
 */
function normalizeSource(rawSource) {
  if (!isObject(rawSource)) {
    return { agentId: null, sessionId: null }
  }
  const agentId =
    typeof rawSource.agentId === 'string' && rawSource.agentId.trim()
      ? safeSlice(rawSource.agentId.trim(), MAX_SOURCE_CHARS)
      : null
  const sessionId =
    typeof rawSource.sessionId === 'string' && rawSource.sessionId.trim()
      ? safeSlice(rawSource.sessionId.trim(), MAX_SOURCE_CHARS)
      : null
  return { agentId, sessionId }
}

/**
 * Computes the interoperable tag list for a project or bot scope.
 * Global memories intentionally use no tags (`[]`) to match Hindsight's native untagged global semantics.
 * @param {HindsightConfig} cfg
 * @param {PluginMemoryScope} scope
 * @returns {string[]}
 */
function buildScopeTags(cfg, scope) {
  if (scope.layer === 'global') {
    return []
  }
  if (scope.layer === 'project') {
    /** @type {string[]} */
    const tags = [PROJECT_TAG_PREFIX + scope.projectKey]
    const nameSeg = normalizeTagSegment(scope.projectName)
    if (nameSeg) {
      tags.push(PROJECT_TAG_PREFIX + nameSeg)
    }
    return uniqueStrings(tags)
  }
  /** @type {string[]} */
  const tags = [BOT_TAG_PREFIX + scope.botId]
  const nameSeg = normalizeTagSegment(scope.botName)
  if (nameSeg) {
    tags.push(BOT_TAG_PREFIX + nameSeg)
  }
  const lookupKeys = uniqueStrings([
    scope.botId.toLowerCase(),
    scope.botName ? scope.botName.trim().toLowerCase() : '',
    nameSeg ? nameSeg.toLowerCase() : '',
  ])
  for (let i = 0; i < lookupKeys.length; i++) {
    const mapped = cfg.botTagMap[lookupKeys[i]]
    if (Array.isArray(mapped)) {
      for (let j = 0; j < mapped.length; j++) {
        tags.push(mapped[j])
      }
    }
  }
  return uniqueStrings(tags)
}

/**
 * Resolves the target Hindsight bank ID and scope tags for a given Kettu scope.
 * @param {HindsightConfig} cfg
 * @param {PluginMemoryScope} scope
 * @returns {{
 *   bankId: string
 *   writeTags: string[]
 *   queryTags: string[] | null
 *   queryTagsMatch: 'any' | 'all' | 'any_strict' | 'all_strict' | 'exact'
 * }}
 */
function resolveScopeTarget(cfg, scope) {
  const scopeTags = buildScopeTags(cfg, scope)
  if (cfg.bankStrategy === 'per_scope_bank') {
    if (scope.layer === 'global') {
      return {
        bankId: cfg.bankId,
        writeTags: [],
        queryTags: null,
        queryTagsMatch: 'any',
      }
    }
    const scopeToken =
      scope.layer === 'project'
        ? sanitizeBankSegment(scope.projectKey)
        : sanitizeBankSegment(scope.botId)
    const rendered = cfg.bankIdTemplate
      .replace(/\{layer\}/g, scope.layer)
      .replace(/\{scope\}/g, scopeToken)
      .replace(/\{projectKey\}/g, scope.layer === 'project' ? scopeToken : '')
      .replace(/\{botId\}/g, scope.layer === 'bot' ? scopeToken : '')
    const bankId = validateBankId(sanitizeBankSegment(rendered), 'Derived Bank ID')
    return {
      bankId,
      writeTags: scopeTags,
      queryTags: null,
      queryTagsMatch: 'any',
    }
  }

  // Default: single_bank_tagged
  if (scope.layer === 'project' || scope.layer === 'bot') {
    return {
      bankId: cfg.bankId,
      writeTags: scopeTags,
      queryTags: scopeTags,
      queryTagsMatch: 'any_strict',
    }
  }
  return {
    bankId: cfg.bankId,
    writeTags: [],
    queryTags: null,
    queryTagsMatch: 'any',
  }
}

/**
 * Extracts normalized string tags from a raw Hindsight memory record.
 * @param {Record<string, unknown>} raw
 * @returns {string[]}
 */
function extractTags(raw) {
  if (!Array.isArray(raw.tags)) return []
  /** @type {string[]} */
  const out = []
  for (let i = 0; i < raw.tags.length; i++) {
    if (typeof raw.tags[i] === 'string' && raw.tags[i].trim()) {
      out.push(raw.tags[i].trim())
    }
  }
  return out
}

/**
 * Checks whether a raw Hindsight memory belongs to the requested Kettu scope.
 * @param {Record<string, unknown>} raw
 * @param {PluginMemoryScope} scope
 * @param {HindsightConfig} cfg
 * @returns {boolean}
 */
function matchesScope(raw, scope, cfg) {
  // Exclude invalidated memories if present in list responses.
  if (typeof raw.state === 'string' && raw.state.toLowerCase() === 'invalidated') {
    return false
  }
  if (cfg.bankStrategy === 'per_scope_bank') {
    return true
  }

  const tags = extractTags(raw)
  const meta = isObject(raw.metadata) ? raw.metadata : null
  const metaLayer = meta && typeof meta.kettu_layer === 'string' ? meta.kettu_layer : null

  if (scope.layer === 'project') {
    const expectedTags = buildScopeTags(cfg, scope)
    for (let i = 0; i < expectedTags.length; i++) {
      if (tags.includes(expectedTags[i])) return true
    }
    if (metaLayer === 'project' && meta && meta.kettu_project_key === scope.projectKey) return true
    return false
  }

  if (scope.layer === 'bot') {
    const expectedTags = buildScopeTags(cfg, scope)
    for (let i = 0; i < expectedTags.length; i++) {
      if (tags.includes(expectedTags[i])) return true
    }
    if (metaLayer === 'bot' && meta && meta.kettu_bot_id === scope.botId) return true
    return false
  }

  // Global layer: include native untagged (and legacy global) memories,
  // exclude records scoped strictly to a project, bot, or mapped external bot tag.
  if (metaLayer === 'project' || metaLayer === 'bot') return false
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]
    if (
      tag.startsWith(PROJECT_TAG_PREFIX) ||
      tag.startsWith(BOT_TAG_PREFIX) ||
      cfg.botMappedTags[tag]
    ) {
      return false
    }
  }
  return true
}

/**
 * Builds structured Kettu metadata attached to Hindsight writes.
 * @param {PluginMemoryScope} scope
 * @param {PluginMemoryDraft} draft
 * @param {PluginMemorySource} source
 * @returns {Record<string, string>}
 */
function buildWriteMetadata(scope, draft, source) {
  /** @type {Record<string, string>} */
  const meta = {
    kettu_layer: scope.layer,
    kettu_title: draft.title,
    kettu_description: draft.description,
  }
  if (scope.layer === 'project') {
    meta.kettu_project_key = scope.projectKey
    if (scope.projectName) meta.kettu_project_name = scope.projectName
  } else if (scope.layer === 'bot') {
    meta.kettu_bot_id = scope.botId
    if (scope.botName) meta.kettu_bot_name = scope.botName
  }
  if (source.agentId) meta.kettu_source_agent = source.agentId
  if (source.sessionId) meta.kettu_source_session = source.sessionId
  return meta
}

// ---------------------------------------------------------------------------
// Entry encoding & decoding (Kettu-written + external Hindsight memories)
// ---------------------------------------------------------------------------

/**
 * Encodes title, description, and body into a clean text payload.
 * @param {PluginMemoryDraft} draft
 * @returns {string}
 */
function encodeMemoryText(draft) {
  const header =
    draft.description && draft.description !== draft.title
      ? draft.title + ' — ' + draft.description
      : draft.title
  if (!draft.body || draft.body === draft.title || draft.body === draft.description) {
    return header
  }
  return header + '\n\n' + draft.body
}

/**
 * Parses an ISO-8601 string or epoch timestamp into epoch ms integer.
 * @param {unknown} raw
 * @param {number} fallback
 * @returns {number}
 */
function parseTimestamp(raw, fallback) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw < 1e12 ? raw * 1000 : raw)
  }
  if (typeof raw === 'string' && raw.trim()) {
    const trimmed = raw.trim()
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed)
      if (Number.isFinite(n) && n >= 0) {
        return Math.floor(n < 1e12 ? n * 1000 : n)
      }
    }
    const ms = Date.parse(trimmed)
    if (Number.isFinite(ms) && ms >= 0) {
      return Math.floor(ms)
    }
  }
  return Math.floor(fallback)
}

/**
 * Extracts raw text content from a Hindsight memory unit / recall result.
 * @param {Record<string, unknown>} raw
 * @returns {string}
 */
function extractRawText(raw) {
  if (typeof raw.text === 'string') return raw.text
  if (typeof raw.content === 'string') return raw.content
  if (typeof raw.memory === 'string') return raw.memory
  return ''
}

/**
 * Extracts the fact type (`world`, `experience`, `observation`) from a record.
 * @param {Record<string, unknown>} raw
 * @returns {string}
 */
function extractFactType(raw) {
  const ft =
    typeof raw.fact_type === 'string'
      ? raw.fact_type
      : typeof raw.type === 'string'
        ? raw.type
        : ''
  return ft.trim().toLowerCase()
}

/**
 * Extracts the best available relevance score from a recall hit.
 * @param {Record<string, unknown>} raw
 * @returns {number | null}
 */
function extractRecallScore(raw) {
  if (isObject(raw.scores)) {
    const s = raw.scores
    if (typeof s.final === 'number' && Number.isFinite(s.final)) return s.final
    if (typeof s.reranker === 'number' && Number.isFinite(s.reranker)) return s.reranker
    if (typeof s.semantic === 'number' && Number.isFinite(s.semantic)) return s.semantic
  }
  if (typeof raw.score === 'number' && Number.isFinite(raw.score)) return raw.score
  return null
}

/**
 * Derives a concise title (<= 80 chars) from raw text when no title metadata is present.
 * @param {string} rawText
 * @param {string} id
 * @returns {string}
 */
function deriveExternalTitle(rawText, id) {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').trim())
    .filter(Boolean)
  const firstLine = lines[0] || ''
  if (!firstLine) return 'Memory ' + id.slice(0, 16)
  if (firstLine.length <= MAX_TITLE_CHARS) return oneLine(firstLine, MAX_TITLE_CHARS)
  const sentenceMatch = /^(.{12,79}?[.!?。！？])(?:\s|$)/.exec(firstLine)
  if (sentenceMatch) {
    return oneLine(sentenceMatch[1], MAX_TITLE_CHARS)
  }
  return oneLine(firstLine, MAX_TITLE_CHARS)
}

/**
 * Decodes a raw Hindsight memory record into a validated `PluginMemoryEntry`.
 * Marks `observation` records as `readOnly: true` since Hindsight observations are derived.
 * @param {Record<string, unknown>} raw
 * @param {{ draft?: PluginMemoryDraft; source?: PluginMemorySource }} [fallback]
 * @returns {PluginMemoryEntry | null}
 */
function decodeMemoryEntry(raw, fallback) {
  const rawId =
    typeof raw.id === 'string'
      ? raw.id.trim()
      : typeof raw.memory_id === 'string'
        ? raw.memory_id.trim()
        : ''
  if (!rawId || !isValidExternalId(rawId)) return null

  const meta = isObject(raw.metadata) ? raw.metadata : {}
  const rawText = extractRawText(raw)
  const factType = extractFactType(raw)

  const hasKettuTitle = typeof meta.kettu_title === 'string' && meta.kettu_title.trim().length > 0
  const hasKettuDesc =
    typeof meta.kettu_description === 'string' && meta.kettu_description.trim().length > 0

  const title = hasKettuTitle
    ? oneLine(/** @type {string} */ (meta.kettu_title), MAX_TITLE_CHARS)
    : typeof meta.title === 'string' && meta.title.trim()
      ? oneLine(meta.title, MAX_TITLE_CHARS)
      : fallback && fallback.draft
        ? fallback.draft.title
        : deriveExternalTitle(rawText, rawId)

  const description = hasKettuDesc
    ? oneLine(/** @type {string} */ (meta.kettu_description), MAX_DESCRIPTION_CHARS)
    : typeof meta.description === 'string' && meta.description.trim()
      ? oneLine(meta.description, MAX_DESCRIPTION_CHARS)
      : fallback && fallback.draft
        ? fallback.draft.description
        : oneLine(rawText, MAX_DESCRIPTION_CHARS) || title

  let body = clampBody(rawText, MAX_BODY_CHARS)
  if (hasKettuTitle && rawText) {
    const expectedHeader =
      hasKettuDesc && description !== title ? title + ' — ' + description : title
    const normalizedRaw = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    const prefix = expectedHeader + '\n\n'
    if (normalizedRaw.startsWith(prefix)) {
      body = clampBody(normalizedRaw.slice(prefix.length), MAX_BODY_CHARS)
    }
  }
  if (!body && fallback && fallback.draft) {
    body = fallback.draft.body
  }
  if (!body) {
    body = description || title
  }

  const now = Date.now()
  const createdAt = parseTimestamp(
    raw.created_at !== undefined
      ? raw.created_at
      : raw.mentioned_at !== undefined
        ? raw.mentioned_at
        : raw.date !== undefined
          ? raw.date
          : raw.occurred_start,
    now,
  )
  const updatedAt = parseTimestamp(
    raw.updated_at !== undefined
      ? raw.updated_at
      : raw.mentioned_at !== undefined
        ? raw.mentioned_at
        : raw.date,
    createdAt,
  )

  /** @type {PluginMemorySource} */
  const source = {
    agentId:
      typeof meta.kettu_source_agent === 'string' && meta.kettu_source_agent.trim()
        ? safeSlice(meta.kettu_source_agent.trim(), MAX_SOURCE_CHARS)
        : fallback && fallback.source
          ? fallback.source.agentId
          : null,
    sessionId:
      typeof meta.kettu_source_session === 'string' && meta.kettu_source_session.trim()
        ? safeSlice(meta.kettu_source_session.trim(), MAX_SOURCE_CHARS)
        : fallback && fallback.source
          ? fallback.source.sessionId
          : null,
  }

  /** @type {PluginMemoryEntry} */
  const entry = {
    id: rawId,
    title,
    description,
    body,
    createdAt,
    updatedAt: updatedAt >= createdAt ? updatedAt : createdAt,
    source,
  }

  if (factType === 'observation') {
    entry.readOnly = true
  }

  return entry
}

// ---------------------------------------------------------------------------
// Hindsight HTTP transport & error mapping
// ---------------------------------------------------------------------------

/**
 * Extracts a concise, redacted message from a Hindsight HTTP error response body.
 * @param {number} status
 * @param {string} body
 * @param {string | null} apiKey
 * @returns {string}
 */
function parseErrorDetail(status, body, apiKey) {
  let detail = ''
  if (body && body.trim()) {
    try {
      const parsed = JSON.parse(body)
      if (isObject(parsed)) {
        if (typeof parsed.detail === 'string') detail = parsed.detail
        else if (typeof parsed.message === 'string') detail = parsed.message
        else if (typeof parsed.error === 'string') detail = parsed.error
        else if (isObject(parsed.error) && typeof parsed.error.message === 'string') {
          detail = parsed.error.message
        } else if (Array.isArray(parsed.detail) && parsed.detail.length > 0) {
          const first = parsed.detail[0]
          if (isObject(first) && typeof first.msg === 'string') detail = first.msg
        }
      }
    } catch {
      detail = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    }
  }
  detail = redactSecret(detail, apiKey).slice(0, 240)
  return detail || 'Hindsight API request failed with HTTP ' + status
}

/**
 * Maps a non-2xx HTTP status from Hindsight into a structured HindsightError.
 * @param {number} status
 * @param {string} body
 * @param {string | null} apiKey
 * @returns {HindsightError}
 */
function mapHttpError(status, body, apiKey) {
  const detail = parseErrorDetail(status, body, apiKey)
  if (status === 401 || status === 403) {
    return new HindsightError('auth_failed', detail, status)
  }
  if (status === 402) {
    return new HindsightError('quota_exceeded', detail, status)
  }
  if (status === 404) {
    return new HindsightError('not_found', detail, status)
  }
  if (status === 408 || status === 504) {
    return new HindsightError('timeout', detail, status)
  }
  if (status === 409) {
    return new HindsightError('duplicate', detail, status)
  }
  if (status === 429) {
    return new HindsightError('rate_limited', detail, status)
  }
  if (status === 400 || status === 422) {
    if (/observation|derived|read.?only|cannot be curated/i.test(detail)) {
      return new HindsightError('read_only', detail, status)
    }
    if (/quota|limit exceeded|plan limit/i.test(detail)) {
      return new HindsightError('quota_exceeded', detail, status)
    }
    if (/invalid api key|unauthorized|authentication/i.test(detail)) {
      return new HindsightError('auth_failed', detail, status)
    }
    return new HindsightError('invalid_params', detail, status)
  }
  return new HindsightError('failed', detail, status)
}

/**
 * Reads a streaming HTTP response via `network.open` / `network.read` / `network.close`
 * so responses larger than Kettu's 256 KB `network.fetch` cap succeed cleanly.
 * @param {string} url
 * @param {FetchInit} init
 * @param {number} [maxChars]
 * @returns {Promise<FetchResponse & { truncated: boolean }>}
 */
async function fetchViaOpen(url, init, maxChars) {
  const cap = maxChars || MAX_STREAM_CHARS
  const opened = await kettu.call('network.open', url, init)
  /** @type {string[]} */
  const chunks = []
  let totalChars = 0
  let truncated = false
  try {
    while (true) {
      const part = await kettu.call('network.read', opened.handle, { encoding: 'text' })
      if (part.data) {
        if (totalChars + part.data.length > cap) {
          chunks.push(part.data.slice(0, Math.max(0, cap - totalChars)))
          truncated = true
          break
        }
        chunks.push(part.data)
        totalChars += part.data.length
      }
      if (part.done) break
    }
  } finally {
    try {
      await kettu.call('network.close', opened.handle)
    } catch {
      // Ignore already-closed handle errors.
    }
  }
  return {
    status: opened.status,
    headers: opened.headers,
    body: chunks.join(''),
    truncated,
  }
}

/**
 * Performs an HTTP JSON request against Hindsight via Yuyu Code's sandboxed network API.
 * Uses `network.open` streaming when `opts.stream` is true or when `network.fetch`
 * hits Kettu's 256 KB single-shot limit.
 * Retries idempotent `GET` requests once on transient socket/TLS disconnects within the time budget.
 * @param {HindsightConfig} cfg
 * @param {'GET' | 'POST' | 'PATCH' | 'DELETE'} method
 * @param {string} pathAndQuery
 * @param {{ body?: unknown; timeoutMs?: number; stream?: boolean }} [opts]
 * @returns {Promise<FetchResponse>}
 */
async function hindsightFetch(cfg, method, pathAndQuery, opts) {
  const options = opts || {}
  const url = cfg.endpoint.origin + cfg.endpoint.rootPath + pathAndQuery
  /** @type {Record<string, string>} */
  const headers = {
    Accept: 'application/json',
  }
  if (cfg.apiKey) {
    const keyOrigin = await kettu.call('storage.get', 'keyOrigin')
    if (keyOrigin && keyOrigin !== cfg.endpoint.origin) {
      throw new HindsightError('needs_setup', (await isChineseLocale())
        ? '服务器已更换，请在插件设置里重新填写 API 密钥。'
        : 'The server changed. Enter a new API key in the plugin settings.')
    }
    if (!keyOrigin) await kettu.call('storage.set', 'keyOrigin', cfg.endpoint.origin)
    headers['Authorization'] = 'Bearer ' + cfg.apiKey
  }
  /** @type {string | undefined} */
  let bodyJson
  if (options.body !== undefined && method !== 'GET') {
    headers['Content-Type'] = 'application/json'
    bodyJson = JSON.stringify(options.body)
  }

  const totalTimeoutMs = options.timeoutMs || DEFAULT_FETCH_TIMEOUT_MS
  const canRetry = method === 'GET'
  const startedAt = Date.now()
  let useStream = options.stream === true

  for (let attempt = 0; attempt < (canRetry ? 2 : 1); attempt++) {
    const remainingBefore = totalTimeoutMs - (Date.now() - startedAt)
    const timeoutMs =
      attempt === 0 ? totalTimeoutMs : Math.max(MIN_RETRY_TIMEOUT_MS, remainingBefore)
    /** @type {FetchInit} */
    const init = {
      method,
      headers,
      timeoutMs,
    }
    if (bodyJson !== undefined) {
      init.body = bodyJson
    }

    try {
      if (useStream) {
        return await fetchViaOpen(url, init)
      }
      try {
        return await kettu.call('network.fetch', url, init)
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : String(err || '')
        if (/larger than|network\.open|256\s*kb/i.test(rawMsg)) {
          useStream = true
          return await fetchViaOpen(url, init)
        }
        throw err
      }
    } catch (err) {
      const remainingAfter = totalTimeoutMs - (Date.now() - startedAt)
      if (
        attempt === 0 &&
        canRetry &&
        remainingAfter >= MIN_RETRY_TIMEOUT_MS &&
        isTransientDisconnectError(err)
      ) {
        continue
      }
      throw toHindsightError(err, cfg.apiKey)
    }
  }
  throw new HindsightError('failed', 'Hindsight request exhausted retries.')
}

/**
 * Parses a JSON response body, throwing `invalid_response` if malformed.
 * @param {FetchResponse} res
 * @param {boolean} [allowEmpty]
 * @returns {unknown}
 */
function parseJsonBody(res, allowEmpty) {
  const text = typeof res.body === 'string' ? res.body.trim() : ''
  if (!text) {
    if (allowEmpty) return null
    throw new HindsightError('invalid_response', 'Hindsight API returned an empty response body.', res.status)
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new HindsightError('invalid_response', 'Hindsight API returned invalid JSON.', res.status)
  }
}

/**
 * Builds a bank-scoped Hindsight v1 API path.
 * @param {string} bankId
 * @param {string} suffix
 * @returns {string}
 */
function bankPath(bankId, suffix) {
  return '/v1/default/banks/' + encodeURIComponent(bankId) + suffix
}

// ---------------------------------------------------------------------------
// Hindsight REST API operations
// ---------------------------------------------------------------------------

/**
 * Lists memory units from `GET /v1/default/banks/{bank_id}/memories/list`.
 * @param {HindsightConfig} cfg
 * @param {string} bankId
 * @param {{
 *   type?: string | null
 *   q?: string | null
 *   documentId?: string | null
 *   tags?: string[] | null
 *   tagsMatch?: 'any' | 'all' | 'any_strict' | 'all_strict' | 'exact'
 *   limit: number
 *   offset: number
 *   timeoutMs?: number
 * }} opts
 * @returns {Promise<{ items: Record<string, unknown>[]; total: number }>}
 */
async function listMemoryUnits(cfg, bankId, opts) {
  const qs = buildQueryString({
    type: opts.type || undefined,
    q: opts.q || undefined,
    document_id: opts.documentId || undefined,
    tags: opts.tags && opts.tags.length > 0 ? opts.tags : undefined,
    tags_match: opts.tags && opts.tags.length > 0 ? opts.tagsMatch || 'any' : undefined,
    limit: opts.limit,
    offset: opts.offset,
  })
  const res = await hindsightFetch(cfg, 'GET', bankPath(bankId, '/memories/list') + qs, {
    timeoutMs: opts.timeoutMs,
    stream: true,
  })
  if (res.status === 404) {
    return { items: [], total: 0 }
  }
  if (res.status < 200 || res.status >= 300) {
    throw mapHttpError(res.status, res.body, cfg.apiKey)
  }
  const parsed = parseJsonBody(res)
  if (!isObject(parsed) || !Array.isArray(parsed.items)) {
    throw new HindsightError('invalid_response', 'Unexpected Hindsight memories/list response shape.', res.status)
  }
  const total =
    typeof parsed.total === 'number' && Number.isFinite(parsed.total) && parsed.total >= 0
      ? Math.floor(parsed.total)
      : parsed.items.length
  return {
    items: parsed.items.filter(isObject),
    total,
  }
}

/**
 * Runs semantic + graph + temporal recall via `POST /v1/default/banks/{bank_id}/memories/recall`.
 * @param {HindsightConfig} cfg
 * @param {string} bankId
 * @param {{
 *   query: string
 *   types?: string[] | null
 *   budget?: 'low' | 'mid' | 'high'
 *   tags?: string[] | null
 *   tagsMatch?: 'any' | 'all' | 'any_strict' | 'all_strict' | 'exact'
 *   maxTokens?: number
 *   timeoutMs?: number
 * }} opts
 * @returns {Promise<Record<string, unknown>[]>}
 */
async function recallMemories(cfg, bankId, opts) {
  /** @type {Record<string, unknown>} */
  const payload = {
    query: opts.query,
    budget: opts.budget || cfg.recallBudget,
    max_tokens: opts.maxTokens || 4096,
  }
  if (opts.types && opts.types.length > 0) {
    payload.types = opts.types
  }
  if (opts.tags && opts.tags.length > 0) {
    payload.tags = opts.tags
    payload.tags_match = opts.tagsMatch || 'any'
  }
  const res = await hindsightFetch(cfg, 'POST', bankPath(bankId, '/memories/recall'), {
    body: payload,
    timeoutMs: opts.timeoutMs,
    stream: true,
  })
  if (res.status === 404) {
    return []
  }
  if (res.status < 200 || res.status >= 300) {
    throw mapHttpError(res.status, res.body, cfg.apiKey)
  }
  const parsed = parseJsonBody(res)
  if (!isObject(parsed) || !Array.isArray(parsed.results)) {
    throw new HindsightError('invalid_response', 'Unexpected Hindsight recall response shape.', res.status)
  }
  return parsed.results.filter(isObject)
}

/**
 * Runs Hindsight cross-memory reflection via `POST /v1/default/banks/{bank_id}/reflect`.
 * @param {HindsightConfig} cfg
 * @param {string} bankId
 * @param {{
 *   query: string
 *   budget?: 'low' | 'mid' | 'high'
 *   tags?: string[] | null
 *   tagsMatch?: 'any' | 'all' | 'any_strict' | 'all_strict' | 'exact'
 *   includeFacts?: boolean
 *   maxTokens?: number
 *   timeoutMs?: number
 * }} opts
 * @returns {Promise<{
 *   text: string
 *   abstained: boolean
 *   basedOn: Record<string, unknown> | null
 *   usage: Record<string, unknown> | null
 * }>}
 */
async function reflectBank(cfg, bankId, opts) {
  /** @type {Record<string, unknown>} */
  const payload = {
    query: opts.query,
    budget: opts.budget || cfg.recallBudget,
    max_tokens: opts.maxTokens || 4096,
  }
  if (opts.tags && opts.tags.length > 0) {
    payload.tags = opts.tags
    payload.tags_match = opts.tagsMatch || 'any'
  }
  if (opts.includeFacts) {
    payload.include = { facts: {} }
  }
  const res = await hindsightFetch(cfg, 'POST', bankPath(bankId, '/reflect'), {
    body: payload,
    timeoutMs: opts.timeoutMs || TOOL_REFLECT_TIMEOUT_MS,
    stream: true,
  })
  if (res.status < 200 || res.status >= 300) {
    throw mapHttpError(res.status, res.body, cfg.apiKey)
  }
  const parsed = parseJsonBody(res)
  if (!isObject(parsed)) {
    throw new HindsightError('invalid_response', 'Unexpected Hindsight reflect response shape.', res.status)
  }
  return {
    text: typeof parsed.text === 'string' ? parsed.text : '',
    abstained: parsed.abstained === true,
    basedOn: isObject(parsed.based_on) ? parsed.based_on : null,
    usage: isObject(parsed.usage) ? parsed.usage : null,
  }
}

/**
 * Fetches bank statistics via `GET /v1/default/banks/{bank_id}/stats`.
 * Returns null if bank does not exist yet (404).
 * @param {HindsightConfig} cfg
 * @param {string} bankId
 * @param {number} [timeoutMs]
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function fetchBankStats(cfg, bankId, timeoutMs) {
  const res = await hindsightFetch(cfg, 'GET', bankPath(bankId, '/stats'), {
    timeoutMs: timeoutMs || STATUS_FETCH_TIMEOUT_MS,
  })
  if (res.status === 404) return null
  if (res.status < 200 || res.status >= 300) {
    throw mapHttpError(res.status, res.body, cfg.apiKey)
  }
  const parsed = parseJsonBody(res)
  return isObject(parsed) ? parsed : null
}

/**
 * Fetches the list of available banks (`GET /v1/default/banks`).
 * Falls back gracefully to the configured primary bank if the endpoint is restricted.
 * @param {HindsightConfig} cfg
 * @returns {Promise<Array<{ bank_id: string; name: string; fact_count: number }>>}
 */
async function fetchBanksList(cfg) {
  try {
    const res = await hindsightFetch(cfg, 'GET', '/v1/default/banks?limit=100', {
      timeoutMs: 8000,
    })
    if (res.status >= 200 && res.status < 300) {
      const parsed = parseJsonBody(res)
      if (isObject(parsed) && Array.isArray(parsed.banks)) {
        /** @type {Array<{ bank_id: string; name: string; fact_count: number }>} */
        const banks = []
        let hasPrimary = false
        for (let i = 0; i < parsed.banks.length; i++) {
          const item = parsed.banks[i]
          if (!isObject(item) || typeof item.bank_id !== 'string') continue
          if (item.bank_id === cfg.bankId) hasPrimary = true
          banks.push({
            bank_id: item.bank_id,
            name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : item.bank_id,
            fact_count:
              typeof item.fact_count === 'number' && Number.isFinite(item.fact_count)
                ? item.fact_count
                : 0,
          })
        }
        if (!hasPrimary) {
          banks.unshift({ bank_id: cfg.bankId, name: cfg.bankId, fact_count: 0 })
        }
        return banks
      }
    }
  } catch {
    // Fall back to primary configured bank if bank listing is disabled.
  }
  return [{ bank_id: cfg.bankId, name: cfg.bankId, fact_count: 0 }]
}

/**
 * Fetches mental models for a bank (`GET /v1/default/banks/{bank_id}/mental-models`).
 * @param {HindsightConfig} cfg
 * @param {string} bankId
 * @returns {Promise<{ items: Record<string, unknown>[]; total: number }>}
 */
async function fetchMentalModels(cfg, bankId) {
  const res = await hindsightFetch(
    cfg,
    'GET',
    bankPath(bankId, '/mental-models?limit=100&detail=content'),
    {
      timeoutMs: DEFAULT_FETCH_TIMEOUT_MS,
      stream: true,
    },
  )
  if (res.status === 404) return { items: [], total: 0 }
  if (res.status < 200 || res.status >= 300) {
    throw mapHttpError(res.status, res.body, cfg.apiKey)
  }
  const parsed = parseJsonBody(res)
  if (isObject(parsed) && Array.isArray(parsed.items)) {
    return {
      items: parsed.items.filter(isObject),
      total:
        typeof parsed.total === 'number' && Number.isFinite(parsed.total)
          ? Math.floor(parsed.total)
          : parsed.items.length,
    }
  }
  return { items: [], total: 0 }
}

/**
 * Fetches a single mental model with full content (`GET /v1/default/banks/{bank_id}/mental-models/{id}?detail=content`).
 * @param {HindsightConfig} cfg
 * @param {string} bankId
 * @param {string} modelId
 * @returns {Promise<Record<string, unknown> | null>}
 */
async function fetchMentalModelDetail(cfg, bankId, modelId) {
  const res = await hindsightFetch(
    cfg,
    'GET',
    bankPath(bankId, '/mental-models/' + encodeURIComponent(modelId) + '?detail=content'),
    {
      timeoutMs: DEFAULT_FETCH_TIMEOUT_MS,
      stream: true,
    },
  )
  if (res.status === 404) return null
  if (res.status < 200 || res.status >= 300) {
    throw mapHttpError(res.status, res.body, cfg.apiKey)
  }
  const parsed = parseJsonBody(res)
  return isObject(parsed) ? parsed : null
}

/**
 * Fetches graph data (memory graph or entity co-occurrence graph) for the nebula view.
 * @param {HindsightConfig} cfg
 * @param {string} bankId
 * @param {{ mode: 'memory' | 'entity'; factType?: string; q?: string; limit?: number }} opts
 * @returns {Promise<{
 *   mode: 'memory' | 'entity'
 *   nodes: Array<Record<string, unknown>>
 *   edges: Array<Record<string, unknown>>
 *   totalNodes: number
 *   totalEdges: number
 * }>}
 */
async function fetchGraphData(cfg, bankId, opts) {
  const limit =
    typeof opts.limit === 'number' && Number.isFinite(opts.limit) && opts.limit > 0
      ? Math.min(MAX_GRAPH_LIMIT, Math.floor(opts.limit))
      : 160

  if (opts.mode === 'entity') {
    const qs = buildQueryString({ limit })
    const res = await hindsightFetch(cfg, 'GET', bankPath(bankId, '/entities/graph') + qs, {
      timeoutMs: GRAPH_FETCH_TIMEOUT_MS,
      stream: true,
    })
    if (res.status === 404) {
      return { mode: 'entity', nodes: [], edges: [], totalNodes: 0, totalEdges: 0 }
    }
    if (res.status < 200 || res.status >= 300) {
      throw mapHttpError(res.status, res.body, cfg.apiKey)
    }
    const parsed = parseJsonBody(res)
    if (!isObject(parsed)) {
      throw new HindsightError('invalid_response', 'Unexpected entity graph response shape.', res.status)
    }
    const rawNodes = Array.isArray(parsed.nodes) ? parsed.nodes : []
    const rawEdges = Array.isArray(parsed.edges) ? parsed.edges : []
    const nodes = rawNodes
      .map((n) => (isObject(n) && isObject(n.data) ? n.data : isObject(n) ? n : null))
      .filter(isObject)
      .map((d) => ({
        id: String(d.id || ''),
        label: oneLine(String(d.label || d.canonical_name || d.id || ''), 64),
        text: oneLine(String(d.label || d.canonical_name || ''), 240),
        kind: 'entity',
        mentionCount:
          typeof d.mentionCount === 'number'
            ? d.mentionCount
            : typeof d.mention_count === 'number'
              ? d.mention_count
              : 1,
      }))
      .filter((n) => n.id !== '')
      .slice(0, limit)
    /** @type {Record<string, boolean>} */
    const nodeIds = Object.create(null)
    for (let i = 0; i < nodes.length; i++) nodeIds[nodes[i].id] = true
    const edges = rawEdges
      .map((e) => (isObject(e) && isObject(e.data) ? e.data : isObject(e) ? e : null))
      .filter(isObject)
      .map((d) => ({
        id: String(d.id || d.source + '-' + d.target),
        source: String(d.source || ''),
        target: String(d.target || ''),
        linkType: String(d.linkType || d.link_type || 'cooccurrence'),
        weight: typeof d.weight === 'number' ? d.weight : 1,
        lastCooccurred:
          typeof d.lastCooccurred === 'string'
            ? d.lastCooccurred
            : typeof d.last_cooccurred === 'string'
              ? d.last_cooccurred
              : null,
      }))
      .filter((e) => e.source !== '' && e.target !== '' && nodeIds[e.source] && nodeIds[e.target])
      .sort((a, b) => b.weight - a.weight)
      .slice(0, MAX_GRAPH_EDGES)

    return {
      mode: 'entity',
      nodes,
      edges,
      totalNodes:
        typeof parsed.total_entities === 'number' ? parsed.total_entities : nodes.length,
      totalEdges: typeof parsed.total_edges === 'number' ? parsed.total_edges : edges.length,
    }
  }

  // Memory graph: GET /v1/default/banks/{bank_id}/graph
  const factType =
    opts.factType && (opts.factType === 'observation' || opts.factType === 'world' || opts.factType === 'experience')
      ? opts.factType
      : undefined
  const qs = buildQueryString({
    type: factType,
    q: opts.q && opts.q.trim() ? opts.q.trim() : undefined,
    limit,
  })
  const res = await hindsightFetch(cfg, 'GET', bankPath(bankId, '/graph') + qs, {
    timeoutMs: GRAPH_FETCH_TIMEOUT_MS,
    stream: true,
  })
  if (res.status === 404) {
    return { mode: 'memory', nodes: [], edges: [], totalNodes: 0, totalEdges: 0 }
  }
  if (res.status < 200 || res.status >= 300) {
    throw mapHttpError(res.status, res.body, cfg.apiKey)
  }
  const parsed = parseJsonBody(res)
  if (!isObject(parsed)) {
    throw new HindsightError('invalid_response', 'Unexpected memory graph response shape.', res.status)
  }

  /** @type {Record<string, Record<string, unknown>>} */
  const tableById = Object.create(null)
  if (Array.isArray(parsed.table_rows)) {
    for (let i = 0; i < parsed.table_rows.length; i++) {
      const row = parsed.table_rows[i]
      if (isObject(row) && typeof row.id === 'string') {
        tableById[row.id] = row
      }
    }
  }

  const rawNodes = Array.isArray(parsed.nodes) ? parsed.nodes : []
  const rawEdges = Array.isArray(parsed.edges) ? parsed.edges : []
  const nodes = rawNodes
    .map((n) => (isObject(n) && isObject(n.data) ? n.data : isObject(n) ? n : null))
    .filter(isObject)
    .map((d) => {
      const id = String(d.id || '')
      const row = tableById[id] || null
      const fullText = String(d.text || (row && row.text) || d.label || '')
      const rawKind = String(
        d.factType || d.fact_type || d.type || (row && row.fact_type) || factType || 'world',
      ).toLowerCase()
      const kind =
        rawKind === 'observation' || rawKind === 'experience' || rawKind === 'world'
          ? rawKind
          : 'world'
      return {
        id,
        label: oneLine(String(d.label || fullText || id), 54),
        text: clampBody(fullText, 360),
        kind,
        context: oneLine(String(d.context || (row && row.context) || ''), 100),
        date: String(d.date || (row && row.date) || '').slice(0, 19),
        entities: oneLine(String(d.entities || (row && row.entities) || ''), 140),
        tags: Array.isArray(d.tags) ? d.tags.filter((t) => typeof t === 'string').slice(0, 8) : [],
      }
    })
    .filter((n) => n.id !== '')
    .slice(0, limit)

  /** @type {Record<string, boolean>} */
  const nodeIds = Object.create(null)
  for (let i = 0; i < nodes.length; i++) nodeIds[nodes[i].id] = true

  const edges = rawEdges
    .map((e) => (isObject(e) && isObject(e.data) ? e.data : isObject(e) ? e : null))
    .filter(isObject)
    .map((d) => ({
      id: String(d.id || d.source + '-' + d.target),
      source: String(d.source || ''),
      target: String(d.target || ''),
      linkType: String(d.linkType || d.link_type || 'semantic'),
      weight: typeof d.weight === 'number' ? d.weight : 0.5,
    }))
    .filter((e) => e.source !== '' && e.target !== '' && nodeIds[e.source] && nodeIds[e.target])
    .sort((a, b) => b.weight - a.weight)
    .slice(0, MAX_GRAPH_EDGES)

  return {
    mode: 'memory',
    nodes,
    edges,
    totalNodes: typeof parsed.total_units === 'number' ? parsed.total_units : nodes.length,
    totalEdges: rawEdges.length,
  }
}

// ---------------------------------------------------------------------------
// 7 Standard `memory.*` hook handlers
// ---------------------------------------------------------------------------

/**
 * `memory.getStatus` — verifies settings and probes Hindsight health + bank stats.
 * @returns {Promise<PluginMemoryBackendStatus>}
 */
async function handleGetStatus() {
  /** @type {HindsightConfig} */
  let cfg
  try {
    cfg = await readConfig()
  } catch (err) {
    const hErr = toHindsightError(err)
    return {
      healthy: false,
      summary: safeSlice(hErr.code + ': ' + hErr.rawMessage, MAX_SUMMARY_CHARS),
    }
  }

  try {
    const started = Date.now()
    // Probe bank stats first (also validates authentication on protected servers).
    const statsRes = await hindsightFetch(cfg, 'GET', bankPath(cfg.bankId, '/stats'), {
      timeoutMs: STATUS_FETCH_TIMEOUT_MS,
    })

    if (statsRes.status === 401 || statsRes.status === 403 || statsRes.status === 429) {
      throw mapHttpError(statsRes.status, statsRes.body, cfg.apiKey)
    }

    /** @type {Record<string, unknown> | null} */
    let stats = null
    if (statsRes.status >= 200 && statsRes.status < 300) {
      const parsed = parseJsonBody(statsRes, true)
      if (isObject(parsed)) stats = parsed
    } else if (statsRes.status === 404) {
      // Bank might not exist yet: verify server liveness with /health and validate Hindsight JSON shape.
      const remaining = Math.max(1000, STATUS_FETCH_TIMEOUT_MS - (Date.now() - started))
      const healthRes = await hindsightFetch(cfg, 'GET', '/health', { timeoutMs: remaining })
      if (healthRes.status < 200 || healthRes.status >= 300) {
        throw mapHttpError(healthRes.status, healthRes.body, cfg.apiKey)
      }
      const healthJson = parseJsonBody(healthRes, true)
      const healthStatus =
        isObject(healthJson) && typeof healthJson.status === 'string'
          ? healthJson.status.toLowerCase()
          : ''
      if (healthStatus !== 'healthy' && healthStatus !== 'ok') {
        throw new HindsightError(
          'invalid_response',
          'Endpoint responded 200 on /health without Hindsight health status. Check that Endpoint URL points to the Hindsight REST API root (not /mcp).',
          healthRes.status,
        )
      }
    } else {
      throw mapHttpError(statsRes.status, statsRes.body, cfg.apiKey)
    }

    const totalNodes =
      stats && typeof stats.total_nodes === 'number' && Number.isFinite(stats.total_nodes)
        ? Math.floor(stats.total_nodes)
        : 0
    const totalObs =
      stats && typeof stats.total_observations === 'number' && Number.isFinite(stats.total_observations)
        ? Math.floor(stats.total_observations)
        : 0
    const modeLabel = cfg.endpoint.isCloud ? 'Hindsight Cloud' : cfg.endpoint.host
    const summaryText =
      'Connected to ' +
      modeLabel +
      ' · bank "' +
      cfg.bankId +
      '" (' +
      totalNodes +
      ' nodes, ' +
      totalObs +
      ' observations)'

    return {
      healthy: true,
      summary: safeSlice(summaryText, MAX_SUMMARY_CHARS),
      counts: {
        global: totalNodes,
      },
    }
  } catch (err) {
    const hErr = toHindsightError(err, cfg.apiKey)
    return {
      healthy: false,
      summary: safeSlice(hErr.code + ': ' + hErr.rawMessage, MAX_SUMMARY_CHARS),
    }
  }
}

/**
 * `memory.getSessionContext` — fetches bounded recent memories for session-start injection.
 * Strictly obeys Kettu's 1,500 ms fail-open deadline and UTF-8 `maxBytes` budget.
 * @param {PluginMemoryBackendSessionContextRequest} req
 * @returns {Promise<PluginMemoryBackendSessionContextResult>}
 */
async function handleGetSessionContext(req) {
  const cfg = await readConfig()
  const scope = normalizeScope(req && req.scope)
  const target = resolveScopeTarget(cfg, scope)
  const maxBytes =
    req && typeof req.maxBytes === 'number' && Number.isFinite(req.maxBytes) && req.maxBytes > 0
      ? Math.floor(req.maxBytes)
      : 0

  const listType =
    cfg.recallTypes && cfg.recallTypes.length === 1 ? cfg.recallTypes[0] : undefined
  const fetchLimit = Math.min(MAX_LIST_LIMIT, Math.max(cfg.contextLimit * 2, 30))

  const { items: rawItems, total } = await listMemoryUnits(cfg, target.bankId, {
    type: listType,
    tags: target.queryTags,
    tagsMatch: target.queryTagsMatch,
    limit: fetchLimit,
    offset: 0,
    timeoutMs: CONTEXT_FETCH_TIMEOUT_MS,
  })

  /** @type {PluginMemoryBackendSessionContextEntry[]} */
  const selected = []
  /** @type {Record<string, boolean>} */
  const seen = Object.create(null)
  let usedBytes = 0

  for (let i = 0; i < rawItems.length && selected.length < cfg.contextLimit; i++) {
    const rec = rawItems[i]
    if (!matchesScope(rec, scope, cfg)) continue
    const entry = decodeMemoryEntry(rec)
    if (!entry || seen[entry.id]) continue
    seen[entry.id] = true

    const lineCost = utf8ByteLength('- [' + entry.id + '] ' + entry.title + ': ' + entry.description + '\n')
    if (maxBytes > 0 && selected.length > 0 && usedBytes + lineCost > maxBytes) {
      break
    }
    if (maxBytes > 0 && selected.length === 0 && lineCost > maxBytes) {
      break
    }
    usedBytes += lineCost
    selected.push({
      id: entry.id,
      title: entry.title,
      description: entry.description,
      updatedAt: entry.updatedAt,
    })
  }

  return {
    kind: 'entries',
    entries: selected,
    total: Math.max(selected.length, total),
  }
}

/**
 * `memory.list` — semantic recall when `query` is non-empty, or paginated list otherwise.
 * @param {PluginMemoryBackendListRequest} req
 * @returns {Promise<PluginMemoryBackendListResult>}
 */
async function handleList(req) {
  const cfg = await readConfig()
  const scope = normalizeScope(req && req.scope)
  const target = resolveScopeTarget(cfg, scope)
  const offset =
    req && typeof req.offset === 'number' && Number.isFinite(req.offset) && req.offset > 0
      ? Math.floor(req.offset)
      : 0
  const limit =
    req && typeof req.limit === 'number' && Number.isFinite(req.limit) && req.limit >= 1
      ? Math.min(MAX_LIST_LIMIT, Math.floor(req.limit))
      : 20
  const query = req && typeof req.query === 'string' ? req.query.trim() : ''

  if (query.length > 0) {
    const rawResults = await recallMemories(cfg, target.bankId, {
      query,
      types: cfg.recallTypes,
      budget: cfg.recallBudget,
      tags: target.queryTags,
      tagsMatch: target.queryTagsMatch,
    })

    /** @type {PluginMemoryEntry[]} */
    const matched = []
    /** @type {Record<string, boolean>} */
    const seen = Object.create(null)

    for (let i = 0; i < rawResults.length; i++) {
      const rec = rawResults[i]
      if (!matchesScope(rec, scope, cfg)) continue
      const score = extractRecallScore(rec)
      if (score !== null && cfg.recallMinScore > 0 && score < cfg.recallMinScore) {
        continue
      }
      const entry = decodeMemoryEntry(rec)
      if (!entry || seen[entry.id]) continue
      seen[entry.id] = true
      matched.push(entry)
    }

    const items = matched.slice(offset, offset + limit)
    return {
      items,
      hasMore: offset + items.length < matched.length,
      total: matched.length,
      mode: 'semantic',
    }
  }

  const listType =
    cfg.recallTypes && cfg.recallTypes.length === 1 ? cfg.recallTypes[0] : undefined
  const res = await listMemoryUnits(cfg, target.bankId, {
    type: listType,
    tags: target.queryTags,
    tagsMatch: target.queryTagsMatch,
    limit,
    offset,
  })

  /** @type {PluginMemoryEntry[]} */
  const items = []
  /** @type {Record<string, boolean>} */
  const seen = Object.create(null)
  for (let i = 0; i < res.items.length; i++) {
    const rec = res.items[i]
    if (!matchesScope(rec, scope, cfg)) continue
    const entry = decodeMemoryEntry(rec)
    if (!entry || seen[entry.id]) continue
    seen[entry.id] = true
    items.push(entry)
  }

  return {
    items,
    hasMore: offset + res.items.length < res.total,
    total: res.total,
    mode: 'keyword',
  }
}

/**
 * `memory.get` — fetches a single memory unit by ID and enforces scope isolation.
 * @param {PluginMemoryBackendGetRequest} req
 * @returns {Promise<PluginMemoryEntry | null>}
 */
async function handleGet(req) {
  const cfg = await readConfig()
  const scope = normalizeScope(req && req.scope)
  const target = resolveScopeTarget(cfg, scope)
  const id = validateMemoryId(req && req.id)

  const res = await hindsightFetch(
    cfg,
    'GET',
    bankPath(target.bankId, '/memories/' + encodeURIComponent(id)),
  )
  if (res.status === 404) return null
  if (res.status < 200 || res.status >= 300) {
    throw mapHttpError(res.status, res.body, cfg.apiKey)
  }

  const parsed = parseJsonBody(res)
  if (!isObject(parsed)) {
    throw new HindsightError('invalid_response', 'Hindsight get response must be an object.', res.status)
  }
  if (!matchesScope(parsed, scope, cfg)) {
    return null
  }
  return decodeMemoryEntry(parsed)
}

/**
 * `memory.create` — retains a new memory item in Hindsight with Kettu metadata & scope tags.
 * @param {PluginMemoryBackendCreateRequest} req
 * @returns {Promise<PluginMemoryBackendWriteResult>}
 */
async function handleCreate(req) {
  /** @type {HindsightConfig | null} */
  let cfg = null
  try {
    cfg = await readConfig()
    const scope = normalizeScope(req && req.scope)
    const draft = validateDraft(req && req.draft)
    const source = normalizeSource(req && req.source)
    const target = resolveScopeTarget(cfg, scope)

    const randHex = await kettu.call('random.bytes', 8)
    const docId = 'kettu-' + scope.layer + '-' + randHex
    const metadata = buildWriteMetadata(scope, draft, source)
    const content = encodeMemoryText(draft)

    /** @type {Record<string, unknown>} */
    const item = {
      content,
      context: 'kettu:' + scope.layer,
      document_id: docId,
      metadata,
    }
    if (target.writeTags.length > 0) {
      item.tags = target.writeTags
    }
    const payload = {
      items: [item],
      async: false,
    }

    const res = await hindsightFetch(cfg, 'POST', bankPath(target.bankId, '/memories'), {
      body: payload,
      timeoutMs: DEFAULT_FETCH_TIMEOUT_MS,
    })
    if (res.status < 200 || res.status >= 300) {
      throw mapHttpError(res.status, res.body, cfg.apiKey)
    }

    // Best-effort resolve the extracted memory unit ID created for this document.
    /** @type {PluginMemoryEntry | null} */
    let resolvedEntry = null
    try {
      const lookup = await listMemoryUnits(cfg, target.bankId, {
        documentId: docId,
        limit: 1,
        offset: 0,
        timeoutMs: 4000,
      })
      if (lookup.items.length > 0) {
        resolvedEntry = decodeMemoryEntry(lookup.items[0], { draft, source })
      }
    } catch {
      // Non-fatal: fall back to deterministic document ID below.
    }

    const now = Date.now()
    const entry = resolvedEntry || {
      id: docId,
      title: draft.title,
      description: draft.description,
      body: draft.body,
      createdAt: now,
      updatedAt: now,
      source,
    }
    return { ok: true, entry }
  } catch (err) {
    const hErr = toHindsightError(err, cfg ? cfg.apiKey : null)
    return {
      ok: false,
      code: hErr.code,
      message: safeSlice(hErr.rawMessage, MAX_ERROR_MESSAGE_CHARS) || 'Hindsight create failed',
    }
  }
}

/**
 * `memory.update` — curates an existing Hindsight world/experience memory unit.
 * Observations are derived and read-only (`read_only`).
 * @param {PluginMemoryBackendUpdateRequest} req
 * @returns {Promise<PluginMemoryBackendWriteResult>}
 */
async function handleUpdate(req) {
  /** @type {HindsightConfig | null} */
  let cfg = null
  try {
    cfg = await readConfig()
    const scope = normalizeScope(req && req.scope)
    const id = validateMemoryId(req && req.id)
    const draft = validateDraft(req && req.draft)
    const source = normalizeSource(req && req.source)
    const target = resolveScopeTarget(cfg, scope)

    const text = encodeMemoryText(draft)
    const res = await hindsightFetch(
      cfg,
      'PATCH',
      bankPath(target.bankId, '/memories/' + encodeURIComponent(id)),
      {
        body: {
          text,
          context: 'kettu:' + scope.layer,
          reason: 'Updated via Yuyu Code',
        },
      },
    )
    if (res.status < 200 || res.status >= 300) {
      throw mapHttpError(res.status, res.body, cfg.apiKey)
    }

    const parsed = parseJsonBody(res, true)
    const rawRecord = isObject(parsed) ? parsed : {}
    const enriched = {
      ...rawRecord,
      id: typeof rawRecord.id === 'string' && rawRecord.id.trim() ? rawRecord.id.trim() : id,
      text: extractRawText(rawRecord) || text,
      metadata: isObject(rawRecord.metadata)
        ? { ...buildWriteMetadata(scope, draft, source), ...rawRecord.metadata }
        : buildWriteMetadata(scope, draft, source),
    }
    const entry = decodeMemoryEntry(enriched, { draft, source })
    if (!entry) {
      throw new HindsightError('invalid_response', 'Hindsight update response did not contain a valid ID.')
    }
    return { ok: true, entry }
  } catch (err) {
    const hErr = toHindsightError(err, cfg ? cfg.apiKey : null)
    return {
      ok: false,
      code: hErr.code,
      message: safeSlice(hErr.rawMessage, MAX_ERROR_MESSAGE_CHARS) || 'Hindsight update failed',
    }
  }
}

/**
 * `memory.delete` — soft-invalidates a memory unit (or deletes a Kettu document by doc ID).
 * @param {PluginMemoryBackendDeleteRequest} req
 * @returns {Promise<PluginMemoryBackendDeleteResult>}
 */
async function handleDelete(req) {
  /** @type {HindsightConfig | null} */
  let cfg = null
  try {
    cfg = await readConfig()
    const scope = normalizeScope(req && req.scope)
    const id = validateMemoryId(req && req.id)
    const target = resolveScopeTarget(cfg, scope)

    const res = await hindsightFetch(
      cfg,
      'PATCH',
      bankPath(target.bankId, '/memories/' + encodeURIComponent(id)),
      {
        body: {
          state: 'invalidated',
          reason: 'Deleted via Yuyu Code',
        },
      },
    )

    if (res.status === 404 && id.startsWith('kettu-')) {
      // Fallback: ID is a document_id generated during create.
      const docRes = await hindsightFetch(
        cfg,
        'DELETE',
        bankPath(target.bankId, '/documents/' + encodeURIComponent(id)),
      )
      if (docRes.status === 404) {
        return { ok: true, deleted: false }
      }
      if (docRes.status < 200 || docRes.status >= 300) {
        throw mapHttpError(docRes.status, docRes.body, cfg.apiKey)
      }
      return { ok: true, deleted: true }
    }

    if (res.status === 404) {
      return { ok: true, deleted: false }
    }
    if (res.status < 200 || res.status >= 300) {
      throw mapHttpError(res.status, res.body, cfg.apiKey)
    }
    return { ok: true, deleted: true }
  } catch (err) {
    const hErr = toHindsightError(err, cfg ? cfg.apiKey : null)
    return {
      ok: false,
      code: hErr.code,
      message: safeSlice(hErr.rawMessage, MAX_ERROR_MESSAGE_CHARS) || 'Hindsight delete failed',
    }
  }
}

// ---------------------------------------------------------------------------
// Agent Tool: `hindsight_kettu__reflect`
// ---------------------------------------------------------------------------

/**
 * Synthesizes grounded analysis across stored Hindsight memories and mental models.
 * @param {{
 *   query: string
 *   budget?: 'low' | 'mid' | 'high'
 *   bank_id?: string
 *   tags?: string
 *   include_facts?: boolean
 * }} args
 */
exports.reflect = async (args) => {
  const cfg = await readConfig()
  const query = typeof args.query === 'string' ? args.query.trim() : ''
  if (!query) {
    throw new Error('query must not be empty.')
  }
  const bankId =
    typeof args.bank_id === 'string' && args.bank_id.trim()
      ? validateBankId(args.bank_id.trim(), 'bank_id')
      : cfg.bankId
  const budget =
    args.budget === 'low' || args.budget === 'mid' || args.budget === 'high'
      ? args.budget
      : cfg.recallBudget
  const tags =
    typeof args.tags === 'string' && args.tags.trim()
      ? args.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : null

  const result = await reflectBank(cfg, bankId, {
    query,
    budget,
    tags,
    tagsMatch: 'any',
    includeFacts: args.include_facts === true,
    timeoutMs: TOOL_REFLECT_TIMEOUT_MS,
  })

  return {
    bank_id: bankId,
    budget,
    abstained: result.abstained,
    text: result.text,
    ...(result.basedOn ? { based_on: result.basedOn } : {}),
    ...(result.usage ? { usage: result.usage } : {}),
  }
}

// ---------------------------------------------------------------------------
// Plugin page status view, fallback overview page & connectivity test action
// ---------------------------------------------------------------------------

/**
 * @param {string} [hintLocale]
 * @returns {Promise<boolean>}
 */
async function isChineseLocale(hintLocale) {
  if (hintLocale) return String(hintLocale).toLowerCase().startsWith('zh')
  try {
    const locale = await kettu.call('app.locale')
    return String(locale || '').toLowerCase().startsWith('zh')
  } catch {
    return false
  }
}

/**
 * Probes Hindsight connectivity and updates the plugin status line.
 * @param {string} [hintLocale]
 * @returns {Promise<{ ok: boolean; message: string }>}
 */
async function runConnectionTest(hintLocale) {
  const zh = await isChineseLocale(hintLocale)
  const started = Date.now()
  const status = await handleGetStatus()
  const elapsed = Date.now() - started

  if (status.healthy) {
    const total = status.counts && typeof status.counts.global === 'number' ? status.counts.global : 0
    const summary = zh
      ? '连接成功（' + elapsed + ' ms）· 共 ' + total + ' 个记忆节点'
      : 'Connected (' + elapsed + ' ms) - ' + total + ' memory nodes'
    lastCheckResult = { ok: true, at: Date.now(), summary, elapsedMs: elapsed }
    try {
      await kettu.call('status.set', summary.slice(0, 120))
    } catch {
      // Ignore status line errors.
    }
    return { ok: true, message: summary }
  }

  const raw = status.summary || (zh ? '未知错误' : 'Unknown error')
  const summary = (zh ? '连接失败：' : 'Connection failed: ') + raw
  lastCheckResult = { ok: false, at: Date.now(), summary, elapsedMs: elapsed }
  try {
    await kettu.call('status.set', summary.slice(0, 120))
  } catch {
    // Ignore status line errors.
  }
  return { ok: false, message: summary }
}

/**
 * Renders the plugin detail status view on the plugin's Marketplace page.
 * @param {string} [hintLocale]
 * @returns {Promise<DetailViewData>}
 */
async function renderStatusView(hintLocale) {
  const zh = await isChineseLocale(hintLocale)
  const endpointRaw = String((await kettu.call('settings.get', 'endpoint')) || DEFAULT_ENDPOINT).trim()
  const bankId = String((await kettu.call('settings.get', 'bankId')) || DEFAULT_BANK_ID).trim()
  const bankStrategy = String((await kettu.call('settings.get', 'bankStrategy')) || 'single_bank_tagged').trim()
  const botTagMapRaw = String((await kettu.call('settings.get', 'botTagMap')) || '').trim()
  const recallBudget = String((await kettu.call('settings.get', 'recallBudget')) || DEFAULT_RECALL_BUDGET).trim()
  const recallTypes = String((await kettu.call('settings.get', 'recallTypes')) || DEFAULT_RECALL_TYPES).trim()
  const contextLimit = String((await kettu.call('settings.get', 'contextLimit')) || String(DEFAULT_CONTEXT_LIMIT)).trim()
  const hasApiKey = Boolean(await kettu.call('settings.secret', 'apiKey'))

  let endpointDisplay = endpointRaw || (zh ? '未配置' : 'Not set')
  let isCloud = false
  let endpointValid = false
  let normalizedFromMcp = false
  let effectiveRootUrl = ''
  if (endpointRaw) {
    try {
      const parsed = parseEndpointUrl(endpointRaw)
      endpointDisplay = parsed.origin + (parsed.basePath || '')
      effectiveRootUrl = parsed.origin + (parsed.rootPath || '')
      isCloud = parsed.isCloud
      normalizedFromMcp = parsed.normalizedFromMcp
      endpointValid = true
    } catch {
      endpointDisplay = endpointRaw + (zh ? '（地址格式无效）' : ' (invalid URL)')
    }
  }

  const readyToTest = endpointValid && Boolean(bankId) && (!isCloud || hasApiKey)
  // Live-probe when the status view opens or the user clicks the top-right refresh button.
  if (readyToTest) {
    await runConnectionTest(hintLocale)
  }

  /** @type {Array<{ label: string; value: string; mono?: boolean }>} */
  const fields = [
    {
      label: zh ? '端点地址' : 'Endpoint',
      value: normalizedFromMcp
        ? effectiveRootUrl + (zh ? '（已自动去除 /mcp 后缀）' : ' (stripped /mcp suffix)')
        : endpointDisplay,
      mono: Boolean(endpointRaw),
    },
    {
      label: zh ? '部署模式' : 'Mode',
      value: isCloud
        ? 'Hindsight Cloud'
        : zh
          ? '自建 Hindsight 服务'
          : 'Self-hosted Hindsight',
    },
    {
      label: zh ? '主 Bank ID' : 'Primary Bank ID',
      value: bankId || (zh ? '未配置' : 'Not set'),
      mono: Boolean(bankId),
    },
    {
      label: zh ? '隔离策略' : 'Bank strategy',
      value:
        bankStrategy === 'per_scope_bank'
          ? zh
            ? '按层 / 项目独立分 Bank'
            : 'Separate bank per scope'
          : zh
            ? '单 Bank + 作用域标签'
            : 'Single bank + scope tags',
    },
    {
      label: zh ? 'API 密钥' : 'API Key',
      value: hasApiKey
        ? zh
          ? '已配置（系统钥匙串加密保存）'
          : 'Configured (stored in system keychain)'
        : isCloud
          ? zh
            ? '未配置（Hindsight Cloud 必填）'
            : 'Missing (required for Hindsight Cloud)'
          : zh
            ? '未配置（无鉴权自建实例可选）'
            : 'Not set (optional for self-hosted)',
    },
    {
      label: zh ? '召回策略' : 'Recall config',
      value: 'budget=' + recallBudget + ' · types=' + recallTypes + ' · context=' + contextLimit,
      mono: true,
    },
  ]

  if (botTagMapRaw) {
    fields.push({
      label: zh ? 'Bot 标签映射' : 'Bot tag map',
      value: oneLine(botTagMapRaw, 120),
      mono: true,
    })
  }

  /** @type {ViewBadge[]} */
  const badges = []
  if (lastCheckResult) {
    badges.push({
      text: lastCheckResult.ok ? (zh ? '已连通' : 'Connected') : zh ? '连接异常' : 'Error',
      tone: lastCheckResult.ok ? 'success' : 'danger',
    })
    fields.push({
      label: zh ? '最近检测' : 'Last check',
      value: lastCheckResult.summary.slice(0, 500),
    })
  } else if (readyToTest) {
    badges.push({ text: zh ? '待测试' : 'Ready to test', tone: 'info' })
  } else {
    badges.push({ text: zh ? '待配置' : 'Needs setup', tone: 'warning' })
  }

  const body = zh
    ? [
        '### 作用域映射与能力',
        '',
        '| 鱼鱼 Code 记忆层 | 单 Bank + 标签策略 | 分 Bank 策略 |',
        '| --- | --- | --- |',
        '| 全局 (`global`) | `bankId`（原生无 tag，跨 Agent 通用） | `bankId` |',
        '| 项目 (`project`) | `project:<projectKey>` + `project:<projectName>`（`any_strict` 双向互通） | 按模板派生项目 Bank |',
        '| Bot (`bot`) | `bot:<botId>` + `bot:<botName>` + 自定义映射（`any_strict` 双向互通） | 按模板派生 Bot Bank |',
        '',
        '- **Agent 工具**：已注册 `hindsight_kettu__reflect`，支持跨记忆综合反思。',
        '- **侧边栏视图**：打开 **Hindsight 记忆** 查看交互式星云图、心智模型与反思台。',
        '- 测试连通后，前往 **设置 › 记忆** 将全局、项目或 Bot 层切换为 **Hindsight 记忆** 即可启用。',
      ].join('\n')
    : [
        '### Scope mapping & capabilities',
        '',
        '| Yuyu Code layer | Single bank + tags | Per-scope bank |',
        '| --- | --- | --- |',
        '| Global (`global`) | `bankId` (native untagged, cross-agent compatible) | `bankId` |',
        '| Project (`project`) | `project:<projectKey>` + `project:<projectName>` (`any_strict`) | Derived via template |',
        '| Bot (`bot`) | `bot:<botId>` + `bot:<botName>` + custom map (`any_strict`) | Derived via template |',
        '',
        '- **Agent tool**: registers `hindsight_kettu__reflect` for cross-memory synthesis.',
        '- **Sidebar studio**: open **Hindsight** to explore the nebula graph, mental models, and reflection console.',
        '- After testing succeeds, select **Hindsight** in **Settings > Memory** for your preferred layers.',
      ].join('\n')

  return {
    title: zh ? 'Hindsight 记忆后端' : 'Hindsight Memory Backend',
    subtitle: zh
      ? '支持 Hindsight Cloud 与自建服务的可插拔语义与图谱记忆后端'
      : 'Pluggable semantic & graph memory backend for Hindsight Cloud and self-hosted servers',
    icon: 'database',
    badges,
    fields,
    body,
    actions: [
      {
        id: 'test',
        label: zh ? '测试连接' : 'Test connection',
        icon: 'check',
      },
      {
        id: 'open-atlas',
        label: zh ? '打开记忆星云' : 'Open Atlas',
        icon: 'sparkles',
      },
    ],
  }
}

/**
 * Renders the declarative `overview` fallback page (for clients without custom views).
 * @param {string} [hintLocale]
 * @returns {Promise<PageViewData & { title: string }>}
 */
async function renderOverviewFallback(hintLocale) {
  const zh = await isChineseLocale(hintLocale)
  /** @type {HindsightConfig} */
  let cfg
  try {
    cfg = await readConfig()
  } catch (err) {
    const hErr = toHindsightError(err)
    return {
      title: zh ? 'Hindsight 记忆概览' : 'Hindsight Overview',
      blocks: [
        {
          type: 'notice',
          tone: 'warning',
          title: zh ? '需要配置 Hindsight 连接' : 'Hindsight configuration required',
          text: hErr.rawMessage,
        },
      ],
    }
  }

  /** @type {PageBlock[]} */
  const blocks = []
  try {
    const [stats, modelsRes, memsRes] = await Promise.all([
      fetchBankStats(cfg, cfg.bankId, 8000),
      fetchMentalModels(cfg, cfg.bankId),
      listMemoryUnits(cfg, cfg.bankId, { limit: 15, offset: 0, timeoutMs: 8000 }),
    ])

    const totalNodes = stats && typeof stats.total_nodes === 'number' ? stats.total_nodes : 0
    const totalLinks = stats && typeof stats.total_links === 'number' ? stats.total_links : 0
    const totalObs = stats && typeof stats.total_observations === 'number' ? stats.total_observations : 0
    const totalDocs = stats && typeof stats.total_documents === 'number' ? stats.total_documents : 0

    blocks.push({
      type: 'stats',
      items: [
        { label: zh ? '记忆节点' : 'Memory nodes', value: totalNodes, icon: 'database' },
        { label: zh ? '归并洞察' : 'Observations', value: totalObs, icon: 'sparkles' },
        { label: zh ? '关联边' : 'Graph links', value: totalLinks, icon: 'link' },
        { label: zh ? '心智模型' : 'Mental models', value: modelsRes.total, icon: 'star' },
        { label: zh ? '源文档' : 'Documents', value: totalDocs, icon: 'file' },
      ],
    })

    blocks.push({
      type: 'list',
      title: zh ? '心智模型（Mental Models）' : 'Mental Models',
      rows: modelsRes.items.slice(0, 20).map((m) => ({
        id: String(m.id || ''),
        title: oneLine(String(m.name || m.id || ''), 80),
        subtitle: oneLine(String(m.source_query || m.content || ''), 160),
        meta: typeof m.last_refreshed_at === 'string' ? m.last_refreshed_at.slice(0, 10) : '',
      })),
      empty: {
        title: zh ? '暂无心智模型' : 'No mental models yet',
        description: zh
          ? '在桌面端 Hindsight 记忆页面可创建并刷新心智模型。'
          : 'Create and refresh mental models from the Hindsight sidebar page.',
      },
    })

    blocks.push({
      type: 'table',
      title: zh ? '近期记忆条目' : 'Recent Memories',
      columns: [
        { key: 'type', label: zh ? '类型' : 'Type' },
        { key: 'text', label: zh ? '内容' : 'Content' },
        { key: 'date', label: zh ? '时间' : 'Date', mono: true },
      ],
      rows: memsRes.items.map((m) => ({
        id: String(m.id || ''),
        cells: {
          type: {
            value: extractFactType(m) || 'world',
            tone: extractFactType(m) === 'observation' ? 'info' : 'neutral',
          },
          text: oneLine(extractRawText(m), 180),
          date: String(m.date || m.mentioned_at || m.created_at || '').slice(0, 10),
        },
      })),
      empty: {
        title: zh ? '该 Bank 暂无记忆' : 'No memories in this bank',
      },
    })
  } catch (err) {
    const hErr = toHindsightError(err, cfg.apiKey)
    blocks.push({
      type: 'notice',
      tone: 'danger',
      title: zh ? '无法连接 Hindsight 服务' : 'Unable to reach Hindsight server',
      text: hErr.rawMessage,
    })
  }

  return {
    title: (zh ? 'Hindsight 概览 · ' : 'Hindsight Overview · ') + cfg.bankId,
    blocks,
  }
}

// ---------------------------------------------------------------------------
// Custom View (`nebula`) message protocol handler
// ---------------------------------------------------------------------------

/**
 * Replies to a specific custom view frame via `ui.postMessage`.
 * @param {string} frame
 * @param {Record<string, unknown>} payload
 */
async function replyFrame(frame, payload) {
  await kettu.call('ui.postMessage', payload, frame ? { frame } : { view: 'nebula' })
}

/**
 * Handles interactive requests from the `nebula` custom view (Nebula Graph, Mental Models, Reflect).
 * @param {{ view: string; frame: string; message: unknown }} evt
 */
async function handleCustomViewMessage(evt) {
  if (evt.view !== 'nebula') return
  const msg = isObject(evt.message) ? evt.message : {}
  const type = typeof msg.type === 'string' ? msg.type : ''
  const reqId = typeof msg.reqId === 'string' ? msg.reqId : null

  /** @type {HindsightConfig | null} */
  let cfg = null
  try {
    cfg = await readConfig()
  } catch (err) {
    const hErr = toHindsightError(err)
    await replyFrame(evt.frame, {
      type: 'config_error',
      reqId,
      code: hErr.code,
      message: hErr.rawMessage,
    })
    return
  }

  const activeBankId =
    typeof msg.bankId === 'string' && msg.bankId.trim()
      ? validateBankId(msg.bankId.trim(), 'bankId')
      : cfg.bankId

  try {
    if (type === 'init' || type === 'refresh') {
      const mode = msg.graphMode === 'entity' ? 'entity' : 'memory'
      const factType = typeof msg.factType === 'string' ? msg.factType : ''
      const q = typeof msg.q === 'string' ? msg.q : ''
      const limit = typeof msg.limit === 'number' ? msg.limit : 160

      /** @type {string[]} */
      const warnings = []
      const [banks, stats, graph, models] = await Promise.all([
        fetchBanksList(cfg),
        fetchBankStats(cfg, activeBankId, 10000).catch((err) => {
          warnings.push('stats: ' + toHindsightError(err, cfg ? cfg.apiKey : null).rawMessage)
          return null
        }),
        fetchGraphData(cfg, activeBankId, { mode, factType, q, limit }).catch((err) => {
          warnings.push('graph: ' + toHindsightError(err, cfg ? cfg.apiKey : null).rawMessage)
          return { mode, nodes: [], edges: [], totalNodes: 0, totalEdges: 0 }
        }),
        fetchMentalModels(cfg, activeBankId).catch((err) => {
          warnings.push('mental-models: ' + toHindsightError(err, cfg ? cfg.apiKey : null).rawMessage)
          return { items: [], total: 0 }
        }),
      ])

      await replyFrame(evt.frame, {
        type: 'state',
        reqId,
        config: {
          endpoint: cfg.endpoint.origin + (cfg.endpoint.rootPath || ''),
          isCloud: cfg.endpoint.isCloud,
          primaryBankId: cfg.bankId,
          bankStrategy: cfg.bankStrategy,
          recallBudget: cfg.recallBudget,
        },
        activeBankId,
        banks,
        stats,
        graph,
        mentalModels: models.items,
        mentalModelsTotal: models.total,
        warning: warnings.length > 0 ? warnings.join(' | ') : null,
      })
      return
    }

    if (type === 'load_graph') {
      const mode = msg.graphMode === 'entity' ? 'entity' : 'memory'
      const factType = typeof msg.factType === 'string' ? msg.factType : ''
      const q = typeof msg.q === 'string' ? msg.q : ''
      const limit = typeof msg.limit === 'number' ? msg.limit : 220

      const [stats, graph] = await Promise.all([
        fetchBankStats(cfg, activeBankId, 10000),
        fetchGraphData(cfg, activeBankId, { mode, factType, q, limit }),
      ])

      await replyFrame(evt.frame, {
        type: 'graph_data',
        reqId,
        activeBankId,
        stats,
        graph,
      })
      return
    }

    if (type === 'inspect_node') {
      const nodeId = validateMemoryId(msg.nodeId)
      const kind = typeof msg.kind === 'string' ? msg.kind : 'memory'
      if (kind === 'entity') {
        const res = await hindsightFetch(
          cfg,
          'GET',
          bankPath(activeBankId, '/entities/' + encodeURIComponent(nodeId)),
        )
        if (res.status < 200 || res.status >= 300) {
          throw mapHttpError(res.status, res.body, cfg.apiKey)
        }
        await replyFrame(evt.frame, {
          type: 'node_detail',
          reqId,
          kind: 'entity',
          detail: parseJsonBody(res),
        })
        return
      }

      const res = await hindsightFetch(
        cfg,
        'GET',
        bankPath(activeBankId, '/memories/' + encodeURIComponent(nodeId)),
      )
      if (res.status < 200 || res.status >= 300) {
        throw mapHttpError(res.status, res.body, cfg.apiKey)
      }
      await replyFrame(evt.frame, {
        type: 'node_detail',
        reqId,
        kind: 'memory',
        detail: parseJsonBody(res),
      })
      return
    }

    if (type === 'invalidate_memory') {
      const memoryId = validateMemoryId(msg.memoryId)
      const res = await hindsightFetch(
        cfg,
        'PATCH',
        bankPath(activeBankId, '/memories/' + encodeURIComponent(memoryId)),
        { body: { state: 'invalidated', reason: 'Invalidated from Hindsight Atlas' } },
      )
      if (res.status < 200 || res.status >= 300) {
        throw mapHttpError(res.status, res.body, cfg.apiKey)
      }
      await replyFrame(evt.frame, {
        type: 'memory_invalidated',
        reqId,
        memoryId,
      })
      return
    }

    if (type === 'list_mental_models') {
      const models = await fetchMentalModels(cfg, activeBankId)
      await replyFrame(evt.frame, {
        type: 'mental_models_data',
        reqId,
        activeBankId,
        mentalModels: models.items,
        mentalModelsTotal: models.total,
      })
      return
    }

    if (type === 'get_mental_model') {
      const modelId = validateMemoryId(msg.modelId)
      const model = await fetchMentalModelDetail(cfg, activeBankId, modelId)
      await replyFrame(evt.frame, {
        type: 'mental_model_detail',
        reqId,
        activeBankId,
        modelId,
        model,
      })
      return
    }

    if (type === 'create_mental_model') {
      const name = typeof msg.name === 'string' ? oneLine(msg.name, 120) : ''
      const sourceQuery = typeof msg.sourceQuery === 'string' ? msg.sourceQuery.trim() : ''
      if (!name || !sourceQuery) {
        throw new HindsightError('invalid_params', 'Mental model name and source query are required.')
      }
      const tags = Array.isArray(msg.tags)
        ? msg.tags.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim())
        : []
      const refreshAfter = msg.refreshAfterConsolidation === true
      const res = await hindsightFetch(cfg, 'POST', bankPath(activeBankId, '/mental-models'), {
        body: {
          name,
          source_query: sourceQuery,
          tags,
          trigger: { refresh_after_consolidation: refreshAfter },
        },
        timeoutMs: 30000,
      })
      if (res.status < 200 || res.status >= 300) {
        throw mapHttpError(res.status, res.body, cfg.apiKey)
      }
      const created = parseJsonBody(res, true)
      const models = await fetchMentalModels(cfg, activeBankId)
      await replyFrame(evt.frame, {
        type: 'mental_model_saved',
        reqId,
        created,
        mentalModels: models.items,
        mentalModelsTotal: models.total,
      })
      return
    }

    if (type === 'update_mental_model') {
      const modelId = validateMemoryId(msg.modelId)
      /** @type {Record<string, unknown>} */
      const body = {}
      if (typeof msg.name === 'string' && msg.name.trim()) body.name = oneLine(msg.name, 120)
      if (typeof msg.sourceQuery === 'string' && msg.sourceQuery.trim()) {
        body.source_query = msg.sourceQuery.trim()
      }
      if (Array.isArray(msg.tags)) {
        body.tags = msg.tags.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim())
      }
      if (typeof msg.refreshAfterConsolidation === 'boolean') {
        body.trigger = { refresh_after_consolidation: msg.refreshAfterConsolidation }
      }
      const res = await hindsightFetch(
        cfg,
        'PATCH',
        bankPath(activeBankId, '/mental-models/' + encodeURIComponent(modelId)),
        { body },
      )
      if (res.status < 200 || res.status >= 300) {
        throw mapHttpError(res.status, res.body, cfg.apiKey)
      }
      const models = await fetchMentalModels(cfg, activeBankId)
      await replyFrame(evt.frame, {
        type: 'mental_model_saved',
        reqId,
        mentalModels: models.items,
        mentalModelsTotal: models.total,
      })
      return
    }

    if (type === 'refresh_mental_model') {
      const modelId = validateMemoryId(msg.modelId)
      const res = await hindsightFetch(
        cfg,
        'POST',
        bankPath(activeBankId, '/mental-models/' + encodeURIComponent(modelId) + '/refresh'),
        { body: {} },
      )
      if (res.status < 200 || res.status >= 300) {
        throw mapHttpError(res.status, res.body, cfg.apiKey)
      }
      const job = parseJsonBody(res, true)
      await replyFrame(evt.frame, {
        type: 'mental_model_refreshed',
        reqId,
        modelId,
        job,
      })
      return
    }

    if (type === 'delete_mental_model') {
      const modelId = validateMemoryId(msg.modelId)
      const res = await hindsightFetch(
        cfg,
        'DELETE',
        bankPath(activeBankId, '/mental-models/' + encodeURIComponent(modelId)),
      )
      if (res.status !== 404 && (res.status < 200 || res.status >= 300)) {
        throw mapHttpError(res.status, res.body, cfg.apiKey)
      }
      const models = await fetchMentalModels(cfg, activeBankId)
      await replyFrame(evt.frame, {
        type: 'mental_model_deleted',
        reqId,
        modelId,
        mentalModels: models.items,
        mentalModelsTotal: models.total,
      })
      return
    }

    if (type === 'reflect') {
      const query = typeof msg.query === 'string' ? msg.query.trim() : ''
      if (!query) {
        throw new HindsightError('invalid_params', 'Reflect query must not be empty.')
      }
      const budget =
        msg.budget === 'low' || msg.budget === 'mid' || msg.budget === 'high'
          ? msg.budget
          : cfg.recallBudget
      const tags =
        typeof msg.tags === 'string' && msg.tags.trim()
          ? msg.tags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : null

      const result = await reflectBank(cfg, activeBankId, {
        query,
        budget,
        tags,
        tagsMatch: 'any',
        includeFacts: true,
        timeoutMs: UI_REFLECT_TIMEOUT_MS,
      })
      await replyFrame(evt.frame, {
        type: 'reflect_result',
        reqId,
        bankId: activeBankId,
        query,
        budget,
        result,
      })
      return
    }
  } catch (err) {
    const hErr = toHindsightError(err, cfg ? cfg.apiKey : null)
    await replyFrame(evt.frame, {
      type: 'error',
      reqId,
      code: hErr.code,
      message: hErr.rawMessage,
    })
  }
}

// ---------------------------------------------------------------------------
// Register Kettu listeners (top-level, synchronous)
// ---------------------------------------------------------------------------

kettu.on('memory.getStatus', () => handleGetStatus())
kettu.on('memory.getSessionContext', (req) => handleGetSessionContext(req))
kettu.on('memory.list', (req) => handleList(req))
kettu.on('memory.get', (req) => handleGet(req))
kettu.on('memory.create', (req) => handleCreate(req))
kettu.on('memory.update', (req) => handleUpdate(req))
kettu.on('memory.delete', (req) => handleDelete(req))

kettu.on('view.data', async ({ view, locale }) => {
  if (view === 'status') return renderStatusView(locale)
  if (view === 'overview') return renderOverviewFallback(locale)
  return undefined
})

kettu.on('view.action', async ({ view, action, locale }) => {
  if (view === 'status' && action === 'test') {
    const result = await runConnectionTest(locale)
    try {
      await kettu.call('views.refresh', { view: 'status' })
    } catch {
      // Ignore refresh errors.
    }
    return result.ok ? { notice: result.message } : { error: result.message }
  }
  if (view === 'status' && action === 'open-atlas') {
    await kettu.call('ui.openView', 'nebula')
    return {}
  }
  return undefined
})

kettu.on('action.run', async ({ action, locale }) => {
  if (action === 'test') {
    const result = await runConnectionTest(locale)
    try {
      await kettu.call('views.refresh', { view: 'status' })
    } catch {
      // Ignore refresh errors.
    }
    return result.ok ? { notice: result.message } : { error: result.message }
  }
  if (action === 'open-atlas') {
    await kettu.call('ui.openView', 'nebula')
    return {}
  }
  return undefined
})

kettu.on('ui.message', (evt) => handleCustomViewMessage(evt))

kettu.on('settings.changed', async ({ key }) => {
  if (key === 'apiKey') {
    if (await kettu.call('settings.secret', key)) {
      const raw = String((await kettu.call('settings.get', 'endpoint')) || '').trim()
      let origin = ''
      try {
        origin = parseEndpointUrl(raw).origin
      } catch {
        // Keep any existing binding until a valid endpoint is available.
      }
      if (origin) await kettu.call('storage.set', 'keyOrigin', origin)
    } else {
      await kettu.call('storage.delete', 'keyOrigin')
    }
  }
  lastCheckResult = null
  kettu.call('views.refresh', { view: 'status' }).catch(() => {})
})
