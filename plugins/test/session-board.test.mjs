import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadPlugin } from '../test-support/harness.mjs'

const NOW = Date.UTC(2026, 11, 17, 12, 0, 0)
const MINUTE = 60 * 1000

const session = (id, over = {}) => ({
  id,
  title: `Title ${id}`,
  project: '/work/shop-api',
  agent: 'codex',
  state: 'ready',
  doing: null,
  parentId: null,
  createdAt: NOW - 90 * MINUTE,
  updatedAt: NOW - 5 * MINUTE,
  archived: false,
  ...over,
})
const load = (sessions, settings) => loadPlugin('session-board', { now: NOW, sessions: () => sessions, settings })
const ask = async (plugin, event, request) => (await plugin.emit(event, request))[0]
const view = (plugin, name = 'board', params = {}, locale = 'en') =>
  ask(plugin, 'view.data', { view: name, params, locale })

test('sessions are ordered by what they need from the user', async () => {
  const data = await view(
    load([
      session('done'),
      session('work', { state: 'running', doing: 'edit' }),
      session('broken', { state: 'failed' }),
      session('ask', { state: 'running', doing: 'question' }),
      session('allow', { state: 'awaiting_permission', updatedAt: NOW - 1 * MINUTE }),
    ]),
  )
  assert.deepEqual(data.rows.map((row) => row.id), ['allow', 'ask', 'broken', 'work', 'done'])
  assert.deepEqual(data.scope, ['All projects', '2 waiting, 1 working'])
  assert.equal(data.rows[3].subtitle, 'shop-api · codex · Editing files')
  assert.equal(data.rows[0].end, '1 min ago')
})

test('a subsession counts under its parent and shows itself only when it waits', async () => {
  const data = await view(
    load([
      session('parent', { state: 'running' }),
      session('quiet', { parentId: 'parent', state: 'running' }),
      session('stuck', { parentId: 'parent', state: 'awaiting_permission' }),
      session('orphan', { parentId: 'archived-one', state: 'running' }),
    ]),
  )
  assert.deepEqual(data.rows.map((row) => row.id).sort(), ['orphan', 'parent', 'stuck'])
  assert.match(data.rows.find((row) => row.id === 'parent').subtitle, /2 subsessions$/)
})

test('finished sessions leave after the chosen time, working ones stay', async () => {
  const old = NOW - 30 * 60 * MINUTE
  const sessions = [session('old', { updatedAt: old }), session('long', { state: 'running', updatedAt: old })]
  assert.deepEqual((await view(load(sessions))).rows.map((row) => row.id), ['long'])
  const week = await view(load(sessions, { recentHours: '168' }))
  assert.deepEqual(week.rows.map((row) => row.id), ['long', 'old'])
})

test('long and missing texts stay within what a view may hold', async () => {
  const data = await view(load([session('a', { title: null }), session('b', { title: 'x'.repeat(900) })]), 'board', {}, 'zh-CN')
  assert.equal(data.rows[0].title, '未命名会话')
  assert.ok(data.rows.every((row) => row.title.length <= 200 && row.subtitle.length <= 300))
  assert.equal(data.rows[0].badges[0].text, '空闲')
})

test('the detail view shows one session and copes with one that is gone', async () => {
  const plugin = load([session('p', { state: 'running', doing: 'read' }), session('c', { parentId: 'p' })])
  const data = await view(plugin, 'session', { id: 'p' })
  assert.equal(data.title, 'Title p')
  assert.deepEqual(data.fields.find((field) => field.label === 'Subsessions').value, 'Title c · Idle')
  assert.equal((await view(plugin, 'session', { id: 'x' })).title, 'This session is gone')
})

test('actions open the board or say they do not exist', async () => {
  const plugin = load([])
  assert.deepEqual(await ask(plugin, 'action.run', { action: 'open-board', locale: 'en' }), { open: { view: 'board' } })
  assert.match((await ask(plugin, 'action.run', { action: 'nope', locale: 'en' })).error, /No such action/)
  const data = await view(plugin)
  assert.equal(data.rows.length, 0)
  assert.ok(data.empty.title)
})
