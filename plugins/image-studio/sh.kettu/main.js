// @ts-check
// Image Studio: pictures from the user's own image services, a batch to a row with the newest last,
// right above the composer. The app keeps the addresses and the keys to itself, asks the user before
// every paid request, sends it and holds the results. This script draws the page and remembers what
// each batch asked for, which the app's own record of a job does not say.

const TEMPLATE_ID = 'images'
const PAGE_ID = 'studio'
const REQUIRED_CAPABILITIES = ['yuyu.pages@1', 'yuyu.profiles@1', 'yuyu.jobs@1']
const MAX_INSTANCES = 32
const PROMPT_MAX_LENGTH = 8000
const PROMPT_SHOWN_LENGTH = 160
/** Batches of up to four pictures on one page, where the app draws at most fifty. */
const BATCHES = 12
/** The batches the app lets wait at once. */
const QUEUE_LIMIT = 8
/** Leaves the app time to take an action's answer before its page is read again. */
const SETTLE_MS = 300

/**
 * @typedef {import('../../types/v2').PageNode} PageNode
 * @typedef {import('../../types/v2').PageButton} PageButton
 * @typedef {import('../../types/v2').PageCellState} CellState
 * @typedef {import('../../types/v2').PageTone} Tone
 * @typedef {import('../../types/v2').PageValues} Values
 * @typedef {import('../../types/v2').PluginJobSnapshot} Job
 * @typedef {import('../../types/v2').PluginPageActionRequest} ActionRequest
 * @typedef {import('../../types/v2').PluginPageActionResult} ActionResult
 * @typedef {import('../../types/yuyu').ProfileRow} Service
 * @typedef {'en' | 'zh'} Lang
 * @typedef {'studio' | 'services'} Tab
 * @typedef {keyof typeof TEXT.en.problems} Problem
 * @typedef {{ size: string, count: string, quality: string }} Choices
 * @typedef {Choices & { job: string, prompt: string, profile: string, service: string, time: number }} Batch
 */

/**
 * One open page. `choices` stands over the last ones used after something was put back into the
 * composer, and `round` counts how often: it is part of the composer's field ids, because the app
 * keeps what the user typed under an id over whatever the page gives for it. `asked` is the batch
 * whose prompt returns to the composer if the user turns its confirmation down.
 * @typedef {{
 *   tab: Tab
 *   service: string | null
 *   prompt: string
 *   choices: Choices | null
 *   round: number
 *   asked: string | null
 *   problem: Problem | null
 * }} PageState
 */

/** @type {Map<string, PageState>} */
const pages = new Map()

/** @type {Record<string, 'edit' | 'copy' | 'setDefault' | 'disable' | 'delete'>} */
const SERVICE_ACTIONS = {
  'edit-profile': 'edit',
  'copy-profile': 'copy',
  'default-profile': 'setDefault',
  'disable-profile': 'disable',
  'delete-profile': 'delete',
}

/** @type {Record<string, { ratio: [number, number], en: string, zh: string }>} */
const SIZES = {
  '1024x1024': { ratio: [1, 1], en: 'Square', zh: '方形' },
  '1536x1024': { ratio: [3, 2], en: 'Landscape', zh: '横版' },
  '1024x1536': { ratio: [2, 3], en: 'Portrait', zh: '竖版' },
}
/** @type {Record<string, { en: string, zh: string }>} */
const COUNTS = {
  1: { en: '1 image', zh: '1 张' },
  2: { en: '2 images', zh: '2 张' },
  4: { en: '4 images', zh: '4 张' },
}
/** @type {Record<string, { en: string, zh: string }>} */
const QUALITIES = {
  low: { en: 'Low', zh: '标准' },
  medium: { en: 'Medium', zh: '高清' },
  high: { en: 'High', zh: '超清' },
}
/** @type {Choices} */
const FIRST_CHOICES = { size: '1024x1024', count: '1', quality: 'medium' }

/** What a batch's missing pictures say while it is in a state. @type {Partial<Record<Job['state'], CellState>>} */
const BLANK_CELLS = {
  awaitingConsent: 'waiting',
  queued: 'queued',
  submitting: 'running',
  running: 'running',
  downloading: 'running',
  cancelled: 'stopped',
}
/** @type {ReadonlySet<Job['state']>} */
const UNDERWAY = new Set(['awaitingConsent', 'queued', 'submitting', 'running', 'downloading'])

