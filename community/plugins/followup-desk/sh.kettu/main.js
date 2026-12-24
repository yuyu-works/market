// @ts-check
/// <reference types="@kettuai/plugin-api" />

/**
 * One follow-up. Each has a storage key of its own, so that two Bots that write at the same time
 * do not overwrite each other's entries.
 * @typedef {{
 *   id: string, title: string, category: string, person: string, due: string,
 *   priority: 'high' | 'medium' | 'low' | 'none', note: string, source: string, done: boolean, createdAt: number, updatedAt: number, doneAt: number | null
 * }} Item
 *
 * A category of the user's. Entries name it by its id, so a new name changes none of them; an entry
 * whose `category` is empty, or is not there any more, has none.
 * @typedef {{ id: string, name: string, icon: string }} Category
 */

const PREFIX = 'item:'
const DAY = 86_400_000
const DONE_SHOWN = 30
/** What filters call the entries without a category; ids of categories are 8 hex digits. */
const NO_CATEGORY = 'none'
const MOST_CATEGORIES = 20
const CATEGORY_NAME = 30
/** How many categories have a button above the list. */
const QUICK_CATEGORIES = 6
const ICONS = /** @type {const} */ (['tag', 'user', 'comment', 'file', 'calendar', 'star', 'flag', 'code', 'globe', 'bell'])
/** The highest first. */
const PRIORITIES = /** @type {const} */ (['high', 'medium', 'low', 'none'])
const DUES = /** @type {const} */ (['any', 'overdue', 'today', 'week', 'undated'])
const SORTS = /** @type {const} */ (['due', 'priority', 'person', 'title', 'updated', 'created'])
const EVERYONE = '*'
const LIMITS = { title: 120, person: 40, note: 600, source: 300 }

