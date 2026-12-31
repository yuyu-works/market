import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { loadPlugin } from '../test-support/harness.mjs'

const ROOT = path.resolve(import.meta.dirname, '..')
const NAMES = [
  'ntfy',
  'feishu',
  'github',
  'linear',
  'sentry',
  'telegram-bot',
  'feishu-bot',
  'discord-bot',
  'github-bot',
  'custom-bridge',
  'custom-quota',
  'sync-s3',
  'sync-webdav',
  'memory-mem0',
  'session-board',
  'pelican-test',
  'image-studio',
  'push',
  'budget',
  'quota-bar',
  'auto-pull',
  'gitee',
  'todo-board',
  'read-aloud',
  'system-monitor',
  'sqlite-viewer',
  'notebook-viewer',
  'docker',
  'service-status',
  'json-log-viewer',
  'translate',
  'prompts',
  'dependency-check',
  'send-later',
  'jira',
  'work-report',
  'toolbox',
  'http-requests',
  'gitlab',
  'notes',
  'excalidraw',
]
// Roles, commands and skills only: nothing to run, so no script, permission or view.
const DECLARATIVE = ['delivery-team']
/** Listed before the limit came: they are shortened with their next version. */
const LONG = new Set(['ntfy', 'feishu', 'github', 'linear', 'sentry', 'custom-quota', 'sync-s3', 'sync-webdav', 'memory-mem0', 'github-bot', 'session-board', 'pelican-test', 'image-studio'])
/** A Chinese character is as wide as two letters. */
const widthOf = (text) => [...text].reduce((width, sign) => width + (sign.codePointAt(0) > 0x2e80 ? 2 : 1), 0)
const LISTENERS = {
  mentions: 'mention.search',
  links: 'link.card',
  channels: 'channel.notice',
  botChannels: 'botChannel.start',
  views: 'view.data',
  actions: 'action.run',
}

/** The icons Kettu has by name, as the types list them. */
const ICONS = new Set(
  readFileSync(path.join(ROOT, 'types', 'index.d.ts'), 'utf8')
    .match(/export type ViewIcon =([^/]+)/)[1]
    .match(/(?<=')[a-z-]+(?=')/g),
)