const TEXT = {
  en: {
    tabStudio: 'Studio',
    tabServices: 'Services',
    addService: 'Add image service',
    openService: 'Open service',
    retry: 'Retry',
    dismiss: 'Dismiss',
    updateTitle: 'Update required',
    updateBody: 'Update Yuyu Code to make images here. This version cannot run the paid tasks they need.',
    updateNotice: 'Update Yuyu Code first.',

    heading: 'What do you want to draw?',
    headingNote:
      'Pictures come from your own image service. You confirm every request before it is sent. Finished pictures stay here for 15 minutes, so save the ones you want to keep.',
    placeholder: 'Describe a picture, such as: a street after rain, neon reflections, cinematic',
    placeholderNext: 'Describe the next batch, or press Reuse on one above to change it',
    generate: 'Generate',
    sizeLabel: 'Aspect ratio',
    countLabel: 'Images',
    qualityLabel: 'Quality',
    optionsNote: 'Before anything is sent, a confirmation shows the service, the model and every setting.',
    addFirstHint: 'Add an image service first',
    fixFirstHint: 'No image service is ready yet',

    reuse: 'Reuse',
    again: 'Another batch',
    promptLost: 'The prompt of this batch was not kept',
    waitingReason: 'Nothing is sent until you confirm.',
    queuedReason: /** @param {number} ahead */ (ahead) =>
      `${ahead === 0 ? 'Starting soon.' : ahead === 1 ? 'Waiting for 1 earlier batch.' : `Waiting for ${ahead} earlier batches.`} Nothing is sent yet, so cancelling is free.`,
    runningReason: 'The service has it. This often takes a minute or two, and goes on if you leave the page.',
    fewerReason: /** @param {number} asked @param {number} got */ (asked, got) =>
      `Asked for ${asked}, the service returned ${got}.`,

    problemTitle: 'This batch was not sent',
    windowTitle: 'The window did not open',
    problems: {
      blank: 'Describe a picture first.',
      service: 'The service you picked cannot be used any more. Pick another one, or look at it under Services.',
      asking: 'The confirmation of your last batch is still open. Confirm or decline it, then try again.',
      full: 'Eight batches are waiting already. Let some finish or cancel one, then try again.',
      often: 'There were too many confirmations in the last 10 minutes. Wait a few minutes, then try again.',
      restricted:
        "This service's address cannot be used. Only direct connections to public HTTPS addresses work, not a proxy or a local network. Change the address or pick another service.",
      unavailable: 'The service is not available right now; it may have just been changed. Look at it under Services, then try again.',
      too_large: 'The prompt is too long to send. Shorten it, then try again.',
      invalid_params: 'The prompt holds something that cannot be sent. Remove the special characters you pasted, then try again.',
      permission_denied:
        "Yuyu Code did not let this through. Press the button again. If that does not help, check this plugin's permissions in its settings.",
      failed: 'The confirmation could not be opened. Try again.',
      window: "Try again, or add and change image services on this plugin's own settings page.",
    },

    jobsTitle: 'Earlier batches could not be read',
    jobsBody: 'They are still there. Retry to show them.',
    servicesDownTitle: 'Image services could not be read',
    servicesDownBody: "Your services are still there. If this computer's keychain is locked, unlock it, then retry.",
    lockedTitle: 'Keychain locked',
    lockedBody: "Unlock this computer's keychain, then retry. Saved keys are left as they are.",
    noServiceTitle: 'Connect an image service to start',
    noServiceBody:
      'Any service with an OpenAI-compatible image API at a public HTTPS address works, if its model returns the image data itself, as the gpt-image models do. You enter the address and the key in a protected window of Yuyu Code. They stay on this computer, and this plugin cannot read them.',
    oneStepTitle: 'One step left',
    oneStepMissing: /** @param {string} label */ (label) => `Enter the API key of “${label}” in the protected window of Yuyu Code.`,
    oneStepReenter: /** @param {string} label */ (label) => `The address of “${label}” changed. Enter its API key again.`,
    oneStepDisabled: /** @param {string} label */ (label) => `“${label}” is turned off. Turn it on to use it.`,
    noReadyTitle: 'No image service is ready',
    noReadyBody: 'Each one below is turned off, has no API key, or needs its key again after a new address. Pick one to fix it.',

    servicesIntro:
      'Each service keeps its address and API key on this computer. Keys go to the system keychain and are never synced. A new address asks for that key again. Saving checks the format and sends nothing. The model has to return the image data itself, as the gpt-image models do; a service that answers with a download link does not work yet.',
    servicesSection: 'Your image services',
    servicesEmptyTitle: 'No image services yet',
    servicesEmptyBody: 'Add one or more services with an OpenAI-compatible image API.',
    detailTitle: 'Service',
    actionsSection: 'Change this service',
    fieldModel: 'Model',
    fieldStatus: 'Status',
    fieldKey: 'API key',
    statusEnabledDefault: 'On · Default',
    statusEnabled: 'On',
    statusDisabled: 'Off',
    badgeDefault: 'Default',
    badgeReady: 'Ready',
    badgeDisabled: 'Off',
    badgeMissing: 'Key missing',
    badgeReenter: 'Re-enter key',
    badgeLocked: 'Keychain locked',
    reasonDisabled: 'Turned off',
    reasonMissing: 'API key not set',
    reasonReenter: 'Address changed; enter the API key again',
    reasonLocked: 'Keychain locked',
    keySet: 'Saved in the system keychain (hidden)',
    keyMissing: 'Not set',
    keyReenter: 'Address changed; enter it again',
    keyLocked: 'The system keychain is locked',
    edit: 'Edit',
    duplicate: 'Duplicate',
    setDefault: 'Set as default',
    disable: 'Turn off',
    remove: 'Remove',
    noticeBusy: 'The window for image services is already open.',

    ideas: [
      {
        id: 'poster',
        label: 'Type poster',
        prompt:
          'A minimalist type poster with the words "Take it slow" in large letters, off-white paper, a single orange dot, Swiss graphic style',
      },
      {
        id: 'product',
        label: 'Product photo',
        prompt:
          'A frosted glass perfume bottle on a pale stone plinth, early side light, soft shadows, clean background, commercial product photography',
      },
      {
        id: 'watercolor',
        label: 'Watercolor',
        prompt: 'A cat with an umbrella in an alley after rain, light watercolor washes, white space, visible paper grain',
      },
      {
        id: 'film',
        label: 'Film portrait',
        prompt: 'A young person by a seaside railing, backlit, hair in the wind, film grain, warm tones, half-length portrait',
      },
      {
        id: 'landscape',
        label: 'Landscape',
        prompt: 'A mountain lake at dawn below snowy peaks, thin mist, wide landscape photography',
      },
      {
        id: 'food',
        label: 'Food',
        prompt: 'A steaming bowl of tomato beef noodles on a wooden table, window light, food photography from above',
      },
      {
        id: 'miniature',
        label: 'Miniature 3D',
        prompt: 'A corner café as a miniature model, rounded 3D shapes, soft light, shallow depth of field, isometric view',
      },
      {
        id: 'print',
        label: 'Botanical print',
        prompt: 'A minimalist block print of eucalyptus leaves on cream cotton paper, sage green with touches of terracotta',
      },
    ],
  },
  zh: {
    tabStudio: '创作',
    tabServices: '图片服务',
    addService: '添加图片服务',
    openService: '打开这项服务',
    retry: '重试',
    dismiss: '知道了',
    updateTitle: '需要更新',
    updateBody: '请更新鱼鱼 Code。当前版本还不支持生图要用的付费任务。',
    updateNotice: '请先更新鱼鱼 Code。',

    heading: '想画点什么？',
    headingNote: '用你自己的图片服务来画。每次发出请求前，都会先请你确认。画好的图在这里只留 15 分钟，想留的请另存。',
    placeholder: '描述你想要的画面，比如：雨后的街道，霓虹倒影，电影感',
    placeholderNext: '接着描述下一批，或者点上面的「复用」改一改',
    generate: '生成',
    sizeLabel: '画幅',
    countLabel: '张数',
    qualityLabel: '清晰度',
    optionsNote: '发出前会先请你确认，卡上列出服务、模型和每一项设置。',
    addFirstHint: '先添加图片服务',
    fixFirstHint: '还没有能用的图片服务',

    reuse: '复用',
    again: '再来一批',
    promptLost: '这批的提示词没有留下来',
    waitingReason: '你确认后才会发出。',
    queuedReason: /** @param {number} ahead */ (ahead) =>
      `${ahead === 0 ? '马上就轮到。' : `在等前面 ${ahead} 批。`}还没发出，现在取消不收费。`,
    runningReason: '已经发给服务，通常要一两分钟。离开这一页也会接着画。',
    fewerReason: /** @param {number} asked @param {number} got */ (asked, got) => `要了 ${asked} 张，服务只给了 ${got} 张。`,

    problemTitle: '这批没有发出',
    windowTitle: '没能打开窗口',
    problems: {
      blank: '先写下想画什么。',
      service: '你选的服务现在用不了。换一项，或者到「图片服务」里看看它的状态。',
      asking: '上一批还在等你确认。先确认或拒绝那一批，再来下一批。',
      full: '已经有 8 批在排队。等画完几批，或者取消一批再试。',
      often: '10 分钟里请求确认的次数太多了。过几分钟再试。',
      restricted: '这项服务的地址用不了。只支持直连公网 HTTPS 地址，不支持代理和局域网。改掉地址，或者换一项服务。',
      unavailable: '这项服务暂时用不了，可能刚刚改过。到「图片服务」里看看它的状态，再试一次。',
      too_large: '提示词太长，发不出去。删短一些再试。',
      invalid_params: '提示词里有发不出去的内容。删掉粘贴进来的特殊字符再试。',
      permission_denied: '鱼鱼 Code 没有放行。请再点一次；还是不行，就到插件设置里核对这个插件的权限。',
      failed: '没能打开确认卡。请再试一次。',
      window: '请再试一次，或者到这个插件自己的设置页里添加和修改图片服务。',
    },

    jobsTitle: '没能读出之前的图',
    jobsBody: '之前的记录还在。重试一次就能看到。',
    servicesDownTitle: '没能读出图片服务',
    servicesDownBody: '你配好的服务还在。如果这台电脑的钥匙串锁着，先解锁，再点重试。',
    lockedTitle: '钥匙串已锁定',
    lockedBody: '先解锁这台电脑的钥匙串，再点重试。已经存好的密钥不会动。',
    noServiceTitle: '先接一个图片服务，就能开始画',
    noServiceBody:
      '兼容 OpenAI 图片接口、地址是公网 HTTPS 的服务都可以，模型要能直接返回图片数据，比如 gpt-image 系列。地址和密钥在鱼鱼 Code 的受保护窗口里填，只存在这台电脑，插件读不到。',
    oneStepTitle: '差一步就能开始画',
    oneStepMissing: /** @param {string} label */ (label) => `「${label}」还没填 API 密钥。在鱼鱼 Code 的受保护窗口里填好就能用。`,
    oneStepReenter: /** @param {string} label */ (label) => `「${label}」的地址改过，请重新填一次 API 密钥。`,
    oneStepDisabled: /** @param {string} label */ (label) => `「${label}」已停用。重新启用就能用。`,
    noReadyTitle: '暂时没有能用的图片服务',
    noReadyBody: '下面每一项都停用了、没填 API 密钥，或者改了地址要重填密钥。点一项去处理。',

    servicesIntro:
      '每项服务的地址和 API 密钥都只存在这台电脑上，密钥进系统钥匙串，不同步。改了地址，要重填那一项的密钥。保存时只检查格式，不发请求。模型要能直接返回图片数据，比如 gpt-image 系列；只给下载链接的服务暂时用不了。',
    servicesSection: '已添加的图片服务',
    servicesEmptyTitle: '还没有图片服务',
    servicesEmptyBody: '添加一项或多项兼容 OpenAI 图片接口的服务。',
    detailTitle: '服务详情',
    actionsSection: '修改这项服务',
    fieldModel: '模型',
    fieldStatus: '状态',
    fieldKey: 'API 密钥',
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
    keySet: '已存进系统钥匙串（不显示）',
    keyMissing: '未填写',
    keyReenter: '地址已改，请重新填写',
    keyLocked: '系统钥匙串已锁定',
    edit: '编辑',
    duplicate: '复制',
    setDefault: '设为默认',
    disable: '停用',
    remove: '删除',
    noticeBusy: '图片服务窗口已经开着。',

    ideas: [
      {
        id: 'poster',
        label: '文字海报',
        prompt: '极简文字海报，大字「慢慢来」居中，米白纸面，一枚橙色圆点，瑞士平面风格',
      },
      {
        id: 'product',
        label: '产品摄影',
        prompt: '一只磨砂玻璃香水瓶放在浅色石台上，清晨侧光，柔和阴影，干净背景，商业产品摄影',
      },
      { id: 'watercolor', label: '水彩插画', prompt: '雨后小巷里打伞的猫，淡彩水彩，大片留白，看得见纸张纹理' },
      { id: 'film', label: '胶片人像', prompt: '海边栏杆旁的年轻人，逆光，头发被风吹起，胶片颗粒，暖色调，半身人像' },
      { id: 'landscape', label: '风光', prompt: '清晨的雪山湖泊，薄雾，宽画幅风光摄影' },
      { id: 'food', label: '美食', prompt: '一碗热气腾腾的番茄牛肉面，木桌，窗边自然光，俯拍美食摄影' },
      { id: 'miniature', label: '微缩 3D', prompt: '街角咖啡馆的微缩模型，圆润的 3D 造型，柔光，浅景深，等距视角' },
      { id: 'print', label: '植物版画', prompt: '米白棉纸上的桉树叶木刻版画，鼠尾草绿点缀陶土橙，极简' },
    ],
  },
}

