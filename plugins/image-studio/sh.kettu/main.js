// @ts-check
// Image Studio (Step 1): left-sidebar full page, host-managed image service profiles,
// and local keychain credential states. Uses Platform 2 public host APIs only and makes
// zero network requests.

const TEMPLATE_ID = 'images'
const REQUIRED_CAPABILITIES = ['yuyu.pages@1', 'yuyu.profiles@1']
const MAX_INSTANCES = 32
const PROMPT_MAX_LENGTH = 8000

/**
 * @typedef {'en' | 'zh'} Lang
 * @typedef {'studio' | 'services'} StudioTab
 * @typedef {'missing' | 'set' | 'reenter' | 'locked'} SecretState
 * @typedef {'add' | 'edit' | 'copy' | 'disable' | 'delete' | 'setDefault'} ManageAction
 * @typedef {{
 *   id: string
 *   label: string
 *   kind: 'endpoint'
 *   model: string
 *   enabled: boolean
 *   isDefault: boolean
 *   revision: number
 *   secretState: SecretState
 * }} StudioProfile
 * @typedef {{ tab: StudioTab, selectedProfileId: string | null }} InstanceState
 */

/** @type {Map<string, InstanceState>} */
const instanceStates = new Map()

/** @type {Record<string, ManageAction>} */
const PROFILE_ACTIONS = {
  'edit-profile': 'edit',
  'copy-profile': 'copy',
  'default-profile': 'setDefault',
  'disable-profile': 'disable',
  'delete-profile': 'delete',
}

