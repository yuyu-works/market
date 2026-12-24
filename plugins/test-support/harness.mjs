// Runs a plugin's script the way the plugin host does, against a fake `kettu`. Only the script
// sees the fake: a new context holds the language's own builtins and nothing from Node or the web,
// like the host's engine, and a value crosses the boundary as JSON text.

import { createHash, createHmac, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

const ROOT = path.resolve(import.meta.dirname, '..')
const CRYPTO_MAX_BYTES = 1024 * 1024
const MAX_BASE64_CHARS = Math.ceil(CRYPTO_MAX_BYTES / 3) * 4
const MAX_HEX_CHARS = CRYPTO_MAX_BYTES * 2
const HEX_PATTERN = /^[0-9a-fA-F]*$/
const BASE64_STANDARD_CHARS = /^[A-Za-z0-9+/]*={0,2}$/
const BASE64_URL_CHARS = /^[A-Za-z0-9_-]*={0,2}$/

function requireOptions(value, allowed, what) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${what} must be an object`)
  }
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new Error(`${what} has no option "${key.slice(0, 100)}"`)
    }
  }
  return value
}

function decodeBase64Strict(value, field) {
  if (value.length > MAX_BASE64_CHARS) {
    throw new Error(`${field} exceeds the ${CRYPTO_MAX_BYTES}-byte limit`)
  }
  if (value.length === 0) return Buffer.alloc(0)
  const standard = BASE64_STANDARD_CHARS.test(value)
  const urlSafe = !standard && BASE64_URL_CHARS.test(value)
  if (!standard && !urlSafe) throw new Error(`${field} must be valid Base64`)
  const padIndex = value.indexOf('=')
  if (padIndex >= 0 && value.length % 4 !== 0) throw new Error(`${field} must be valid Base64`)
  const unpaddedLen = padIndex >= 0 ? padIndex : value.length
  if (unpaddedLen % 4 === 1) throw new Error(`${field} must be valid Base64`)
  const normalized = urlSafe ? value.replace(/-/g, '+').replace(/_/g, '/') : value
  const padded = normalized.length % 4 === 0 ? normalized : normalized + '='.repeat(4 - (normalized.length % 4))
  const buf = Buffer.from(padded, 'base64')
  if (buf.byteLength > CRYPTO_MAX_BYTES) {
    throw new Error(`${field} exceeds the ${CRYPTO_MAX_BYTES}-byte limit`)
  }
  return buf
}

function decodeHexStrict(value, field) {
  if (value.length > MAX_HEX_CHARS) {
    throw new Error(`${field} exceeds the ${CRYPTO_MAX_BYTES}-byte limit`)
  }
  if (value.length % 2 !== 0 || !HEX_PATTERN.test(value)) {
    throw new Error(`${field} must be valid hexadecimal`)
  }
  return Buffer.from(value, 'hex')
}

function decodeEncodedString(value, encoding, allowedEncodings, field, encodingField) {
  if (typeof value !== 'string') throw new Error(`${field} must be a string`)
  const resolved = encoding === undefined ? 'utf8' : encoding
  if (typeof resolved !== 'string' || !allowedEncodings.includes(resolved)) {
    throw new Error(`${encodingField} must be one of ${allowedEncodings.join(', ')}`)
  }
  if (resolved === 'utf8') {
    if (Buffer.byteLength(value, 'utf8') > CRYPTO_MAX_BYTES) {
      throw new Error(`${field} exceeds the ${CRYPTO_MAX_BYTES}-byte limit`)
    }
    return Buffer.from(value, 'utf8')
  }
  if (resolved === 'base64') return decodeBase64Strict(value, field)
  return decodeHexStrict(value, field)
}

function cryptoSha256(rawInput) {
  const input = requireOptions(rawInput, ['data', 'encoding'], 'crypto.sha256 input')
  const bytes = decodeEncodedString(input.data, input.encoding, ['utf8', 'base64'], 'data', 'encoding')
  const digest = createHash('sha256').update(bytes).digest()
  return { hex: digest.toString('hex'), base64: digest.toString('base64') }
}

function cryptoHmacSha256(rawInput) {
  const input = requireOptions(rawInput, ['key', 'keyEncoding', 'data', 'dataEncoding'], 'crypto.hmacSha256 input')
  const key = decodeEncodedString(input.key, input.keyEncoding, ['utf8', 'base64', 'hex'], 'key', 'keyEncoding')
  const data = decodeEncodedString(input.data, input.dataEncoding, ['utf8', 'base64'], 'data', 'dataEncoding')
  const digest = createHmac('sha256', key).update(data).digest()
  return { hex: digest.toString('hex'), base64: digest.toString('base64') }
}

function encodingBase64Encode(rawInput) {
  const input = requireOptions(rawInput, ['data', 'bytes', 'urlSafe'], 'encoding.base64Encode input')
  if (input.urlSafe !== undefined && typeof input.urlSafe !== 'boolean') {
    throw new Error('urlSafe must be a boolean')
  }
  const hasData = input.data !== undefined
  const hasBytes = input.bytes !== undefined
  if (hasData === hasBytes) {
    throw new Error('Provide exactly one of data (string) or bytes (number[])')
  }
  let buf
  if (hasData) {
    if (typeof input.data !== 'string') throw new Error('data must be a string')
    if (Buffer.byteLength(input.data, 'utf8') > CRYPTO_MAX_BYTES) {
      throw new Error(`data exceeds the ${CRYPTO_MAX_BYTES}-byte limit`)
    }
    buf = Buffer.from(input.data, 'utf8')
  } else {
    if (!Array.isArray(input.bytes)) throw new Error('bytes must be an array of integers from 0 to 255')
    if (input.bytes.length > CRYPTO_MAX_BYTES) {
      throw new Error(`bytes exceeds the ${CRYPTO_MAX_BYTES}-byte limit`)
    }
    const arr = new Uint8Array(input.bytes.length)
    for (let i = 0; i < input.bytes.length; i++) {
      const value = input.bytes[i]
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 255) {
        throw new Error(`bytes[${i}] must be an integer from 0 to 255`)
      }
      arr[i] = value
    }
    buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)
  }
  return { base64: buf.toString(input.urlSafe ? 'base64url' : 'base64'), byteLength: buf.byteLength }
}

function encodingBase64Decode(rawInput) {
  const input = requireOptions(rawInput, ['data', 'output'], 'encoding.base64Decode input')
  if (typeof input.data !== 'string') throw new Error('data must be a string')
  const output = input.output === undefined ? 'utf8' : input.output
  if (output !== 'utf8' && output !== 'bytes') throw new Error('output must be "utf8" or "bytes"')
  const buf = decodeBase64Strict(input.data, 'data')
  if (output === 'bytes') return { bytes: Array.from(buf), byteLength: buf.byteLength }
  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    throw new Error('Decoded bytes are not valid UTF-8; pass output: "bytes" for binary data')
  }
  return { text, byteLength: buf.byteLength }
}

const json = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const macrotask = () => new Promise((resolve) => setImmediate(resolve))

function apiError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function covers(domain, host) {
  if (!domain.startsWith('*.')) return host === domain
  return host.endsWith(domain.slice(1)) && host.length > domain.length - 1
}

function customOrigin(raw) {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return null
    if (parsed.username !== '' || parsed.password !== '') return null
    const proto = parsed.protocol === 'ws:' ? 'http:' : parsed.protocol === 'wss:' ? 'https:' : parsed.protocol
    return `${proto}//${parsed.host}`.toLowerCase()
  } catch {
    return null
  }
}

