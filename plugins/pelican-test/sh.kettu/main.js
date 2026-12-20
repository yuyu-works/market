// @ts-check
// Pelican Test. No network access or agent sessions until a reviewed plan is consumed.
/** @typedef {import('../../types').ViewAction} Action */
/** @typedef {import('../../types').FormField} Field */
/** @typedef {import('../../types').ViewData} View */
/** @typedef {import('../../types').ViewActionRequest} Input */
/** @typedef {Record<string,string|boolean>} Values */
/** @typedef {{id:string,model:string,protocol:string,url:string}} Target */
/** @typedef {{target:Target,effort:string,sample:number}} Task */
/** @typedef {{id:string,tasks:Task[],prompt:string,seed:string,limit:number,kind:string,expires:number}} Plan */
/** @typedef {{model?:string,finish?:string,input?:number,output?:number,reasoning?:number,text?:string,error?:string,truncated?:boolean}} Reply */
/** @typedef {Omit<Reply,'text'> & {id:string,group:string,target:string,requested:string,effort:string,sample:number,seed:string,ms:number,status:string,size:number,svg?:string,changed?:boolean,time:number}} Result */
/** @typedef {(en:string,zh:string)=>string} Translate */
/** @param {string} locale @returns {Translate} */
const lang = (locale) => (en, zh) => (locale.startsWith('zh') ? zh : en)
/** @param {string} s */
function byteLength(s) {
  let size = 0
  for (const char of s) {
    const c = char.charCodeAt(0)
    size += char.length === 2 ? 4 : c < 128 ? 1 : c < 2048 ? 2 : 3
  }
  return size
}
/** @param {string} key */
const setting = async (key) => String(await kettu.call('settings.get', key)).trim()
const protocols = ['chat', 'responses', 'messages', 'gemini']
/** @param {string} raw @param {string} protocol @param {string} model */
function endpoint(raw, protocol, model) {
  if (
    !/^https:\/\/[a-zA-Z0-9.-]+(?::[0-9]{1,5})?(?:\/[a-zA-Z0-9._~:/+-]*)?$/.test(raw) ||
    /\/\.{1,2}(?:\/|$)/.test(raw) ||
    !/^[\w][\w.+:/~-]{0,89}$/.test(model) ||
    !protocols.includes(protocol)
  )
    return ''
  const base = raw.replace(/\/+$/, '')
  const operation =
    protocol === 'gemini'
      ? '/models/' + encodeURIComponent(model.replace(/^models\//, '')) + ':generateContent'
      : protocol === 'messages'
        ? '/messages'
        : protocol === 'responses'
          ? '/responses'
          : '/chat/completions'
  const version = protocol === 'gemini' ? '/v1beta' : '/v1'
  const url = base.endsWith(operation)
    ? base
    : base + (/\/v[0-9]+(?:beta|alpha)?$/.test(base) ? '' : version) + operation
  return url.length <= 260 ? url : ''
}
async function targets() {
  /** @type {Target[]} */
  const list = []
  for (const id of ['a', 'b', 'c']) {
    const base = await setting(id + 'Url')
    if (!base) continue
    const model = await setting(id + 'Model'),
      protocol = await setting(id + 'Protocol')
    const url = endpoint(base, protocol, model)
    if (url) list.push({ id, model, protocol, url })
  }
  const agents = new Set((await setting('agents')).split(/[\s,，]+/))
  for (const id of agents) {
    if (list.length < 45 && /^[a-z][a-z0-9-]+(?:~[a-z0-9-]{1,40})?$/.test(id) && id.length <= 85)
      list.push({ id: 'agent:' + id, model: id, protocol: 'agent', url: '' })
  }
  return list
}
/** @param {Target} t */
const label = (t) => (t.url ? t.id.toUpperCase() + ' · ' + t.model + ' · ' + t.protocol : 'CLI · ' + t.model)

/** @param {string} seed @param {Translate} tr */
function randomPrompt(seed, tr) {
  let x = 2166136261
  for (const c of seed) x = Math.imul(x ^ c.charCodeAt(0), 16777619)
  /** @param {string} words */
  const pick = (words) => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    const list = words.split('|')
    return list[(x >>> 0) % list.length]
  }
  const bird = pick(
    tr(
      'puffin|heron|kingfisher|pelican|hoopoe|flamingo|magpie|cockatoo',
      '海鹦|苍鹭|翠鸟|鹈鹕|戴胜|火烈鸟|喜鹊|凤头鹦鹉',
    ),
  )
  const scene = pick(
    tr(
      'at a moonlit pier|in a bamboo grove|on a frozen lake|by a lighthouse|on a salt flat|in a rainy alley|in an orchard',
      '在月光下的码头|在竹林中|在冰封的湖面上|在灯塔旁|在盐滩上|在雨巷中|在果园里',
    ),
  )
  const vehicle = pick(
    tr(
      'riding a bicycle|driving a tiny tractor|on a scooter|steering a sailboat|on roller skates|riding a unicycle|on a skateboard',
      '骑自行车|开迷你拖拉机|骑滑板车|驾驶帆船|滑旱冰|骑独轮车|玩滑板',
    ),
  )
  return tr(
    'Draw an SVG of a ' + bird + ' ' + vehicle + ' ' + scene + '.',
    '用 SVG 画一只' + bird + scene + vehicle + '。',
  )
}

/** @param {Task} task @param {string} prompt @param {number} limit @param {string} key */
function request({ target: t, effort }, prompt, limit, key) {
  /** @type {Record<string,string>} */
  const headers = { 'content-type': 'application/json' }
  const model = t.model
  const custom = effort !== 'default'
  let body
  if (t.protocol === 'messages') {
    headers['x-api-key'] = key
    headers['anthropic-version'] = '2023-06-01'
    body = {
      model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: limit,
      ...(custom ? { thinking: { type: 'adaptive' }, output_config: { effort } } : {}),
    }
  } else if (t.protocol === 'gemini') {
    headers['x-goog-api-key'] = key
    body = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        maxOutputTokens: limit,
        ...(custom ? { thinkingConfig: { thinkingLevel: effort.toUpperCase() } } : {}),
      },
    }
  } else {
    headers.authorization = 'Bearer ' + key
    body =
      t.protocol === 'responses'
        ? {
            model,
            input: prompt,
            max_output_tokens: limit,
            store: false,
            ...(custom ? { reasoning: { effort } } : {}),
          }
        : {
            model,
            messages: [{ role: 'user', content: prompt }],
            max_completion_tokens: limit,
            ...(custom ? { reasoning_effort: effort } : {}),
          }
  }
  return { method: /** @type {const} */ ('POST'), headers, body: JSON.stringify(body), timeoutMs: 60000 }
}