const TEXT = {
  en: {
    overdue: 'Overdue', today: 'Today', week: 'Next 7 days', later: 'Later', undated: 'No date', done: 'Done',
    uncategorized: 'No category', manage: 'Manage categories', addCategory: 'New category', name: 'Name', icon: 'Icon',
    rename: 'Rename', up: 'Move up', starters: ['Work', 'Personal'], back2: 'Back to categories',
    icons: { tag: 'Tag', user: 'Person', comment: 'Speech bubble', file: 'File', calendar: 'Calendar', star: 'Star', flag: 'Flag', code: 'Code', globe: 'Globe', bell: 'Bell' },
    entries: (/** @type {number} */ n) => (n === 1 ? '1 follow-up' : `${n} follow-ups`),
    removeCategoryAsk: 'Delete this category? Its follow-ups stay, without a category.',
    noName: 'Write a name.', nameTaken: 'There is already a category with this name.', tooMany: `There can be ${MOST_CATEGORIES} categories at most.`,
    noCategories: 'No categories yet', categoryGone: 'This category is gone',
    open: 'Open', details: 'Details', finish: 'Mark done', reopen: 'Reopen', remove: 'Delete', back: 'Back to the list',
    removeAsk: 'Delete this follow-up? This cannot be undone.',
    clear: 'Delete all done', clearAsk: 'Delete every finished follow-up? This cannot be undone.',
    emptyTitle: 'Nothing to follow up', emptyText: 'Ask an agent or a Bot to save follow-ups here.',
    gone: 'This follow-up is gone', person: 'Person', due: 'Due', category: 'Category', source: 'Source', updated: 'Updated',
    openCount: (/** @type {number} */ n) => `${n} open`,
    shownCount: (/** @type {number} */ n) => `${n} shown`,
    high: 'High', medium: 'Medium', low: 'Low', none: 'None', priority: 'Priority', noPriority: 'No priority',
    edit: 'Edit or set priority', add: 'New follow-up', save: 'Save', title: 'Title', note: 'Note',
    duePlaceholder: 'YYYY-MM-DD, empty for none', badDate: 'Write the date as YYYY-MM-DD, such as 2026-12-31.',
    noTitle: 'Write a title.', exists: 'There is already a follow-up with this title, person and category.',
    all: 'All', soon: 'Due by today', highOnly: 'High priority',
    filters: 'Filter and sort', search: 'Search', searchHint: 'Title, person or note', status: 'State', everyone: 'Everyone',
    dues: { any: 'Any', overdue: 'Overdue', today: 'By today', week: 'Within 7 days', undated: 'No date' },
    sort: 'Sort by', reverse: 'Reverse order',
    sorts: { due: 'Due date', priority: 'Priority', person: 'Person', title: 'Title', updated: 'Last changed', created: 'Date added' },
    apply: 'Apply', reset: 'Reset', noneMatch: 'Nothing matches', noneMatchText: 'Change or reset the filters.', nobody: 'Nobody named',
  },
  zh: {
    overdue: '已逾期', today: '今天', week: '未来 7 天', later: '以后', undated: '未定日期', done: '已完成',
    uncategorized: '未分类', manage: '管理类别', addCategory: '新增类别', name: '名称', icon: '图标',
    rename: '改名 / 换图标', up: '上移', starters: ['工作', '个人'], back2: '返回类别',
    icons: { tag: '标签', user: '人', comment: '对话', file: '文件', calendar: '日历', star: '星', flag: '旗', code: '代码', globe: '地球', bell: '铃' },
    entries: (/** @type {number} */ n) => `${n} 条待办`,
    removeCategoryAsk: '删除这个类别？里面的待办会保留，变成未分类。',
    noName: '请填名称。', nameTaken: '已经有同名的类别了。', tooMany: `最多 ${MOST_CATEGORIES} 个类别。`,
    noCategories: '还没有类别', categoryGone: '这个类别已不存在',
    open: '未完成', details: '查看详情', finish: '标为完成', reopen: '重新打开', remove: '删除', back: '返回列表',
    removeAsk: '删除这条待办？删除后不能恢复。',
    clear: '删除全部已完成', clearAsk: '删除所有已完成的待办？删除后不能恢复。',
    emptyTitle: '暂时没有待办', emptyText: '让智能体或 Bot 把待办写到这里。',
    gone: '这条待办已不存在', person: '相关人', due: '截止', category: '类别', source: '来源', updated: '更新于',
    openCount: (/** @type {number} */ n) => `${n} 项未完成`,
    shownCount: (/** @type {number} */ n) => `筛选出 ${n} 项`,
    high: '高', medium: '中', low: '低', none: '无', priority: '优先级', noPriority: '无优先级',
    edit: '编辑 / 设优先级', add: '新增待办', save: '保存', title: '标题', note: '备注',
    duePlaceholder: 'YYYY-MM-DD，不填就是未定', badDate: '日期请写成 YYYY-MM-DD，例如 2026-12-31。',
    noTitle: '请填标题。', exists: '已经有标题、相关人和类别都相同的待办了。',
    all: '全部', soon: '今天及逾期', highOnly: '高优先级',
    filters: '筛选和排序', search: '搜索', searchHint: '标题、相关人或备注', status: '状态', everyone: '所有人',
    dues: { any: '不限', overdue: '已逾期', today: '今天及逾期', week: '7 天内（含逾期）', undated: '未定日期' },
    sort: '排序', reverse: '倒序',
    sorts: { due: '截止日期', priority: '优先级', person: '相关人', title: '标题', updated: '最近修改', created: '添加时间' },
    apply: '应用', reset: '重置', noneMatch: '没有符合条件的待办', noneMatchText: '换个条件，或重置筛选。', nobody: '未写相关人',
  },
}
const words = (/** @type {string} */ locale) => (locale.toLowerCase().startsWith('zh') ? TEXT.zh : TEXT.en)