/** @param {string} locale @returns {Lang} */
function langOf(locale) {
  return typeof locale === 'string' && locale.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

/** @param {string} instance @returns {PageState} */
function stateOf(instance) {
  let state = pages.get(instance)
  if (!state) {
    if (pages.size >= MAX_INSTANCES) {
      const oldest = pages.keys().next().value
      if (oldest !== undefined) pages.delete(oldest)
    }
    state = { tab: 'studio', service: null, prompt: '', choices: null, round: 0, asked: null, problem: null }
    pages.set(instance, state)
  }
  return state
}

/** @param {unknown} error @returns {string} */
function errorCodeOf(error) {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') return error.code
  return 'failed'
}

/** Whether this app has everything the studio is built on. An older one lacks the call itself. */
async function hostSupported() {
  const info = await kettu.call('yuyu.api.info').catch(() => null)
  const capabilities = info?.capabilities ?? []
  return Boolean(info?.platforms?.includes(2)) && REQUIRED_CAPABILITIES.every((name) => capabilities.includes(name))
}

/** The saved services, or null when they cannot be read, which is not the same as having none. */
function listServices() {
  return kettu.call('yuyu.profiles.list', { template: TEMPLATE_ID }).catch(() => null)
}

/** The newest jobs with the oldest of them first, or null when they cannot be read. */
async function listJobs() {
  const listed = await kettu.call('yuyu.jobs.list', { limit: BATCHES }).catch(() => null)
  return listed && [...listed.jobs].reverse()
}

// What is kept between runs: the batches this page shows and the choices last used.

/** @type {Batch[]} */
let batches = []
/** @type {Choices} */
let lastChoices = FIRST_CHOICES
let choicesUsed = false
let keptRead = false

/** @param {any} value @returns {value is Choices} */
function isChoices(value) {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.hasOwn(SIZES, value.size) &&
    Object.hasOwn(COUNTS, value.count) &&
    Object.hasOwn(QUALITIES, value.quality)
  )
}

