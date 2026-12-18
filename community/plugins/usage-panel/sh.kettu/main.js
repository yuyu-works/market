// @ts-check
// Usage panel. Reads cached subscription quota snapshots and session metadata
// through the plugin API and draws them as declarative detail views.

const DAY_MS = 86_400_000
const SESSION_LIMIT = 200
const RECENT_COUNT = 5
const BLOCKS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█']
const WEEKDAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** @param {unknown} locale */
const isZh = (locale) => String(locale ?? '').toLowerCase().startsWith('zh')
/** @param {number} n */
const pad2 = (n) => String(n).padStart(2, '0')
/** @param {unknown} value */
const num = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
/** @param {unknown} error */
const message = (error) => (error instanceof Error ? error.message : String(error))
/** @param {string} text @param {number} max */
const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** A single line with no control characters. */
/** @param {unknown} value */
function oneLine(value) {
  if (typeof value !== 'string') return ''
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Escapes text placed in Markdown, inline or in a table cell. */
/** @param {string} text */
function md(text) {
  return text.replace(/[\\`*_{}\[\]()#+\-.!|<>~$]/g, '\\$&')
}

/** Local calendar day as a whole day number. */
/** @param {number} ts */
function dayOrdinal(ts) {
  const d = new Date(ts)
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS)
}

/** @param {number} ts */
function clock(ts) {
  const d = new Date(ts)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

/** @param {number} ts @param {number} now @param {string} locale */
function formatDateTime(ts, now, locale) {
  const d = new Date(ts)
  const nd = new Date(now)
  const hm = clock(ts)
  const sameYear = d.getFullYear() === nd.getFullYear()
  if (sameYear) {
    return isZh(locale)
      ? `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
      : `${MONTHS_EN[d.getMonth()]} ${d.getDate()}, ${hm}`
  }
  return isZh(locale)
    ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
    : `${MONTHS_EN[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, ${hm}`
}

/** @param {number} ts @param {number} now @param {string} locale */
function formatStamp(ts, now, locale) {
  return dayOrdinal(ts) === dayOrdinal(now) ? clock(ts) : formatDateTime(ts, now, locale)
}

/** When a quota window resets, in local time. */
/** @param {number} ts @param {number} now @param {string} locale */
function formatReset(ts, now, locale) {
  const zh = isZh(locale)
  if (ts <= now) return zh ? '已到重置时间' : 'Reset due'
  const diff = dayOrdinal(ts) - dayOrdinal(now)
  const hm = clock(ts)
  const d = new Date(ts)
  if (diff === 0) return hm
  if (diff === 1) return zh ? `明天 ${hm}` : `Tomorrow ${hm}`
  if (diff > 1 && diff < 7) {
    return zh ? `${WEEKDAYS_ZH[d.getDay()]} ${hm}` : `${WEEKDAYS_EN[d.getDay()]} ${hm}`
  }
  return formatDateTime(ts, now, locale)
}

/** @param {number} ts @param {number} now @param {string} locale */
function ago(ts, now, locale) {
  const zh = isZh(locale)
  const sec = Math.max(0, Math.floor((now - ts) / 1000))
  if (sec < 60) return zh ? '刚刚' : 'just now'
  const min = Math.floor(sec / 60)
  if (min < 60) return zh ? `${min} 分钟前` : `${min} min ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return zh ? `${hr} 小时前` : `${hr} h ago`
  const diff = dayOrdinal(now) - dayOrdinal(ts)
  if (diff <= 1) return zh ? '昨天' : 'yesterday'
  if (diff < 30) return zh ? `${diff} 天前` : `${diff} d ago`
  const d = new Date(ts)
  const nd = new Date(now)
  if (d.getFullYear() === nd.getFullYear()) {
    return zh ? `${d.getMonth() + 1}月${d.getDate()}日` : `${MONTHS_EN[d.getMonth()]} ${d.getDate()}`
  }
  return zh
    ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`
    : `${MONTHS_EN[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
}

/** @param {string} path */
function baseName(path) {
  const trimmed = path.replace(/[\\/]+$/, '')
  const parts = trimmed.split(/[\\/]+/)
  return parts[parts.length - 1] || trimmed || path
}

/** @param {number} todayOrd @param {Set<number>} ords */
function streakEnding(todayOrd, ords) {
  let end = todayOrd
  if (!ords.has(end)) {
    if (ords.has(end - 1)) end -= 1
    else return 0
  }
  let run = 0
  while (ords.has(end)) {
    run += 1
    end -= 1
  }
  return run
}

/** @param {number[]} ords */
function longestRun(ords) {
  const sorted = ords.slice().sort((a, b) => a - b)
  let best = 0
  let run = 0
  let prev = null
  for (const ord of sorted) {
    if (prev !== null && ord === prev + 1) run += 1
    else run = 1
    if (run > best) best = run
    prev = ord
  }
  return best
}

/** @param {number[]} values */
function sparkline(values) {
  let max = 0
  for (const value of values) if (value > max) max = value
  let out = ''
  for (const value of values) {
    if (value <= 0 || max <= 0) out += BLOCKS[0]
    else out += BLOCKS[1 + Math.min(6, Math.max(0, Math.round((value / max) * 6)))]
  }
  return out
}

const TEXT = {
  zh: {
    title: '用量',
    scopeTitle: '用量',
    allTime: '全部时间',
    last30: '近 30 天',
    last7: '近 7 天',
    subtitleAll: (n, truncated) =>
      truncated ? `全部时间，按最近 ${n} 个会话统计` : `全部时间，共 ${n} 个会话`,
    subtitleRange: (days, n, truncated) =>
      truncated ? `近 ${days} 天，按最近 ${n} 个会话统计` : `近 ${days} 天，${n} 个会话有活动`,
    badgeOk: '额度正常',
    badgeWarn: '接近上限',
    badgeReached: '已达上限',
    sessions: '会话数',
    activeDays: '活跃天数',
    peakHour: '常活跃时段',
    currentStreak: '当前连续',
    longestStreak: '最长连续',
    projects: '项目数',
    days: (n) => `${n} 天`,
    noValue: '—',
    quotaTitle: '订阅额度',
    quotaEmpty: '暂无额度快照。鱼鱼 Code 读取到账号额度后会显示在这里。',
    quotaError: (msg) => `额度数据读取失败：${msg}`,
    quotaNoReading: '暂无额度读数。',
    quotaWindow: '窗口',
    quotaUsed: '已用',
    quotaReset: '重置',
    account: '账号',
    status: { ok: '正常', warning: '接近上限', reached: '已达上限', unavailable: '不可用', unknown: '未知' },
    stateReached: (extra) => (extra ? '（已达上限，可用额外用量）' : '（已达上限）'),
    stateWarning: '（接近上限）',
    snapshot: (items) => `额度快照更新于：${items.join('，')}。`,
    trendTitle: '活跃趋势',
    trendNote: (days) => `每格为一天，共 ${days} 天，最后一格是今天。`,
    agentsTitle: '智能体',
    agentsAgent: '智能体',
    agentsSessions: '会话',
    agentsShare: '占比',
    recentTitle: '最近会话',
    untitled: '未命名会话',
    noSessions: '该范围内没有会话。',
    sessionError: (msg) => `会话数据读取失败：${msg}`,
    sessionsNote: '会话按最后活动时间统计。',
    comma: '，',
    listSep: '、',
  },
  en: {
    title: 'Usage',
    scopeTitle: 'Usage',
    allTime: 'All time',
    last30: 'Last 30 days',
    last7: 'Last 7 days',
    subtitleAll: (n, truncated) =>
      truncated ? `All time, based on the latest ${n} sessions` : `All time, ${n} sessions`,
    subtitleRange: (days, n, truncated) =>
      truncated ? `Last ${days} days, based on the latest ${n} sessions` : `Last ${days} days, ${n} sessions active`,
    badgeOk: 'Quota OK',
    badgeWarn: 'Near limit',
    badgeReached: 'Limit reached',
    sessions: 'Sessions',
    activeDays: 'Active days',
    peakHour: 'Peak hour',
    currentStreak: 'Current streak',
    longestStreak: 'Longest streak',
    projects: 'Projects',
    days: (n) => `${n} ${n === 1 ? 'day' : 'days'}`,
    noValue: '—',
    quotaTitle: 'Subscription quota',
    quotaEmpty: 'No quota snapshot yet. Yuyu Code shows one here after it reads your account limits.',
    quotaError: (msg) => `Quota data is unavailable: ${msg}`,
    quotaNoReading: 'No cached reading.',
    quotaWindow: 'Window',
    quotaUsed: 'Used',
    quotaReset: 'Reset',
    account: 'Account',
    status: { ok: 'OK', warning: 'near limit', reached: 'limit reached', unavailable: 'unavailable', unknown: 'unknown' },
    stateReached: (extra) => (extra ? ' (limit reached, extra usage available)' : ' (limit reached)'),
    stateWarning: ' (near limit)',
    snapshot: (items) => `Quota snapshots updated: ${items.join(', ')}.`,
    trendTitle: 'Activity',
    trendNote: (days) => `One cell per day over ${days} days, ending today.`,
    agentsTitle: 'Agents',
    agentsAgent: 'Agent',
    agentsSessions: 'Sessions',
    agentsShare: 'Share',
    recentTitle: 'Recent sessions',
    untitled: 'Untitled session',
    noSessions: 'No sessions in this range.',
    sessionError: (msg) => `Session data is unavailable: ${msg}`,
    sessionsNote: 'Sessions are counted by their last activity time.',
    comma: ', ',
    listSep: ', ',
  },
}

/** @param {any} account @param {string} locale @param {any} txt */
function accountName(account, locale, txt) {
  return clip(oneLine(account.agentName) || oneLine(account.agentId) || txt.account, 60)
}

/** @param {any} account @param {string} locale @param {any} txt */
function accountHeading(account, locale, txt) {
  const zh = isZh(locale)
  const name = accountName(account, locale, txt)
  const infos = []
  const plan = [oneLine(account.planLabel), oneLine(account.planTier)].filter(Boolean).join(' ')
  if (plan) infos.push(clip(plan, 60))
  const status = txt.status[account.status]
  if (account.status !== 'ok' && status) infos.push(status)
  if (infos.length === 0) return `**${md(name)}**`
  const sep = zh ? '，' : ', '
  return zh
    ? `**${md(name)}**（${infos.map(md).join(sep)}）`
    : `**${md(name)}** (${infos.map(md).join(sep)})`
}

/** @param {any} w @param {number} now @param {string} locale @param {any} txt */
function quotaRow(w, now, locale, txt) {
  const zh = isZh(locale)
  let label = clip(oneLine(w.label) || oneLine(w.window) || '—', 80)
  const models = Array.isArray(w.models) ? w.models.map(oneLine).filter(Boolean) : []
  if (models.length > 0) {
    const list = models.map((m) => clip(m, 40)).join(txt.listSep)
    label = zh ? `${label}（${clip(list, 80)}）` : `${label} (${clip(list, 80)})`
  }
  const used = num(w.usedPercent)
  let usedText = used === null ? '—' : `${Math.max(0, Math.min(100, Math.round(used)))}%`
  if (w.state === 'reached') usedText += txt.stateReached(w.extraUsage === true)
  else if (w.state === 'warning') usedText += txt.stateWarning
  const resets = num(w.resetsAt)
  const resetText = resets === null ? '—' : formatReset(resets, now, locale)
  return `| ${md(clip(label, 160))} | ${md(clip(usedText, 100))} | ${md(clip(resetText, 80))} |`
}

/** @param {any} quota @param {number} now @param {string} locale @param {any} txt */
function quotaSection(quota, now, locale, txt) {
  const lines = [`### ${txt.quotaTitle}`, '']
  /** @type {string[]} */
  const snapshots = []
  if (!quota.ok) {
    lines.push(`_${md(clip(txt.quotaError(oneLine(quota.error)), 300))}_`, '')
    return { lines, snapshots }
  }
  const accounts = quota.accounts
  if (accounts.length === 0) {
    lines.push(txt.quotaEmpty, '')
    return { lines, snapshots }
  }
  for (const account of accounts) {
    lines.push(accountHeading(account, locale, txt), '')
    const windows = Array.isArray(account.windows) ? account.windows.filter((w) => w && typeof w === 'object') : []
    if (windows.length === 0) {
      lines.push(txt.quotaNoReading, '')
    } else {
      lines.push(`| ${txt.quotaWindow} | ${txt.quotaUsed} | ${txt.quotaReset} |`, '| --- | --- | --- |')
      for (const w of windows) lines.push(quotaRow(w, now, locale, txt))
      lines.push('')
    }
    const updated = num(account.updatedAt)
    if (updated !== null) {
      snapshots.push(`${accountName(account, locale, txt)} ${formatStamp(updated, now, locale)}`)
    }
  }
  return { lines, snapshots }
}

/** @param {any[]} sessions @param {number} now @param {number|null} rangeDays */
function summarize(sessions, now, rangeDays) {
  const todayOrd = dayOrdinal(now)
  const startOrd = rangeDays === null ? null : todayOrd - (rangeDays - 1)
  const inRange = []
  for (const s of sessions) {
    const ord = dayOrdinal(s.updatedAt)
    if (startOrd !== null && (ord < startOrd || ord > todayOrd)) continue
    inRange.push(s)
  }
  /** @type {Map<number, number>} */
  const counts = new Map()
  /** @type {Set<number>} */
  const allOrds = new Set()
  for (const s of sessions) {
    const ord = dayOrdinal(s.updatedAt)
    if (ord <= todayOrd) allOrds.add(ord)
  }
  for (const s of inRange) {
    const ord = dayOrdinal(s.updatedAt)
    counts.set(ord, (counts.get(ord) ?? 0) + 1)
  }
  const rangeOrds = [...counts.keys()]
  const hours = new Array(24).fill(0)
  for (const s of inRange) hours[new Date(s.updatedAt).getHours()] += 1
  let peakHour = -1
  for (let h = 0; h < 24; h += 1) {
    if (hours[h] === 0) continue
    if (peakHour < 0 || hours[h] > hours[peakHour] || (hours[h] === hours[peakHour] && h > peakHour)) peakHour = h
  }
  /** @type {Set<string>} */
  const projects = new Set()
  /** @type {Map<string, number>} */
  const agents = new Map()
  for (const s of inRange) {
    projects.add(s.project)
    agents.set(s.agent, (agents.get(s.agent) ?? 0) + 1)
  }
  const agentRows = [...agents.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  const recent = inRange.slice().sort((a, b) => b.updatedAt - a.updatedAt).slice(0, RECENT_COUNT)
  const trend = []
  if (startOrd !== null && rangeDays !== null) {
    for (let i = 0; i < rangeDays; i += 1) trend.push(counts.get(startOrd + i) ?? 0)
  }
  return {
    count: inRange.length,
    activeDays: counts.size,
    currentStreak: streakEnding(todayOrd, allOrds),
    longestStreak: longestRun(rangeOrds),
    peakHour,
    projects: projects.size,
    agentRows,
    recent,
    trend,
  }
}

/** @param {any} s @param {number} now @param {string} locale @param {any} txt */
function recentLine(s, now, locale, txt) {
  const title = clip(s.title || txt.untitled, 64)
  const meta = []
  if (s.project) meta.push(clip(baseName(s.project), 40))
  meta.push(clip(s.agent, 24))
  meta.push(ago(s.updatedAt, now, locale))
  return `- **${md(title)}**  ${md(meta.join(txt.comma))}`
}

async function loadQuota() {
  try {
    const result = await kettu.call('usage.limits.list')
    const accounts = Array.isArray(result?.accounts)
      ? result.accounts.filter((a) => a && typeof a === 'object')
      : []
    return { ok: true, accounts, error: '' }
  } catch (error) {
    return { ok: false, accounts: [], error: message(error) }
  }
}

async function loadSessions() {
  try {
    const result = await kettu.call('sessions.list', { includeArchived: true, limit: SESSION_LIMIT })
    const raw = Array.isArray(result?.sessions) ? result.sessions : []
    const sessions = []
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue
      const updatedAt = num(item.updatedAt) ?? num(item.createdAt)
      if (updatedAt === null) continue
      sessions.push({
        title: oneLine(item.title),
        project: typeof item.project === 'string' ? item.project : '',
        agent: oneLine(item.agent) || '—',
        updatedAt,
      })
    }
    return { ok: true, sessions, truncated: raw.length >= SESSION_LIMIT, error: '' }
  } catch (error) {
    return { ok: false, sessions: [], truncated: false, error: message(error) }
  }
}

/** @param {string} view @param {string} locale */
async function buildView(view, locale) {
  const zh = isZh(locale)
  const txt = zh ? TEXT.zh : TEXT.en
  const rangeDays = view === 'usage-30' ? 30 : view === 'usage-7' ? 7 : null
  const now = Date.now()
  const [quota, sessionResult] = await Promise.all([loadQuota(), loadSessions()])

  const body = []
  const push = (...lines) => body.push(...lines)

  const quotaBlock = quotaSection(quota, now, locale, txt)
  push(...quotaBlock.lines)

  /** @type {any} */
  let stats = null
  if (sessionResult.ok) {
    stats = summarize(sessionResult.sessions, now, rangeDays)
    if (stats.count === 0) {
      push(`_${txt.noSessions}_`, '')
    } else {
      if (rangeDays !== null) {
        push(`### ${txt.trendTitle}`, '', '`' + sparkline(stats.trend) + '`', '', txt.trendNote(rangeDays), '')
      }
      if (stats.agentRows.length > 0) {
        push(
          `### ${txt.agentsTitle}`,
          '',
          `| ${txt.agentsAgent} | ${txt.agentsSessions} | ${txt.agentsShare} |`,
          '| --- | --- | --- |',
        )
        for (const [name, count] of stats.agentRows) {
          const share = Math.round((count / stats.count) * 100)
          push(`| ${md(clip(name, 40))} | ${count} | ${share}% |`)
        }
        push('')
      }
      push(`### ${txt.recentTitle}`, '')
      for (const s of stats.recent) push(recentLine(s, now, locale, txt))
      push('')
    }
  } else {
    push(`_${md(clip(txt.sessionError(oneLine(sessionResult.error)), 300))}_`, '')
  }

  const notes = []
  if (quotaBlock.snapshots.length > 0) notes.push(txt.snapshot(quotaBlock.snapshots))
  if (sessionResult.ok) notes.push(txt.sessionsNote)
  if (notes.length > 0) {
    if (body.length > 0 && body[body.length - 1] !== '') push('')
    for (const note of notes) push(`_${md(note)}_`)
  }

  const noValue = txt.noValue
  const fields = [
    { label: txt.sessions, value: stats ? String(stats.count) : noValue },
    {
      label: txt.activeDays,
      value: !stats ? noValue : rangeDays !== null ? `${stats.activeDays} / ${rangeDays}` : String(stats.activeDays),
    },
    {
      label: txt.peakHour,
      value: !stats || stats.peakHour < 0 ? noValue : `${pad2(stats.peakHour)}:00–${pad2((stats.peakHour + 1) % 24)}:00`,
    },
    { label: txt.currentStreak, value: stats ? txt.days(stats.currentStreak) : noValue },
    { label: txt.longestStreak, value: stats ? txt.days(stats.longestStreak) : noValue },
    { label: txt.projects, value: stats ? String(stats.projects) : noValue },
  ]

  /** @type {{ text: string, tone: 'success' | 'warning' | 'danger' }[]} */
  const badges = []
  if (quota.ok && quota.accounts.length > 0) {
    const states = []
    for (const a of quota.accounts) {
      if (a.status) states.push(a.status)
      if (Array.isArray(a.windows)) for (const w of a.windows) if (w && w.state) states.push(w.state)
    }
    if (states.includes('reached')) badges.push({ text: txt.badgeReached, tone: 'danger' })
    else if (states.includes('warning')) badges.push({ text: txt.badgeWarn, tone: 'warning' })
    else if (states.includes('ok')) badges.push({ text: txt.badgeOk, tone: 'success' })
  }

  const rangeLabel = rangeDays === null ? txt.allTime : rangeDays === 30 ? txt.last30 : txt.last7
  let subtitle
  if (stats) {
    subtitle =
      rangeDays === null
        ? txt.subtitleAll(stats.count, sessionResult.truncated)
        : txt.subtitleRange(rangeDays, stats.count, sessionResult.truncated)
  } else {
    subtitle = rangeLabel
  }

  /** @type {any[]} */
  let actions
  if (view === 'usage-7') {
    actions = [{ id: 'range-30', label: txt.last30, icon: 'calendar', open: { view: 'usage-30' } }]
  } else if (view === 'usage-30') {
    actions = [{ id: 'range-7', label: txt.last7, icon: 'calendar', open: { view: 'usage-7' } }]
  } else {
    actions = [
      { id: 'range-30', label: txt.last30, icon: 'calendar', open: { view: 'usage-30' } },
      { id: 'range-7', label: txt.last7, icon: 'calendar', open: { view: 'usage-7' } },
    ]
  }

  return {
    scope: [txt.scopeTitle, rangeLabel],
    title: txt.title,
    subtitle: clip(subtitle, 280),
    icon: 'chart',
    badges,
    fields,
    body: body.join('\n').trim(),
    actions,
  }
}

kettu.on('view.data', async (request) => {
  try {
    return await buildView(request.view, request.locale)
  } catch (error) {
    const zh = isZh(request.locale)
    return {
      title: zh ? '用量' : 'Usage',
      subtitle: clip(message(error), 280),
      icon: 'chart',
      fields: [],
    }
  }
})

kettu.on('action.run', async ({ action, locale }) => {
  if (action === 'open-usage') return { open: { view: 'usage' } }
  return { error: isZh(locale) ? `没有动作 ${action}` : `No action ${action}` }
})