const TEXT = {
  en: {
    tabStudio: 'Studio',
    tabServices: 'Services',
    addService: 'Add image service',
    retry: 'Retry',
    generate: 'Generate',
    promptPlaceholder: 'Describe the image you want to create',
    upgradeTitle: 'Update required',
    upgradeLegacy: 'Update Yuyu Code to open Image Studio and manage image services.',
    upgradeMissing:
      'This version of Yuyu Code is missing features Image Studio needs. Update to continue.',
    upgradeNotice: 'Update Yuyu Code to manage image services.',
    unavailableTitle: 'Image services unavailable',
    unavailableDesc:
      'Image services cannot be read on this computer right now. Make sure the desktop app is unlocked and this plugin is enabled.',
    lockedTitle: 'Keychain locked',
    lockedDesc:
      'Unlock this computer keychain to use or update image service API keys. Saved keys stay untouched while locked.',
    noServiceTitle: 'No image services yet',
    noServiceDesc:
      'Add an OpenAI-compatible image service on this computer. API keys stay in your local keychain, and saving checks the address format offline without sending any request.',
    noReadyTitle: 'No ready image service',
    noReadyDesc:
      'Every saved image service is disabled, missing an API key, waiting for its key after an address change, or locked. Select one below to fix it.',
    readyTitle: 'Image service ready',
    readyDesc: /** @param {string} label @param {string} model */ (label, model) =>
      `Ready with ${label} (${model}). This version of Yuyu Code cannot generate images yet; update when image generation arrives.`,
    addFirstHint: 'Add an image service first',
    fixServiceHint: 'Fix an image service first',
    generateSoonHint: 'This version of Yuyu Code cannot generate images yet. Update when available.',
    generateSoonNotice: 'This version of Yuyu Code cannot generate images yet. Update when available.',
    servicesIntro:
      'Each image service keeps its own address and local keychain API key on this computer. Changing one address only asks for that service key again, removing a service keeps saved images, and saving makes no network requests.',
    servicesSection: 'Configured image services',
    servicesEmptyTitle: 'No image services configured',
    servicesEmptyDesc:
      'Add one or more OpenAI-compatible image services. Addresses and API keys stay on this computer.',
    profileDetailTitle: 'Service profile',
    actionsSection: 'Service actions',
    fieldName: 'Name',
    fieldModel: 'Model',
    fieldStatus: 'Status',
    fieldCredential: 'API key',
    fieldRevision: 'Revision',
    statusEnabledDefault: 'Enabled · Default',
    statusEnabled: 'Enabled',
    statusDisabled: 'Disabled',
    badgeDefault: 'Default',
    badgeReady: 'Ready',
    badgeDisabled: 'Disabled',
    badgeMissing: 'Key missing',
    badgeReenter: 'Re-enter key',
    badgeLocked: 'Keychain locked',
    reasonDisabled: 'Disabled',
    reasonMissing: 'API key not set',
    reasonReenter: 'Address changed; re-enter API key',
    reasonLocked: 'Keychain locked',
    secretSet: 'Saved in local keychain (hidden)',
    secretMissing: 'Not set',
    secretReenter: 'Address changed — enter the API key again',
    secretLocked: 'System keychain is locked',
    edit: 'Edit',
    duplicate: 'Duplicate',
    setDefault: 'Set as default',
    disable: 'Disable',
    remove: 'Remove',
    sizeLabel: 'Aspect ratio',
    sizeSquare: '1:1 Square',
    sizeLandscape: '3:2 Landscape',
    sizePortrait: '2:3 Portrait',
    countLabel: 'Images',
    qualityLabel: 'Quality',
    qualityLow: 'Low',
    qualityMedium: 'Medium',
    qualityHigh: 'High',
    optionsNote:
      'You will confirm possible charges on a separate confirmation card before any request is sent.',
    ideasTitle: 'Try a sample prompt',
    ideas: [
      {
        id: 'idea-studio',
        label: 'Ceramic still life',
        prompt: 'A handmade stoneware teapot and two cups on warm limestone in soft morning sunlight',
      },
      {
        id: 'idea-arch',
        label: 'Courtyard reading room',
        prompt: 'A quiet timber reading room looking onto a rain-washed courtyard garden at dusk',
      },
      {
        id: 'idea-poster',
        label: 'Botanical print',
        prompt: 'A minimalist botanical block print of eucalyptus leaves in muted sage and terracotta on cream paper',
      },
    ],
    noticeOpened: 'Opened the image service editor.',
    noticeBusy: 'The image service editor is already open.',
    noticeUnavailable: 'Cannot open the image service editor on this computer right now.',
    noticeMissingProfile: 'Select a saved image service first.',
    noticeUnknownAction: 'This action is not available.',
  },
  zh: {
    tabStudio: '创作',
    tabServices: '图片服务',
    addService: '添加图片服务',
    retry: '重试',
    generate: '生成',
    promptPlaceholder: '描述你想生成的画面',
    upgradeTitle: '需要更新',
    upgradeLegacy: '请更新鱼鱼 Code，才能打开生图页面并管理图片服务。',
    upgradeMissing: '当前版本的鱼鱼 Code 还不支持生图页面或图片服务配置，请更新后再试。',
    upgradeNotice: '请先更新鱼鱼 Code，再管理图片服务。',
    unavailableTitle: '图片服务暂不可用',
    unavailableDesc: '暂时无法读取本机的图片服务，请确认桌面端已解锁且插件处于启用状态。',
    lockedTitle: '钥匙串已锁定',
    lockedDesc: '请先解锁这台电脑的钥匙串，再使用或修改图片服务的 API 密钥。锁定期间不会改动已有密钥。',
    noServiceTitle: '还没有图片服务',
    noServiceDesc:
      '在这台电脑上添加 OpenAI 兼容图片服务。API 密钥只保存在本机钥匙串，保存时只在本地检查地址格式，不发网络请求。',
    noReadyTitle: '暂无可用的图片服务',
    noReadyDesc:
      '已保存的图片服务目前都已停用、未填 API 密钥、改地址后待重填，或钥匙串已锁定。点下面任意一项即可处理。',
    readyTitle: '图片服务已就绪',
    readyDesc: /** @param {string} label @param {string} model */ (label, model) =>
      `已选好 ${label}（${model}）。这一版鱼鱼 Code 还不能生图，更新后即可直接生成图片和查看图库。`,
    addFirstHint: '请先添加图片服务',
    fixServiceHint: '请先选好可用的图片服务',
    generateSoonHint: '这一版鱼鱼 Code 还不能生图，更新后可用',
    generateSoonNotice: '这一版鱼鱼 Code 还不能生图，更新后可用。',
    servicesIntro:
      '每项图片服务都在这台电脑上单独保存地址和本机钥匙串密钥。改一项地址只会要求重填该项密钥，删除服务保留已存作品，离线保存不发网络请求。',
    servicesSection: '已配置的图片服务',
    servicesEmptyTitle: '暂无图片服务',
    servicesEmptyDesc: '添加一项或多项 OpenAI 兼容图片服务，地址和 API 密钥只保存在这台电脑上。',
    profileDetailTitle: '服务配置',
    actionsSection: '服务操作',
    fieldName: '名称',
    fieldModel: '模型',
    fieldStatus: '状态',
    fieldCredential: '密钥状态',
    fieldRevision: '版本',
    statusEnabledDefault: '已启用 · 默认',
    statusEnabled: '已启用',
    statusDisabled: '已停用',
    badgeDefault: '默认',
    badgeReady: '可用',
    badgeDisabled: '已停用',
    badgeMissing: '未填密钥',
    badgeReenter: '需重填密钥',
    badgeLocked: '钥匙串锁定',
    reasonDisabled: '已停用',
    reasonMissing: '未填 API 密钥',
    reasonReenter: '地址已改，请重填 API 密钥',
    reasonLocked: '钥匙串已锁定',
    secretSet: '已保存在本机钥匙串（不显示）',
    secretMissing: '未填写',
    secretReenter: '地址已改，请重新填写 API 密钥',
    secretLocked: '系统钥匙串已锁定',
    edit: '编辑',
    duplicate: '复制',
    setDefault: '设为默认',
    disable: '停用',
    remove: '删除',
    sizeLabel: '画幅',
    sizeSquare: '1:1 方形',
    sizeLandscape: '3:2 横版',
    sizePortrait: '2:3 竖版',
    countLabel: '张数',
    qualityLabel: '清晰度',
    qualityLow: '标准',
    qualityMedium: '高清',
    qualityHigh: '超清',
    optionsNote: '发出请求前，会先在单独的费用确认卡上由你确认。',
    ideasTitle: '试试示例提示词',
    ideas: [
      {
        id: 'idea-studio',
        label: '晨光陶壶',
        prompt: '晨光柔和的暖色石台，一只手工粗陶茶壶和两只小茶杯，极简静物摄影',
      },
      {
        id: 'idea-arch',
        label: '雨后庭院书房',
        prompt: '傍晚微雨后的安静木质书房，推窗可见青苔庭院与温暖室内灯光',
      },
      {
        id: 'idea-poster',
        label: '植物版画',
        prompt: '米白棉纸上的极简植物木刻版画，鼠尾草绿桉树叶与陶土橙点缀',
      },
    ],
    noticeOpened: '已打开图片服务窗口。',
    noticeBusy: '图片服务窗口已经打开。',
    noticeUnavailable: '这台电脑暂时无法打开图片服务窗口。',
    noticeMissingProfile: '请先选择一项已保存的图片服务。',
    noticeUnknownAction: '当前不支持该操作。',
  },
}