/** @param {unknown} v */
const count = (v) => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : undefined)
/** @param {unknown} v */
const nameOf = (v) => (typeof v === 'string' && /^[a-zA-Z0-9_./:+~-]{1,128}$/.test(v) ? v : undefined)
/** @param {any[]} values @param {string} type */
const parts = (values, type) =>
  values
    .filter((v) => v && !v.thought && (!type || v.type === type) && typeof v.text === 'string')
    .map((v) => v.text)
    .join('')
/** @param {string} protocol @param {any} data @returns {Reply} */
function response(protocol, data) {
  if (!data || data.error || data.status === 'failed') return { error: 'invalid' }
  const usage = data.usage ?? data.usageMetadata ?? {}
  const candidate = data.candidates?.[0],
    choice = data.choices?.[0]
  let text, finish
  switch (protocol) {
    case 'messages':
      text = parts(data.content, 'text')
      finish = data.stop_reason
      break
    case 'gemini':
      text = parts(candidate?.content?.parts ?? [], '')
      finish = candidate?.finishReason ?? data.promptFeedback?.blockReason
      break
    case 'responses':
      text =
        data.output_text ??
        parts(
          (data.output ?? [])
            .filter(/** @param {any} v */ (v) => v.type === 'message')
            .flatMap(/** @param {any} v */ (v) => v.content),
          'output_text',
        )
      finish = data.incomplete_details?.reason ?? data.status
      break
    default:
      text = choice?.message?.content
      if (Array.isArray(text)) text = parts(text, 'text')
      finish = choice?.finish_reason
  }
  return {
    text: typeof text === 'string' ? text : '',
    finish: nameOf(finish),
    model: nameOf(data.model ?? data.modelVersion),
    truncated:
      /^(length|max_tokens|max_output_tokens|model_context_window_exceeded|incomplete)$/i.test(finish) ||
      data.status === 'incomplete',
    input: count(usage.input_tokens ?? usage.prompt_tokens ?? usage.promptTokenCount),
    output: count(usage.output_tokens ?? usage.completion_tokens ?? usage.candidatesTokenCount),
    reasoning: count(
      usage.completion_tokens_details?.reasoning_tokens ??
        usage.output_tokens_details?.reasoning_tokens ??
        usage.thoughtsTokenCount ??
        usage.reasoning_tokens,
    ),
  }
}

/** @param {Task} task @param {string} prompt @param {number} limit @param {string} key @returns {Promise<Reply>} */
async function api(task, prompt, limit, key) {
  try {
    const reply = await kettu.call('network.fetch', task.target.url, request(task, prompt, limit, key))
    if (reply.status < 200 || reply.status >= 300) return { error: 'HTTP ' + Number(reply.status) }
    if (byteLength(reply.body) > 256 * 1024) return { error: 'large' }
    const data = response(task.target.protocol, JSON.parse(reply.body))
    if ([data.text, data.model, data.finish].some((s) => s?.includes(key))) return { error: 'invalid' }
    return data
  } catch (e) {
    const msg = String(e)
    return {
      error: /timeout|timed out|超时/i.test(msg)
        ? 'timeout'
        : /larger than|too large|过大|超过/.test(msg)
          ? 'large'
          : e instanceof SyntaxError
            ? 'invalid'
            : 'network',
    }
  }
}