// The host's own limits on a plugin's storage and managed jobs.
const STORAGE_MAX_BYTES = 256 * 1024
const STORAGE_MAX_KEYS = 1000
const JOBS_QUEUED = 8
const JOBS_PER_WINDOW = 10
const JOBS_WINDOW_MS = 10 * 60_000
const JOBS_LIST_MAX = 50

/** The request fields an operation's parameters take, each with its rule. */
function requestFields(value, out = new Map()) {
  if (Array.isArray(value)) for (const item of value) requestFields(item, out)
  else if (value && typeof value === 'object') {
    if (typeof value.from === 'string') {
      if (value.from.startsWith('request.')) out.set(value.from.slice('request.'.length), value)
    } else for (const item of Object.values(value)) requestFields(item, out)
  }
  return out
}

function checkJobRequest(operation, request) {
  const refuse = (message) => {
    throw apiError('invalid_params', message)
  }
  if (typeof request !== 'object' || request === null || Array.isArray(request)) refuse('request must be an object')
  const fields = requestFields(operation.parameters)
  for (const key of Object.keys(request)) if (!fields.has(key)) refuse(`Undeclared request field "${key}"`)
  for (const [key, rule] of fields) {
    const value = request[key]
    if (value === undefined) {
      if (!rule.optional && rule.default === undefined) refuse(`Missing required request field "${key}"`)
    } else if (rule.enum) {
      if (!rule.enum.includes(value)) refuse(`Field "${key}" is not one of the allowed values`)
    } else if (rule.minimum !== undefined || rule.maximum !== undefined) {
      if (typeof value !== 'number' || value < (rule.minimum ?? value) || value > (rule.maximum ?? value)) {
        refuse(`Field "${key}" is out of range`)
      }
    } else {
      // eslint-disable-next-line no-control-regex
      if (typeof value !== 'string' || /[\0-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) refuse(`Field "${key}" is not plain text`)
      if (value.length > (rule.maxLength ?? 8000)) refuse(`Field "${key}" is too long`)
    }
  }
}

/**
 * Loads `<root>/<name>/<script>` as the manifest names it.
 *
 * options.settings and options.secrets are the user's values by key, options.credentials holds
 * each Bot channel connection's credentials by connection id, options.fetch answers
 * `network.fetch` and `network.download` with `{ status, headers?, body }` (an object body is sent
 * as JSON, a Buffer as its bytes; a download's request has `download: true`, an upload's `upload`),
 * and options.answer answers `requests.answer`. options.roles makes it a Kettu that reads a
 * message's key and role, and `upload: false` one that has no `network.upload`.
 * options.sessions answers `sessions.list` with the sessions, newest first. options.storage and
 * options.jobs start the plugin with what an earlier run left, as a restart does.
 */
export function loadPlugin(name, options = {}) {
  const dir = path.join(ROOT, name)
  const manifest = JSON.parse(readFileSync(path.join(dir, 'plugin.json'), 'utf8'))
  const entry = manifest.extensions['sh.kettu']
  const yuyu = manifest.extensions?.['com.anzhiyu.yuyucode'] ?? null
  const source = readFileSync(path.join(dir, entry.script), 'utf8')
  const permissions = entry.permissions ?? []
  const platformPermissions = yuyu?.permissions ?? []
  const grantedPermissions = [...permissions, ...(options.grantedPlatformPermissions ?? platformPermissions)]
  const capabilities =
    options.capabilities ??
    (yuyu?.platform === 2
      ? ['yuyu.manifest@1', 'yuyu.pages@1', 'yuyu.profiles@1', 'yuyu.jobs@1']
      : ['yuyu.manifest@1'])
  const platforms = options.platforms ?? [1, 2]
  const domains = permissions.filter((p) => p.startsWith('network:')).map((p) => p.slice(8))
  const hasCustomNetwork = permissions.includes('network.custom')
  const declared = new Map((entry.settings ?? []).map((setting) => [setting.key, setting]))
  const connectionFields = (entry.botChannels ?? []).flatMap((channel) =>
    (channel.connection?.fields ?? []).map((field) => ({ channel: channel.id, field })),
  )

  const settings = { ...options.settings }
  const credentials = { ...options.credentials }
  const secrets = { ...options.secrets }
  let colorMode = options.colorMode ?? 'light'
  let profiles = Array.isArray(options.profiles) ? options.profiles.map((item) => ({ ...item })) : []
  let profilesUnavailable = Boolean(options.profilesUnavailable)
  const profileManageRequests = []
  const pageInvalidations = []
  let nextPendingId = 1
  // Managed jobs, oldest first, as the host keeps them: a test moves one on with `moveJob`.
  const jobs = json(options.jobs ?? [])
  const jobRequests = []
  const jobRefusals = []
  let liveActions = 0
  const storage = new Map(options.storage)
  let storageUnreadable = false
  const listeners = new Map()
  const requests = []
  const answers = []
  const inbounds = []
  // What `network.download` holds by handle, as the host does: once, for this plugin, up to 10 MB.
  const downloads = new Map()
  const used = new Map()
  // What a reply lends by handle, as often as it is asked for until the reply is done.
  const lent = new Map()
  let nextDownload = 1
  const channelStatuses = []
  const wsSockets = new Map()
  const wsSent = []
  const remoteSent = []
  let nextSocketId = 1
  const logs = []
  const statuses = []
  const quotaInvalidations = []
  let lastQuotaInvalidateAt = -Infinity
  const clock = { now: options.now ?? Date.UTC(2026, 10, 24, 12, 0, 0), timers: [], next: 1 }

  const need = (permission) => {
    if (!permissions.includes(permission)) throw apiError('permission_denied', `This call needs the permission "${permission}"`)
  }

  const needPlatform = (permission) => {
    if (!grantedPermissions.includes(permission)) {
      throw apiError('permission_denied', `This call needs the permission "${permission}"`)
    }
  }

  const needJobs = () => {
    needPlatform('yuyu.jobs.submit')
    needPlatform('yuyu.profiles.use')
    if (!capabilities.includes('yuyu.jobs@1')) throw apiError('unavailable', 'Managed jobs are unavailable')
  }

  const ownJob = (input) => {
    const record = jobs.find((item) => item.job === input?.job)
    if (!record) throw apiError('not_found', 'Job not found')
    return record
  }

  const jobChanged = ({ job, state, sequence }) => plugin.emit('yuyu.job.changed', { job, state, sequence })

  const customOrigins = () => {
    if (!hasCustomNetwork) return []
    const origins = []
    for (const [key, setting] of declared.entries()) {
      if (setting.type !== 'url') continue
      const val = key in settings ? settings[key] : setting.default
      const origin = customOrigin(val)
      if (origin) origins.push(origin)
    }
    // Like the host, the address fields of every connection's credentials open their origins.
    for (const values of Object.values(credentials)) {
      for (const { field } of connectionFields) {
        if (field.type !== 'url') continue
        const origin = customOrigin(values?.[field.key])
        if (origin) origins.push(origin)
      }
    }
    return origins
  }

  const assertAllowedUrl = (target, allowWs) => {
    const url = new URL(target)
    const proto = url.protocol
    const isHttp = proto === 'https:' || proto === 'http:'
    const isWs = proto === 'wss:' || proto === 'ws:'
    if (!(allowWs ? isWs : isHttp)) {
      throw new Error(allowWs ? 'Only ws/wss addresses can be reached' : 'Only https addresses can be reached')
    }
    if (url.username !== '' || url.password !== '') {
      throw new Error('Embedded credentials in URLs are not allowed')
    }
    const normalizedOrigin = `${proto === 'ws:' ? 'http:' : proto === 'wss:' ? 'https:' : proto}//${url.host}`.toLowerCase()
    if (hasCustomNetwork && customOrigins().includes(normalizedOrigin)) return url
    if (allowWs ? proto !== 'wss:' : proto !== 'https:') {
      throw new Error(allowWs ? 'Only wss addresses can be reached' : 'Only https addresses can be reached')
    }
    if (url.port !== '' || url.username !== '') throw new Error('Only the default port can be reached')
    if (!domains.some((domain) => covers(domain, url.hostname))) {
      throw new Error(`${url.hostname} is not among the domains this plugin may reach (${domains.join(', ')})`)
    }
    return url
  }

  const calls = {
    'api.version': () => 1,
    'app.locale': () => options.locale ?? 'en',
    'app.colorMode': () => colorMode,
    'settings.get': (key) => {
      const setting = declared.get(key)
      if (!setting || setting.type === 'secret') throw new Error(`No setting "${key}"`)
      if (key in settings) return settings[key]
      return setting.default ?? (setting.type === 'boolean' ? false : setting.options?.[0]?.value ?? '')
    },
    'settings.secret': (key) => {
      if (declared.get(key)?.type !== 'secret') throw new Error(`No secret "${key}"`)
      return secrets[key] ?? null
    },
    'status.set': (text) => {
      if (text !== null && typeof text !== 'string') throw new Error('status.set takes a string or null')
      if (typeof text === 'string' && text.length > 120) throw new Error('status.set exceeds 120 characters')
      statuses.push(text)
      return null
    },
    'storage.get': (key) => {
      if (storageUnreadable) throw new Error('The storage cannot be read')
      return storage.has(key) ? json(storage.get(key)) : null
    },
    'storage.set': (key, value) => {
      if (typeof key !== 'string' || key.length === 0 || key.length > 128) {
        throw apiError('invalid_params', 'A storage key takes 1 to 128 characters')
      }
      const next = Object.fromEntries([...storage, [key, value ?? null]])
      if (Object.keys(next).length > STORAGE_MAX_KEYS) throw apiError('too_large', 'Storage holds too many keys')
      if (Buffer.byteLength(JSON.stringify(next)) > STORAGE_MAX_BYTES) throw apiError('too_large', 'Storage is full')
      storage.set(key, json(value ?? null))
      return null
    },
    'storage.delete': (key) => (storage.delete(key), null),
    'storage.keys': () => [...storage.keys()].sort(),
    'network.fetch': async (target, init = {}) => {
      assertAllowedUrl(target, false)
      const headers = Object.fromEntries(
        Object.entries(init.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
      )
      let body = init.body
      try {
        body = body === undefined ? undefined : JSON.parse(body)
      } catch {
        // A form or text body stays as sent.
      }
      const sent = {
        url: target,
        method: init.method ?? 'GET',
        headers,
        body,
        raw: init.body,
        timeoutMs: init.timeoutMs,
      }
      requests.push(sent)
      const reply = await options.fetch?.(sent)
      if (!reply) throw new Error(`No fake answer for ${sent.method} ${target}`)
      const text = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {})
      return json({ status: reply.status ?? 200, headers: reply.headers ?? {}, body: text })
    },
    'network.download': async (target, init = {}) => {
      assertAllowedUrl(target, false)
      if (init.method !== undefined && String(init.method).toUpperCase() !== 'GET') {
        throw new Error('A download is a GET request')
      }
      const headers = Object.fromEntries(
        Object.entries(init.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
      )
      const sent = { url: target, method: 'GET', headers, download: true, timeoutMs: init.timeoutMs }
      requests.push(sent)
      const reply = await options.fetch?.(sent)
      if (!reply) throw new Error(`No fake answer for GET ${target}`)
      const bytes = Buffer.isBuffer(reply.body)
        ? reply.body
        : Buffer.from(typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {}))
      if (bytes.length > 10 * 1024 * 1024) throw new Error('The response is larger than 10240 KB')
      const status = reply.status ?? 200
      const result = { status, headers: reply.headers ?? {}, file: null, body: '' }
      if (status < 200 || status > 299) return json({ ...result, body: bytes.subarray(0, 4096).toString('utf8') })
      if (bytes.length === 0) return json(result)
      const handle = `pf_test${String(nextDownload++).padStart(4, '0')}`
      downloads.set(handle, { url: target, bytes })
      return json({ ...result, file: { handle, size: bytes.length } })
    },
    'network.upload': async (input = {}) => {
      assertAllowedUrl(input.url, false)
      const method = (input.method ?? 'POST').toUpperCase()
      if (method !== 'POST' && method !== 'PUT') throw new Error('The method must be one of POST, PUT')
      const headers = Object.fromEntries(
        Object.entries(input.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
      )
      const { handle, field, name, contentType } = input.file ?? {}
      const fields = input.fields ?? {}
      if (!Object.values(fields).every((value) => typeof value === 'string')) throw new Error('fields must be strings')
      if (field === undefined && Object.keys(fields).length > 0) throw new Error('fields go only with a form')
      if (field !== undefined && headers['content-type']) throw new Error('The header "content-type" of a form is set by Kettu')
      const file = lent.get(handle)
      if (!file) throw new Error('The file handle is unknown, or the event it came with is already done')
      const sent = {
        url: input.url,
        method,
        headers,
        timeoutMs: input.timeoutMs,
        upload: { field, fields, name: name ?? file.name, contentType: contentType ?? file.mimeType, bytes: file.bytes },
      }
      requests.push(sent)
      const reply = await options.fetch?.(sent)
      if (!reply) throw new Error(`No fake answer for ${method} ${input.url}`)
      const text = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {})
      return json({ status: reply.status ?? 200, headers: reply.headers ?? {}, body: text })
    },
    'network.ws.open': async (opts = {}) => {
      assertAllowedUrl(opts.url, true)
      const id = `ws-${nextSocketId++}`
      const record = { id, url: opts.url, headers: opts.headers ?? {}, open: true }
      wsSockets.set(id, record)
      await options.wsOpen?.(record)
      return { id }
    },
    'network.ws.send': (opts = {}) => {
      const record = wsSockets.get(opts.id)
      if (!record || !record.open) throw new Error(`WebSocket ${opts.id} is not open`)
      const frame = { id: opts.id, data: opts.data, encoding: opts.encoding ?? 'text' }
      wsSent.push(frame)
      options.wsSend?.(frame)
      return null
    },
    'network.ws.close': (opts = {}) => {
      const record = wsSockets.get(opts.id)
      if (record) {
        record.open = false
        wsSockets.delete(opts.id)
      }
      return null
    },
    'sessions.start': async (opts) => {
      need('sessions.start')
      if (!options.start) throw new Error('No fake agent configured')
      return options.start(opts)
    },
    'sessions.read': async (opts) => {
      need('sessions.content')
      if (!options.read) throw new Error('No fake turns configured')
      return options.read(opts)
    },
    'sessions.list': (opts = {}) => {
      need('sessions.summary')
      return json({ sessions: (options.sessions?.(opts) ?? []).slice(0, opts.limit) })
    },
    'bots.list': (opts = {}) => {
      need('bots.bridge')
      return json(
        options.botsList?.(opts) ?? {
          bots: [{ id: 'bot-1', handle: 'dev', name: 'Dev Bot', paused: false, isDefault: true, replyMode: null, scope: [] }],
          defaultBotId: 'bot-1',
          // Only a Kettu that reads keys and roles says so; one from before is the default here.
          ...(options.roles ? { roles: true } : {}),
        },
      )
    },
    'bots.inbound': async (msg) => {
      need('bots.bridge')
      for (const file of msg.files ?? []) {
        if (file.handle !== undefined && !downloads.has(file.handle)) {
          throw new Error('A file handle is unknown, already used or expired')
        }
      }
      for (const file of msg.files ?? []) {
        if (file.handle !== undefined) used.set(file.handle, downloads.get(file.handle))
        if (file.handle !== undefined) downloads.delete(file.handle)
      }
      inbounds.push(json(msg))
      return json((await options.inbound?.(msg)) ?? { accepted: true, action: 'routed', botId: 'bot-1' })
    },
    'bots.credentials': (opts = {}) => {
      need('bots.bridge')
      const channel = (entry.botChannels ?? []).find((item) => item.id === opts.channel)
      if (!channel?.connection) throw new Error(`Channel "${opts.channel}" declares no connection`)
      const values = credentials[opts.connection]
      if (!values) throw new Error('Unknown connection')
      const out = {}
      for (const field of channel.connection.fields) {
        if (typeof values[field.key] === 'string' && values[field.key] !== '') out[field.key] = values[field.key]
      }
      return out
    },
    'bots.channelStatus': (status) => {
      need('bots.bridge')
      channelStatuses.push(json(status))
      return null
    },
    'connector.session': async () => {
      need('kettu.connector')
      return json(
        (await options.connectorSession?.()) ?? {
          signedIn: true,
          connectorUrl: 'https://connectors.kettu.sh',
          hostId: 'host-test-1',
          accessToken: 'tok-connector',
        },
      )
    },
    'random.bytes': (length) => {
      if (!Number.isInteger(length) || length < 1 || length > 256) {
        throw new Error('random.bytes takes 1 to 256 bytes')
      }
      return randomBytes(length).toString('hex')
    },
    'crypto.sha256': (input) => cryptoSha256(input),
    'crypto.hmacSha256': (input) => cryptoHmacSha256(input),
    'encoding.base64Encode': (input) => encodingBase64Encode(input),
    'encoding.base64Decode': (input) => encodingBase64Decode(input),
    'requests.answer': async (input) => {
      need('requests.answer')
      answers.push(json(input))
      await options.answer?.(input)
      return { request: input.request, decision: input.decision }
    },
    'remote.hosts.list': async () => {
      need('remote.hosts')
      return json(
        (await options.remoteHosts?.()) ?? [
          { id: 'host-mac-mini', name: 'Mac Mini', platform: 'darwin', online: true },
        ],
      )
    },
    'remote.stream.send': async (params = {}) => {
      need('remote.stream')
      const entryMsg = json(params)
      remoteSent.push(entryMsg)
      await options.remoteStreamSend?.(entryMsg)
      return null
    },
    'providers.list': () => {
      need('providers.read')
      return json(options.providers ?? [])
    },
    'quota.invalidate': () => {
      if (!entry.quotaSource) {
        throw new Error('quota.invalidate requires a declared quotaSource in plugin.json')
      }
      if (clock.now - lastQuotaInvalidateAt < 5000) {
        return { accepted: false }
      }
      lastQuotaInvalidateAt = clock.now
      quotaInvalidations.push(clock.now)
      return { accepted: true }
    },
    'yuyu.profiles.list': (input) => {
      needPlatform('yuyu.profiles.use')
      if (profilesUnavailable || !capabilities.includes('yuyu.profiles@1')) {
        throw apiError('unavailable', 'Protected plugin settings are unavailable')
      }
      if (!yuyu || yuyu.platform !== 2) throw apiError('permission_denied', 'Platform 2 required')
      if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        throw apiError('invalid_params', 'Invalid profile arguments')
      }
      const keys = Object.keys(input)
      if (keys.length === 0) {
        if (!(yuyu.profiles ?? []).length) throw apiError('permission_denied', 'No profiles declared')
      } else if (keys.length === 1 && typeof input.template === 'string') {
        if (!(yuyu.profiles ?? []).some((item) => item.id === input.template)) {
          throw apiError('permission_denied', `Undeclared profile template "${input.template}"`)
        }
      } else {
        throw apiError('invalid_params', 'Invalid profile arguments')
      }
      const rows = profiles
        .filter((row) => input.template === undefined || (row.template ?? yuyu.profiles[0]?.id) === input.template)
        .map(({ id, label, kind = 'endpoint', model, enabled, isDefault, revision, secretState }) => ({
          id,
          label,
          kind,
          model,
          enabled: Boolean(enabled),
          isDefault: Boolean(isDefault),
          revision: Number.isSafeInteger(revision) ? revision : 1,
          secretState,
        }))
      return json(rows)
    },
    'yuyu.profiles.manage': async (input) => {
      needPlatform('yuyu.profiles.use')
      if (profilesUnavailable || !capabilities.includes('yuyu.profiles@1')) {
        throw apiError('unavailable', 'Protected plugin settings are unavailable')
      }
      if (!yuyu || yuyu.platform !== 2) throw apiError('permission_denied', 'Platform 2 required')
      if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        throw apiError('invalid_params', 'Invalid profile arguments')
      }
      const keys = Object.keys(input)
      const { template, action, id } = input
      if (typeof template !== 'string' || !(yuyu.profiles ?? []).some((item) => item.id === template)) {
        throw apiError('permission_denied', 'Undeclared profile template')
      }
      if (action === 'add') {
        if (keys.length !== 2) throw apiError('invalid_params', 'Invalid add arguments')
      } else if (
        ['edit', 'copy', 'delete', 'disable', 'setDefault'].includes(action) &&
        keys.length === 3 &&
        typeof id === 'string' &&
        /^[a-zA-Z0-9_-]{1,128}$/.test(id)
      ) {
        const exists = profiles.some(
          (row) => row.id === id && (row.template ?? yuyu.profiles[0]?.id) === template,
        )
        if (!exists) throw apiError('unavailable', 'Profile not found')
      } else {
        throw apiError('invalid_params', 'Invalid profile arguments')
      }
      const recorded = json(input)
      profileManageRequests.push(recorded)
      if (options.onProfileManage) return json(await options.onProfileManage(recorded))
      return { pending: `pending-${nextPendingId++}` }
    },
    'yuyu.jobs.submit': (input) => {
      needJobs()
      if (liveActions === 0) throw apiError('permission_denied', 'Jobs can only be submitted from a live user action')
      const refused = jobRefusals.shift()
      if (refused) throw apiError(refused, `The host refused the job: ${refused}`)
      const { profile, revision, operation, request, ...rest } = input ?? {}
      if (Object.keys(rest).some((key) => key !== 'refs' && key !== 'collection')) {
        throw apiError('invalid_params', 'Unknown job option')
      }
      const row = profiles.find((item) => item.id === profile)
      if (!row || !row.enabled || row.secretState !== 'set' || (row.revision ?? 1) !== revision) {
        throw apiError('unavailable', 'Profile is unavailable or outdated')
      }
      const template = yuyu.profiles.find((item) => item.id === (row.template ?? yuyu.profiles[0].id))
      const declaredOperation = template.operations.find((item) => item.id === operation)
      if (!declaredOperation) throw apiError('not_found', 'Operation is not declared on this profile template')
      checkJobRequest(declaredOperation, request)
      if (jobs.some((job) => job.state === 'awaitingConsent')) {
        throw apiError('busy', 'Another job confirmation is already open for this plugin')
      }
      if (jobs.filter((job) => job.state === 'queued').length >= JOBS_QUEUED) {
        throw apiError('busy', 'Too many queued jobs for this plugin')
      }
      if (jobRequests.filter((item) => clock.now - item.at < JOBS_WINDOW_MS).length >= JOBS_PER_WINDOW) {
        throw apiError('busy', 'Too many job confirmation requests in the last 10 minutes')
      }
      const record = {
        job: `job_test${String(jobs.length + 1).padStart(8, '0')}`,
        sequence: 1,
        state: 'awaitingConsent',
        items: [],
        errors: [],
      }
      jobs.push(record)
      jobRequests.push({ at: clock.now, ...json(input) })
      // The host tells the plugin before the call has answered.
      void jobChanged(record)
      return { job: record.job, state: record.state }
    },
    'yuyu.jobs.get': (input) => {
      needJobs()
      return ownJob(input)
    },
    'yuyu.jobs.list': (input = {}) => {
      needJobs()
      if (options.jobsUnreadable) throw apiError('unavailable', 'The saved jobs cannot be read')
      const limit = input.limit ?? 20
      if (!Number.isInteger(limit) || limit < 1 || limit > JOBS_LIST_MAX) {
        throw apiError('invalid_params', 'limit is out of range')
      }
      const newest = [...jobs].reverse()
      const start = input.cursor ? newest.findIndex((job) => job.job === input.cursor) + 1 : 0
      const page = newest.slice(start, start + limit)
      return { jobs: page, ...(start + limit < newest.length ? { next: page.at(-1).job } : {}) }
    },
    'yuyu.jobs.cancel': async (input) => {
      needJobs()
      const record = ownJob(input)
      if (['awaitingConsent', 'queued', 'submitting', 'running', 'downloading'].includes(record.state)) {
        await plugin.moveJob(record.job, { state: 'cancelled', outcome: 'cancelled', failureCode: 'cancelled' })
      }
      return { job: record.job, state: record.state, ...(record.sent ? { mayHaveBeenCharged: true } : {}) }
    },
    'yuyu.jobs.retryDownload': (input) => {
      needJobs()
      const { job, state } = ownJob(input)
      return { job, state }
    },
    'yuyu.pages.invalidate': (input) => {
      needPlatform('yuyu.pages')
      if (!capabilities.includes('yuyu.pages@1')) {
        throw apiError('unavailable', 'Plugin pages are unavailable')
      }
      if (
        typeof input !== 'object' ||
        input === null ||
        Array.isArray(input) ||
        Object.keys(input).length !== 1 ||
        typeof input.page !== 'string' ||
        !(yuyu?.pages ?? []).some((page) => page.id === input.page)
      ) {
        throw apiError('invalid_params', 'Invalid page name')
      }
      pageInvalidations.push(input.page)
      return { queued: true }
    },
  }

  if (!options.legacy) {
    calls['yuyu.api.info'] = () =>
      json({
        app: 'yuyu-code',
        appVersion: options.appVersion === undefined ? '0.3.0' : options.appVersion,
        kettuVersion: '0.1.85',
        api: 1,
        apiVersions: [1],
        platforms,
        capabilities,
        limits: {
          pages: 8,
          sidebar: 1,
          profiles: 8,
          profileInstances: 32,
          operations: 8,
          idChars: 32,
          mediaItems: 14,
          resultRules: 8,
          parameterDepth: 12,
          descriptorBytes: 65536,
        },
        calls: Object.keys(calls).sort(),
        events: [
          'app.locale',
          'app.colorMode',
          'settings.changed',
          'view.data',
          'view.action',
          'action.run',
          ...(capabilities.includes('yuyu.pages@1')
            ? ['yuyu.page.data', 'yuyu.page.action', 'yuyu.page.closed']
            : []),
          ...(capabilities.includes('yuyu.jobs@1') ? ['yuyu.job.changed'] : []),
        ].sort(),
        granted: [...grantedPermissions],
      })
  }

  // A Kettu from before files went out has no such call.
  if (options.upload === false) delete calls['network.upload']

  const sandbox = vm.createContext({})
  const kettu = {
    call: async (call, ...args) => {
      if (!Object.hasOwn(calls, call)) throw apiError('unknown_function', `The plugin API has no call "${call}"`)
      return json(await calls[call](...json(args)))
    },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(listener)
      return () => listeners.get(event).delete(listener)
    },
  }
  const timers = {
    setTimeout(callback, ms = 0) {
      const id = clock.next++
      clock.timers.push({ id, at: clock.now + Math.max(1, Number(ms) || 0), callback })
      return id
    },
    clearTimeout(id) {
      clock.timers = clock.timers.filter((timer) => timer.id !== id)
    },
  }
  const log = (level) => (...args) => logs.push({ level, text: args.map(String).join(' ') })
  const module = { exports: {} }
  Object.assign(sandbox, {
    kettu,
    module,
    exports: module.exports,
    console: Object.freeze({ log: log('info'), info: log('info'), warn: log('warn'), error: log('error'), debug: log('debug') }),
    ...timers,
  })
  vm.runInContext('delete globalThis.Intl; delete globalThis.WebAssembly', sandbox)
  vm.runInContext('(function (now) { Date.now = now })', sandbox)(() => clock.now)
  vm.runInContext(source, sandbox, { filename: `${name}/${entry.script}` })

  const plugin = {
    manifest,
    entry,
    call: kettu.call,
    exports: module.exports,
    requests,
    answers,
    inbounds,
    /** What a handle a message passed on to `bots.inbound` held: `{ url, bytes }`. */
    handed: (handle) => used.get(handle),
    channelStatuses,
    wsSockets,
    wsSent,
    remoteSent,
    logs,
    statuses,
    quotaInvalidations,
    storage,
    clock,
    profileManageRequests,
    pageInvalidations,
    jobs,
    /** What the script asked `yuyu.jobs.submit` for, in order. */
    jobRequests,
    /** The next submission is refused with this error code. */
    refuseJob: (code) => void jobRefusals.push(code),
    /** Moves a job on as the host does, and tells the plugin. */
    async moveJob(job, patch) {
      const record = jobs.find((item) => item.job === job)
      Object.assign(record, json(patch), { sequence: record.sequence + 1 })
      await jobChanged(record)
    },
    setSetting: (key, value) => void (settings[key] = value),
    setSecret: (key, value) => void (secrets[key] = value),
    setCredentials: (connection, values) => void (credentials[connection] = values),
    setColorMode: (mode) => void (colorMode = mode),
    setProfiles: (next) => void (profiles = next.map((item) => ({ ...item }))),
    setStorageUnreadable: (next) => void (storageUnreadable = Boolean(next)),
    setProfilesUnavailable: (next) => void (profilesUnavailable = Boolean(next)),
    /** Lends files for the time of `send`, as Kettu does with a reply; it gets what the payload holds. */
    async lend(files, send) {
      const refs = files.map(({ name, mimeType, kind, bytes }) => {
        const handle = `pf_lent${nextDownload++}`
        lent.set(handle, { name, mimeType, bytes })
        return { handle, name, size: bytes.length, mimeType, kind }
      })
      try {
        return await send(refs)
      } finally {
        for (const { handle } of refs) lent.delete(handle)
      }
    },
    /** The listeners' answers for an event, in the order they were added. */
    async emit(event, payload) {
      const out = []
      if (event === 'yuyu.page.action') liveActions++
      try {
        for (const listener of [...(listeners.get(event) ?? [])]) {
          out.push(json(await listener(json(payload))))
        }
      } finally {
        if (event === 'yuyu.page.action') liveActions--
      }
      return out
    },
    /** The first listener's answer, as a hook is answered. */
    async hook(event, payload) {
      const answers = await plugin.emit(event, payload)
      return answers.find((answer) => answer !== null && answer !== undefined)
    },
    /** What a tool the script exports answers with. */
    async tool(toolName, args) {
      const declaredTool = entry.tools?.find((tool) => tool.name === toolName)
      if (!declaredTool) throw new Error(`The manifest declares no tool "${toolName}"`)
      return json(await module.exports[toolName](json(args)))
    },
    /** Moves the clock on, running the timers that fall due and the work they start. */
    async advance(ms) {
      const target = clock.now + ms
      for (;;) {
        await macrotask()
        const due = clock.timers.filter((timer) => timer.at <= target).sort((a, b) => a.at - b.at || a.id - b.id)[0]
        if (!due) break
        clock.timers = clock.timers.filter((timer) => timer !== due)
        clock.now = Math.max(clock.now, due.at)
        due.callback()
      }
      clock.now = target
      await macrotask()
    },
    pendingTimers: () => clock.timers.length,
  }
  return plugin
}