/** @param {string} locale @returns {Lang} */
function langOf(locale) {
  return typeof locale === 'string' && locale.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

/** @param {string} instance @returns {InstanceState} */
function stateOf(instance) {
  let state = instanceStates.get(instance)
  if (!state) {
    if (instanceStates.size >= MAX_INSTANCES) {
      const oldest = instanceStates.keys().next().value
      if (oldest !== undefined) instanceStates.delete(oldest)
    }
    state = { tab: 'studio', selectedProfileId: null }
    instanceStates.set(instance, state)
  }
  return state
}

/** @param {unknown} error @returns {string} */
function errorCodeOf(error) {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code
  }
  return 'failed'
}

/**
 * Checks whether the current host supports Platform 2 and all Step 1 capabilities.
 * @returns {Promise<{ ok: true } | { ok: false, legacy: boolean, missing: string[] }>}
 */
async function probeHost() {
  const info = await kettu.call('yuyu.api.info').catch(() => null)
  if (!info || !Array.isArray(info.platforms) || !info.platforms.includes(2)) {
    return { ok: false, legacy: true, missing: [...REQUIRED_CAPABILITIES] }
  }
  const caps = Array.isArray(info.capabilities) ? info.capabilities : []
  const missing = REQUIRED_CAPABILITIES.filter((cap) => !caps.includes(cap))
  if (missing.length > 0) return { ok: false, legacy: false, missing }
  return { ok: true }
}