/** The calendar day of a moment where the user is, as YYYY-MM-DD. */
function dayOf(/** @type {number} */ time) {
  const date = new Date(time)
  return new Date(time - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

/** Whether it is a day that exists: 2026-02-30 is not. */
function isDay(/** @type {string} */ text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const time = Date.parse(`${text}T00:00:00Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text
}

/** @returns {Promise<Item | null>} */
const read = async (/** @type {string} */ id) => complete(await kettu.call('storage.get', PREFIX + id))

/** Entries saved before there were priorities have none. */
const complete = (/** @type {unknown} */ stored) =>
  stored ? /** @type {Item} */ ({ priority: 'none', .../** @type {object} */ (stored) }) : null

/** @returns {Promise<Item[]>} */
async function readAll() {
  const keys = (await kettu.call('storage.keys')).filter((key) => key.startsWith(PREFIX))
  const items = await Promise.all(keys.map((key) => kettu.call('storage.get', key)))
  return /** @type {Item[]} */ (items.map(complete).filter(Boolean))
}

/** The user's categories in their order. The first time there are two to start from. @returns {Promise<Category[]>} */
async function readCategories() {
  const stored = await kettu.call('storage.get', 'categories')
  if (Array.isArray(stored)) return stored
  const { starters } = words(await kettu.call('app.locale'))
  const made = starters.map((name, index) => ({ id: `0000000${index + 1}`, name, icon: index ? 'user' : 'tag' }))
  await kettu.call('storage.set', 'categories', made)
  return made
}

async function writeCategories(/** @type {Category[]} */ categories) {
  await kettu.call('storage.set', 'categories', categories)
  await kettu.call('views.refresh')
}

const sameName = (/** @type {string} */ a, /** @type {string} */ b) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The category an agent named, by its id. */
function categoryNamed(/** @type {Category[]} */ categories, /** @type {string} */ name) {
  const found = categories.find((category) => sameName(category.name, name))
  if (found) return found.id
  const names = categories.map((category) => category.name).join(', ')
  throw new Error(`There is no category "${name}". ${names ? `The user has: ${names}.` : 'The user has none.'} Use one of these or leave category out.`)
}

async function write(/** @type {Item} */ item) {
  await kettu.call('storage.set', PREFIX + item.id, item)
  await kettu.call('views.refresh')
}

async function setDone(/** @type {Item} */ item, /** @type {boolean} */ done) {
  if (item.done === done) return item
  const now = Date.now()
  const next = { ...item, done, doneAt: done ? now : null, updatedAt: now }
  await write(next)
  return next
}

const rank = (/** @type {Item} */ item) => PRIORITIES.indexOf(item.priority)
const dueOrder = (/** @type {Item} */ a, /** @type {Item} */ b) => (a.due || '9999').localeCompare(b.due || '9999')
/** Dated ones first, the earliest at the top; of one day the most urgent, then the oldest. */
const byDue = (/** @type {Item} */ a, /** @type {Item} */ b) =>
  dueOrder(a, b) || rank(a) - rank(b) || a.createdAt - b.createdAt
const byPriority = (/** @type {Item} */ a, /** @type {Item} */ b) => rank(a) - rank(b) || byDue(a, b)

// Tools for agents

exports.list_followups = async (/** @type {{ category?: string, status?: string, priority?: string, sort?: string }} */ { category, status = 'open', priority, sort }) => {
  const categories = await readCategories()
  const only = category ? categoryNamed(categories, category) : null
  const items = (await readAll())
    .filter((item) => (!only || item.category === only) && (!priority || item.priority === priority))
    .filter((item) => status === 'all' || item.done === (status === 'done'))
    .sort(sort === 'priority' ? byPriority : byDue)
  return {
    today: dayOf(Date.now()),
    categories: categories.map(({ name }) => name),
    count: items.length,
    items: items.map(({ id, title, category, person, due, priority, note, source, done }) => ({
      id, title, category: categories.find((one) => one.id === category)?.name ?? '', person, due: due || null, priority, note, source, status: done ? 'done' : 'open',
    })),
  }
}

/** The same category, person and title are the same entry. */
async function idOf(/** @type {string} */ category, /** @type {string} */ person, /** @type {string} */ title) {
  return (await kettu.call('crypto.sha256', { data: JSON.stringify([category, person, title]) })).hex.slice(0, 12)
}

exports.save_followup = async (/** @type {Record<string, string | undefined>} */ input) =>
  save(input.category?.trim() ? { ...input, category: categoryNamed(await readCategories(), input.category) } : input)

/** Adds or changes an entry; `category` is an id. */
async function save(/** @type {Record<string, string | undefined>} */ input) {
  /** @type {Record<string, string>} */
  const given = {}
  for (const key of ['title', 'category', 'person', 'due', 'priority', 'note', 'source']) {
    const value = input[key]
    if (value !== undefined) given[key] = value.trim()
  }
  for (const [key, most] of Object.entries(LIMITS)) {
    if ((given[key] ?? '').length > most) throw new Error(`${key} has more than ${most} characters. Shorten it.`)
  }
  if (given.due && !isDay(given.due)) throw new Error('due must be a real date as YYYY-MM-DD.')
  if (given.title === '') throw new Error('title cannot be empty.')

  let id = input.id
  if (id) {
    if (!(await read(id))) throw new Error(`No follow-up has the id ${id}. Call list_followups for the ids.`)
  } else {
    if (!given.title) throw new Error('A new follow-up needs a title.')
    id = await idOf(given.category ?? '', given.person ?? '', given.title)
  }

  const old = await read(id)
  const now = Date.now()
  const item = /** @type {Item} */ ({
    title: '', category: '', person: '', due: '', priority: 'none', note: '', source: '', done: false, doneAt: null, createdAt: now,
    ...old, ...given, id, updatedAt: now,
  })
  await write(item)
  return { id, result: old ? 'updated' : 'added', status: item.done ? 'done' : 'open' }
}

exports.complete_followup = async (/** @type {{ id: string, done?: boolean }} */ { id, done = true }) => {
  const item = await read(id)
  if (!item) throw new Error(`No follow-up has the id ${id}. Call list_followups for the ids.`)
  await setDone(item, done)
  return { id, title: item.title, status: done ? 'done' : 'open' }
}

// The panel

/**
 * What the panel shows and in which order. It is kept, so the panel opens as the user left it; `rev`
 * counts the changes made outside the form, which then starts again with the new values.
 * @typedef {{
 *   search: string, categories: string[], priorities: string[], person: string, due: string, status: string,
 *   sort: string, reverse: boolean, rev: number
 * }} Filters
 */

/** @type {Filters} */
const NO_FILTERS = {
  search: '', categories: [], priorities: [], person: EVERYONE, due: 'any', status: 'all', sort: 'due', reverse: false, rev: 0,
}

/** The buttons above the list, each with what it filters by. @type {Record<string, Partial<Filters>>} */
const QUICK = {
  all: {}, soon: { due: 'today', status: 'open' }, highOnly: { priorities: ['high'] },
}

/** The filters as they were left, without categories that are gone. */
async function readFilters(/** @type {Category[]} */ categories) {
  const stored = /** @type {object} */ ((await kettu.call('storage.get', 'filters')) ?? {})
  const filters = /** @type {Filters} */ ({ ...NO_FILTERS, ...stored })
  const known = [...categories.map(({ id }) => id), NO_CATEGORY]
  return { ...filters, categories: filters.categories.filter((id) => known.includes(id)) }
}

/** The id an entry is filtered by. */
const categoryOf = (/** @type {Item} */ item, /** @type {Category[]} */ categories) =>
  categories.some(({ id }) => id === item.category) ? item.category : NO_CATEGORY

/** Whether two sets of filters let the same entries through; the order does not count. */
const sameFilter = (/** @type {Filters} */ a, /** @type {Filters} */ b) =>
  /** @type {const} */ (['search', 'categories', 'priorities', 'person', 'due', 'status']).every(
    (key) => JSON.stringify(a[key]) === JSON.stringify(b[key]),
  )

/** An entry may be about several people, with commas between them. */
const peopleOf = (/** @type {Item} */ item) => item.person.split(/[、,，;；]/).map((name) => name.trim()).filter(Boolean)

/** @returns {(item: Item) => boolean} */
function matcher(/** @type {Filters} */ f, /** @type {Category[]} */ categories, /** @type {string} */ today, /** @type {string} */ weekEnd) {
  const search = f.search.toLowerCase()
  return (item) =>
    (!f.categories.length || f.categories.includes(categoryOf(item, categories))) &&
    (!f.priorities.length || f.priorities.includes(item.priority)) &&
    (f.person === EVERYONE || peopleOf(item).includes(f.person)) &&
    (!search || [item.title, item.person, item.note].some((text) => text.toLowerCase().includes(search))) &&
    (f.due === 'any' ||
      (f.due === 'undated' ? !item.due : f.due === 'overdue' ? !!item.due && item.due < today
        : !!item.due && item.due <= (f.due === 'today' ? today : weekEnd)))
}

/** Entries without a date or a person stay at the end, also in reverse. */
function sorter(/** @type {Filters} */ f) {
  const turn = f.reverse ? -1 : 1
  /** @type {Record<string, (a: Item, b: Item) => number>} */
  const orders = {
    due: (a, b) => Number(!a.due) - Number(!b.due) || turn * dueOrder(a, b) || rank(a) - rank(b) || a.createdAt - b.createdAt,
    priority: (a, b) => turn * (rank(a) - rank(b)) || byDue(a, b),
    person: (a, b) => Number(!a.person) - Number(!b.person) || turn * a.person.localeCompare(b.person) || byDue(a, b),
    title: (a, b) => turn * a.title.localeCompare(b.title) || byDue(a, b),
    updated: (a, b) => turn * (b.updatedAt - a.updatedAt),
    created: (a, b) => turn * (b.createdAt - a.createdAt),
  }
  return orders[f.sort] ?? byDue
}

const PRIORITY_TONE = /** @type {const} */ ({ high: 'danger', medium: 'warning', low: 'info', none: 'neutral' })

/** @returns {Promise<import('@kettuai/plugin-api').PageViewData>} */
async function desk(/** @type {string} */ locale) {
  const t = words(locale)
  const [items, categories] = await Promise.all([readAll(), readCategories()])
  const f = await readFilters(categories)
  const now = Date.now()
  const today = dayOf(now)
  const weekEnd = dayOf(now + 7 * DAY)
  const matching = items.filter(matcher(f, categories, today, weekEnd))
  const open = f.status === 'done' ? [] : matching.filter((item) => !item.done).sort(sorter(f))
  const done = f.status === 'open' ? [] : matching.filter((item) => item.done)
  done.sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
  const filtered = !sameFilter(f, NO_FILTERS)

  /** The heading an open entry stands under; what it is sorted by decides. */
  const groupOf = (/** @type {Item} */ item) => {
    if (f.sort === 'priority') return { id: item.priority, title: item.priority === 'none' ? t.noPriority : `${t.priority}：${t[item.priority]}` }
    if (f.sort === 'person') return { id: `p-${item.person}`, title: item.person || t.nobody }
    if (f.sort !== 'due') return null
    const id = !item.due ? 'undated' : item.due < today ? 'overdue' : item.due === today ? 'today' : item.due <= weekEnd ? 'week' : 'later'
    return { id, title: t[/** @type {'today'} */ (id)] }
  }
  /** @type {Map<string, { id: string, title: string, count: number }>} */
  const groups = new Map()
  for (const item of open) {
    const group = groupOf(item)
    if (!group) break
    groups.set(group.id, { ...group, count: (groups.get(group.id)?.count ?? 0) + 1 })
  }
  // A list takes 100 headings at most.
  const grouped = groups.size > 0 && groups.size <= 100

  /** @returns {import('@kettuai/plugin-api').ViewRow} */
  const row = (/** @type {Item} */ item) => {
    const category = categories.find(({ id }) => id === item.category)
    return {
    id: item.id,
    title: item.title,
    subtitle: item.person || undefined,
    icon: item.done ? 'check' : /** @type {import('@kettuai/plugin-api').ViewIcon} */ (category?.icon ?? 'tag'),
    badges: [
      ...(item.priority === 'none' ? [] : [{ text: `${t.priority}：${t[item.priority]}`, tone: PRIORITY_TONE[item.priority] }]),
      ...(!item.done && item.due && item.due < today ? [{ text: t.overdue, tone: /** @type {const} */ ('danger') }] : []),
      ...(category ? [{ text: category.name, tone: /** @type {const} */ ('neutral') }] : []),
    ],
    end: item.due ? item.due.slice(item.due.slice(0, 4) === today.slice(0, 4) ? 5 : 0) : undefined,
    group: !item.done && grouped ? groupOf(item)?.id : undefined,
    actions: [
      { id: 'details', label: t.details, icon: 'info', open: { view: 'item', params: { id: item.id } } },
      item.done ? { id: 'reopen', label: t.reopen, icon: 'reload' } : { id: 'finish', label: t.finish, icon: 'check' },
      { id: 'edit', label: t.edit, icon: 'flag', open: { view: 'edit', params: { id: item.id } } },
      { id: 'remove', label: t.remove, icon: 'trash', destructive: true, confirm: t.removeAsk },
    ],
    }
  }

  const people = [...new Set([...items.flatMap(peopleOf), ...(f.person === EVERYONE ? [] : [f.person])])].sort().slice(0, 49)
  const option = (/** @type {string} */ value, /** @type {string} */ label) => ({ value, label })
  const categoryOptions = [...categories.map(({ id, name }) => option(id, name)), option(NO_CATEGORY, t.uncategorized)]
  const quick = [
    ...Object.keys(QUICK).map((name) => ({ id: `quick-${name}`, label: t[/** @type {'all'} */ (name)], filter: QUICK[name] })),
    ...categories.slice(0, QUICK_CATEGORIES).map(({ id, name }) => ({ id: `only-${id}`, label: name, filter: { categories: [id] } })),
  ]
  const active = quick.find(({ filter }) => sameFilter(f, { ...NO_FILTERS, ...filter }))

  return {
    scope: [t.openCount(items.filter((item) => !item.done).length), ...(filtered ? [t.shownCount(open.length + done.length)] : [])],
    // A new day moves entries between the groups while the panel stays open.
    refreshSeconds: 600,
    actions: [{ id: 'manage', label: t.manage, icon: 'tag', open: { view: 'categories' } }],
    blocks: [
      {
        type: 'buttons', id: 'quick',
        actions: [
          ...quick.map(({ id, label }) => ({ id, label, ...(id === active?.id && { primary: true }) })),
          { id: 'add', label: t.add, icon: 'plus', open: { view: 'edit' } },
        ],
      },
      {
        type: 'disclosure', id: 'filters', title: t.filters, icon: 'search',
        note: `${t.sort}：${t.sorts[/** @type {'due'} */ (f.sort)]}${f.reverse ? ` · ${t.reverse}` : ''}`,
        blocks: [{
          type: 'form', id: `filters-${f.rev}`,
          fields: [
            { key: 'search', type: 'text', label: t.search, value: f.search, placeholder: t.searchHint, maxLength: 100 },
            { key: 'priorities', type: 'choices', label: t.priority, value: f.priorities, options: PRIORITIES.map((id) => option(id, t[id])) },
            { key: 'categories', type: 'choices', label: t.category, value: f.categories, options: categoryOptions },
            { key: 'person', type: 'choice', label: t.person, value: f.person, options: [option(EVERYONE, t.everyone), ...people.map((name) => option(name, name))] },
            { key: 'due', type: 'choice', label: t.due, value: f.due, options: DUES.map((id) => option(id, t.dues[id])) },
            { key: 'status', type: 'choice', label: t.status, value: f.status, options: [option('all', t.all), option('open', t.open), option('done', t.done)] },
            { key: 'sort', type: 'choice', label: t.sort, value: f.sort, options: SORTS.map((id) => option(id, t.sorts[id])) },
            { key: 'reverse', type: 'switch', label: t.reverse, value: f.reverse },
          ],
          submit: { id: 'apply', label: t.apply, icon: 'check' },
          actions: [{ id: 'reset', label: t.reset, icon: 'reload' }],
        }],
      },
      ...(open.length || !done.length
        ? [/** @type {import('@kettuai/plugin-api').PageBlock} */ ({
            type: 'list', id: 'open',
            groups: grouped ? [...groups.values()].map(({ id, title, count }) => ({ id, title, end: String(count) })) : [],
            rows: open.map(row),
            empty: filtered ? { title: t.noneMatch, description: t.noneMatchText } : { title: t.emptyTitle, description: t.emptyText },
          })]
        : []),
      ...(done.length
        ? [/** @type {import('@kettuai/plugin-api').PageBlock} */ ({
            type: 'disclosure', id: 'done', title: t.done, note: String(done.length), icon: 'check', open: f.status === 'done',
            blocks: [
              { type: 'list', id: 'done-list', rows: done.slice(0, DONE_SHOWN).map(row) },
              { type: 'buttons', id: 'done-buttons', actions: [{ id: 'clear', label: t.clear, icon: 'trash', destructive: true, confirm: t.clearAsk }] },
            ],
          })]
        : []),
    ],
  }
}

/** Changes an entry, or with no `id` makes one. @returns {Promise<import('@kettuai/plugin-api').FormViewData>} */
async function edit(/** @type {string} */ id, /** @type {string} */ locale) {
  const t = words(locale)
  const item = id ? await read(id) : null
  const categories = await readCategories()
  return {
    scope: [item || !id ? (item ? item.title.slice(0, 80) : t.add) : t.gone],
    fields: [
      { key: 'title', type: 'text', label: t.title, value: item?.title ?? '', maxLength: LIMITS.title, required: true },
      { key: 'priority', type: 'choice', label: t.priority, value: item?.priority ?? 'none', options: PRIORITIES.map((value) => ({ value, label: t[value] })) },
      { key: 'due', type: 'text', label: t.due, value: item?.due ?? '', placeholder: t.duePlaceholder, maxLength: 10 },
      {
        key: 'category', type: 'choice', label: t.category, value: item ? categoryOf(item, categories) : NO_CATEGORY,
        options: [...categories.map(({ id: value, name: label }) => ({ value, label })), { value: NO_CATEGORY, label: t.uncategorized }],
      },
      { key: 'person', type: 'text', label: t.person, value: item?.person ?? '', maxLength: LIMITS.person },
      { key: 'note', type: 'text', label: t.note, value: item?.note ?? '', maxLength: LIMITS.note, lines: 4 },
    ],
    submit: { id: 'save', label: t.save, icon: 'check', primary: true, disabled: !!id && !item },
    actions: [{ id: 'back', label: t.back, icon: 'list', open: { view: 'desk' } }],
  }
}

/** @returns {Promise<import('@kettuai/plugin-api').ViewActionResult>} */
async function saveForm(/** @type {string} */ id, /** @type {Record<string, unknown>} */ values, /** @type {string} */ locale) {
  const t = words(locale)
  /** @type {Record<string, string>} */
  const input = {}
  for (const key of ['title', 'priority', 'due', 'category', 'person', 'note']) input[key] = String(values[key] ?? '').trim()
  if (input.category === NO_CATEGORY) input.category = ''
  if (!input.title) return { error: t.noTitle }
  if (input.due && !isDay(input.due)) return { error: t.badDate }
  if (id && !(await read(id))) return { error: t.gone }
  if (!id && (await read(await idOf(input.category, input.person, input.title)))) return { error: t.exists }
  await save({ ...input, ...(id && { id }) })
  return { open: { view: 'desk' } }
}

/** Keeps only what the form offers. @returns {Filters} */
function filtersOf(/** @type {Record<string, unknown>} */ values, /** @type {Category[]} */ categories, /** @type {number} */ rev) {
  const one = (/** @type {string} */ key, /** @type {readonly string[]} */ from) => {
    const value = String(values[key] ?? '')
    return from.includes(value) ? value : from[0]
  }
  const some = (/** @type {string} */ key, /** @type {readonly string[]} */ from) => {
    const list = values[key]
    return Array.isArray(list) ? from.filter((id) => list.includes(id)) : []
  }
  return {
    search: String(values.search ?? '').trim(), categories: some('categories', [...categories.map(({ id }) => id), NO_CATEGORY]), priorities: some('priorities', PRIORITIES),
    person: String(values.person || EVERYONE), due: one('due', DUES), status: one('status', ['all', 'open', 'done']),
    sort: one('sort', SORTS), reverse: values.reverse === true, rev,
  }
}

/** @returns {Promise<import('@kettuai/plugin-api').DetailViewData>} */
async function detail(/** @type {string} */ id, /** @type {string} */ locale) {
  const t = words(locale)
  const item = await read(id)
  const category = (await readCategories()).find((one) => one.id === item?.category)
  /** @type {import('@kettuai/plugin-api').ViewAction} */
  const back = { id: 'back', label: t.back, icon: 'list', open: { view: 'desk' } }
  if (!item) return { title: t.gone, actions: [back] }
  return {
    title: item.title,
    badges: [{ text: item.done ? t.done : t.open, tone: item.done ? 'success' : 'info' }],
    // Plain text: what an agent wrote is not drawn as Markdown.
    subtitle: item.note || undefined,
    fields: [
      { label: t.category, value: category?.name ?? t.uncategorized },
      ...(item.person ? [{ label: t.person, value: item.person }] : []),
      { label: t.due, value: item.due || t.undated },
      { label: t.priority, value: t[item.priority] },
      ...(item.source ? [{ label: t.source, value: item.source, mono: true }] : []),
      { label: t.updated, value: dayOf(item.updatedAt) },
    ],
    actions: [
      item.done
        ? { id: 'reopen', label: t.reopen, icon: 'reload' }
        : { id: 'finish', label: t.finish, icon: 'check', primary: true },
      { id: 'edit', label: t.edit, icon: 'flag', open: { view: 'edit', params: { id } } },
      back,
      { id: 'remove', label: t.remove, icon: 'trash', destructive: true, confirm: t.removeAsk },
    ],
  }
}

/** @returns {Promise<import('@kettuai/plugin-api').ListViewData>} */
async function categoryList(/** @type {string} */ locale) {
  const t = words(locale)
  const [items, categories] = await Promise.all([readAll(), readCategories()])
  return {
    rows: categories.map(({ id, name, icon }, index) => ({
      id,
      title: name,
      icon: /** @type {import('@kettuai/plugin-api').ViewIcon} */ (icon),
      end: t.entries(items.filter((item) => item.category === id).length),
      actions: [
        { id: 'rename', label: t.rename, icon: 'tag', open: { view: 'category', params: { id } } },
        ...(index ? [{ id: 'up', label: t.up }] : []),
        { id: 'remove', label: t.remove, icon: 'trash', destructive: true, confirm: t.removeCategoryAsk },
      ],
    })),
    empty: { title: t.noCategories },
    actions: [
      { id: 'add', label: t.addCategory, icon: 'plus', primary: true, open: { view: 'category' }, disabled: categories.length >= MOST_CATEGORIES },
      { id: 'back', label: t.back, icon: 'list', open: { view: 'desk' } },
    ],
  }
}

/** Renames a category, or with no `id` makes one. @returns {Promise<import('@kettuai/plugin-api').FormViewData>} */
async function categoryForm(/** @type {string} */ id, /** @type {string} */ locale) {
  const t = words(locale)
  const category = (await readCategories()).find((one) => one.id === id)
  return {
    scope: [category?.name ?? (id ? t.categoryGone : t.addCategory)],
    fields: [
      { key: 'name', type: 'text', label: t.name, value: category?.name ?? '', maxLength: CATEGORY_NAME, required: true },
      { key: 'icon', type: 'choice', label: t.icon, value: category?.icon ?? 'tag', options: ICONS.map((value) => ({ value, label: t.icons[value] })) },
    ],
    submit: { id: 'save', label: t.save, icon: 'check', primary: true, disabled: !!id && !category },
    actions: [{ id: 'back', label: t.back2, icon: 'list', open: { view: 'categories' } }],
  }
}

/** @returns {Promise<import('@kettuai/plugin-api').ViewActionResult>} */
async function saveCategory(/** @type {string} */ id, /** @type {Record<string, unknown>} */ values, /** @type {string} */ locale) {
  const t = words(locale)
  const categories = await readCategories()
  const name = String(values.name ?? '').trim().slice(0, CATEGORY_NAME)
  const icon = ICONS.find((one) => one === values.icon) ?? 'tag'
  if (!name) return { error: t.noName }
  if (categories.some((one) => one.id !== id && sameName(one.name, name))) return { error: t.nameTaken }
  if (id) {
    if (!categories.some((one) => one.id === id)) return { error: t.categoryGone }
    await writeCategories(categories.map((one) => (one.id === id ? { id, name, icon } : one)))
  } else {
    if (categories.length >= MOST_CATEGORIES) return { error: t.tooMany }
    await writeCategories([...categories, { id: await kettu.call('random.bytes', 4), name, icon }])
  }
  return { open: { view: 'categories' } }
}

/** @returns {Promise<import('@kettuai/plugin-api').ViewActionResult | void>} */
async function changeCategories(/** @type {string} */ action, /** @type {string} */ id, /** @type {string} */ locale) {
  const categories = await readCategories()
  const index = categories.findIndex((one) => one.id === id)
  if (index < 0) return { error: words(locale).categoryGone }
  if (action === 'up' && index > 0) {
    const moved = [...categories]
    moved.splice(index - 1, 2, categories[index], categories[index - 1])
    await writeCategories(moved)
  }
  if (action === 'remove') {
    const items = (await readAll()).filter((item) => item.category === id)
    await Promise.all(items.map((item) => kettu.call('storage.set', PREFIX + item.id, { ...item, category: '' })))
    await writeCategories(categories.filter((one) => one.id !== id))
  }
}

kettu.on('view.data', ({ view, params, locale }) => 
  view === 'item' ? detail(params.id ?? '', locale)
    : view === 'edit' ? edit(params.id ?? '', locale)
      : view === 'categories' ? categoryList(locale)
        : view === 'category' ? categoryForm(params.id ?? '', locale)
          : desk(locale))

kettu.on('view.action', async ({ view, action, row, params, values, locale }) => {
  if (view === 'edit') return action === 'save' ? saveForm(params.id ?? '', values ?? {}, locale) : undefined
  if (view === 'category') return action === 'save' ? saveCategory(params.id ?? '', values ?? {}, locale) : undefined
  if (view === 'categories') return changeCategories(action, row ?? '', locale)
  if (action === 'apply' || action === 'reset' || action.startsWith('quick-') || action.startsWith('only-')) {
    const categories = await readCategories()
    const old = await readFilters(categories)
    const quick = action.startsWith('only-') ? { categories: [action.slice('only-'.length)] } : (QUICK[action.slice('quick-'.length)] ?? {})
    // A quick filter keeps the order the user chose.
    const next = action === 'apply' ? filtersOf(values ?? {}, categories, old.rev)
      : { ...NO_FILTERS, ...(action !== 'reset' && { sort: old.sort, reverse: old.reverse, ...quick }), rev: old.rev + 1 }
    await kettu.call('storage.set', 'filters', next)
    await kettu.call('views.refresh')
    return
  }
  if (action === 'clear') {
    const done = (await readAll()).filter((item) => item.done)
    await Promise.all(done.map((item) => kettu.call('storage.delete', PREFIX + item.id)))
    await kettu.call('views.refresh')
    return
  }
  const item = await read(row ?? params.id ?? '')
  if (!item) return { error: words(locale).gone }
  if (action === 'finish' || action === 'reopen') await setDone(item, action === 'finish')
  if (action === 'remove') {
    await kettu.call('storage.delete', PREFIX + item.id)
    await kettu.call('views.refresh')
    if (view === 'item') return { open: { view: 'desk' } }
  }
})

kettu.on('action.run', () => ({ open: { view: 'desk' } }))
