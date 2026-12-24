// @ts-check

// Passes the notices the user picks on to push services. Each service is one channel, so the user
// chooses on the plugin's page which kinds of notices go where.

/** @typedef {{ title: string, text: string, kind: string }} Notice */
/** @typedef {{ url: string, method?: string, headers?: Record<string, string>, body?: string }} Request */
/**
 * @typedef {object} Service
 * @property {{ en: string, 'zh-CN': string }} name
 * @property {() => Promise<boolean>} ready
 * @property {(notice: Notice) => Promise<Request>} request
 * @property {(body: string) => string | null} [refused] What the service says went wrong in an answer with status 200.
 */

const CUT = {
  en: '\n\n(cut, open Yuyu Code to read the rest)',
  'zh-CN': '\n\n（内容过长，请在鱼鱼 Code 里查看全文）',
}

/** @param {any} error */
const message = (error) => String(error?.message ?? error)
/** @param {string} key */
const secret = async (key) => ((await kettu.call('settings.secret', key)) ?? '').trim()
/** @param {string} key */
const setting = async (key) => String((await kettu.call('settings.get', key)) ?? '').trim()

/** The keys that go to an address the user enters, by service. @type {Record<string, { key: string, address: () => Promise<string> }>} */
const OWN_ADDRESS = {
  bark: {
    key: 'barkKey',
    address: async () => (await setting('barkServer')).replace(/\/+$/, '') || 'https://api.day.app',
  },
  webhook: { key: 'webhookSecret', address: () => setting('webhookUrl') },
}

/** Where the origin a key was first sent to is kept. @param {string} key */
const sentTo = (key) => `sentTo:${key}`