/** @param {StudioProfile} row */
function isUsable(row) {
  return row.enabled && row.secretState === 'set'
}

/** @param {StudioProfile} row @param {Lang} lang */
function unusableReason(row, lang) {
  const t = TEXT[lang]
  if (!row.enabled) return t.reasonDisabled
  if (row.secretState === 'locked') return t.reasonLocked
  if (row.secretState === 'reenter') return t.reasonReenter
  return t.reasonMissing
}

/**
 * @param {StudioProfile} row
 * @param {Lang} lang
 * @returns {{ text: string, tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }}
 */
function profileBadge(row, lang) {
  const t = TEXT[lang]
  if (!row.enabled) return { text: t.badgeDisabled, tone: 'neutral' }
  if (row.secretState === 'locked') return { text: t.badgeLocked, tone: 'danger' }
  if (row.secretState === 'reenter') return { text: t.badgeReenter, tone: 'warning' }
  if (row.secretState === 'missing') return { text: t.badgeMissing, tone: 'warning' }
  return { text: row.isDefault ? t.badgeDefault : t.badgeReady, tone: 'success' }
}

/** @param {SecretState} state @param {Lang} lang */
function secretDetailText(state, lang) {
  const t = TEXT[lang]
  if (state === 'set') return t.secretSet
  if (state === 'reenter') return t.secretReenter
  if (state === 'locked') return t.secretLocked
  return t.secretMissing
}

/** @param {StudioProfile[]} rows @param {string | null} selectedId */
function resolveUsableProfile(rows, selectedId) {
  if (selectedId) {
    const selected = rows.find((row) => row.id === selectedId && isUsable(row))
    if (selected) return selected
  }
  return rows.find((row) => row.isDefault && isUsable(row)) ?? rows.find(isUsable) ?? null
}

/** @param {StudioProfile[]} rows @param {string | null} selectedId */
function resolveSelectedProfile(rows, selectedId) {
  if (selectedId) {
    const selected = rows.find((row) => row.id === selectedId)
    if (selected) return selected
  }
  return rows.find((row) => row.isDefault) ?? rows[0] ?? null
}

/** @param {Lang} lang */
function composerOptions(lang) {
  const t = TEXT[lang]
  return {
    groups: [
      {
        id: 'size',
        label: t.sizeLabel,
        kind: /** @type {const} */ ('shape'),
        value: '1024x1024',
        options: [
          { value: '1024x1024', label: t.sizeSquare, ratio: /** @type {[number, number]} */ ([1, 1]) },
          { value: '1536x1024', label: t.sizeLandscape, ratio: /** @type {[number, number]} */ ([3, 2]) },
          { value: '1024x1536', label: t.sizePortrait, ratio: /** @type {[number, number]} */ ([2, 3]) },
        ],
      },
      {
        id: 'count',
        label: t.countLabel,
        kind: /** @type {const} */ ('segmented'),
        value: '1',
        options: [
          { value: '1', label: '1' },
          { value: '2', label: '2' },
          { value: '4', label: '4' },
        ],
      },
      {
        id: 'quality',
        label: t.qualityLabel,
        kind: /** @type {const} */ ('segmented'),
        value: 'medium',
        options: [
          { value: 'low', label: t.qualityLow },
          { value: 'medium', label: t.qualityMedium },
          { value: 'high', label: t.qualityHigh },
        ],
      },
    ],
    note: t.optionsNote,
  }
}