/** @param {any} value @returns {value is Batch} */
function isBatch(value) {
  return (
    isChoices(value) &&
    ['job', 'prompt', 'profile', 'service'].every((key) => typeof (/** @type {any} */ (value)[key]) === 'string') &&
    Number.isFinite(/** @type {any} */ (value).time)
  )
}

async function readKept() {
  if (keptRead) return
  let kept
  try {
    kept = await Promise.all([kettu.call('storage.get', 'batches'), kettu.call('storage.get', 'choices')])
  } catch {
    // Not read is not empty: it is read again next time, and nothing is written over it until then.
    return
  }
  if (keptRead) return
  keptRead = true
  const [saved, choices] = kept
  const unsaved = batches
  batches = [...(Array.isArray(saved) ? saved.filter(isBatch) : []), ...unsaved].slice(-BATCHES)
  if (!choicesUsed && isChoices(choices)) lastChoices = choices
  if (unsaved.length > 0) await keep()
}

/** Prompts are long and the storage is small, so the oldest batches give way to the newest. */
async function keep() {
  if (!keptRead) return
  await kettu.call('storage.set', 'choices', lastChoices).catch(() => {})
  for (let from = 0; from < batches.length; from++) {
    try {
      await kettu.call('storage.set', 'batches', batches.slice(from))
      return
    } catch (error) {
      if (errorCodeOf(error) !== 'too_large') return
    }
  }
}

// Services

/** @param {Service} service */
function isUsable(service) {
  return service.enabled && service.secretState === 'set'
}