// Rebuild a static SVG subset. Never interpolate original tag or attribute markup.
const shapes = new Set(
  'svg g path rect circle ellipse line polyline polygon defs linearGradient radialGradient stop clipPath mask title desc text tspan'.split(
    ' ',
  ),
)
const paint = new Set(
  'fill stroke opacity stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-miterlimit stroke-opacity fill-opacity fill-rule clip-rule clip-path mask stop-color stop-opacity color font-size font-weight font-family text-anchor dominant-baseline'.split(
    ' ',
  ),
)
const geometry = new Set(
  'id viewBox preserveAspectRatio width height x y x1 y1 x2 y2 cx cy r rx ry d points dx dy transform gradientUnits gradientTransform spreadMethod offset fx fy clipPathUnits maskUnits maskContentUnits'.split(
    ' ',
  ),
)
/** @param {string} s */
function safeValue(s) {
  return (
    /^url\(#[A-Za-z_][\w.-]*\)$/.test(s) ||
    (/^[a-zA-Z0-9#.% ,()+_\-\t\r\n]*$/.test(s) && !/url\s*\(/i.test(s))
  )
}
/** @param {string} value */
const validXmlText = (value) =>
  !/[\x00-\x08\x0b\x0c\x0e-\x1f]|&(?!(?:amp|lt|gt|quot|apos|#\d{1,7}|#x[\da-fA-F]{1,6});)/.test(value)
/** @param {string} svg */
function cleanSvg(svg) {
  /** @type {{name:string,keep:boolean}[]} */
  const stack = []
  const output = []
  let i = 0,
    changed = false,
    nodes = 0
  const tag = /<([a-zA-Z_][\w:.-]*)/y
  const closing = /<\/([\w:.-]+)\s*>/y
  const attr = /\s+([a-zA-Z_][\w:.-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y
  const end = /\s*(\/?)>/y
  while (i < svg.length) {
    const parent = stack[stack.length - 1]
    if (!parent && i > 0) return
    if (svg.startsWith('<!--', i)) {
      const stop = svg.indexOf('-->', i + 4)
      if (stop < 0) return
      changed = true
      i = stop + 3
      continue
    }
    if (svg[i] !== '<') {
      const next = svg.indexOf('<', i)
      if (next < 0) return
      const text = svg.slice(i, next)
      if (!validXmlText(text) || text.includes(']]>')) return
      if (parent.keep && ['text', 'title', 'desc', 'tspan'].includes(parent.name))
        output.push(text.replace(/`/g, '&#96;'))
      else if (text.trim()) changed = true
      i = next
      continue
    }
    if (svg.startsWith('</', i)) {
      closing.lastIndex = i
      const close = closing.exec(svg)
      if (!close || !parent || close[1] !== parent.name) return
      stack.pop()
      if (parent.keep) output.push('</' + parent.name + '>')
      i += close[0].length
      continue
    }
    tag.lastIndex = i
    const open = tag.exec(svg)
    if (!open || ++nodes > 5000 || stack.length > 64) return
    const name = open[1]
    if (!parent && name !== 'svg') return
    const keep = (!parent || parent.keep) && shapes.has(name)
    if (!keep) changed = true
    const attrs = new Map(),
      seen = new Set()
    i += open[0].length
    for (;;) {
      attr.lastIndex = i
      const match = attr.exec(svg)
      if (!match) break
      i = attr.lastIndex
      const k = match[1],
        value = match[2] ?? match[3]
      if (seen.has(k) || !validXmlText(value) || seen.size > 100) return
      seen.add(k)
      if (!keep) continue
      if (k === 'xmlns' && value === 'http://www.w3.org/2000/svg') continue
      if (k === 'style') {
        changed = true
        for (const rule of value.split(';')) {
          const split = rule.indexOf(':')
          const key = rule.slice(0, split).trim(),
            val = rule.slice(split + 1).trim()
          if (split > 0 && paint.has(key) && safeValue(val)) attrs.set(key, val)
        }
      } else if ((paint.has(k) || geometry.has(k)) && safeValue(value)) attrs.set(k, value)
      else changed = true
    }
    end.lastIndex = i
    const stop = end.exec(svg)
    if (!stop) return
    i = end.lastIndex
    if (keep) {
      if (!parent) attrs.set('xmlns', 'http://www.w3.org/2000/svg')
      output.push('<' + name, ...Array.from(attrs, ([k, v]) => ' ' + k + '="' + v + '"'), stop[1] + '>')
    }
    if (!stop[1]) stack.push({ name, keep })
  }
  if (!stack.length && nodes) return { svg: output.join(''), changed }
}

/** @param {Reply} reply */
function drawing(reply) {
  const raw = reply.text?.trim() || ''
  const start = raw.search(/<svg(?=[\s/>])/)
  let depth = 0,
    end
  if (start >= 0) {
    const tags = /<\/?svg(?=[\s/>])[^<>]*>/g
    tags.lastIndex = start
    for (let tag; (tag = tags.exec(raw));) {
      if (tag[0].startsWith('</')) depth--
      else if (!tag[0].endsWith('/>')) depth++
      if (!depth) {
        end = tags.lastIndex
        break
      }
    }
  }
  const svg = start < 0 ? '' : raw.slice(start, end)
  const size = byteLength(svg)
  const status = reply.error
    ? 'failed'
    : reply.truncated
      ? 'truncated'
      : !raw
        ? 'empty'
        : start < 0
          ? 'missing'
          : !end
            ? 'truncated'
            : 'invalid'
  if (status !== 'invalid') return { status, size }
  const cleaned = cleanSvg(svg)
  return cleaned ? { ...cleaned, status: 'complete', size } : { status, size }
}

/** @type {Map<string,Plan>} */
const pending = new Map()
/** @type {{plan:Plan,done:number,cancelled:boolean}|undefined} */
let current
let backgroundFailure = false
/** @type {Map<string,string>} */
const overflow = new Map()
kettu.on('settings.changed', () => {
  pending.clear()
  if (current) current.cancelled = true
})
/** @returns {Promise<Result[]>} */
async function historyRows() {
  const rows = await kettu.call('storage.get', 'history')
  return Array.isArray(rows) ? rows : []
}
/** @param {Result} row */
async function save(row) {
  const rows = [row, ...(await historyRows())].slice(0, 12)
  // Keep statistics for a whole comparison even if its artwork overflows storage.
  for (let i = rows.length - 1; i >= 0 && byteLength(JSON.stringify(rows)) > 245760; i--) {
    const old = rows[i]
    if (old.svg) {
      overflow.set(old.id, old.svg)
      delete old.svg
    }
  }
  for (const key of overflow.keys()) if (!rows.some((r) => r.id === key)) overflow.delete(key)
  await kettu.call('storage.set', 'history', rows)
}
/** @param {Result} r */
const artwork = (r) => r.svg || overflow.get(r.id) || ''
/** @param {Plan} plan */
const stopped = (plan) => current?.plan !== plan || current.cancelled
/** @param {Plan} plan @param {Target} t @returns {Promise<Reply>} */
async function agent(plan, t) {
  const session = await kettu.call('sessions.start', {
    agent: t.model,
    title: 'Pelican Test',
    prompt: plan.prompt,
  })
  if (session.agent !== t.model) return { error: 'agent' }
  for (let poll = 0; poll < 300 && !stopped(plan); poll++) {
    await new Promise((resolve) => setTimeout(() => resolve(null), 2000))
    if (stopped(plan)) break
    const { sessions } = await kettu.call('sessions.list', { limit: 200 })
    const state = sessions.find((s) => s.id === session.id)?.state
    if (['failed', 'auth_required', 'closed'].includes(state || '')) return { error: 'agent' }
    if (state === 'ready') {
      const { turns } = await kettu.call('sessions.read', { id: session.id, limit: 1 })
      const turn = turns[0]
      if (turn && turn.number === 1 && turn.agent === session.agent)
        return { text: turn.assistant, finish: 'ready', truncated: byteLength(turn.assistant) >= 24560 }
      if (turn) return { error: 'agent' }
    }
  }
  return { error: 'timeout' }
}
/** @param {Plan} plan @param {Task} task @param {string} prompt @returns {Promise<Reply>} */
async function send(plan, task, prompt) {
  const t = task.target
  try {
    const selected = (await targets()).find((v) => v.id === t.id)
    if (JSON.stringify(t) !== JSON.stringify(selected)) return { error: 'changed' }
    if (!t.url) return stopped(plan) ? { error: 'cancelled' } : await agent(plan, t)
    const key = await kettu.call('settings.secret', t.id + 'Secret')
    if (!key || /[\r\n]/.test(key)) return { error: 'key' }
    if (stopped(plan)) return { error: 'cancelled' }
    return await api(task, prompt, plan.limit, key)
  } catch {
    return { error: t.url ? 'network' : 'agent' }
  }
}
/** @param {Plan} plan */
async function run(plan) {
  for (const [index, task] of plan.tasks.entries()) {
    if (stopped(plan)) return
    const time = Date.now()
    const { text, ...reply } = await send(plan, task, plan.prompt)
    if (stopped(plan)) return
    const details =
      plan.kind === 'check'
        ? { status: reply.error ? 'failed' : text ? 'connected' : 'empty', size: 0 }
        : drawing({ ...reply, text })
    await save({
      ...reply,
      ...details,
      id: plan.id + '-' + index,
      group: plan.id,
      target: task.target.id,
      requested: task.target.model,
      effort: task.effort,
      sample: task.sample,
      seed: plan.seed,
      ms: Date.now() - time,
      time,
    })
    if (current) current.done++
    if (reply.error) break
  }
}

/** @param {string} id @param {string} text @param {Record<string,string>} [params] @returns {Action} */
const link = (id, text, params = {}) => ({ id, label: text, open: { view: id, params } })
/** @param {Translate} tr */
const recent = (tr) => link('recent', tr('Results', '测试记录'))
/** @param {string} key @param {string} title @param {string[][]} pairs @param {string} [value] @param {string} [description] @returns {Field} */
function choice(key, title, pairs, value, description) {
  const options = pairs.map(([value, label]) => ({ value, label: label || value }))
  return {
    key,
    label: title,
    type: 'choice',
    options,
    value: options.find((v) => v.value === value)?.value ?? options[0].value,
    description,
  }
}
/** @param {Translate} tr @param {Target[]} list @param {Values} v @returns {Promise<View>} */
async function form(tr, list, v) {
  const picks = list.map((t) => [t.id, label(t)])
  const none = ['none', tr('None', '不选')]
  const seed = await kettu.call('random.bytes', 4)
  const noTarget = !list.length
  const language = tr('en', 'zh')
  return {
    scope: [
      tr('SVG drawing', 'SVG 绘图'),
      tr('Review before sending · Charges may apply', '发送前确认 · 可能产生费用'),
    ],
    fields: [
      choice(
        'target',
        tr('Target', '测试目标'),
        noTarget ? [['none', tr('Configure a target first', '请先在插件设置中添加目标')]] : picks,
        String(v.target),
        tr(
          'Use a signed-in local agent or configure A, B or C on the plugin page.',
          '选择已登录的本机智能体，或在插件页配置接口 A、B、C。',
        ),
      ),
      choice(
        'mode',
        tr('Drawing prompt', '题目'),
        [
          ['en', 'Classic · Pelican riding a bicycle'],
          ['zh', '经典 · 骑自行车的鹈鹕'],
          ['random', tr('Random · Bird, scene and vehicle', '随机 · 鸟、场景和交通工具')],
          ['custom', tr('Custom', '自定义')],
        ],
        String(v.mode || language),
      ),
      {
        key: 'seed',
        type: 'text',
        label: tr('Random seed', '随机种子'),
        value: seed,
        maxLength: 40,
        description: tr(
          'Reuse the seed in this language to repeat the prompt.',
          '同一语言下输入相同种子可复现题目。',
        ),
      },
      {
        key: 'prompt',
        type: 'text',
        label: tr('Custom prompt', '自定义提示词'),
        maxLength: 2000,
        placeholder: tr('For Custom only · never include secrets', '仅在自定义时使用，请勿输入密钥'),
        value: String(v.prompt || ''),
      },
      choice(
        'compare',
        tr('Compare', '对比方式'),
        [
          ['single', tr('Single target', '单个目标')],
          ['targets', tr('Two or three targets', '两到三个目标')],
          ['effort', tr('One API · low vs high', '同一接口 · 低与高推理')],
        ],
        String(v.compare),
      ),
      choice('second', tr('Second target', '第二个目标'), [none, ...picks], String(v.second)),
      choice('third', tr('Third target', '第三个目标'), [none, ...picks], String(v.third)),
      choice(
        'effort',
        tr('Reasoning · API only', '推理强度 · 仅接口'),
        [
          ['default', tr('Model default', '模型默认')],
          ['low', tr('Low', '低')],
          ['medium', tr('Medium', '中')],
          ['high', tr('High', '高')],
        ],
        String(v.effort),
        tr(
          'API timeout 60 s. High effort may time out. Check model support.',
          '接口限时 60 秒，高推理可能超时。请确认模型支持所选强度。',
        ),
      ),
      choice(
        'limit',
        tr('Output limit · API tokens', '输出上限 · 接口 token'),
        [['2048'], ['4096'], ['8192'], ['16384']],
        String(v.limit || 4096),
      ),
      choice('samples', tr('Samples per setting', '每组样本数'), [['1'], ['2'], ['3']], String(v.samples)),
    ],
    submit: { id: 'preview', label: tr('Review requests', '核对请求'), icon: 'play', disabled: noTarget },
    actions: [{ id: 'reroll', label: tr('New random prompt', '重抽随机题'), icon: 'reload' }, recent(tr)],
  }
}
/** @param {Plan} plan */
function review(plan) {
  if (pending.size >= 8) pending.delete([...pending.keys()][0])
  pending.set(plan.id, plan)
  return { open: { view: 'review', params: { id: plan.id } } }
}
/** @param {Input} input @param {Translate} tr */
async function prepare({ view, values: v = {}, row }, tr) {
  const list = await targets()
  const check = view === 'connections'
  const selected = list.find((t) => t.id === (check ? row : v.target))
  const invalid = { error: tr('Check the selected targets and settings.', '请检查所选目标和设置。') }
  if (!selected || (check && !selected.url)) return invalid
  const id = await kettu.call('random.bytes', 8)
  const expires = Date.now() + 300000
  if (check)
    return review({
      id,
      tasks: [{ target: selected, effort: 'default', sample: 1 }],
      seed: '',
      limit: 16,
      kind: 'check',
      prompt: 'Reply OK.',
      expires,
    })
  const seed = v.mode === 'random' ? String(v.seed || '').trim() : ''
  const prompt =
    v.mode === 'en'
      ? 'Draw an SVG of a pelican riding a bicycle.'
      : v.mode === 'zh'
        ? '请用 SVG 画一只骑自行车的鹈鹕。'
        : v.mode === 'random' && seed && /^[\w.-]{1,40}$/.test(seed)
          ? randomPrompt(seed, tr)
          : v.mode === 'custom'
            ? String(v.prompt || '').trim()
            : ''
  if (!prompt || prompt.length > 2000)
    return { error: tr('Enter a prompt or an alphanumeric seed.', '请填写自定义提示词或字母数字种子。') }
  const limit = Number(v.limit),
    samples = Number(v.samples),
    effort = String(v.effort)
  const multi = v.compare === 'targets',
    split = v.compare === 'effort'
  if (
    ![2048, 4096, 8192, 16384].includes(limit) ||
    ![1, 2, 3].includes(samples) ||
    !['default', 'low', 'medium', 'high'].includes(effort) ||
    (split && !selected.url)
  )
    return invalid
  const ids = multi ? [v.target, v.second, ...(v.third === 'none' ? [] : [v.third])] : [v.target]
  if (new Set(ids).size !== ids.length) return invalid
  const tasks = []
  for (let sample = 1; sample <= samples; sample++) {
    for (const name of ids) {
      const target = list.find((t) => t.id === name)
      if (!target) return invalid
      for (const strength of split ? ['low', 'high'] : [target.url ? effort : 'default'])
        tasks.push({ target, effort: strength, sample })
    }
  }
  return review({ id, tasks, prompt, seed, limit, kind: 'draw', expires })
}
/** @param {Translate} tr @param {Plan|undefined} p @returns {View} */
function confirmForm(tr, p) {
  if (!p || Date.now() > p.expires)
    return {
      fields: [
        choice('expired', tr('Request expired', '请求已失效'), [
          ['back', tr('Go back to review again', '请返回重新核对')],
        ]),
      ],
      submit: { id: 'expired', label: tr('Expired', '已失效'), disabled: true },
      actions: [recent(tr)],
    }
  const cli = p.tasks.some((t) => !t.target.url)
  /** @type {Field[]} */
  const fields = []
  for (const { target: t, effort, sample } of p.tasks)
    if (sample === 1) {
      fields.push(
        choice(
          'item' + fields.length,
          tr('Target and model', '目标与模型'),
          [[t.id, label(t)]],
          undefined,
          t.url
            ? t.url + ' · ' + effort
            : tr(
                'Last model and effort selected in the agent. No API token cap.',
                '沿用智能体上次选择的模型和推理设置，无法指定 token 上限。',
              ),
        ),
      )
    }
  if (p.prompt)
    for (let i = 0; i < p.prompt.length; i += 290)
      fields.push(
        choice(
          'prompt' + i,
          tr('Prompt', '提示词'),
          [['text', p.seed ? 'Seed · ' + p.seed : 'SVG / ' + p.kind]],
          undefined,
          p.prompt.slice(i, i + 290),
        ),
      )
  fields.push(
    choice(
      'count',
      tr('Planned requests', '计划请求次数'),
      [['count', String(p.tasks.length)]],
      undefined,
      tr(
        'One call per API sample or one session per CLI sample. No retries.',
        '每份接口样本一次请求，智能体每份样本新开一个会话。不重试。',
      ),
    ),
  )
  if (p.tasks.some((t) => t.target.url))
    fields.push(
      choice(
        'limit',
        tr('API output limit', '接口输出上限'),
        [['cap', p.limit + ' tokens']],
        undefined,
        tr(
          '60 s per request. Cancellation discards the pending response and stops queued calls.',
          '每次请求限时 60 秒。取消会丢弃在途回复、停止后续请求。',
        ),
      ),
    )
  fields.push({
    key: 'agree',
    type: 'switch',
    label: tr('Charges may apply · I agree', '可能产生费用 · 我已确认'),
    value: false,
    description: cli
      ? tr(
          'Agent sessions may use tools and make multiple calls. Stop active sessions in the sidebar.',
          '智能体会话可能调用工具和多次请求模型。已启动的会话需在侧栏中停止。',
        )
      : tr(
          'Only these endpoints will receive requests. Sent requests may still be billed.',
          '只向所列地址发送。已经发出的请求仍可能计费。',
        ),
  })
  return {
    fields,
    submit: { id: 'run', label: tr('Send requests', '确认发送'), icon: 'play' },
    actions: [recent(tr)],
  }
}

/** @param {Result} r @param {Translate} tr */
function status(r, tr) {
  /** @type {Record<string,string>} */
  const names = {
    complete: tr('Complete', '完整'),
    truncated: tr('Truncated', '被截断'),
    empty: tr('Empty reply', '空回复'),
    missing: tr('No SVG', '没有 SVG'),
    invalid: tr('Invalid or unsupported SVG', '无效或不支持的 SVG'),
    connected: tr('Connected', '连接成功'),
    failed: tr('Failed', '失败'),
  }
  /** @type {Record<string,string>} */
  const errors = {
    timeout: tr('Timed out', '已超时'),
    large: tr('Response over 256 KiB', '回复超过 256 KiB'),
    network: tr('Request failed', '请求失败'),
    key: tr('Check the API key', '请检查密钥'),
    changed: tr('Settings changed', '设置已变更'),
    agent: tr('Check the agent and sign-in', '请检查智能体和登录状态'),
    invalid: tr('Invalid response', '回包无效'),
  }
  return r.error ? errors[r.error] || r.error : names[r.status] || r.status
}
/** @param {Result} r */
const titleOf = (r) =>
  (r.target.startsWith('agent:') ? 'CLI' : r.target.toUpperCase()) +
  ' · ' +
  r.requested +
  ' · ' +
  r.effort +
  ' #' +
  r.sample
/** @param {string} s */
const svgBlock = (s) => '```svg\n' + s + '\n```'
/** @param {Result} r @param {Translate} tr @returns {View} */
function detail(r, tr) {
  const svg = artwork(r)
  const inline = svg.length > 0 && svg.length <= 19980
  const signals = []
  if (r.status === 'empty' || r.status === 'truncated') signals.push(status(r, tr))
  if (r.effort === 'high' && !r.reasoning)
    signals.push(tr('No reasoning tokens reported', '未报告推理 token'))
  if (r.model && r.model !== r.requested)
    signals.push(tr('Returned model name differs', '返回的模型名不一致'))
  const notes = [
    signals.length
      ? tr('Hints only, not a verdict', '仅供排查，不能据此判断降智') + ' · ' + signals.join(' / ')
      : '',
    r.changed ? tr('Unsafe or unsupported markup removed.', '已移除不安全或不支持的标记。') : '',
    svg
      ? tr(
          'Select this result with @ in the composer to attach it.',
          '在输入框用 @ 选取此记录，可随消息附上。',
        )
      : r.status === 'complete'
        ? tr('Artwork expired. Statistics retained.', '图已过期，保留统计。')
        : '',
  ].filter(Boolean)
  const actions = [recent(tr)]
  if (svg) actions.unshift(link('source', tr('Copy SVG', '复制 SVG'), { id: r.id, page: '0' }))
  return {
    title: titleOf(r),
    subtitle: notes.join('\n'),
    icon: 'chart',
    badges: [
      { text: status(r, tr), tone: ['complete', 'connected'].includes(r.status) ? 'success' : 'warning' },
    ],
    fields: [
      { label: tr('Elapsed', '耗时'), value: r.ms + ' ms' },
      {
        label: tr('Input / output / reasoning', '输入 / 输出 / 推理'),
        value: [r.input, r.output, r.reasoning].map((v) => v ?? '—').join(' / ') + ' tokens',
      },
      { label: tr('Returned model', '返回模型'), value: r.model || '—', mono: true },
      { label: tr('Finish reason', '结束原因'), value: r.finish || '—' },
      {
        label: 'SVG',
        value: r.size + ' B' + (svg && !inline ? tr(' · Too large for preview', ' · 超过预览上限') : ''),
      },
      ...(r.seed ? [{ label: tr('Seed', '种子'), value: r.seed }] : []),
    ],
    body: inline ? svgBlock(svg) : '',
    actions,
  }
}
/** @param {Result[]} rows @param {Translate} tr @returns {View} */
function compare(rows, tr) {
  const width = 360
  let combined = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width * rows.length + ' 330">'
  const fields = rows.map((r, i) => {
    const svg = artwork(r)
    const box = /\bviewBox="([0-9 .,+-]+)"/.exec(svg)?.[1]
    const w = /\bwidth="([0-9.]+)(?:px)?"/.exec(svg)?.[1] || '512'
    const h = /\bheight="([0-9.]+)(?:px)?"/.exec(svg)?.[1] || '512'
    const prefix = 'pic' + i + '-'
    combined +=
      '<svg x="' +
      i * width +
      '" width="350" height="320" viewBox="' +
      (box || '0 0 ' + w + ' ' + h) +
      '">' +
      svg
        .replace(/^<svg[^>]*>|<\/svg>$/g, '')
        .replace(/id="/g, 'id="' + prefix)
        .replace(/url\(#/g, 'url(#' + prefix) +
      '</svg>'
    return {
      label: i + 1 + ' · ' + titleOf(r),
      value: status(r, tr) + ' · ' + r.ms + ' ms · ' + (r.output ?? '—') + ' tokens · ' + r.size + ' B',
    }
  })
  combined += '</svg>'
  return {
    title: tr('Same prompt · left to right', '同题对比 · 从左至右'),
    fields,
    body:
      combined.length <= 19980 && rows.every((r) => artwork(r))
        ? svgBlock(combined)
        : tr('Open individual results for previews or source.', '请单独打开结果查看图或源码。'),
    actions: [
      ...rows.map((r, i) => ({
        ...link('result', String(i + 1) + ' · ' + r.effort, { id: r.id }),
        id: 'open' + i,
      })),
      recent(tr),
    ],
  }
}
/** @param {Result} row @param {number} page @param {Translate} tr @returns {View} */
function source(row, page, tr) {
  const svg = artwork(row)
  const pages = Math.ceil(svg.length / 15000)
  const actions = [link('result', tr('Details', '详情'), { id: row.id })]
  if (page + 1 < pages)
    actions.unshift(link('source', tr('Next part', '下一段'), { id: row.id, page: String(page + 1) }))
  return {
    title: 'SVG · ' + (page + 1) + ' / ' + pages,
    subtitle: tr('Copy the sanitized parts in order.', '按顺序复制清洗后的片段并拼接。'),
    body: '```xml\n' + svg.slice(page * 15000, (page + 1) * 15000) + '\n```',
    actions,
  }
}
/** @param {Translate} tr @param {Result[]} rows @returns {View} */
function results(tr, rows) {
  const actions = [link('draw', tr('New test', '新测试'))]
  if (current)
    actions.unshift(
      { id: 'refresh', icon: 'reload', label: tr('Refresh', '刷新') },
      { id: 'cancel', label: tr('Cancel', '取消') },
    )
  const scope = current
    ? [
        tr('Running · refresh to update', '测试中 · 请刷新查看'),
        current.done + ' / ' + current.plan.tasks.length,
      ]
    : [
        backgroundFailure
          ? tr('Test interrupted. Could not save results.', '测试中断，未能保存结果。')
          : tr('Recent results', '最近结果'),
      ]
  return {
    actions,
    scope,
    empty: { title: current ? tr('Waiting for a reply', '正在等待回复') : tr('No results yet', '暂无结果') },
    rows: rows.map((r) => {
      const actions = [link('result', tr('Details', '详情'), { id: r.id })]
      if (rows.some((other) => other.group === r.group && other.sample === r.sample && other.id !== r.id))
        actions.unshift(link('compare', tr('Compare', '对比'), { id: r.id }))
      return {
        id: r.id,
        title: titleOf(r),
        subtitle:
          status(r, tr) + ' · ' + new Date(r.time).toISOString().slice(0, 19).replace('T', ' ') + ' UTC',
        end: r.ms + ' ms',
        actions,
      }
    }),
  }
}
/** @type {Map<string,Values>} */
const drafts = new Map()
kettu.on('view.data', async ({ view, params, locale }) => {
  const tr = lang(locale)
  if (view === 'draw') return form(tr, await targets(), drafts.get(params.draft) || {})
  if (view === 'review') return confirmForm(tr, pending.get(params.id))
  if (view === 'connections') {
    const list = (await targets()).filter((t) => t.url)
    return {
      scope: [tr('1 request · 16 tokens · Charges may apply', '一次请求 · 16 token · 可能产生费用')],
      empty: { title: tr('Configure an HTTPS URL and model first', '请先设置 HTTPS 地址和模型') },
      rows: list.map((t) => ({
        id: t.id,
        title: label(t),
        subtitle: t.url,
        actions: [
          {
            id: 'check',
            label: tr('Review connection test', '核对试连请求'),
            icon: /** @type {const} */ ('play'),
          },
        ],
      })),
    }
  }
  const rows = await historyRows()
  if (view === 'recent') return results(tr, rows)
  const r = rows.find((x) => x.id === params.id)
  if (!r) return { title: tr('Result expired', '记录已过期'), actions: [recent(tr)] }
  if (view === 'compare')
    return compare(rows.filter((x) => x.group === r.group && x.sample === r.sample).reverse(), tr)
  if (view === 'source') return source(r, Number(params.page) || 0, tr)
  return detail(r, tr)
})
kettu.on('view.action', async (input) => {
  const { view, action, params, values, locale } = input
  const tr = lang(locale)
  const invalid = { error: tr('Review the request again.', '请重新核对请求。') }
  if ((view === 'draw' && action === 'preview') || (view === 'connections' && action === 'check'))
    return prepare(input, tr)
  if (view === 'draw' && action === 'reroll') {
    const draft = await kettu.call('random.bytes', 8)
    drafts.clear()
    drafts.set(draft, { ...values, mode: 'random' })
    return { open: { view: 'draw', params: { draft } } }
  }
  if (view === 'review' && action === 'run') {
    const plan = pending.get(params.id)
    if (!plan || plan.expires < Date.now()) return invalid
    if (values?.agree !== true)
      return { error: tr('Confirm possible charges first.', '请先确认可能产生费用。') }
    if (current) return { error: tr('A test is already running.', '已有测试在运行。') }
    pending.delete(plan.id)
    backgroundFailure = false
    current = { plan, done: 0, cancelled: false }
    setTimeout(() => {
      void run(plan)
        .catch(() => {
          if (!stopped(plan)) backgroundFailure = true
        })
        .finally(() => {
          if (current?.plan === plan) current = undefined
        })
    }, 1)
    return { open: { view: 'recent' } }
  }
  if (view === 'recent' && action === 'refresh') return {}
  if (view === 'recent' && action === 'cancel') {
    if (current) current.cancelled = true
    current = undefined
    return {
      notice: tr(
        'Queue cancelled. Already sent requests and active sessions may continue.',
        '已取消队列。发出的请求和已启动的会话可能继续运行。',
      ),
    }
  }
  return invalid
})
kettu.on('action.run', ({ action }) => (action === 'start' ? { open: { view: 'draw' } } : undefined))

// v1 prompt.attach is a permission. Only an explicit @ selection supplies content.
/** @param {Result} r */
function chunks(r) {
  const svg = artwork(r)
  return Array.from({ length: Math.ceil(svg.length / 15000) }, (_, i) => ({
    id: r.id + '.' + i,
    title: titleOf(r) + ' · ' + (i + 1) + '/' + Math.ceil(svg.length / 15000),
    text: svg.slice(i * 15000, (i + 1) * 15000),
  }))
}
kettu.on('mention.search', async ({ source, query }) => {
  if (source !== 'drawings') return
  const items = (await historyRows())
    .flatMap(chunks)
    .filter((c) => c.title.toLowerCase().includes(query.toLowerCase()))
  return { items: items.slice(0, 20).map(({ id, title }) => ({ id, title, word: 'pelican-' + id })) }
})
kettu.on('mention.content', async ({ source, item }) => {
  if (source !== 'drawings') return
  const found = (await historyRows()).flatMap(chunks).find((c) => c.id === item)
  if (found) return { title: found.title, text: found.text }
})