/** @param {StudioProfile[]} rows @param {Lang} lang */
function pageProfiles(rows, lang) {
  return rows.map((row) => {
    const available = isUsable(row)
    return {
      id: row.id,
      label: row.label,
      model: row.model,
      available,
      ...(available ? {} : { reason: unusableReason(row, lang) }),
      ...(row.isDefault ? { isDefault: true } : {}),
    }
  })
}

/** @param {StudioProfile[]} rows @param {Lang} lang */
function profileListNode(rows, lang) {
  const t = TEXT[lang]
  return {
    type: /** @type {const} */ ('list'),
    items: rows.map((row) => ({
      id: row.id,
      title: row.label,
      subtitle: secretDetailText(row.secretState, lang),
      icon: /** @type {const} */ ('image'),
      badge: profileBadge(row, lang),
      end: row.model,
      action: 'select-profile',
    })),
    empty: {
      icon: /** @type {const} */ ('images'),
      title: t.servicesEmptyTitle,
      description: t.servicesEmptyDesc,
      action: {
        type: /** @type {const} */ ('button'),
        action: 'add-profile',
        label: t.addService,
        icon: /** @type {const} */ ('plus'),
        variant: /** @type {const} */ ('primary'),
      },
    },
  }
}

/** @param {StudioTab} active @param {Lang} lang */
function tabsNode(active, lang) {
  const t = TEXT[lang]
  return {
    type: /** @type {const} */ ('tabs'),
    id: 'tab',
    value: active,
    action: 'switch-tab',
    items: [
      { value: 'studio', label: t.tabStudio },
      { value: 'services', label: t.tabServices },
    ],
  }
}

/**
 * Builds the D-59 flow layout Studio tab.
 * @param {StudioProfile[]} rows
 * @param {InstanceState} state
 * @param {Lang} lang
 */
function buildStudioTab(rows, state, lang) {
  const t = TEXT[lang]
  const usable = resolveUsableProfile(rows, state.selectedProfileId)
  const locked = rows.some((row) => row.secretState === 'locked')
  const items = pageProfiles(rows, lang)
  const body = []

  body.push(tabsNode('studio', lang))

  if (rows.length === 0) {
    body.push({
      type: /** @type {const} */ ('empty'),
      icon: /** @type {const} */ ('image'),
      title: t.noServiceTitle,
      description: t.noServiceDesc,
      action: {
        type: /** @type {const} */ ('button'),
        action: 'add-profile',
        label: t.addService,
        icon: /** @type {const} */ ('plus'),
        variant: /** @type {const} */ ('primary'),
      },
    })
  } else if (!usable) {
    if (locked) {
      body.push({
        type: /** @type {const} */ ('error'),
        title: t.lockedTitle,
        description: t.lockedDesc,
        action: {
          type: /** @type {const} */ ('button'),
          action: 'retry',
          label: t.retry,
          icon: /** @type {const} */ ('reload'),
          variant: /** @type {const} */ ('secondary'),
        },
      })
    } else {
      body.push({
        type: /** @type {const} */ ('empty'),
        icon: /** @type {const} */ ('image'),
        title: t.noReadyTitle,
        description: t.noReadyDesc,
        action: {
          type: /** @type {const} */ ('button'),
          action: 'add-profile',
          label: t.addService,
          icon: /** @type {const} */ ('plus'),
          variant: /** @type {const} */ ('secondary'),
        },
      })
    }
    body.push({
      type: /** @type {const} */ ('section'),
      title: t.servicesSection,
      children: [profileListNode(rows, lang)],
    })
  } else {
    body.push({
      type: /** @type {const} */ ('empty'),
      icon: /** @type {const} */ ('image'),
      title: t.readyTitle,
      description: t.readyDesc(usable.label, usable.model),
    })
    body.push({
      type: /** @type {const} */ ('ideaCards'),
      target: 'prompt',
      title: t.ideasTitle,
      items: t.ideas.map((idea) => ({
        id: idea.id,
        label: idea.label,
        prompt: idea.prompt,
      })),
    })
  }

  body.push({
    type: /** @type {const} */ ('imageComposer'),
    id: 'prompt',
    placeholder: t.promptPlaceholder,
    maxLength: PROMPT_MAX_LENGTH,
    options: composerOptions(lang),
    profile: {
      id: 'profile',
      ...(usable ? { value: usable.id } : {}),
      items,
      manage: true,
    },
    submit: {
      action: 'generate',
      label: t.generate,
      icon: /** @type {const} */ ('sparkles'),
      variant: /** @type {const} */ ('primary'),
      disabled: true,
      hint: rows.length === 0 ? t.addFirstHint : !usable ? t.fixServiceHint : t.generateSoonHint,
      ...(usable ? { cost: /** @type {const} */ ('maybe') } : {}),
    },
  })

  return body
}