/** The one picked if it can be used, else the default, else any that can. @param {Service[]} services @param {string | null} picked */
function usableService(services, picked) {
  const usable = services.filter(isUsable)
  return usable.find((item) => item.id === picked) ?? usable.find((item) => item.isDefault) ?? usable[0] ?? null
}

/** @param {Service[]} services @param {string | null} picked */
function shownService(services, picked) {
  return services.find((item) => item.id === picked) ?? services.find((item) => item.isDefault) ?? services[0] ?? null
}

/** @param {Service} service @param {Lang} lang */
function unusableReason(service, lang) {
  const t = TEXT[lang]
  if (!service.enabled) return t.reasonDisabled
  if (service.secretState === 'locked') return t.reasonLocked
  return service.secretState === 'reenter' ? t.reasonReenter : t.reasonMissing
}

/** @param {Service} service @param {Lang} lang @returns {{ text: string, tone: Tone }} */
function serviceBadge(service, lang) {
  const t = TEXT[lang]
  if (!service.enabled) return { text: t.badgeDisabled, tone: 'neutral' }
  if (service.secretState === 'locked') return { text: t.badgeLocked, tone: 'danger' }
  if (service.secretState === 'reenter') return { text: t.badgeReenter, tone: 'warning' }
  if (service.secretState === 'missing') return { text: t.badgeMissing, tone: 'warning' }
  return { text: service.isDefault ? t.badgeDefault : t.badgeReady, tone: 'success' }
}

/** @param {Service} service @param {Lang} lang */
function keyText(service, lang) {
  const t = TEXT[lang]
  return { set: t.keySet, missing: t.keyMissing, reenter: t.keyReenter, locked: t.keyLocked }[service.secretState]
}

// What the page is made of

/** @param {Lang} lang @returns {PageButton} */
function retryButton(lang) {
  return { type: 'button', action: 'retry', label: TEXT[lang].retry, icon: 'reload', variant: 'secondary' }
}

/** @param {Lang} lang @param {'primary' | 'secondary'} variant @returns {PageButton} */
function addButton(lang, variant) {
  return { type: 'button', action: 'add-profile', label: TEXT[lang].addService, icon: 'plus', variant }
}

/** @param {Tab} active @param {Lang} lang @returns {PageNode} */
function tabsNode(active, lang) {
  const t = TEXT[lang]
  return {
    type: 'tabs',
    id: 'tab',
    value: active,
    action: 'switch-tab',
    items: [
      { value: 'studio', label: t.tabStudio },
      { value: 'services', label: t.tabServices },
    ],
  }
}

/** Why the last button did nothing, right where it was pressed. @param {PageState} state @param {Lang} lang @returns {PageNode[]} */
function problemNodes(state, lang) {
  if (!state.problem) return []
  const t = TEXT[lang]
  return [
    {
      type: 'error',
      title: state.problem === 'window' ? t.windowTitle : t.problemTitle,
      description: t.problems[state.problem],
      action: { type: 'button', action: 'dismiss', label: t.dismiss, variant: 'quiet' },
    },
  ]
}

/** @param {Service[]} services @param {Lang} lang @returns {PageNode} */
function serviceListNode(services, lang) {
  const t = TEXT[lang]
  return {
    type: 'list',
    items: services.map((service) => ({
      id: service.id,
      title: service.label,
      subtitle: keyText(service, lang),
      icon: 'image',
      badge: serviceBadge(service, lang),
      end: service.model,
      action: 'select-profile',
    })),
    empty: {
      icon: 'images',
      title: t.servicesEmptyTitle,
      description: t.servicesEmptyBody,
      action: addButton(lang, 'primary'),
    },
  }
}

/** What stands between the user and a first picture. @param {Service[] | null} services @param {Lang} lang @returns {PageNode[]} */
function setupNodes(services, lang) {
  const t = TEXT[lang]
  if (services === null) {
    return [{ type: 'error', title: t.servicesDownTitle, description: t.servicesDownBody, action: retryButton(lang) }]
  }
  if (services.some(isUsable)) return []
  if (services.length === 0) {
    return [
      {
        type: 'empty',
        icon: 'image',
        title: t.noServiceTitle,
        description: t.noServiceBody,
        action: addButton(lang, 'primary'),
      },
    ]
  }
  if (services.some((service) => service.secretState === 'locked')) {
    return [{ type: 'error', title: t.lockedTitle, description: t.lockedBody, action: retryButton(lang) }]
  }
  const [only] = services
  if (services.length === 1 && only) {
    const step = !only.enabled ? t.oneStepDisabled : only.secretState === 'reenter' ? t.oneStepReenter : t.oneStepMissing
    return [
      {
        type: 'empty',
        icon: 'image',
        title: t.oneStepTitle,
        description: step(only.label),
        action: { type: 'button', action: 'edit-profile', label: t.openService, variant: 'primary' },
      },
      { type: 'section', title: t.servicesSection, children: [serviceListNode(services, lang)] },
    ]
  }
  return [
    { type: 'empty', icon: 'image', title: t.noReadyTitle, description: t.noReadyBody, action: addButton(lang, 'secondary') },
    { type: 'section', title: t.servicesSection, children: [serviceListNode(services, lang)] },
  ]
}

/** @param {Record<string, { en: string, zh: string }>} choices @param {Lang} lang */
function segments(choices, lang) {
  return Object.entries(choices).map(([value, label]) => ({ value, label: label[lang] }))
}

/** @param {string} size @param {Lang} lang */
function sizeText(size, lang) {
  const shape = SIZES[size]
  return shape ? `${shape[lang]} ${shape.ratio.join(':')}` : size
}

