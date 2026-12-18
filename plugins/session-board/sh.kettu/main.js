// @ts-check
// Session Board: the sessions that wait for the user, work or were just finished, as one list.
// It reads what the sidebar already shows and nothing that was said in a session.

const LIST_LIMIT = 200
const ROWS_LIMIT = 80
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

const TEXT = {
  en: {
    waiting: 'Waiting for you',
    working: 'Working',
    failed: 'Failed',
    done: 'Idle',
    untitled: 'Untitled session',
    scope: 'All projects',
    counts: /** @param {number} w @param {number} r */ (w, r) => `${w} waiting, ${r} working`,
    subagents: /** @param {number} n */ (n) => (n === 1 ? '1 subsession' : `${n} subsessions`),
    back: 'All sessions',
    details: 'Details',
    emptyTitle: 'Nothing to show',
    emptyText: 'No session waits, works or finished lately. Start one and it shows up here.',
    goneTitle: 'This session is gone',
    goneText: 'It was archived or deleted.',
    project: 'Project',
    folder: 'Folder',
    agent: 'Agent',
    state: 'State',
    doing: 'Doing',
    started: 'Started',
    updated: 'Last activity',
    parent: 'Part of',
    children: 'Subsessions',
    unknownAction: 'No such action.',
    now: 'just now',
    minutes: /** @param {number} n */ (n) => `${n} min ago`,
    hours: /** @param {number} n */ (n) => `${n} h ago`,
    days: /** @param {number} n */ (n) => `${n} d ago`,
  },
  zh: {
    waiting: '在等你',
    working: '在干活',
    failed: '出错了',
    done: '空闲',
    untitled: '未命名会话',
    scope: '全部项目',
    counts: /** @param {number} w @param {number} r */ (w, r) => `${w} 个在等你，${r} 个在干活`,
    subagents: /** @param {number} n */ (n) => `${n} 个子会话`,
    back: '全部会话',
    details: '详情',
    emptyTitle: '暂时没有会话',
    emptyText: '没有在等你、在干活或刚结束的会话。开一个会话就会出现在这里。',
    goneTitle: '这个会话不在了',
    goneText: '它已经归档或删除。',
    project: '项目',
    folder: '目录',
    agent: '智能体',
    state: '状态',
    doing: '正在做',
    started: '开始时间',
    updated: '最近活动',
    parent: '所属会话',
    children: '子会话',
    unknownAction: '没有这个动作。',
    now: '刚刚',
    minutes: /** @param {number} n */ (n) => `${n} 分钟前`,
    hours: /** @param {number} n */ (n) => `${n} 小时前`,
    days: /** @param {number} n */ (n) => `${n} 天前`,
  },
}

/** @type {Record<string, { en: string, zh: string }>} */
const PHASES = {
  thinking: { en: 'Thinking', zh: '思考' },
  execute: { en: 'Running a command', zh: '运行命令' },
  read: { en: 'Reading files', zh: '读文件' },
  search: { en: 'Searching', zh: '搜索' },
  fetch: { en: 'Fetching a page', zh: '读网页' },
  edit: { en: 'Editing files', zh: '改文件' },
  writing: { en: 'Writing a reply', zh: '写回复' },
  compacting: { en: 'Compacting the context', zh: '压缩上下文' },
  approval: { en: 'Asking for approval', zh: '等你批准' },
  question: { en: 'Asking a question', zh: '等你回答' },
  working: { en: 'Working', zh: '处理中' },
}

/** @typedef {'waiting' | 'working' | 'failed' | 'done'} Group */
/** @type {Group[]} */
const ORDER = ['waiting', 'failed', 'working', 'done']
/** @type {Record<Group, 'warning' | 'info' | 'danger' | 'neutral'>} */
const TONES = { waiting: 'warning', working: 'info', failed: 'danger', done: 'neutral' }
/** @type {Record<Group, import('../../types').ViewIcon>} */
const ICONS = { waiting: 'bell', working: 'play', failed: 'alert', done: 'check' }

/** @param {string} locale */
const langOf = (locale) => (locale.toLowerCase().startsWith('zh') ? 'zh' : 'en')

/** @param {string} text @param {number} max */
const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** @param {string} folder */
const nameOf = (folder) => folder.split(/[\\/]/).filter(Boolean).pop() ?? folder

/**
 * @param {import('../../types').SessionInfo} session
 * @returns {Group}
 */
function groupOf(session) {
  if (session.state === 'awaiting_permission' || session.state === 'auth_required') return 'waiting'
  if (session.doing === 'approval' || session.doing === 'question') return 'waiting'
  if (session.state === 'failed') return 'failed'
  if (session.state === 'running' || session.state === 'starting' || session.doing) return 'working'
  return 'done'
}

/** @param {number} at @param {'en' | 'zh'} lang */
function ago(at, lang) {
  const t = TEXT[lang]
  const passed = Math.max(0, Date.now() - at)
  if (passed < 60 * 1000) return t.now
  if (passed < HOUR) return t.minutes(Math.floor(passed / (60 * 1000)))
  if (passed < DAY) return t.hours(Math.floor(passed / HOUR))
  return t.days(Math.floor(passed / DAY))
}