/**
 * Builds the Services tab with the profile list, credential states, and host-managed actions.
 * @param {StudioProfile[]} rows
 * @param {InstanceState} state
 * @param {Lang} lang
 */
function buildServicesTab(rows, state, lang) {
  const t = TEXT[lang]
  const locked = rows.some((row) => row.secretState === 'locked')
  const selected = resolveSelectedProfile(rows, state.selectedProfileId)
  const body = []

  body.push(tabsNode('services', lang))
  body.push({
    type: /** @type {const} */ ('text'),
    text: t.servicesIntro,
    tone: /** @type {const} */ ('muted'),
    size: /** @type {const} */ ('small'),
  })

  if (locked) {
    body.push({
      type: /** @type {const} */ ('error'),
      title: t.lockedTitle,
      description: t.lockedDesc,
      action: {
        type: /** @type {const} */ ('button'),
        action: 'retry',
        label: t.retry,
        icon: /** @type {const} */ ('reload'),
        variant: /** @type {const} */ ('secondary'),
      },
    })
  }

  body.push({
    type: /** @type {const} */ ('section'),
    title: t.servicesSection,
    children: [profileListNode(rows, lang)],
  })

  if (selected) {
    const isLocked = selected.secretState === 'locked'
    const statusText = !selected.enabled
      ? t.statusDisabled
      : selected.isDefault
        ? t.statusEnabledDefault
        : t.statusEnabled
    body.push({
      type: /** @type {const} */ ('detail'),
      title: t.profileDetailTitle,
      subtitle: selected.label,
      icon: /** @type {const} */ ('image'),
      badges: [profileBadge(selected, lang)],
      fields: [
        { label: t.fieldName, value: selected.label },
        { label: t.fieldModel, value: selected.model, mono: true },
        { label: t.fieldStatus, value: statusText },
        { label: t.fieldCredential, value: secretDetailText(selected.secretState, lang) },
        { label: t.fieldRevision, value: String(selected.revision), mono: true },
      ],
    })
    body.push({
      type: /** @type {const} */ ('section'),
      title: t.actionsSection,
      children: [
        {
          type: /** @type {const} */ ('stack'),
          direction: /** @type {const} */ ('row'),
          gap: /** @type {const} */ ('sm'),
          wrap: true,
          children: [
            {
              type: /** @type {const} */ ('button'),
              action: 'edit-profile',
              label: t.edit,
              variant: /** @type {'primary' | 'secondary'} */ (
                selected.secretState === 'reenter' || selected.secretState === 'missing'
                  ? 'primary'
                  : 'secondary'
              ),
              disabled: isLocked,
            },
            {
              type: /** @type {const} */ ('button'),
              action: 'copy-profile',
              label: t.duplicate,
              variant: /** @type {const} */ ('secondary'),
              disabled: isLocked,
            },
            {
              type: /** @type {const} */ ('button'),
              action: 'default-profile',
              label: t.setDefault,
              variant: /** @type {const} */ ('secondary'),
              disabled: isLocked || !selected.enabled || selected.isDefault,
            },
            {
              type: /** @type {const} */ ('button'),
              action: 'disable-profile',
              label: t.disable,
              variant: /** @type {const} */ ('secondary'),
              disabled: isLocked || !selected.enabled,
            },
            {
              type: /** @type {const} */ ('button'),
              action: 'delete-profile',
              label: t.remove,
              icon: /** @type {const} */ ('trash'),
              variant: /** @type {const} */ ('danger'),
              disabled: isLocked,
            },
          ],
        },
      ],
    })
  }

  return body
}