/** @param {PageState} state @param {Service[] | null} listed @param {boolean} first @param {Lang} lang @returns {PageNode} */
function composerNode(state, listed, first, lang) {
  const t = TEXT[lang]
  const services = listed ?? []
  const service = usableService(services, state.service)
  const missing = !listed ? t.servicesDownTitle : services.length === 0 ? t.addFirstHint : t.fixFirstHint
  const choices = state.choices ?? lastChoices
  /** @param {string} name */
  const field = (name) => (state.round > 0 ? `${name}_${state.round}` : name)
  return {
    type: 'imageComposer',
    id: field('prompt'),
    value: state.prompt,
    placeholder: first ? t.placeholder : t.placeholderNext,
    maxLength: PROMPT_MAX_LENGTH,
    options: {
      groups: [
        {
          id: field('size'),
          label: t.sizeLabel,
          kind: 'shape',
          value: choices.size,
          options: Object.entries(SIZES).map(([value, shape]) => ({
            value,
            label: shape[lang],
            hint: shape.ratio.join(':'),
            ratio: shape.ratio,
          })),
        },
        {
          id: field('count'),
          label: t.countLabel,
          kind: 'segmented',
          value: choices.count,
          options: segments(COUNTS, lang),
        },
        {
          id: field('quality'),
          label: t.qualityLabel,
          kind: 'segmented',
          value: choices.quality,
          options: segments(QUALITIES, lang),
        },
      ],
      note: t.optionsNote,
    },
    profile: {
      id: field('profile'),
      ...(service ? { value: service.id } : {}),
      items: services.map((item) => ({
        id: item.id,
        label: item.label,
        model: item.model,
        available: isUsable(item),
        ...(isUsable(item) ? {} : { reason: unusableReason(item, lang) }),
        ...(item.isDefault ? { isDefault: true } : {}),
      })),
      manage: true,
    },
    submit: {
      action: 'generate',
      label: t.generate,
      icon: 'sparkles',
      variant: 'primary',
      ...(service ? { cost: 'maybe' } : { disabled: true, hint: missing }),
    },
  }
}

/** A prompt as one line, cut between characters. @param {string} prompt */
function promptLine(prompt) {
  const line = [...prompt.replace(/\s+/g, ' ')]
  return line.length > PROMPT_SHOWN_LENGTH ? `${line.slice(0, PROMPT_SHOWN_LENGTH).join('')}…` : line.join('')
}

/** The pictures of a batch as far as they are. One that ended with none has no frames to show. @param {Job} job @param {number} asked @param {string} size */
function cellsOf(job, asked, size) {
  const [width = 1024, height = 1024] = size.split('x').map(Number)
  const blank = BLANK_CELLS[job.state]
  const drawn = job.items.some((item) => item.state === 'ready')
  if (!drawn && !UNDERWAY.has(job.state)) return []
  return Array.from({ length: Math.max(blank ? asked : 0, job.items.length) }, (_, index) => {
    const item = job.items.find((entry) => entry.index === index)
    if (item?.state === 'ready' && item.ref) {
      return {
        ref: item.ref,
        width: item.width ?? width,
        height: item.height ?? height,
        state: /** @type {CellState} */ ('ready'),
      }
    }
    const left = item?.state === 'blocked' || item?.state === 'missing' ? item.state : 'failed'
    return { width, height, state: blank ?? left }
  })
}

/** @param {Job} job @param {number} ahead @param {Lang} lang @returns {PageNode} */
function batchNode(job, ahead, lang) {
  const t = TEXT[lang]
  const batch = batches.find((item) => item.job === job.job)
  const asked = batch ? Number(batch.count) : Math.max(1, job.items.length)
  const cells = cellsOf(job, asked, batch?.size ?? FIRST_CHOICES.size)
  const underway = UNDERWAY.has(job.state)
  let reason
  if (job.state === 'awaitingConsent') reason = t.waitingReason
  else if (job.state === 'queued') reason = t.queuedReason(ahead)
  else if (underway) reason = t.runningReason
  else if (job.state === 'succeeded' && cells.length > 0 && cells.length < asked) {
    reason = t.fewerReason(asked, cells.length)
  }
  return {
    type: 'batchRow',
    job: job.job,
    state: job.state,
    cells,
    ...(reason ? { reason } : {}),
    ...(batch
      ? {
          prompt: promptLine(batch.prompt),
          meta: [
            sizeText(batch.size, lang),
            COUNTS[batch.count]?.[lang],
            QUALITIES[batch.quality]?.[lang],
            batch.service,
          ].join(' · '),
          time: batch.time,
        }
      : { prompt: t.promptLost }),
    ...(batch && !underway
      ? {
          actions: [
            { type: 'button', action: 'reuse', label: t.reuse, variant: 'quiet' },
            { type: 'button', action: 'again', label: t.again, variant: 'secondary', cost: 'maybe' },
          ],
        }
      : {}),
  }
}

/** Puts a prompt back into the composer when its confirmation ended with nothing sent. @param {PageState} state @param {Job[]} jobs */
function settleAsked(state, jobs) {
  const job = jobs.find((item) => item.job === state.asked)
  if (!job || job.state === 'awaitingConsent' || job.state === 'queued') return
  const unsent = !job.sent && ['declined', 'expired', 'cancelled'].includes(job.state)
  if (unsent && !state.prompt) state.prompt = batches.find((item) => item.job === job.job)?.prompt ?? ''
  state.asked = null
}