/** @param {number} at */
function stamp(at) {
  const date = new Date(at)
  const two = /** @param {number} n */ (n) => String(n).padStart(2, '0')
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
  return `${day} ${two(date.getHours())}:${two(date.getMinutes())}`
}

async function recentHours() {
  const hours = Number(await kettu.call('settings.get', 'recentHours'))
  return Number.isFinite(hours) && hours > 0 ? hours : 24
}

/** The board: sessions by what they need, newest first; a subsession counts under its parent. */
async function board() {
  const [{ sessions }, hours] = await Promise.all([
    kettu.call('sessions.list', { limit: LIST_LIMIT }),
    recentHours(),
  ])
  const ids = new Set(sessions.map((session) => session.id))
  /** @type {Map<string, number>} */
  const children = new Map()
  const since = Date.now() - hours * HOUR
  const shown = []
  for (const session of sessions) {
    const group = groupOf(session)
    const nested = session.parentId !== null && ids.has(session.parentId)
    if (nested && session.parentId) children.set(session.parentId, (children.get(session.parentId) ?? 0) + 1)
    // A subsession earns its own row only when the user has to act on it.
    if (nested && group !== 'waiting') continue
    if ((group === 'done' || group === 'failed') && session.updatedAt < since) continue
    shown.push({ session, group })
  }
  shown.sort(
    (a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || b.session.updatedAt - a.session.updatedAt,
  )
  return { shown, children }
}

/** @param {'en' | 'zh'} lang @returns {Promise<import('../../types').ListViewData>} */
async function boardView(lang) {
  const t = TEXT[lang]
  const { shown, children } = await board()
  /** @param {Group} group */
  const count = (group) => shown.filter((item) => item.group === group).length
  return {
    scope: [t.scope, t.counts(count('waiting'), count('working'))],
    rows: shown.slice(0, ROWS_LIMIT).map(({ session, group }) => {
      const about = [nameOf(session.project), session.agent]
      const phase = session.doing ? PHASES[session.doing] : undefined
      if (phase) about.push(phase[lang])
      const under = children.get(session.id)
      if (under) about.push(t.subagents(under))
      return {
        id: session.id,
        title: clip(session.title || t.untitled, 200),
        subtitle: clip(about.join(' · '), 300),
        icon: ICONS[group],
        badges: [{ text: t[group], tone: TONES[group] }],
        end: ago(session.updatedAt, lang),
        actions: [
          { id: 'details', label: t.details, icon: 'info', open: { view: 'session', params: { id: session.id } } },
        ],
      }
    }),
    empty: { title: t.emptyTitle, description: t.emptyText },
  }
}

/** @param {string} id @param {'en' | 'zh'} lang @returns {Promise<import('../../types').DetailViewData>} */
async function sessionView(id, lang) {
  const t = TEXT[lang]
  const { sessions } = await kettu.call('sessions.list', { limit: LIST_LIMIT })
  const session = sessions.find((item) => item.id === id)
  /** @type {import('../../types').ViewAction[]} */
  const actions = [{ id: 'back', label: t.back, icon: 'list', open: { view: 'board' } }]
  if (!session) return { title: t.goneTitle, subtitle: t.goneText, icon: 'info', actions }
  const group = groupOf(session)
  const time = /** @param {number} at */ (at) => `${stamp(at)} (${ago(at, lang)})`
  const fields = [
    { label: t.project, value: nameOf(session.project) },
    { label: t.folder, value: clip(session.project, 500), mono: true },
    { label: t.agent, value: session.agent },
    { label: t.state, value: t[group] },
  ]
  const phase = session.doing ? PHASES[session.doing] : undefined
  if (phase) fields.push({ label: t.doing, value: phase[lang] })
  fields.push({ label: t.started, value: time(session.createdAt) }, { label: t.updated, value: time(session.updatedAt) })
  const parent = sessions.find((item) => item.id === session.parentId)
  if (parent) fields.push({ label: t.parent, value: clip(parent.title || t.untitled, 500) })
  const children = sessions.filter((item) => item.parentId === id)
  if (children.length > 0) {
    const lines = children.map((item) => `${item.title || t.untitled} · ${t[groupOf(item)]}`)
    fields.push({ label: t.children, value: clip(lines.join('\n'), 500) })
  }
  return {
    title: clip(session.title || t.untitled, 200),
    icon: ICONS[group],
    badges: [{ text: t[group], tone: TONES[group] }],
    fields,
    actions,
  }
}

kettu.on('view.data', async ({ view, params, locale }) => {
  const lang = langOf(locale)
  return view === 'session' ? sessionView(params.id ?? '', lang) : boardView(lang)
})

kettu.on('action.run', ({ action, locale }) =>
  action === 'open-board' ? { open: { view: 'board' } } : { error: TEXT[langOf(locale)].unknownAction },
)