kettu.on('yuyu.page.data', async (req) => {
  const lang = langOf(req.locale)
  const t = TEXT[lang]
  const host = await probeHost()
  if (!host.ok) {
    return {
      body: [
        {
          type: 'error',
          title: t.upgradeTitle,
          description: host.legacy ? t.upgradeLegacy : t.upgradeMissing,
        },
      ],
    }
  }

  /** @type {StudioProfile[]} */
  let rows
  try {
    rows = await kettu.call('yuyu.profiles.list', { template: TEMPLATE_ID })
  } catch {
    return {
      body: [
        {
          type: 'error',
          title: t.unavailableTitle,
          description: t.unavailableDesc,
          action: {
            type: 'button',
            action: 'retry',
            label: t.retry,
            icon: 'reload',
            variant: 'secondary',
          },
        },
      ],
    }
  }

  const state = stateOf(req.instance)
  if (state.selectedProfileId && !rows.some((row) => row.id === state.selectedProfileId)) {
    state.selectedProfileId = null
  }

  return {
    body:
      state.tab === 'services'
        ? buildServicesTab(rows, state, lang)
        : buildStudioTab(rows, state, lang),
    actions: [
      {
        type: 'button',
        action: 'add-profile',
        label: t.addService,
        icon: 'plus',
        variant: 'secondary',
      },
    ],
  }
})

kettu.on('yuyu.page.action', async (req) => {
  const lang = langOf(req.locale)
  const t = TEXT[lang]
  const host = await probeHost()
  if (!host.ok) {
    return { refresh: false, notice: t.upgradeNotice }
  }

  const state = stateOf(req.instance)

  if (req.action === 'retry') {
    return { refresh: true }
  }

  if (req.action === 'switch-tab') {
    const next = req.values?.tab
    if (next === 'studio' || next === 'services') state.tab = next
    return { refresh: true }
  }

  if (req.action === 'select-profile') {
    if (typeof req.item === 'string' && req.item) {
      state.selectedProfileId = req.item
    }
    state.tab = 'services'
    return { refresh: true }
  }

  if (req.action === 'generate') {
    if (typeof req.values?.profile === 'string' && req.values.profile) {
      state.selectedProfileId = req.values.profile
    }
    return { refresh: false, notice: t.generateSoonNotice }
  }

  if (req.action === 'add-profile') {
    try {
      await kettu.call('yuyu.profiles.manage', { template: TEMPLATE_ID, action: 'add' })
      return { refresh: true, notice: t.noticeOpened }
    } catch (error) {
      const code = errorCodeOf(error)
      if (code === 'busy') return { refresh: false, notice: t.noticeBusy }
      return { refresh: true, notice: t.noticeUnavailable }
    }
  }

  const manageAction = PROFILE_ACTIONS[req.action]
  if (manageAction && manageAction !== 'add') {
    /** @type {StudioProfile[]} */
    let rows = []
    try {
      rows = await kettu.call('yuyu.profiles.list', { template: TEMPLATE_ID })
    } catch {
      return { refresh: true, notice: t.noticeUnavailable }
    }
    const targetId =
      typeof req.item === 'string' && rows.some((row) => row.id === req.item)
        ? req.item
        : resolveSelectedProfile(rows, state.selectedProfileId)?.id
    if (!targetId) {
      return { refresh: true, notice: t.noticeMissingProfile }
    }
    try {
      await kettu.call('yuyu.profiles.manage', {
        template: TEMPLATE_ID,
        action: manageAction,
        id: targetId,
      })
      return { refresh: true, notice: t.noticeOpened }
    } catch (error) {
      const code = errorCodeOf(error)
      if (code === 'busy') return { refresh: false, notice: t.noticeBusy }
      return { refresh: true, notice: t.noticeUnavailable }
    }
  }

  return { refresh: false, notice: t.noticeUnknownAction }
})

kettu.on('yuyu.page.closed', ({ instance }) => {
  if (typeof instance === 'string') instanceStates.delete(instance)
})