/** @param {PageState} state @param {Service[] | null} services @param {Lang} lang @returns {Promise<PageNode[]>} */
async function studioBody(state, services, lang) {
  const t = TEXT[lang]
  const [jobs] = await Promise.all([listJobs(), readKept()])
  if (jobs) settleAsked(state, jobs)
  const first = jobs?.length === 0
  const composer = composerNode(state, services, !jobs?.length, lang)
  const setup = setupNodes(services, lang)
  const problem = problemNodes(state, lang)
  if (first) {
    return [
      tabsNode('studio', lang),
      { type: 'text', text: t.heading, size: 'title' },
      { type: 'text', text: t.headingNote, tone: 'muted', size: 'small' },
      ...problem,
      composer,
      ...setup,
      { type: 'ideaCards', target: composer.type === 'imageComposer' ? composer.id : '', items: t.ideas },
    ]
  }
  /** @type {PageNode[]} */
  const rows = jobs
    ? jobs.map((job, index) => batchNode(job, jobs.slice(0, index).filter((item) => UNDERWAY.has(item.state)).length, lang))
    : [{ type: 'error', title: t.jobsTitle, description: t.jobsBody, action: retryButton(lang) }]
  return [tabsNode('studio', lang), ...rows, ...setup, ...problem, composer]
}

/** @param {PageState} state @param {Service[] | null} services @param {Lang} lang @returns {PageNode[]} */
function servicesBody(state, services, lang) {
  const t = TEXT[lang]
  /** @type {PageNode[]} */
  const body = [
    tabsNode('services', lang),
    { type: 'text', text: t.servicesIntro, tone: 'muted', size: 'small' },
    ...problemNodes(state, lang),
  ]
  if (services === null) return [...body, ...setupNodes(null, lang)]
  if (services.length === 0) return [...body, serviceListNode(services, lang)]
  if (services.some((service) => service.secretState === 'locked')) {
    body.push({ type: 'error', title: t.lockedTitle, description: t.lockedBody, action: retryButton(lang) })
  }
  body.push({ type: 'section', title: t.servicesSection, children: [serviceListNode(services, lang)] })
  const shown = shownService(services, state.service)
  if (!shown) return body
  const locked = shown.secretState === 'locked'
  /** @param {string} action @param {string} label @param {Partial<PageButton>} [more] @returns {PageNode} */
  const button = (action, label, more) => ({
    type: 'button',
    action,
    label,
    variant: 'secondary',
    disabled: locked,
    ...more,
  })
  body.push(
    {
      type: 'detail',
      title: t.detailTitle,
      subtitle: shown.label,
      icon: 'image',
      badges: [serviceBadge(shown, lang)],
      fields: [
        { label: t.fieldModel, value: shown.model, mono: true },
        {
          label: t.fieldStatus,
          value: !shown.enabled ? t.statusDisabled : shown.isDefault ? t.statusEnabledDefault : t.statusEnabled,
        },
        { label: t.fieldKey, value: keyText(shown, lang) },
      ],
    },
    {
      type: 'section',
      title: t.actionsSection,
      children: [
        {
          type: 'stack',
          direction: 'row',
          gap: 'sm',
          wrap: true,
          children: [
            button('edit-profile', t.edit, { variant: isUsable(shown) || locked ? 'secondary' : 'primary' }),
            button('copy-profile', t.duplicate),
            button('default-profile', t.setDefault, { disabled: locked || !shown.enabled || shown.isDefault }),
            button('disable-profile', t.disable, { disabled: locked || !shown.enabled }),
            button('delete-profile', t.remove, { icon: 'trash', variant: 'danger' }),
          ],
        },
      ],
    },
  )
  return body
}

// What the buttons do

/** What the app refuses to send or draw: controls, direction overrides and stacked accents. @param {string} text */
function cleanPrompt(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[^\P{Cc}\n\t]|[\u202a-\u202e\u2066-\u2069]/gu, '')
    .replace(/(\p{Mn}{2})\p{Mn}+/gu, '$1')
    .trim()
}

/** A composer field by its name, whatever round its id is from. @param {Values} values @param {string} name */
function fieldValue(values, name) {
  const id = Object.keys(values).find((key) => key.replace(/_\d+$/, '') === name)
  const value = id === undefined ? undefined : values[id]
  return typeof value === 'string' ? value : ''
}

/** Asks for one paid batch. The app confirms it with the user, so nothing is sent when this returns. @param {string} prompt @param {Choices} choices @param {Service} service */
async function submitBatch(prompt, choices, service) {
  const { job } = await kettu.call('yuyu.jobs.submit', {
    profile: service.id,
    revision: service.revision,
    operation: 'create',
    request: { prompt, count: Number(choices.count), size: choices.size, quality: choices.quality },
  })
  const { size, count, quality } = choices
  batches = [
    ...batches,
    { job, prompt, size, count, quality, profile: service.id, service: service.label, time: Date.now() },
  ].slice(-BATCHES)
  return job
}

/** @param {unknown} error @returns {Promise<Problem>} */
async function refusalOf(error) {
  const code = errorCodeOf(error)
  if (code === 'busy') {
    // The app has one code for three limits; its own list tells them apart.
    const listed = await kettu.call('yuyu.jobs.list', { limit: 50 }).catch(() => null)
    const jobs = listed?.jobs ?? []
    if (jobs.some((job) => job.state === 'awaitingConsent')) return 'asking'
    return jobs.filter((job) => job.state === 'queued').length >= QUEUE_LIMIT ? 'full' : 'often'
  }
  return Object.hasOwn(TEXT.en.problems, code) ? /** @type {Problem} */ (code) : 'failed'
}