const read = (name) => JSON.parse(readFileSync(path.join(ROOT, name, 'plugin.json'), 'utf8'))
const entryOf = (name) => read(name).extensions['sh.kettu']
const permission = /^(?:sessions\.summary|sessions\.content|sessions\.start|sessions\.control|tools|prompt\.attach|requests\.check|requests\.answer|bots\.bridge|network\.custom|kettu\.connector|remote\.hosts|remote\.stream|remote\.forward|projects\.paths|desktop\.control|usage\.read|models\.ask|providers\.read|files\.read|files\.write|git\.read|git\.write|workspace\.read|process\.run|system\.open|system\.notify|background|network:(?:\*\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/
// Only these may ask for every public address: where they go is up to the user's own files.
const ANYWHERE = new Set(['http-requests'])
// Only these may add to Kettu while they run: slash commands of what the user wrote, nothing else.
const ADDS_COMMANDS = new Set(['prompts'])
const SETTING_TYPES = new Set(['boolean', 'string', 'text', 'number', 'select', 'secret', 'url'])
const REQUIRED_SETTING_TYPES = new Set(['string', 'secret', 'url'])
// Marketplace v2 约定的官方插件场景分类映射。
const EXPECTED_CATEGORIES = {
  ntfy: 'notifications',
  feishu: 'notifications',
  github: 'development',
  linear: 'development',
  sentry: 'development',
  'telegram-bot': 'bots',
  'feishu-bot': 'bots',
  'discord-bot': 'bots',
  'github-bot': 'bots',
  'custom-bridge': 'bots',
  'custom-quota': 'productivity',
  'sync-s3': 'productivity',
  'sync-webdav': 'productivity',
  'memory-mem0': 'productivity',
  'session-board': 'productivity',
  'pelican-test': 'development',
  'image-studio': 'productivity',
  push: 'notifications',
  budget: 'productivity',
  'quota-bar': 'desktop-ui',
  'auto-pull': 'development',
  gitee: 'development',
  'todo-board': 'productivity',
  'read-aloud': 'productivity',
  'system-monitor': 'development',
  'sqlite-viewer': 'development',
  'notebook-viewer': 'development',
  docker: 'development',
  'service-status': 'development',
  'json-log-viewer': 'development',
  translate: 'productivity',
  prompts: 'productivity',
  'dependency-check': 'development',
  'send-later': 'productivity',
  jira: 'development',
  'work-report': 'productivity',
  toolbox: 'development',
  'http-requests': 'development',
  gitlab: 'development',
  notes: 'productivity',
  excalidraw: 'productivity',
}
const ALLOWED_CATEGORIES = new Set(['bots', 'development', 'notifications', 'desktop-ui', 'productivity', 'automation'])

test('the folders are the plugins the README lists', () => {
  const folders = readdirSync(ROOT).filter((name) => existsSync(path.join(ROOT, name, 'plugin.json')))
  assert.deepEqual(folders.sort(), [...NAMES, ...DECLARATIVE].sort())
  for (const file of ['README.md', 'README.en.md']) {
    const readme = readFileSync(path.join(ROOT, file), 'utf8')
    for (const name of [...NAMES, ...DECLARATIVE]) assert.ok(readme.includes(`(${name}/README.md)`), `${file}: ${name}`)
    for (const nativeName of ['dynamic-island', 'remote-desktop']) {
      assert.ok(readme.includes(`(${nativeName}/README.md)`), `${file}: ${nativeName}`)
      assert.ok(readme.includes(`(${nativeName}/LICENSE)`), `${file}: ${nativeName} LICENSE`)
    }
    // 确认根目录中英文文档已同步到 Marketplace v2 安装入口路径。
    assert.ok(readme.includes('Marketplace › Discover › Plugins'), `${file}: Marketplace v2 install path`)
  }
})

for (const name of NAMES) {
  test(`${name}: the manifest is the format Kettu reads`, () => {
    const manifest = read(name)
    const entry = manifest.extensions['sh.kettu']
    const yuyu = manifest.extensions['com.anzhiyu.yuyucode']
    const isPlatform2 = yuyu?.platform === 2
    assert.equal(
      manifest.$schema,
      isPlatform2
        ? 'https://agent-plugins.org/schemas/1.1.0/plugin.schema.json'
        : 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
    )
    assert.equal(manifest.name, name)
    assert.match(manifest.version, /^1\.\d+\.\d+$/)
    assert.ok(manifest.description.length > 0 && manifest.license === 'MIT')
    assert.ok(
      Array.isArray(manifest.keywords) &&
        manifest.keywords.length > 0 &&
        manifest.keywords.every((word) => typeof word === 'string' && word.trim().length > 0),
      `${name} keywords`,
    )
    // The toolbox's page loads the script as well, and a page is given only the files of its own folder.
    assert.deepEqual([entry.format, entry.api, entry.script], [1, 1, name === 'toolbox' ? './sh.kettu/ui/main.js' : './sh.kettu/main.js'])
    assert.match(entry.kettu ?? '', /^>=\d+\.\d+\.\d+\s*\|\|\s*0\.0\.0$/, `${name} kettu version range`)
    // 校验插件声明的 Marketplace v2 场景分类合法且准确。
    assert.ok(ALLOWED_CATEGORIES.has(entry.category), `${name} category ${entry.category}`)
    assert.equal(entry.category, EXPECTED_CATEGORIES[name], `${name} expected category`)
    assert.ok(entry.permissions.every((p) => permission.test(p) || (p === 'network:*' && ANYWHERE.has(name)) || (p === 'extensions.register' && ADDS_COMMANDS.has(name))), entry.permissions.join())
    // 校验不存在重复权限，也不存在已被同族通配符 `network:*.domain` 严格覆盖的子域名冗余权限。
    assert.equal(new Set(entry.permissions).size, entry.permissions.length, `${name} duplicate permissions`)
    const wildcards = entry.permissions
      .filter((p) => p.startsWith('network:*.'))
      .map((p) => p.slice('network:*.'.length))
    for (const p of entry.permissions) {
      if (!p.startsWith('network:') || p.startsWith('network:*.')) continue
      const host = p.slice('network:'.length)
      assert.ok(
        !wildcards.some((base) => host.endsWith(`.${base}`)),
        `${name}: redundant network permission ${p} already covered by wildcard`,
      )
    }
    for (const text of [entry.title, entry.description]) assert.deepEqual(Object.keys(text).sort(), ['en', 'zh-CN'])
    // The Marketplace refuses a new version whose description is wider than a line of its list.
    if (!LONG.has(name)) for (const [locale, text] of Object.entries(entry.description)) {
      // Include both lookup destinations in the Chinese summary.
      const limit = name === 'dependency-check' && locale === 'zh-CN' ? 66 : 60
      assert.ok(widthOf(text) <= limit, `${name}: ${text}`)
    }
    for (const group of ['views', 'actions', 'slots', 'mentions', 'channels', 'botChannels']) {
      for (const item of entry[group] ?? []) {
        assert.deepEqual(Object.keys(item.title).sort(), ['en', 'zh-CN'], `${group} ${item.id}`)
        if (item.description) assert.deepEqual(Object.keys(item.description).sort(), ['en', 'zh-CN'])
      }
    }
    if (entry.syncBackend) {
      assert.match(entry.syncBackend.id, /^[a-z][a-z0-9-]{0,39}$/, `${name} syncBackend.id`)
      assert.deepEqual(Object.keys(entry.syncBackend.title).sort(), ['en', 'zh-CN'], `${name} syncBackend.title`)
      if (entry.syncBackend.description) {
        assert.deepEqual(Object.keys(entry.syncBackend.description).sort(), ['en', 'zh-CN'], `${name} syncBackend.description`)
      }
    }
    if (entry.memoryBackend) {
      assert.match(entry.memoryBackend.id, /^[a-z][a-z0-9-]{0,39}$/, `${name} memoryBackend.id`)
      assert.deepEqual(Object.keys(entry.memoryBackend.title).sort(), ['en', 'zh-CN'], `${name} memoryBackend.title`)
      if (entry.memoryBackend.description) {
        assert.deepEqual(
          Object.keys(entry.memoryBackend.description).sort(),
          ['en', 'zh-CN'],
          `${name} memoryBackend.description`,
        )
      }
      const allowedLayers = new Set(['global', 'project', 'bot'])
      assert.ok(
        Array.isArray(entry.memoryBackend.layers) &&
          entry.memoryBackend.layers.length > 0 &&
          entry.memoryBackend.layers.every((layer) => allowedLayers.has(layer)) &&
          new Set(entry.memoryBackend.layers).size === entry.memoryBackend.layers.length,
        `${name} memoryBackend.layers`,
      )
      const caps = entry.memoryBackend.capabilities
      assert.ok(caps && typeof caps === 'object', `${name} memoryBackend.capabilities`)
      for (const cap of ['semanticSearch', 'write', 'update', 'delete', 'sessionContext']) {
        assert.equal(typeof caps[cap], 'boolean', `${name} memoryBackend.capabilities.${cap}`)
      }
    }
    if (entry.quotaSource) {
      assert.match(entry.quotaSource.id, /^[a-z][a-z0-9-]{0,39}$/, `${name} quotaSource.id`)
      assert.deepEqual(Object.keys(entry.quotaSource.title).sort(), ['en', 'zh-CN'], `${name} quotaSource.title`)
      if (entry.quotaSource.description) {
        assert.deepEqual(
          Object.keys(entry.quotaSource.description).sort(),
          ['en', 'zh-CN'],
          `${name} quotaSource.description`,
        )
      }
      if (entry.quotaSource.minRefreshSeconds !== undefined) {
        assert.ok(
          Number.isInteger(entry.quotaSource.minRefreshSeconds) &&
            entry.quotaSource.minRefreshSeconds >= 15 &&
            entry.quotaSource.minRefreshSeconds <= 3600,
          `${name} quotaSource.minRefreshSeconds`,
        )
      }
    }
    // A section only groups the settings under it, so it has a title and no key.
    const settings = (entry.settings ?? []).filter((s) => s.type !== 'section')
    const keys = settings.map((s) => s.key)
    assert.equal(new Set(keys).size, keys.length)
    assert.ok(keys.every((key) => /^[a-z][a-zA-Z0-9_]{0,63}$/.test(key)))
    for (const section of (entry.settings ?? []).filter((s) => s.type === 'section')) {
      assert.equal(section.key, undefined, `${name} section key`)
      assert.deepEqual(Object.keys(section.title).sort(), ['en', 'zh-CN'], `${name} section title`)
    }
    for (const setting of settings) {
      assert.ok(SETTING_TYPES.has(setting.type), `setting ${setting.key} type ${setting.type}`)
      const settingTexts = [
        setting.title,
        ...(setting.description ? [setting.description] : []),
        ...(setting.options ?? []).map((option) => option.title),
      ]
      for (const text of settingTexts) {
        assert.ok(text && typeof text === 'object' && !Array.isArray(text), `${name} setting ${setting.key} must be bilingual`)
        assert.deepEqual(Object.keys(text).sort(), ['en', 'zh-CN'], `${name} setting ${setting.key} locales`)
        for (const value of Object.values(text)) {
          assert.ok(typeof value === 'string' && value.trim().length > 0 && value.length <= 2000)
        }
      }
      if (setting.required !== undefined) {
        assert.equal(typeof setting.required, 'boolean', `setting ${setting.key} required`)
        if (setting.required) {
          assert.ok(REQUIRED_SETTING_TYPES.has(setting.type), `setting ${setting.key} cannot be required`)
        }
      }
    }
    for (const view of entry.views ?? []) {
      if (view.pane !== undefined) assert.equal(typeof view.pane, 'boolean', `view ${view.id} pane`)
      if (view.page !== undefined) assert.equal(typeof view.page, 'boolean', `view ${view.id} page`)
      assert.ok(!(view.pane && view.page), `view ${view.id} cannot be both pane and page`)
    }
    if (isPlatform2) {
      assert.equal(typeof yuyu.app, 'string', `${name} yuyu.app`)
      assert.ok(yuyu.app.trim().length > 0 && !yuyu.app.includes('MIN_APP'), `${name} yuyu.app`)
      assert.ok(Array.isArray(yuyu.requires) && yuyu.requires.length > 0, `${name} yuyu.requires`)
      assert.equal(new Set(yuyu.requires).size, yuyu.requires.length, `${name} duplicate requires`)
      for (const cap of yuyu.requires) {
        assert.match(cap, /^yuyu\.[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*@[1-9][0-9]*$/, `${name} capability ${cap}`)
      }
      const platformPerms = yuyu.permissions ?? []
      assert.equal(new Set(platformPerms).size, platformPerms.length, `${name} duplicate platform permissions`)
      const pageIds = new Set()
      const reservedIcons = new Set(['settings', 'user', 'lock', 'check'])
      for (const page of yuyu.pages ?? []) {
        assert.match(page.id, /^[a-z][a-z0-9-]{0,31}$/, `${name} page id ${page.id}`)
        assert.ok(!pageIds.has(page.id), `${name} duplicate page ${page.id}`)
        pageIds.add(page.id)
        assert.deepEqual(Object.keys(page.title).sort(), ['en', 'zh-CN'], `${name} page title ${page.id}`)
        if (page.icon !== undefined) assert.ok(!reservedIcons.has(page.icon), `${name} reserved page icon ${page.icon}`)
      }
      assert.ok((yuyu.sidebar ?? []).length <= 1, `${name} at most 1 sidebar entry`)
      for (const item of yuyu.sidebar ?? []) {
        assert.match(item.id, /^[a-z][a-z0-9-]{0,31}$/, `${name} sidebar id ${item.id}`)
        assert.ok(pageIds.has(item.page), `${name} sidebar page ${item.page}`)
        if (item.title !== undefined) {
          assert.deepEqual(Object.keys(item.title).sort(), ['en', 'zh-CN'], `${name} sidebar title ${item.id}`)
        }
        if (item.icon !== undefined) {
          assert.ok(!reservedIcons.has(item.icon), `${name} reserved sidebar icon ${item.icon}`)
        }
      }
      const oldSettingKeys = new Set((entry.settings ?? []).map((s) => s.key))
      for (const profile of yuyu.profiles ?? []) {
        assert.match(profile.id, /^[a-z][a-z0-9-]{0,31}$/, `${name} profile id ${profile.id}`)
        assert.equal(profile.kind, 'endpoint', `${name} profile kind`)
        assert.ok(['bearer', 'x-goog-api-key'].includes(profile.auth), `${name} profile auth`)
        assert.ok(Array.isArray(profile.operations) && profile.operations.length > 0, `${name} profile operations`)
        assert.ok(profile.secret && !profile.secretKey, `${name} inline injected secret`)
        assert.equal(profile.secret.type, 'secret', `${name} profile secret type`)
        assert.equal(profile.secret.access, 'inject', `${name} profile secret access`)
        assert.equal(profile.secret.sync, false, `${name} profile secret sync must be false`)
        assert.deepEqual(Object.keys(profile.secret.title).sort(), ['en', 'zh-CN'], `${name} profile secret title`)
        assert.ok(!oldSettingKeys.has(profile.secret.key), `${name} profile secret collides with sh.kettu.settings`)
      }
    }
    // Only a slot takes a file as its icon: a view or an action with one shows none.
    for (const group of ['views', 'actions', 'mentions', 'links']) {
      for (const item of entry[group] ?? []) {
        if (item.icon !== undefined) assert.ok(ICONS.has(item.icon), `${group} ${item.id}: icon ${item.icon}`)
      }
    }
  })

  test(`${name}: the script is checked, small and listens to what the manifest declares`, () => {
    const entry = entryOf(name)
    const file = path.join(ROOT, name, entry.script)
    const source = readFileSync(file, 'utf8')
    assert.ok(source.startsWith('// @ts-check\n'))
    // The host allows 8 MiB. Keep the 256 KiB code budget even for a bundled offline reference bank.
    const marker = '// Generated by scripts/pelican-data.mjs.'
    const code = name === 'pelican-test' ? source.split(marker)[0] : source
    assert.ok(Buffer.byteLength(code) <= 256 * 1024)
    assert.ok(statSync(file).size <= 8 * 1024 * 1024)
    // 校验插件脚本内不再残留已下线的旧版设置路径提示。
    assert.ok(!/Settings\s*[›>]\s*Plugins/i.test(source), `${name} script still references Settings > Plugins`)
    const plugin = loadPlugin(name)
    for (const [group, event] of Object.entries(LISTENERS)) {
      if ((entry[group] ?? []).length > 0) assert.match(source, new RegExp(`kettu\\.on\\('${event.replace('.', '\\.')}'`), `${group} need ${event}`)
    }
    const yuyu = read(name).extensions['com.anzhiyu.yuyucode']
    if ((yuyu?.pages ?? []).length > 0) {
      assert.match(source, /kettu\.on\('yuyu\.page\.data'/, `${name} pages need yuyu.page.data`)
      assert.match(source, /kettu\.on\('yuyu\.page\.action'/, `${name} pages need yuyu.page.action`)
      assert.match(source, /kettu\.on\('yuyu\.page\.closed'/, `${name} pages need yuyu.page.closed`)
    }
    for (const tool of entry.tools ?? []) {
      assert.equal(typeof plugin.exports[tool.name], 'function', `tool ${tool.name}`)
      assert.match(tool.name, /^[a-z][a-z0-9_]{0,23}$/)
      assert.ok(tool.description.length <= 1000)
      for (const argument of tool.inputSchema.required ?? []) assert.ok(argument in tool.inputSchema.properties)
    }
    if ((entry.tools ?? []).length > 0) assert.ok(entry.permissions.includes('tools'))
    if ((entry.mentions ?? []).length > 0) assert.ok(entry.permissions.includes('prompt.attach'))
    if ((entry.botChannels ?? []).length > 0) {
      assert.ok(entry.permissions.includes('bots.bridge'))
      for (const ev of ['botChannel.stop', 'botChannel.reply', 'botChannel.test']) {
        assert.match(source, new RegExp(`kettu\\.on\\('${ev.replace('.', '\\.')}'`), `botChannels need ${ev}`)
      }
    }
    if (entry.syncBackend) {
      for (const ev of [
        'sync.getStatus',
        'sync.listItems',
        'sync.getItem',
        'sync.putItem',
        'sync.deleteItem',
        'sync.resetVault',
      ]) {
        assert.match(source, new RegExp(`kettu\\.on\\('${ev.replace('.', '\\.')}'`), `syncBackend needs ${ev}`)
      }
    }
    if (entry.memoryBackend) {
      for (const ev of ['memory.getStatus', 'memory.list', 'memory.get']) {
        assert.match(source, new RegExp(`kettu\\.on\\('${ev.replace('.', '\\.')}'`), `memoryBackend needs ${ev}`)
      }
      const caps = entry.memoryBackend.capabilities
      if (caps.sessionContext) {
        assert.match(
          source,
          /kettu\.on\('memory\.getSessionContext'/,
          'memoryBackend.sessionContext needs memory.getSessionContext',
        )
      }
      if (caps.write) {
        assert.match(source, /kettu\.on\('memory\.create'/, 'memoryBackend.write needs memory.create')
      }
      if (caps.update) {
        assert.match(source, /kettu\.on\('memory\.update'/, 'memoryBackend.update needs memory.update')
      }
      if (caps.delete) {
        assert.match(source, /kettu\.on\('memory\.delete'/, 'memoryBackend.delete needs memory.delete')
      }
    }
    if (entry.quotaSource) {
      assert.match(source, /kettu\.on\('quota\.read'/, 'quotaSource needs quota.read')
    }
    assert.deepEqual(Object.keys(plugin.exports).sort(), (entry.tools ?? []).map((tool) => tool.name).sort())
  })

  test(`${name}: the icon is a full-bleed square RGB PNG the Marketplace shows`, () => {
    const file = path.join(ROOT, name, 'assets', 'icon.png')
    const data = readFileSync(file)
    assert.deepEqual([...data.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    assert.equal(data.toString('latin1', 12, 16), 'IHDR')
    const [width, height] = [data.readUInt32BE(16), data.readUInt32BE(20)]
    const colorType = data[25]
    assert.ok(width === height && width >= 256 && width <= 1024, `${width} x ${height}`)
    assert.equal(colorType, 2, `icon must be opaque RGB PNG (color type 2), got ${colorType}`)
    assert.ok(statSync(file).size <= 512 * 1024)
  })

  test(`${name}: the READMEs are plain text for the listing`, () => {
    const files = readdirSync(path.join(ROOT, name)).filter((file) => /^README(\.[\w-]+)?\.md$/.test(file))
    assert.ok(files.includes('README.md'))
    // The Custom Bridge's holds a whole example bridge; a listing takes 20,000 characters.
    const longest = name === 'custom-bridge' ? 20_000 : 4000
    for (const file of files) {
      const text = readFileSync(path.join(ROOT, name, file), 'utf8')
      assert.ok(text.length > 200 && text.length <= longest, `${file} has ${text.length} characters`)
      assert.ok(!/^#{1,6} /m.test(text) && !text.includes('```') && !/\*\*|\]\(/.test(text), file)
      assert.ok(!text.includes('Settings > Plugins'), 'README should point to the plugin page in the Marketplace')
    }
    // GitHub Bot is our own version, and its listing has a longer Chinese text instead.
    if (entryOf(name).botChannels && name !== 'github-bot') assert.ok(files.includes('README.zh-CN.md'), 'a channel is explained in Chinese too')
  })
}

test('required settings and page views match each plugin', () => {
  const requiredOf = (name) =>
    (entryOf(name).settings ?? []).filter((s) => s.required === true).map((s) => s.key)
  assert.deepEqual(requiredOf('feishu'), ['webhook'])
  assert.deepEqual(requiredOf('github'), ['token'])
  assert.deepEqual(requiredOf('linear'), ['apiKey'])
  assert.deepEqual(requiredOf('sentry'), ['token', 'organization'])
  assert.deepEqual(requiredOf('ntfy'), [])
  assert.deepEqual(requiredOf('telegram-bot'), [])
  assert.deepEqual(requiredOf('feishu-bot'), [])
  assert.deepEqual(requiredOf('discord-bot'), [])
  assert.deepEqual(requiredOf('github-bot'), [])
  assert.deepEqual(requiredOf('custom-bridge'), [])
  assert.deepEqual(requiredOf('custom-quota'), ['endpoint'])
  assert.deepEqual(requiredOf('sync-s3'), ['endpoint', 'bucket', 'accessKeyId', 'secretAccessKey'])
  assert.deepEqual(requiredOf('sync-webdav'), ['url', 'password'])
  assert.equal(entryOf('sync-webdav').kettu, '>=0.1.61 || 0.0.0')
  assert.deepEqual(requiredOf('memory-mem0'), ['endpoint', 'userId'])

  const viewOf = (name, id) => (entryOf(name).views ?? []).find((v) => v.id === id)
  for (const name of [
    'feishu',
    'ntfy',
    'github-bot',
    'sync-s3',
    'sync-webdav',
    'memory-mem0',
    'custom-quota',
  ]) {
    const status = viewOf(name, 'status')
    assert.equal(status?.page, true, `${name} status view should be a page view`)
    assert.equal(status?.pane, undefined, `${name} status view should not be a pane`)
  }
  assert.equal(viewOf('github', 'issues')?.pane, true)
  assert.equal(viewOf('linear', 'assigned')?.pane, true)
  assert.equal(viewOf('sentry', 'issues')?.pane, true)
  assert.equal(viewOf('work-report', 'report')?.pane, true)
})

// Kettu copies a shared credential to a Bot's connection by key, so the keys are the old settings'.
const CONNECTIONS = {
  'telegram-bot': {
    version: '1.2.2',
    roles: { member: ['ignore'] },
    ownerIdentity: 'platform',
    fields: { botToken: 'secret' },
    required: ['botToken'],
  },
  'feishu-bot': {
    version: '1.2.2',
    roles: { 'same-company': ['ask'], external: ['ignore'] },
    ownerIdentity: 'connection',
    fields: { domain: 'select', appId: 'string', appSecret: 'secret' },
    required: ['appId', 'appSecret'],
  },
  'discord-bot': {
    version: '1.1.2',
    roles: { member: ['ignore'] },
    ownerIdentity: 'platform',
    fields: { botToken: 'secret' },
    required: ['botToken'],
  },
  'github-bot': {
    version: '1.2.11',
    roles: {},
    outboundFiles: undefined,
    ownerIdentity: 'connection',
    fields: {
      repos: 'string',
      appId: 'string',
      privateKey: 'secret',
      token: 'secret',
    },
    // Either the App's two fields or the token; the script says which is missing.
    required: ['repos'],
  },
  'custom-bridge': {
    version: '1.2.2',
    // The bridge lists its own.
    roles: {},
    ownerIdentity: 'connection',
    fields: { endpoint: 'url', token: 'secret', mode: 'select' },
    required: ['endpoint'],
  },
}
const BOT_V2 = '>=0.1.50 || 0.0.0'

for (const [name, want] of Object.entries(CONNECTIONS)) {
  test(`${name}: each Bot connects its own bot or app with the old settings' keys`, () => {
    const manifest = read(name)
    const entry = manifest.extensions['sh.kettu']
    assert.equal(manifest.version, want.version)
    assert.equal(entry.kettu, BOT_V2, 'released apps without Bot v2 must refuse it')
    const [channel] = entry.botChannels
    const { connection } = channel
    assert.ok(connection, 'declares a connection')
    assert.equal(connection.ownerIdentity, want.ownerIdentity)
    for (const text of [connection.noun, connection.help]) {
      assert.deepEqual(Object.keys(text).sort(), ['en', 'zh-CN'])
    }
    for (const noun of Object.values(connection.noun)) assert.ok(noun.length > 0 && noun.length <= 40)
    for (const help of Object.values(connection.help)) assert.ok(help.length > 0 && help.length <= 300)
    assert.ok(connection.fields.length > 0 && connection.fields.length <= 8)
    assert.deepEqual(Object.fromEntries(connection.fields.map((field) => [field.key, field.type])), want.fields)
    assert.deepEqual(
      connection.fields.filter((field) => field.required).map((field) => field.key),
      want.required,
    )
    for (const field of connection.fields) {
      if (field.type === 'select') assert.ok(field.options.some((option) => option.value === field.default))
      // Kettu shows a connection's fields in the interface language, as its noun and help.
      const texts = [field.title, field.description, ...(field.options ?? []).map((option) => option.title)]
      for (const text of texts) {
        assert.deepEqual(Object.keys(text).sort(), ['en', 'zh-CN'], `${name} ${field.key}`)
        for (const value of Object.values(text)) assert.ok(value.trim().length > 0 && value.length <= 2000)
      }
    }
    const settingKeys = (entry.settings ?? []).map((setting) => setting.key)
    assert.ok(Object.keys(want.fields).every((key) => !settingKeys.includes(key)), 'settings no longer hold them')
    assert.notEqual(channel.capabilities.sharedApp, true)
    assert.ok(channel.capabilities.replyModes.every((mode) => mode === 'summary' || mode === 'full'))
    assert.equal(channel.capabilities.outboundFiles, 'outboundFiles' in want ? want.outboundFiles : true)

    // The owner is everywhere what Kettu makes of them, so no plugin lists that role.
    const roles = channel.roles ?? []
    assert.deepEqual(
      Object.fromEntries(roles.map(({ id, default: suggested, choices }) => [id, choices ? [suggested, choices] : [suggested]])),
      want.roles,
    )
    for (const role of roles) {
      assert.match(role.id, /^[a-z][a-z0-9-]{0,39}$/)
      for (const [text, max] of [[role.title, 40], [role.description, 200]]) {
        assert.deepEqual(Object.keys(text).sort(), ['en', 'zh-CN'], `${name} ${role.id}`)
        assert.ok(Object.values(text).every((value) => value.trim() && value.length <= max), `${name} ${role.id}`)
      }
      if (role.choices) assert.ok(role.choices.includes(role.default), `${name} ${role.id}`)
    }
  })
}

test('harness exposes zero-permission crypto and encoding primitives', async () => {
  const plugin = loadPlugin('ntfy')
  const sha = await plugin.call('crypto.sha256', { data: 'hello' })
  assert.equal(sha.hex, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824')
  assert.equal(sha.base64, 'LPJNul+wow4m6DsqxbninhsWHlwfp0JecwQzYpOLmCQ=')

  const hmac = await plugin.call('crypto.hmacSha256', {
    key: '736563726574',
    keyEncoding: 'hex',
    data: 'aGVsbG8=',
    dataEncoding: 'base64',
  })
  assert.equal(hmac.hex, '88aab3ede8d3adf94d26ab90d3bafd4a2083070c3bcce9c014ee04a443847c0b')

  const encoded = await plugin.call('encoding.base64Encode', { data: '你好 Kettu', urlSafe: true })
  assert.equal(encoded.byteLength, 12)
  const decoded = await plugin.call('encoding.base64Decode', { data: encoded.base64 })
  assert.deepEqual(decoded, { text: '你好 Kettu', byteLength: 12 })

  const encodedBytes = await plugin.call('encoding.base64Encode', { bytes: [0xff, 0x00, 0xfe] })
  const decodedBytes = await plugin.call('encoding.base64Decode', { data: encodedBytes.base64, output: 'bytes' })
  assert.deepEqual(decodedBytes, { bytes: [0xff, 0x00, 0xfe], byteLength: 3 })
  await assert.rejects(() => plugin.call('encoding.base64Decode', { data: encodedBytes.base64 }), /not valid UTF-8/)
})

// The pack gives a plugin with no LICENSE the one in plugins/, which names upstream.
test('a plugin we wrote carries our own license', () => {
  const ours = [...NAMES, ...DECLARATIVE].filter((name) => read(name).author.name === 'yuyu-works')
  assert.deepEqual(ours.sort(), ['delivery-team', 'image-studio', 'pelican-test', 'session-board'])
  for (const name of ours) {
    assert.match(readFileSync(path.join(ROOT, name, 'LICENSE'), 'utf8'), /^MIT License\n\nCopyright \(c\) \d{4} yuyu-works\n/)
  }
})

for (const name of DECLARATIVE) {
  test(`${name}: adds text for agents and nothing that runs`, () => {
    const manifest = read(name)
    const entry = manifest.extensions['sh.kettu']
    assert.equal(manifest.name, name)
    assert.ok(manifest.license === 'MIT' && manifest.keywords.length > 0)
    assert.ok(ALLOWED_CATEGORIES.has(entry.category))
    assert.match(entry.kettu, /^>=\d+\.\d+\.\d+\s*\|\|\s*0\.0\.0$/)
    for (const key of ['script', 'permissions', 'tools', 'views', 'native']) assert.ok(!(key in entry), key)
    for (const text of [entry.title, entry.description]) assert.deepEqual(Object.keys(text).sort(), ['en', 'zh-CN'])
    const files = readdirSync(path.join(ROOT, name), { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    assert.ok(files.every((f) => f.name === 'LICENSE' || /\.(?:md|json|png)$/.test(f.name)), 'only text and the icon')
    for (const kind of ['roles', 'commands']) {
      for (const file of readdirSync(path.join(ROOT, name, 'sh.kettu', kind))) {
        const text = readFileSync(path.join(ROOT, name, 'sh.kettu', kind, file), 'utf8')
        assert.match(text, /^---\n(?:.*\n)*?description: .+\n(?:.*\n)*?---\n\S/, `${kind}/${file}`)
      }
    }
    const readme = readFileSync(path.join(ROOT, name, 'README.md'), 'utf8')
    assert.ok(readme.length > 200 && readme.length <= 4000 && !/^#{1,6} /m.test(readme))
  })
}

test('dependency check describes the lookup and its destinations in one line', () => {
  const text = entryOf('dependency-check').description
  assert.equal(text['zh-CN'], '查出有漏洞的依赖，核对智能体新加的包。包名会发给 OSV 和 deps.dev。')
  assert.match(text.en, /^Check .*names to OSV .*deps\.dev/)
  assert.ok(text.en.length <= 50)
  // The catalog uses the first sentence of the full English description.
  assert.equal(read('dependency-check').description.split('. ')[0] + '.', text.en)
})