/** An address's origin, written one way, or null when its host is not plain to read. @param {string} url */
function originOf(url) {
  const match = /^(https?):\/\/([a-z0-9._-]+|\[[0-9a-f:.]+\])(:\d+)?(?:[/?#]|$)/i.exec(url)
  if (!match) return null
  const scheme = match[1].toLowerCase()
  const port = match[3] === undefined || match[3] === (scheme === 'https' ? ':443' : ':80') ? '' : match[3]
  return `${scheme}://${match[2].toLowerCase()}${port}`
}

/**
 * Whether an origin is http to a host outside this computer and the private networks, going by its
 * text alone: a script cannot ask DNS. A host the client's URL parser would read as another one,
 * such as `010.0.0.1` or `134744072`, counts as public.
 * @param {string} origin
 */
function isPublicHttp(origin) {
  if (!origin.startsWith('http://')) return false
  const host = origin.slice('http://'.length)
  const v6 = /^\[([0-9a-f:.]+)\](?::\d*)?$/.exec(host)
  if (v6) return !/^(?:[0:]*:0{0,3}1$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/.test(v6[1])
  const name = host.replace(/:\d*$/, '')
  if (!/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/.test(name)) return true
  const labels = name.split('.')
  if (/^(?:\d+|0x[0-9a-f]*)$/.test(labels[labels.length - 1])) {
    if (labels.length !== 4 || !labels.every((label) => /^(?:0|[1-9]\d{0,2})$/.test(label))) return true
    const [a, b] = labels.map(Number)
    return !(
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127)
    )
  }
  return labels.length > 1 && !/\.(?:local|lan|internal|home\.arpa|localhost)$/.test(name)
}

const isChinese = async () => (await kettu.call('app.locale')) === 'zh-CN'

/** Why a key may not go to an address at all, or null. @param {string | null} origin @param {boolean} zh */
function unsafe(origin, zh) {
  if (!origin) return zh ? '设置里的地址看起来不对。' : 'The address in the settings does not look right.'
  if (!isPublicHttp(origin)) return null
  return zh
    ? '公网 http 不加密，没有发送密钥，请改用 https。'
    : 'Public http is not encrypted, so the key was not sent. Use https instead.'
}

/**
 * The address the user entered for a service, and the key to send there, or '' when there is none.
 * The request has to use this address: one read again may be another by then. The first origin a
 * key goes to is kept, and written before the request, so a changed address never gets the key of
 * the one before it.
 * @param {string} id
 */
async function keyFor(id) {
  const { key: name, address: entered } = OWN_ADDRESS[id]
  // Before the key: saving a new one clears this record, so read the other way round, an old key
  // could pass as one that was never sent.
  const known = await kettu.call('storage.get', sentTo(name))
  const key = await secret(name)
  const address = await entered()
  if (!key) return { key, address }
  const zh = await isChinese()
  const origin = originOf(address)
  const problem = unsafe(origin, zh)
  if (problem) throw new Error(problem)
  if (known === null) await kettu.call('storage.set', sentTo(name), origin)
  else if (known !== origin) {
    throw new Error(
      zh
        ? '地址换了，没有发送原来的密钥。请核对密钥，再到「推送服务」里点「把密钥用于当前地址」。'
        : 'The address changed, so the old key was not sent. Check it, then choose “Use the key for this address” under Services.',
    )
  }
  return { key, address }
}

/** Whether a service's key was sent to another address than the one set now. @param {string} id */
async function moved(id) {
  const own = OWN_ADDRESS[id]
  if (!own || !(await secret(own.key))) return false
  const known = await kettu.call('storage.get', sentTo(own.key))
  return known !== null && known !== originOf(await own.address())
}

/** @param {string} char */
function bytesOf(char) {
  const code = /** @type {number} */ (char.codePointAt(0))
  return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
}

/**
 * Cuts a text to a number of bytes, never inside a character, and says that it was cut.
 * @param {string} text @param {number} max @param {string} [note]
 */
function clip(text, max, note = '…') {
  let used = 0
  for (const char of text) used += bytesOf(char)
  if (used <= max) return text
  let room = max
  for (const char of note) room -= bytesOf(char)
  let out = ''
  for (const char of text) {
    room -= bytesOf(char)
    if (room < 0) break
    out += char
  }
  return out + note
}

/** The first characters of a text. @param {string} text @param {number} max */
function first(text, max) {
  const chars = [...text]
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`
}

const JSON_TYPE = { 'content-type': 'application/json; charset=utf-8' }

/** @param {string} body */
function parsed(body) {
  try {
    return /** @type {Record<string, any>} */ (JSON.parse(body)) ?? {}
  } catch {
    return {}
  }
}

/**
 * Reads an answer whose `field` holds a code, `good` being the one for success.
 * @param {string} field @param {number} good @param {string} said
 * @returns {(body: string) => string | null}
 */
const coded = (field, good, said) => (body) => {
  const answer = parsed(body)
  if (Number(answer[field]) === good && answer[field] !== undefined) return null
  // WeCom adds a number for its support and the address of this computer.
  return String(answer[said] ?? answer.message ?? (body || 'an empty answer')).split(', hint:')[0]
}

/** What a service says about a request it did not take, or '' when that is a page or a long text. @param {string} body */
function reason(body) {
  const answer = parsed(body)
  const said = [answer.message, answer.errmsg, answer.msg, answer.error].find((text) => typeof text === 'string' && text)
  if (said) return String(said)
  return body.length <= 200 && !/[<{]/.test(body) ? body.trim() : ''
}

const SECRETS = ['serverchanKey', 'barkKey', 'pushplusToken', 'wecomKey', 'dingtalkToken', 'dingtalkSecret', 'slackUrl', 'webhookSecret']

/**
 * Takes the keys out of a text that is shown: some services repeat them in their answer, as they
 * are or as an address or JSON writes them.
 * @param {string} text
 */
async function withoutKeys(text) {
  for (const name of SECRETS) {
    const value = await secret(name)
    for (const part of [value, ...value.split(/[/?&=]/)]) {
      if (part.length < 8) continue
      for (const written of [encodeURIComponent(part), inJson(part), part]) text = text.split(written).join('…')
    }
  }
  return text
}

/** What a service said, short enough to show. The keys go first: half of one is not found any more. @param {string} said */
const shown = async (said) => first(await withoutKeys(said), 200)

/** A robot's key from its whole address or from the key alone. @param {string} value @param {string} name */
function keyOf(value, name) {
  const match = new RegExp(`[?&]${name}=([^&#\\s]+)`).exec(value)
  const key = match ? match[1] : value
  if (!/^[A-Za-z0-9_-]{8,}$/.test(key)) throw new Error('The webhook address or key does not look right.')
  return key
}

/**
 * Puts the notice into a template, each value written the way its place needs it.
 * @param {string} template @param {Record<string, string>} values @param {(value: string) => string} write
 */
const fill = (template, values, write) =>
  template.replace(/(?:\{\{|%7B%7B)\s*(title|text|kind|secret)\s*(?:\}\}|%7D%7D)/gi, (_all, name) =>
    write(values[String(name).toLowerCase()] ?? ''),
  )

const inJson = (/** @type {string} */ value) => JSON.stringify(value).slice(1, -1)

/** @type {Record<string, Service>} */
const SERVICES = {
  serverchan: {
    name: { en: 'ServerChan', 'zh-CN': 'Server酱' },
    ready: async () => (await secret('serverchanKey')) !== '',
    refused: coded('code', 0, 'message'),
    async request({ title, text }) {
      const key = await secret('serverchanKey')
      const third = /^sctp(\d+)t[A-Za-z0-9]+$/.exec(key)
      if (!third && !/^[A-Za-z0-9]{10,}$/.test(key)) throw new Error('The SendKey does not look right.')
      return {
        url: third
          ? `https://${third[1]}.push.ft07.com/send/${key}.send`
          : `https://sctapi.ftqq.com/${key}.send`,
        headers: JSON_TYPE,
        // The service takes a title of one line and 32 characters.
        body: JSON.stringify({ title: first(title.replace(/\s+/g, ' '), 32), desp: text || title }),
      }
    },
  },
  bark: {
    name: { en: 'Bark', 'zh-CN': 'Bark' },
    ready: async () => (await secret('barkKey')) !== '',
    refused: coded('code', 200, 'message'),
    async request({ title, text }) {
      const { key, address } = await keyFor('bark')
      return {
        url: `${address}/push`,
        headers: JSON_TYPE,
        // Apple refuses a push of more than 4 KB in all.
        body: JSON.stringify({
          device_key: key,
          title: clip(title, 300),
          body: clip(text || title, 2500),
          group: 'Yuyu Code',
        }),
      }
    },
  },
  pushplus: {
    name: { en: 'PushPlus', 'zh-CN': 'PushPlus 推送加' },
    ready: async () => (await secret('pushplusToken')) !== '',
    refused: coded('code', 200, 'msg'),
    async request({ title, text }) {
      return {
        url: 'https://www.pushplus.plus/send',
        headers: JSON_TYPE,
        body: JSON.stringify({
          token: await secret('pushplusToken'),
          title: clip(title, 280),
          content: clip(text || title, 18000),
          template: 'markdown',
        }),
      }
    },
  },
  wecom: {
    name: { en: 'WeCom', 'zh-CN': '企业微信' },
    ready: async () => (await secret('wecomKey')) !== '',
    refused: coded('errcode', 0, 'errmsg'),
    async request({ title, text }) {
      const key = keyOf(await secret('wecomKey'), 'key')
      return {
        url: `https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=${key}`,
        headers: JSON_TYPE,
        body: JSON.stringify({
          msgtype: 'markdown',
          markdown: { content: `**${clip(title, 300)}**${text ? `\n${clip(text, 3600, await cutNote())}` : ''}` },
        }),
      }
    },
  },
  dingtalk: {
    name: { en: 'DingTalk', 'zh-CN': '钉钉' },
    ready: async () => (await secret('dingtalkToken')) !== '',
    refused: coded('errcode', 0, 'errmsg'),
    async request({ title, text }) {
      const token = keyOf(await secret('dingtalkToken'), 'access_token')
      const signing = await secret('dingtalkSecret')
      let url = `https://oapi.dingtalk.com/robot/send?access_token=${token}`
      if (signing) {
        const timestamp = Date.now()
        const { base64 } = await kettu.call('crypto.hmacSha256', { key: signing, data: `${timestamp}\n${signing}` })
        url += `&timestamp=${timestamp}&sign=${encodeURIComponent(base64)}`
      }
      const head = clip(title, 300)
      return {
        url,
        headers: JSON_TYPE,
        body: JSON.stringify({
          msgtype: 'markdown',
          markdown: { title: head, text: `### ${head}${text ? `\n\n${clip(text, 16000, await cutNote())}` : ''}` },
        }),
      }
    },
  },
  slack: {
    name: { en: 'Slack', 'zh-CN': 'Slack' },
    ready: async () => (await secret('slackUrl')) !== '',
    refused: (body) => (body.trim() === 'ok' ? null : body || 'an empty answer'),
    async request({ title, text }) {
      const url = await secret('slackUrl')
      if (!/^https:\/\/hooks\.slack\.com\/[A-Za-z0-9/_-]+$/.test(url)) {
        throw new Error('The address must start with https://hooks.slack.com/.')
      }
      const plain = (/** @type {string} */ value) =>
        value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      return {
        url,
        headers: JSON_TYPE,
        body: JSON.stringify({ text: `*${plain(clip(title, 300))}*${text ? `\n${plain(clip(text, 30000, await cutNote()))}` : ''}` }),
      }
    },
  },
  webhook: {
    name: { en: 'Your own webhook', 'zh-CN': '自定义 Webhook' },
    ready: async () => (await setting('webhookUrl')) !== '',
    async request(notice) {
      const { key, address } = await keyFor('webhook')
      const format = await setting('webhookFormat')
      const template = await setting('webhookBody')
      const values = { ...notice, secret: key }
      const url = fill(address, values, encodeURIComponent)
      /** @type {Record<string, string>} */
      const headers = (await kettu.call('settings.get', 'webhookBearer')) && key ? { authorization: `Bearer ${key}` } : {}
      if (format === 'get') return { url, method: 'GET', headers }
      if (format === 'form') {
        const body = template
          ? fill(template, values, encodeURIComponent)
          : Object.entries(notice).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')
        return { url, headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' }, body }
      }
      if (format === 'text') {
        const body = template ? fill(template, values, (value) => value) : `${notice.title}\n${notice.text}`.trim()
        return { url, headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' }, body }
      }
      const body = template ? fill(template, values, inJson) : JSON.stringify(notice)
      try {
        JSON.parse(body)
      } catch {
        throw new Error('The body in the settings is not valid JSON.')
      }
      return { url, headers: { ...headers, ...JSON_TYPE }, body }
    },
  },
}

const cutNote = async () => ((await isChinese()) ? CUT['zh-CN'] : CUT.en)

const wait = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(() => resolve(null), ms))

/**
 * Sends one notice. A service that is busy or does not answer is asked once more. Errors name the
 * service and never its address, which holds the key.
 * @param {string} id @param {Notice} notice
 */
async function send(id, notice) {
  const service = SERVICES[id]
  if (!service) throw new Error(`No channel ${id}`)
  if (!(await service.ready())) throw new Error(`${service.name.en} is not set up yet. Add its key in the plugin's settings.`)
  const { url, method = 'POST', headers, body } = await service.request(notice)
  for (let attempt = 0; ; attempt++) {
    /** @type {string} */
    let problem
    try {
      const answer = await kettu.call('network.fetch', url, { method, headers, ...(body === undefined ? {} : { body }) })
      if (answer.status >= 200 && answer.status < 300) {
        const refused = service.refused?.(answer.body) ?? null
        if (refused === null) return
        throw new Error(`${service.name.en} refused it: ${await shown(refused)}`)
      }
      const said = await shown(reason(answer.body))
      problem = `${service.name.en} answered ${answer.status}${said ? `: ${said}` : ''}`
      if (answer.status !== 429 && answer.status < 500) throw new Error(problem)
    } catch (error) {
      problem = await withoutKeys(message(error).split(url).join(service.name.en))
      if (problem.startsWith(service.name.en)) throw new Error(problem)
      problem = `${service.name.en} could not be reached: ${problem}`
    }
    if (attempt > 0) throw new Error(await withoutKeys(problem))
    await wait(2000)
  }
}

kettu.on('channel.notice', async ({ channel, kind, title, text, fullText }) => {
  try {
    await send(channel, { title, text: fullText ?? text ?? '', kind })
    await kettu.call('status.set', null)
  } catch (error) {
    await kettu.call('status.set', message(error).slice(0, 120))
    throw error
  }
})

kettu.on('view.data', async ({ locale }) => {
  const zh = locale === 'zh-CN'
  const rows = []
  for (const [id, service] of Object.entries(SERVICES)) {
    const ready = await service.ready()
    const elsewhere = ready && (await moved(id))
    rows.push({
      id,
      title: zh ? service.name['zh-CN'] : service.name.en,
      icon: /** @type {const} */ ('bell'),
      badges: [
        elsewhere
          ? { text: zh ? '地址换了' : 'Address changed', tone: /** @type {const} */ ('warning') }
          : ready
            ? { text: zh ? '已设置' : 'Set up', tone: /** @type {const} */ ('success') }
            : { text: zh ? '未设置' : 'Not set up', tone: /** @type {const} */ ('neutral') },
      ],
      actions: [
        ...(elsewhere ? [{ id: 'useKey', label: zh ? '把密钥用于当前地址' : 'Use the key for this address' }] : []),
        ...(ready ? [{ id: 'test', label: zh ? '发送测试通知' : 'Send a test' }] : []),
      ],
    })
  }
  return { rows }
})

kettu.on('view.action', async ({ action, row, locale }) => {
  const zh = locale === 'zh-CN'
  if (action === 'useKey' && row && Object.hasOwn(OWN_ADDRESS, row)) {
    const { key, address } = OWN_ADDRESS[row]
    const origin = originOf(await address())
    const problem = unsafe(origin, zh)
    if (problem) return { error: problem }
    await kettu.call('storage.set', sentTo(key), origin)
    return { notice: zh ? `密钥以后会发给 ${origin}。` : `The key will now be sent to ${origin}.` }
  }
  if (action !== 'test' || !row) return { error: `No action ${action}` }
  try {
    await send(row, {
      title: zh ? '鱼鱼 Code 测试通知' : 'Yuyu Code test notice',
      text: zh ? '看到这条，说明鱼鱼 Code 的通知能送到这里。' : 'If you read this, notices from Yuyu Code reach you here.',
      kind: 'test',
    })
  } catch (error) {
    return { error: message(error) }
  }
  return { notice: zh ? '已发送' : 'Sent' }
})

// A new key is for the address set now. The script hears this only while it runs, so “Use the key
// for this address” does the same by hand.
kettu.on('settings.changed', async ({ key }) => {
  if (Object.values(OWN_ADDRESS).some((own) => own.key === key)) await kettu.call('storage.delete', sentTo(key))
})