/** @param {ActionRequest} req @param {PageState} state @returns {Promise<ActionResult>} */
async function generate(req, state) {
  const prompt = cleanPrompt(fieldValue(req.values, 'prompt'))
  const picked = {
    size: fieldValue(req.values, 'size'),
    count: fieldValue(req.values, 'count'),
    quality: fieldValue(req.values, 'quality'),
  }
  const choices = isChoices(picked) ? picked : (state.choices ?? lastChoices)
  state.service = fieldValue(req.values, 'profile') || state.service
  // The page takes these back if the batch is refused, since the app lets go of what it has sent.
  state.prompt = prompt
  state.choices = choices
  state.problem = null
  const services = await listServices()
  const service = services && usableService(services, state.service)
  if (!prompt) state.problem = 'blank'
  // Another service than the one picked would be another price: say so instead of switching.
  else if (!service || (state.service && service.id !== state.service)) state.problem = 'service'
  else {
    try {
      state.asked = await submitBatch(prompt, choices, service)
      state.prompt = ''
      state.choices = null
      lastChoices = choices
      choicesUsed = true
      await keep()
    } catch (error) {
      state.problem = await refusalOf(error)
    }
  }
  return { refresh: true }
}

/** The same batch once more, through a confirmation of its own. The composer stays as it is. @param {Batch} batch @param {PageState} state @returns {Promise<ActionResult>} */
async function makeAnother(batch, state) {
  state.problem = null
  const service = usableService((await listServices()) ?? [], batch.profile)
  if (!service) state.problem = 'service'
  else {
    try {
      await submitBatch(batch.prompt, batch, service)
      await keep()
    } catch (error) {
      state.problem = await refusalOf(error)
    }
  }
  return { refresh: true }
}

/** Opens the app's own window for a service; addresses and keys never pass through this script. @param {ActionRequest} req @param {PageState} state @param {Lang} lang @returns {Promise<ActionResult>} */
async function manageService(req, state, lang) {
  const t = TEXT[lang]
  state.problem = null
  try {
    const action = SERVICE_ACTIONS[req.action]
    if (action) {
      const services = await kettu.call('yuyu.profiles.list', { template: TEMPLATE_ID })
      const target = shownService(services, state.service)
      if (!target) return { refresh: true }
      await kettu.call('yuyu.profiles.manage', { template: TEMPLATE_ID, action, id: target.id })
    } else {
      await kettu.call('yuyu.profiles.manage', { template: TEMPLATE_ID, action: 'add' })
    }
    return { refresh: true }
  } catch (error) {
    if (errorCodeOf(error) === 'busy') return { refresh: false, notice: t.noticeBusy }
    state.problem = 'window'
    return { refresh: true }
  }
}

/** @param {ActionRequest} req @returns {Promise<ActionResult>} */
async function act(req) {
  const lang = langOf(req.locale)
  if (!(await hostSupported())) return { refresh: false, notice: TEXT[lang].updateNotice }
  const state = stateOf(req.instance)
  if (req.action === 'generate') return generate(req, state)
  if (req.action === 'add-profile' || Object.hasOwn(SERVICE_ACTIONS, req.action)) return manageService(req, state, lang)
  if (req.action === 'reuse' || req.action === 'again') {
    const batch = batches.find((item) => item.job === req.item)
    if (!batch) return { refresh: true }
    if (req.action === 'again') return makeAnother(batch, state)
    const { size, count, quality } = batch
    Object.assign(state, { prompt: batch.prompt, choices: { size, count, quality }, service: batch.profile, problem: null })
    state.round++
  } else if (req.action === 'switch-tab') {
    state.tab = req.values.tab === 'services' ? 'services' : 'studio'
    state.problem = null
  } else if (req.action === 'select-profile') {
    state.service = req.item ?? state.service
    state.tab = 'services'
  } else if (req.action === 'dismiss') {
    state.problem = null
  }
  return { refresh: true }
}

// The page is read again as a job moves on. Not while an action runs, though: the app drops the
// answer of an action whose page was read again meanwhile.
let acting = 0
let moved = false

function readAgain() {
  return kettu.call('yuyu.pages.invalidate', { page: PAGE_ID }).catch(() => {})
}

kettu.on('yuyu.job.changed', async () => {
  if (acting > 0) moved = true
  else await readAgain()
})

kettu.on('yuyu.page.action', async (req) => {
  acting++
  try {
    return await act(req)
  } finally {
    acting--
    if (moved && acting === 0) {
      moved = false
      setTimeout(readAgain, SETTLE_MS)
    }
  }
})

kettu.on('yuyu.page.data', async (req) => {
  const lang = langOf(req.locale)
  const t = TEXT[lang]
  if (!(await hostSupported())) {
    return { body: [{ type: 'empty', icon: 'image', title: t.updateTitle, description: t.updateBody }] }
  }
  const state = stateOf(req.instance)
  const services = await listServices()
  if (services && !services.some((service) => service.id === state.service)) state.service = null
  if (state.tab === 'services') {
    const actions = services?.length ? [addButton(lang, 'secondary')] : []
    return { body: servicesBody(state, services, lang), actions }
  }
  return { body: await studioBody(state, services, lang) }
})

kettu.on('yuyu.page.closed', ({ instance }) => {
  pages.delete(instance)
})
