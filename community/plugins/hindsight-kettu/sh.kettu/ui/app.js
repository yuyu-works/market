// Hindsight Atlas custom view script (runs inside Kettu's sandboxed custom-view frame).
// Constellation renderer faithful to Hindsight's official Control Plane (constellation.tsx / home-view.tsx / entities-view.tsx).
// Communicates exclusively via kettu.postMessage / kettu.onMessage.

const I18N = {
  en: {
    brand: 'Hindsight Atlas',
    bank: 'Bank',
    tabNebula: 'Constellation',
    tabModels: 'Mental Models',
    tabReflect: 'Reflect',
    modeMemory: 'Memories',
    modeEntity: 'Entities',
    all: 'All',
    typeObservation: 'Observation',
    typeWorld: 'World',
    typeExperience: 'Experience',
    filterPlaceholder: 'Filter nodes…',
    filterBtn: 'Filter',
    loading: 'Loading…',
    connected: (nodes) => `${nodes} nodes`,
    disconnected: 'Disconnected',
    retry: 'Retry',
    graphCounter: (n, e) => `${n} nodes · ${e} links`,
    hudStats: (n, vis, lbl, lnk, z) =>
      `${n} nodes · ${vis} visible · ${lbl} labels · ${lnk} links · ${z}x`,
    instructions: 'Drag to pan · Scroll to zoom · Click star to inspect',
    legendLinks: 'LINKS',
    legendRecency: 'RECENCY',
    legendCoocc: 'CO-OCCURRENCES',
    legendFew: 'few',
    legendMany: 'many',
    linkSemantic: 'Semantic',
    linkTemporal: 'Temporal',
    linkEntity: 'Entity',
    linkCausal: 'Causal',
    linkCoocc: 'Co-occurrence',
    emptyGraphTitle: 'No memories in view',
    emptyGraphDesc: 'Retain memories in this bank or clear the current filter.',
    metaHeading: 'Details',
    tagsHeading: 'Tags & Entities',
    neighborsHeading: 'Connected Stars',
    reflectOnThis: 'Reflect on this',
    invalidate: 'Invalidate',
    invalidateConfirmTitle: 'Invalidate memory',
    invalidateConfirmMsg:
      'This memory will be excluded from recall and graph views (reversible in Hindsight audit). Continue?',
    modelsFilterPlaceholder: 'Filter mental models…',
    newModelShort: '+ New',
    modelEmptyTitle: 'Mental Models',
    modelEmptyDesc:
      'Living reflections synthesized from your memory bank. Select one on the left or create a new model.',
    createModelBtn: 'Create Mental Model',
    refresh: 'Refresh',
    refreshing: 'Queued…',
    edit: 'Edit',
    delete: 'Delete',
    deleteModelTitle: 'Delete mental model',
    deleteModelMsg: (name) => `Permanently delete mental model "${name}"?`,
    sourceQuery: 'Source Query',
    stale: 'Stale',
    upToDate: 'Up to date',
    unbuilt: 'Pending synthesis',
    refreshedAt: (d) => `Refreshed ${d}`,
    noContentYet: 'No synthesized content yet. Click Refresh to generate.',
    newModelTitle: 'New Mental Model',
    editModelTitle: 'Edit Mental Model',
    dlgName: 'Name',
    dlgQuery: 'Source Query',
    dlgTags: 'Tags (comma-separated, optional)',
    dlgAuto: 'Auto-refresh after consolidation',
    cancel: 'Cancel',
    save: 'Save',
    confirm: 'Confirm',
    reflectHeading: 'Cross-Memory Reflection',
    reflectDesc:
      'Synthesize grounded conclusions across observations, facts, and mental models in the active bank.',
    reflectPlaceholder: 'Ask a synthesis question across your memories…',
    budget: 'Budget',
    tags: 'Tags',
    tagsPlaceholder: 'Optional comma-separated tags (e.g. project:app)',
    runReflect: 'Run Reflect',
    runningReflect: 'Reflecting…',
    reflectEmptyTitle: 'Ready to synthesize',
    reflectEmptyDesc:
      'Ask how decisions evolved, summarize project architecture, or compare past experiences.',
    supportingMemories: (n) => `Supporting memories (${n})`,
    abstained: 'No matching memories found to ground an answer.',
    mentions: (n) => `${n} mentions`,
    linksWord: (n) => `${n} link${n === 1 ? '' : 's'}`,
    noModelsMatch: 'No mental models yet.',
  },
  zh: {
    brand: 'Hindsight 记忆星云',
    bank: '记忆库',
    tabNebula: '星云图',
    tabModels: '心智模型',
    tabReflect: '反思台',
    modeMemory: '记忆节点',
    modeEntity: '实体星图',
    all: '全部',
    typeObservation: '洞察',
    typeWorld: '事实',
    typeExperience: '经历',
    filterPlaceholder: '筛选节点关键词…',
    filterBtn: '筛选',
    loading: '加载中…',
    connected: (nodes) => `${nodes} 节点`,
    disconnected: '未连接',
    retry: '重试',
    graphCounter: (n, e) => `${n} 节点 · ${e} 关联`,
    hudStats: (n, vis, lbl, lnk, z) =>
      `${n} 节点 · ${vis} 可见 · ${lbl} 标签 · ${lnk} 关联 · ${z}x`,
    instructions: '拖拽平移 · 滚轮缩放 · 点击节点查看详情',
    legendLinks: '关联密度',
    legendRecency: '近期活跃度',
    legendCoocc: '共现权重',
    legendFew: '低',
    legendMany: '高',
    linkSemantic: '语义',
    linkTemporal: '时序',
    linkEntity: '实体',
    linkCausal: '因果',
    linkCoocc: '共现',
    emptyGraphTitle: '当前视图暂无记忆节点',
    emptyGraphDesc: '向该 Bank 写入记忆，或切换筛选条件与记忆库。',
    metaHeading: '详情信息',
    tagsHeading: '标签与实体',
    neighborsHeading: '关联节点',
    reflectOnThis: '基于此节点反思',
    invalidate: '归档失效',
    invalidateConfirmTitle: '确认使该记忆失效',
    invalidateConfirmMsg: '失效后该记忆将不再参与召回与图谱展示（Hindsight 支持审计恢复）。确定继续？',
    modelsFilterPlaceholder: '筛选心智模型…',
    newModelShort: '+ 新建',
    modelEmptyTitle: '心智模型（Mental Models）',
    modelEmptyDesc: '基于记忆库自动归纳并持续演化的结构化认知文档。请在左侧选择或新建模型。',
    createModelBtn: '创建心智模型',
    refresh: '刷新生成',
    refreshing: '已排队…',
    edit: '编辑',
    delete: '删除',
    deleteModelTitle: '删除心智模型',
    deleteModelMsg: (name) => `确定永久删除心智模型「${name}」吗？`,
    sourceQuery: '归纳问题（Source Query）',
    stale: '待更新',
    upToDate: '已同步',
    unbuilt: '待生成',
    refreshedAt: (d) => `更新于 ${d}`,
    noContentYet: '尚未生成归纳内容，点击右上角「刷新生成」即可触发合成。',
    newModelTitle: '新建心智模型',
    editModelTitle: '编辑心智模型',
    dlgName: '名称',
    dlgQuery: '归纳问题（Source Query）',
    dlgTags: '作用域标签（逗号分隔，可选）',
    dlgAuto: '记忆归并后自动刷新',
    cancel: '取消',
    save: '保存',
    confirm: '确认',
    reflectHeading: '跨记忆综合反思',
    reflectDesc: '结合当前记忆库中的归并洞察、原始事实与心智模型，生成有据可查的归纳结论。',
    reflectPlaceholder: '输入想跨记忆归纳或回顾的问题…',
    budget: '深度',
    tags: '标签',
    tagsPlaceholder: '可选，逗号分隔（如 project:my-app）',
    runReflect: '开始反思',
    runningReflect: '推理中…',
    reflectEmptyTitle: '准备就绪',
    reflectEmptyDesc: '试试询问项目架构演进、以往技术决策或跨会话经验总结。',
    supportingMemories: (n) => `参考记忆依据（${n} 条）`,
    abstained: '记忆库中暂无足够信息回答该问题。',
    mentions: (n) => `提及 ${n} 次`,
    linksWord: (n) => `${n} 条关联`,
    noModelsMatch: '暂无心智模型。',
  },
}

// Official Hindsight Constellation palette (from home-view.tsx & constellation.tsx)
const TYPE_COLORS = {
  world: '#8b5cf6',
  experience: '#ec4899',
  observation: '#6366f1',
  entity: '#0ea5e9',
}

const LINK_TYPE_COLORS = {
  semantic: '#0074d9',
  temporal: '#009296',
  entity: '#f59e0b',
  causal: '#8b5cf6',
  cooccurrence: '#0074d9',
}

const DEFAULT_NODE_COLOR = '#0074d9'
const DRIFT_AMP = 16

function getLang(locale) {
  return String(locale || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

let lang = getLang(kettu.locale)
const t = () => I18N[lang]
const el = (id) => document.getElementById(id)

// Application state
const state = {
  tab: 'nebula',
  activeBankId: '',
  banks: [],
  stats: null,
  graphMode: 'memory',
  factType: 'world',
  searchQ: '',
  selectedNodeId: null,
  selectedDetail: null,
  mentalModels: [],
  selectedModelId: null,
  modelFilter: '',
  editingModelId: null,
  confirmAction: null,
  reflectRunning: false,
}

// Official Constellation engine state
const con = {
  preparedNodes: [],
  nodeIndexMap: new Map(),
  linksWithIndices: [],
  linksByNode: new Map(),
  linkTypes: new Set(),
  clusters: [],
  compactLabels: false,
  heatLegendLabel: null,
  heatLegendEndpoints: null,
  sizeLegendLabel: null,
  useClusterColors: false,
  motionEnabled: true,
  clockSeconds: 0,
  lastFrameMs: 0,
  panX: 0,
  panY: 0,
  zoom: 0.5,
  targetPanX: 0,
  targetPanY: 0,
  targetZoom: 0.5,
  mouseX: -1,
  mouseY: -1,
  isDragging: false,
  dragStartX: 0,
  dragStartY: 0,
  panStartX: 0,
  panStartY: 0,
  hoverIndex: -1,
  prevHoverIndex: -2,
  W: 600,
  H: 400,
  dpr: 1,
  rafId: 0,
  screenX: new Float32Array(0),
  screenY: new Float32Array(0),
}

// ---------------------------------------------------------------------------
// Constellation math & color helpers (exact official Hindsight algorithms)
// ---------------------------------------------------------------------------

function lerp(a, b, f) {
  return a + (b - a) * f
}

function hashStr(s) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
  return h
}

function hexToRgba(hex, alpha) {
  if (!hex || !hex.startsWith('#') || hex.length < 7) return hex || `rgba(0,116,217,${alpha})`
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

function heatColor(val) {
  const v = Math.max(0, Math.min(1, val))
  const stops = [
    [56, 130, 220], // cool blue
    [170, 130, 200], // muted lavender bridge
    [240, 100, 60], // warm orange-red
  ]
  const seg = v * (stops.length - 1)
  const i = Math.min(Math.floor(seg), stops.length - 2)
  const frac = seg - i
  const a = stops[i]
  const b = stops[i + 1]
  const r = Math.round(a[0] + (b[0] - a[0]) * frac)
  const g = Math.round(a[1] + (b[1] - a[1]) * frac)
  const bl = Math.round(a[2] + (b[2] - a[2]) * frac)
  return `rgb(${r},${g},${bl})`
}

function convexHull(points) {
  if (points.length < 3) return points.slice()
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }
  const upper = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

function wrapTextLines(ctx, text, maxWidth, maxLines) {
  const words = String(text || '').split(/\s+/)
  const lines = []
  let current = ''
  for (const word of words) {
    if (!word) continue
    const candidate = current ? current + ' ' + word : word
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate
    } else if (!current) {
      // CJK or very long token without spaces: slice character by character
      let chunk = ''
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk)
          chunk = ch
          if (lines.length >= maxLines) return lines
        } else {
          chunk += ch
        }
      }
      current = chunk
    } else {
      lines.push(current)
      if (lines.length >= maxLines) return lines
      current = word
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  return lines
}

function clusterLabelText(key) {
  const s = t()
  if (key === 'observation') return s.typeObservation
  if (key === 'world') return s.typeWorld
  if (key === 'experience') return s.typeExperience
  if (key === 'entity') return s.modeEntity
  return key
}

// ---------------------------------------------------------------------------
// Localization
// ---------------------------------------------------------------------------

function applyLocale() {
  const s = t()
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  el('brand-title').textContent = s.brand
  el('bank-label').textContent = s.bank
  el('tab-nebula').textContent = s.tabNebula
  el('tab-models').textContent = s.tabModels
  el('tab-reflect').textContent = s.tabReflect
  el('mode-memory').textContent = s.modeMemory
  el('mode-entity').textContent = s.modeEntity
  document.querySelector('[data-fact-type=""]').textContent = s.all
  document.querySelector('[data-i18n="typeObservation"]').textContent = s.typeObservation
  document.querySelector('[data-i18n="typeWorld"]').textContent = s.typeWorld
  document.querySelector('[data-i18n="typeExperience"]').textContent = s.typeExperience
  el('graph-search-input').placeholder = s.filterPlaceholder
  el('graph-search-btn').textContent = s.filterBtn
  el('banner-retry').textContent = s.retry
  el('canvas-empty-title').textContent = s.emptyGraphTitle
  el('canvas-empty-desc').textContent = s.emptyGraphDesc
  el('inspector-meta-heading').textContent = s.metaHeading
  el('inspector-tags-heading').textContent = s.tagsHeading
  el('inspector-neighbors-heading').textContent = s.neighborsHeading
  el('inspector-reflect').textContent = s.reflectOnThis
  el('inspector-invalidate').textContent = s.invalidate
  el('models-filter').placeholder = s.modelsFilterPlaceholder
  el('btn-new-model').textContent = s.newModelShort
  el('model-empty-title').textContent = s.modelEmptyTitle
  el('model-empty-desc').textContent = s.modelEmptyDesc
  el('btn-new-model-empty').textContent = s.createModelBtn
  el('btn-model-refresh').textContent = s.refresh
  el('btn-model-edit').textContent = s.edit
  el('btn-model-delete').textContent = s.delete
  el('model-query-label').textContent = s.sourceQuery
  el('dlg-name-label').textContent = s.dlgName
  el('dlg-query-label').textContent = s.dlgQuery
  el('dlg-tags-label').textContent = s.dlgTags
  el('dlg-auto-label').textContent = s.dlgAuto
  el('model-dialog-cancel').textContent = s.cancel
  el('model-dialog-save').textContent = s.save
  el('confirm-cancel').textContent = s.cancel
  el('confirm-ok').textContent = s.confirm
  el('reflect-heading').textContent = s.reflectHeading
  el('reflect-desc').textContent = s.reflectDesc
  el('reflect-query').placeholder = s.reflectPlaceholder
  el('reflect-budget-label').textContent = s.budget
  el('reflect-tags-label').textContent = s.tags
  el('reflect-tags').placeholder = s.tagsPlaceholder
  el('reflect-submit').textContent = state.reflectRunning ? s.runningReflect : s.runReflect
  el('reflect-empty-title').textContent = s.reflectEmptyTitle
  el('reflect-empty-desc').textContent = s.reflectEmptyDesc
  // Update cluster localized labels
  for (const c of con.clusters) {
    c.label = clusterLabelText(c.key)
  }
  updateGraphCounter()
  renderModelsList()
  renderSelectedModel()
}

// ---------------------------------------------------------------------------
// Safe Markdown renderer (DOM nodes with textContent only — zero raw HTML)
// ---------------------------------------------------------------------------

function appendInlineMarkdown(parent, text) {
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g
  let last = 0
  let m
  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > last) {
      parent.append(document.createTextNode(text.slice(last, m.index)))
    }
    const tok = m[0]
    if (tok.startsWith('**') && tok.endsWith('**')) {
      const strong = document.createElement('strong')
      strong.textContent = tok.slice(2, -2)
      parent.append(strong)
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      const code = document.createElement('code')
      code.textContent = tok.slice(1, -1)
      parent.append(code)
    } else if (tok.startsWith('*') && tok.endsWith('*')) {
      const em = document.createElement('em')
      em.textContent = tok.slice(1, -1)
      parent.append(em)
    }
    last = m.index + tok.length
  }
  if (last < text.length) {
    parent.append(document.createTextNode(text.slice(last)))
  }
}

function renderSafeMarkdown(container, markdown) {
  container.replaceChildren()
  const lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n')
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      i++
      continue
    }
    if (line.trim().startsWith('```')) {
      const codeLines = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      i++
      const pre = document.createElement('pre')
      pre.textContent = codeLines.join('\n')
      container.append(pre)
      continue
    }
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line)
    if (headingMatch) {
      const h = document.createElement('h' + headingMatch[1].length)
      appendInlineMarkdown(h, headingMatch[2])
      container.append(h)
      i++
      continue
    }
    if (/^\s*[-*]\s+/.test(line)) {
      const ul = document.createElement('ul')
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const li = document.createElement('li')
        appendInlineMarkdown(li, lines[i].replace(/^\s*[-*]\s+/, ''))
        ul.append(li)
        i++
      }
      container.append(ul)
      continue
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const ol = document.createElement('ol')
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const li = document.createElement('li')
        appendInlineMarkdown(li, lines[i].replace(/^\s*\d+\.\s+/, ''))
        ol.append(li)
        i++
      }
      container.append(ol)
      continue
    }
    const paraLines = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,3}\s+/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('```')
    ) {
      paraLines.push(lines[i])
      i++
    }
    const p = document.createElement('p')
    appendInlineMarkdown(p, paraLines.join(' '))
    container.append(p)
  }
}

// ---------------------------------------------------------------------------
// Banners & status
// ---------------------------------------------------------------------------

function showBanner(message, isError = false, allowRetry = false) {
  const banner = el('banner')
  banner.classList.remove('hidden', 'error')
  if (isError) banner.classList.add('error')
  el('banner-text').textContent = message
  el('banner-retry').classList.toggle('hidden', !allowRetry)
}

function hideBanner() {
  el('banner').classList.add('hidden')
}

function setStatusPill(text, tone = '') {
  const pill = el('status-pill')
  pill.textContent = text
  pill.classList.remove('ok', 'err')
  if (tone) pill.classList.add(tone)
}

function updateGraphCounter() {
  el('graph-counter').textContent = t().graphCounter(
    con.preparedNodes.length,
    con.linksWithIndices.length,
  )
}

// ---------------------------------------------------------------------------
// Official Hindsight Constellation Preparation & Layout
// ---------------------------------------------------------------------------

function loadGraphIntoConstellation(graph) {
  const rawNodes = Array.isArray(graph.nodes) ? graph.nodes : []
  const rawEdges = Array.isArray(graph.edges) ? graph.edges : []
  const isEntity = graph.mode === 'entity'

  con.nodeIndexMap.clear()
  rawNodes.forEach((n, i) => con.nodeIndexMap.set(n.id, i))

  // Compute link counts & weighted degree (and recency for entities)
  const linkCounts = new Map()
  const nodeWeights = new Map()
  const recencyTimes = new Map()
  let minT = Infinity
  let maxT = -Infinity

  for (const e of rawEdges) {
    if (!con.nodeIndexMap.has(e.source) || !con.nodeIndexMap.has(e.target)) continue
    const w = typeof e.weight === 'number' && e.weight > 0 ? e.weight : 1
    linkCounts.set(e.source, (linkCounts.get(e.source) || 0) + 1)
    linkCounts.set(e.target, (linkCounts.get(e.target) || 0) + 1)
    nodeWeights.set(e.source, (nodeWeights.get(e.source) || 0) + w)
    nodeWeights.set(e.target, (nodeWeights.get(e.target) || 0) + w)

    if (isEntity && e.lastCooccurred) {
      const ts = Date.parse(e.lastCooccurred)
      if (Number.isFinite(ts)) {
        const prevA = recencyTimes.get(e.source) || -Infinity
        const prevB = recencyTimes.get(e.target) || -Infinity
        if (ts > prevA) recencyTimes.set(e.source, ts)
        if (ts > prevB) recencyTimes.set(e.target, ts)
        if (ts < minT) minT = ts
        if (ts > maxT) maxT = ts
      }
    }
  }

  let maxLinkCount = 1
  for (const lc of linkCounts.values()) if (lc > maxLinkCount) maxLinkCount = lc
  let maxWeight = 1
  for (const w of nodeWeights.values()) if (w > maxWeight) maxWeight = w

  const hasRecency = isEntity && recencyTimes.size > 0 && maxT > minT

  // Cluster by fact type in Memory mode when multiple fact types are present (exact home-view.tsx behavior)
  const distinctTypes = new Set(rawNodes.map((n) => n.kind || 'world'))
  const enableClusters = !isEntity && distinctTypes.size > 1
  const clusterMembers = new Map()
  if (enableClusters) {
    rawNodes.forEach((n, i) => {
      const k = n.kind || 'world'
      if (!clusterMembers.has(k)) clusterMembers.set(k, [])
      clusterMembers.get(k).push(i)
    })
  }
  const clusterOrder = [...clusterMembers.keys()]
  const clusterCentroid = new Map()

  if (enableClusters) {
    // Official Archimedean spiral cluster placement from constellation.tsx
    const blobRadius = (k) => 22 + Math.sqrt(clusterMembers.get(k).length) * 18
    const CLUSTER_GAP = 36
    const maxBlobR = clusterOrder.reduce((m, k) => Math.max(m, blobRadius(k)), 0)
    const spiralB = (2 * maxBlobR + CLUSTER_GAP) / (2 * Math.PI)
    let theta = clusterOrder.length > 1 ? Math.PI : 0
    let prevR = 0
    clusterOrder.forEach((k, ci) => {
      const blobR = blobRadius(k)
      if (ci > 0) theta += (prevR + blobR + CLUSTER_GAP) / Math.max(spiralB * theta, 1)
      prevR = blobR
      clusterCentroid.set(k, {
        cx: Math.cos(theta) * spiralB * theta,
        cy: Math.sin(theta) * spiralB * theta,
        r: blobR,
      })
    })
  }

  const count = rawNodes.length
  con.preparedNodes = rawNodes.map((node, i) => {
    const seed = hashStr(node.id)
    const lc = linkCounts.get(node.id) || 0
    const weight = nodeWeights.get(node.id) || 0
    const ck = enableClusters ? node.kind || 'world' : null
    const centroid = ck ? clusterCentroid.get(ck) : null

    let wx = 0
    let wy = 0
    if (centroid) {
      const members = clusterMembers.get(ck)
      const j = members.indexOf(i)
      const la = (j / Math.max(members.length, 1)) * Math.PI * 2 + ((seed % 100) / 100) * 0.6
      const lr = centroid.r * (0.25 + 0.75 * ((Math.abs(seed) % 1000) / 1000))
      wx = centroid.cx + Math.cos(la) * lr
      wy = centroid.cy + Math.sin(la) * lr
    } else {
      // Official deterministic hash-ring star-field placement
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + ((seed % 100) / 100) * 0.5
      const baseRadius = Math.sqrt(Math.max(1, count)) * (isEntity ? 38 : 30)
      const radius = baseRadius * 0.28 + ((Math.abs(seed) % 1000) / 1000) * baseRadius * 0.72
      wx = Math.cos(angle) * radius + ((seed % 200) - 100) * 0.5
      wy = Math.sin(angle) * radius + (((seed >> 8) % 200) - 100) * 0.5
    }

    const baseColor = TYPE_COLORS[node.kind] || DEFAULT_NODE_COLOR
    let heatVal = Math.sqrt(lc / maxLinkCount)
    if (hasRecency) {
      const ts = recencyTimes.get(node.id)
      heatVal = ts !== undefined ? (ts - minT) / (maxT - minT) : 0
    }
    const dotColor = enableClusters ? baseColor : heatColor(heatVal)

    // Official node sizing:
    // - Home memory constellation: 4 + sqrt(weight / maxWeight) * 9
    // - Entities view: 3 + sqrt(weight / maxWeight) * 11
    const rawR = isEntity
      ? 3 + Math.sqrt(weight / maxWeight) * 11
      : 4 + Math.sqrt(weight / maxWeight) * 9

    return {
      node,
      wx,
      wy,
      color: baseColor,
      heatColor: dotColor,
      rawR,
      linkCount: lc,
      weight,
      phase: ((Math.abs(seed) % 1000) / 1000) * Math.PI * 2,
    }
  })

  con.clusters = clusterOrder.map((key) => ({
    key,
    members: clusterMembers.get(key),
    color: TYPE_COLORS[key] || DEFAULT_NODE_COLOR,
    label: clusterLabelText(key),
  }))

  con.linksWithIndices = []
  con.linksByNode.clear()
  con.linkTypes.clear()

  for (let i = 0; i < rawEdges.length; i++) {
    const e = rawEdges[i]
    const ai = con.nodeIndexMap.get(e.source)
    const bi = con.nodeIndexMap.get(e.target)
    if (ai === undefined || bi === undefined || ai === bi) continue
    const type = String(e.linkType || (isEntity ? 'cooccurrence' : 'semantic')).toLowerCase()
    const color = LINK_TYPE_COLORS[type] || DEFAULT_NODE_COLOR
    const bridge =
      enableClusters &&
      (rawNodes[ai].kind || 'world') !== (rawNodes[bi].kind || 'world')
    const idx = con.linksWithIndices.length
    con.linksWithIndices.push({ a: ai, b: bi, color, type, bridge })
    con.linkTypes.add(type)
    if (!con.linksByNode.has(ai)) con.linksByNode.set(ai, [])
    if (!con.linksByNode.has(bi)) con.linksByNode.set(bi, [])
    con.linksByNode.get(ai).push(idx)
    con.linksByNode.get(bi).push(idx)
  }

  con.compactLabels = isEntity
  con.useClusterColors = enableClusters
  con.heatLegendLabel = hasRecency ? 'recency' : enableClusters ? null : 'links'
  con.heatLegendEndpoints = hasRecency
    ? [new Date(minT).toISOString().slice(0, 10), new Date(maxT).toISOString().slice(0, 10)]
    : null
  con.sizeLegendLabel = isEntity ? 'coocc' : null
  con.screenX = new Float32Array(con.preparedNodes.length)
  con.screenY = new Float32Array(con.preparedNodes.length)
  con.hoverIndex = -1
  con.prevHoverIndex = -2

  el('canvas-empty').classList.toggle('hidden', con.preparedNodes.length > 0)
  updateGraphCounter()
  fitCamera(true)
  ensureAnimationLoop()
}

function fitCamera(immediate = false) {
  if (con.preparedNodes.length === 0) {
    con.panX = con.targetPanX = 0
    con.panY = con.targetPanY = 0
    con.zoom = con.targetZoom = 0.6
    return
  }
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const n of con.preparedNodes) {
    if (n.wx < minX) minX = n.wx
    if (n.wx > maxX) maxX = n.wx
    if (n.wy < minY) minY = n.wy
    if (n.wy > maxY) maxY = n.wy
  }
  const spanX = Math.max(160, maxX - minX + 120)
  const spanY = Math.max(160, maxY - minY + 120)
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2
  const fitZoom = Math.max(
    0.15,
    Math.min(1.6, Math.min(con.W / spanX, con.H / spanY) * 0.82),
  )
  con.targetZoom = fitZoom
  con.targetPanX = -midX * fitZoom
  con.targetPanY = -midY * fitZoom
  if (immediate) {
    con.zoom = con.targetZoom
    con.panX = con.targetPanX
    con.panY = con.targetPanY
  }
}

// ---------------------------------------------------------------------------
// Constellation Canvas Frame Renderer (Official Hindsight visual language)
// ---------------------------------------------------------------------------

function drawNodeLabel(ctx, n, sx, sy, r, isHovered, force, isDark, zoom) {
  const fontSmall = '11px Inter, -apple-system, "Segoe UI", sans-serif'
  const text = n.node.label || n.node.id.slice(0, 12)

  if (zoom > 1.5 || isHovered) {
    const cardW = Math.min(220, 90 + zoom * 25)
    const textW = cardW - 16
    ctx.font = fontSmall
    const maxLines = isHovered ? 4 : Math.max(1, Math.min(3, Math.floor(zoom)))
    const lines = wrapTextLines(ctx, text, textW, maxLines)
    const cardH = 8 + lines.length * 15 + 8
    const cardX = sx - cardW / 2
    const cardY = sy + r + 5

    ctx.fillStyle = isHovered
      ? isDark
        ? '#1c1c1e'
        : '#f4f4f5'
      : isDark
        ? 'rgba(9,9,11,0.92)'
        : 'rgba(255,255,255,0.92)'
    ctx.beginPath()
    if (ctx.roundRect) ctx.roundRect(cardX, cardY, cardW, cardH, 6)
    else ctx.rect(cardX, cardY, cardW, cardH)
    ctx.fill()

    ctx.strokeStyle = isHovered
      ? n.heatColor
      : isDark
        ? 'rgba(63,63,70,0.5)'
        : 'rgba(212,212,216,0.7)'
    ctx.lineWidth = isHovered ? 1.5 : 0.6
    if (isHovered) {
      ctx.shadowColor = n.heatColor
      ctx.shadowBlur = 14
    }
    ctx.stroke()
    ctx.shadowBlur = 0

    ctx.font = fontSmall
    ctx.fillStyle = isHovered ? (isDark ? '#e4e4e7' : '#18181b') : '#71717a'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    for (let j = 0; j < lines.length; j++) {
      ctx.fillText(lines[j], cardX + 8, cardY + 8 + j * 15 + 11)
    }
  } else {
    ctx.font = fontSmall
    ctx.fillStyle = isHovered ? (isDark ? '#e4e4e7' : '#18181b') : isDark ? '#71717a' : '#71717a'
    ctx.globalAlpha = isHovered ? 1 : force ? 0.9 : Math.min(1, (zoom - 0.25) * 2.2)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    const shortLabel = text.length > 36 ? text.slice(0, 35) + '…' : text
    ctx.fillText(shortLabel, sx + r + 5, sy + 4)
    ctx.globalAlpha = 1
  }
}

function renderConstellationFrame(nowMs) {
  con.rafId = 0
  if (state.tab !== 'nebula') return

  const canvas = el('nebula-canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // Smooth pan/zoom interpolation
  con.panX = lerp(con.panX, con.targetPanX, 0.14)
  con.panY = lerp(con.panY, con.targetPanY, 0.14)
  con.zoom = lerp(con.zoom, con.targetZoom, 0.14)

  if (con.motionEnabled && con.lastFrameMs > 0) {
    con.clockSeconds += Math.min(0.1, (nowMs - con.lastFrameMs) / 1000)
  }
  con.lastFrameMs = nowMs
  const time = con.clockSeconds

  const { W, H, dpr, zoom, panX, panY, mouseX, mouseY } = con
  const cx = W / 2 + panX
  const cy = H / 2 + panY
  const margin = 60
  const isDark = kettu.theme.mode === 'dark'

  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.save()
  ctx.scale(dpr, dpr)

  // Clean official Hindsight surface background matching Kettu's theme
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg-surface').trim() ||
    (isDark ? '#09090b' : '#ffffff')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  const nodes = con.preparedNodes
  const screenX = con.screenX
  const screenY = con.screenY
  const visible = new Uint8Array(nodes.length)

  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    const driftX = DRIFT_AMP * Math.sin(time * 0.6 + n.phase)
    const driftY = DRIFT_AMP * Math.cos(time * 0.5 + n.phase * 1.3)
    const sx = cx + (n.wx + driftX) * zoom
    const sy = cy + (n.wy + driftY) * zoom
    screenX[i] = sx
    screenY[i] = sy
    visible[i] = sx > -margin && sx < W + margin && sy > -margin && sy < H + margin ? 1 : 0
  }

  // Hover hit test
  if (mouseX >= 0 && !con.isDragging) {
    let bestDist = zoom > 1.5 ? 60 : 28
    let bestIdx = -1
    for (let i = 0; i < nodes.length; i++) {
      if (!visible[i]) continue
      const dist = Math.hypot(mouseX - screenX[i], mouseY - screenY[i])
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = i
      }
    }
    con.hoverIndex = bestIdx
    canvas.style.cursor = bestIdx >= 0 ? 'pointer' : 'default'
    updateHoverTooltip(mouseX, mouseY)
  }

  const selectedIdx =
    state.selectedNodeId !== null && con.nodeIndexMap.has(state.selectedNodeId)
      ? con.nodeIndexMap.get(state.selectedNodeId)
      : -1
  const activeIdx = con.hoverIndex >= 0 ? con.hoverIndex : selectedIdx

  const activeLinks = new Set()
  if (activeIdx >= 0) {
    const list = con.linksByNode.get(activeIdx) || []
    for (const li of list) activeLinks.add(li)
  }

  // --- 1. Draw Curved Bézier Links + Traveling Light Beads ---
  let linksDrawn = 0
  if (activeIdx >= 0) {
    for (const li of activeLinks) {
      const link = con.linksWithIndices[li]
      const ax = screenX[link.a]
      const ay = screenY[link.a]
      const bx = screenX[link.b]
      const by = screenY[link.b]

      const midX = (ax + bx) / 2 + (by - ay) * 0.08
      const midY = (ay + by) / 2 - (bx - ax) * 0.08

      ctx.strokeStyle = link.color
      ctx.globalAlpha = 0.52
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(ax, ay)
      ctx.quadraticCurveTo(midX, midY, bx, by)
      ctx.stroke()

      // Glowing signal bead traveling outward from focused star
      const fromActive = link.a === activeIdx
      const raw = (time * 0.24 + (li % 13) / 13) % 1
      const u = fromActive ? raw : 1 - raw
      const iu = 1 - u
      const px = iu * iu * ax + 2 * iu * u * midX + u * u * bx
      const py = iu * iu * ay + 2 * iu * u * midY + u * u * by
      ctx.globalAlpha = 0.92 * (0.4 + 0.6 * Math.sin(u * Math.PI))
      ctx.fillStyle = link.color
      ctx.shadowColor = link.color
      ctx.shadowBlur = 7
      ctx.beginPath()
      ctx.arc(px, py, 2.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0
      linksDrawn++
    }
    ctx.globalAlpha = 1
  } else {
    const shimmer = 1 + 0.18 * Math.sin(time * 0.6)
    const baseAlpha = (0.06 + Math.min(zoom * 0.04, 0.1)) * shimmer
    const bridgeAlpha = 0.2 * shimmer

    for (let i = 0; i < con.linksWithIndices.length; i++) {
      const link = con.linksWithIndices[i]
      const ax = screenX[link.a]
      const ay = screenY[link.a]
      const bx = screenX[link.b]
      const by = screenY[link.b]
      if (
        (ax < -margin && bx < -margin) ||
        (ax > W + margin && bx > W + margin) ||
        (ay < -margin && by < -margin) ||
        (ay > H + margin && by > H + margin)
      ) {
        continue
      }
      ctx.strokeStyle = link.color
      ctx.globalAlpha = link.bridge ? bridgeAlpha : baseAlpha
      ctx.lineWidth = link.bridge ? 0.85 : 0.45

      const midX = (ax + bx) / 2 + (by - ay) * 0.08
      const midY = (ay + by) / 2 - (bx - ax) * 0.08
      ctx.beginPath()
      ctx.moveTo(ax, ay)
      ctx.quadraticCurveTo(midX, midY, bx, by)
      ctx.stroke()
      linksDrawn++
    }
    ctx.globalAlpha = 1
  }

  // --- 2. Draw Soft Translucent Cluster Glows (no closed border outline) ---
  if (con.clusters.length > 0) {
    ctx.save()
    ctx.lineJoin = 'round'
    const labelQueue = []
    for (const cluster of con.clusters) {
      const pts = []
      for (const idx of cluster.members) {
        if (idx < screenX.length) pts.push([screenX[idx], screenY[idx]])
      }
      if (pts.length === 0) continue

      let mx = 0
      let my = 0
      for (const [x, y] of pts) {
        mx += x
        my += y
      }
      mx /= pts.length
      my /= pts.length

      const pad = Math.max(6, Math.min(28, 22 * zoom))
      let reach = pad
      for (const [x, y] of pts) reach = Math.max(reach, Math.hypot(x - mx, y - my) + pad)

      const glow = ctx.createRadialGradient(mx, my, 0, mx, my, reach)
      glow.addColorStop(0, hexToRgba(cluster.color, isDark ? 0.2 : 0.15))
      glow.addColorStop(1, hexToRgba(cluster.color, 0))
      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(mx, my, reach, 0, Math.PI * 2)
      ctx.fill()

      if (cluster.label && zoom > 0.15) {
        labelQueue.push({
          text: cluster.label,
          color: cluster.color,
          x: mx,
          y: my,
          size: cluster.members.length,
          hovered: activeIdx >= 0 && cluster.members.includes(activeIdx),
        })
      }
    }

    // Centered map-style cluster names with background halo
    labelQueue.sort((p, q) => Number(q.hovered) - Number(p.hovered) || q.size - p.size)
    const placed = []
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const l of labelQueue) {
      const fontPx = Math.round(Math.min(14, 11 + Math.sqrt(l.size) / 4))
      ctx.font = `600 ${fontPx}px Inter, -apple-system, "Segoe UI", sans-serif`
      const w = ctx.measureText(l.text).width + 10
      const h = fontPx + 6
      const box = [l.x - w / 2, l.y - h / 2, w, h]
      const overlaps = placed.some(
        ([x, y, bw, bh]) =>
          box[0] < x + bw && x < box[0] + w && box[1] < y + bh && y < box[1] + h,
      )
      if (overlaps && !l.hovered) continue
      placed.push(box)
      ctx.strokeStyle = isDark ? 'rgba(9,9,11,0.85)' : 'rgba(255,255,255,0.92)'
      ctx.lineWidth = 4
      ctx.strokeText(l.text, l.x, l.y)
      ctx.fillStyle = l.color
      ctx.fillText(l.text, l.x, l.y)
    }
    ctx.restore()
  }

  // --- 3. Draw Twinkling Stars & Deconflicted Labels ---
  const GRID_CELL = con.compactLabels ? 28 : 90
  const labelGrid = new Set()
  const canPlace = (lx, ly, lw, lh) => {
    const c0 = Math.floor(lx / GRID_CELL)
    const c1 = Math.floor((lx + lw) / GRID_CELL)
    const r0 = Math.floor(ly / GRID_CELL)
    const r1 = Math.floor((ly + lh) / GRID_CELL)
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        if (labelGrid.has(c + ',' + r)) return false
      }
    }
    return true
  }
  const claim = (lx, ly, lw, lh) => {
    const c0 = Math.floor(lx / GRID_CELL)
    const c1 = Math.floor((lx + lw) / GRID_CELL)
    const r0 = Math.floor(ly / GRID_CELL)
    const r1 = Math.floor((ly + lh) / GRID_CELL)
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        labelGrid.add(c + ',' + r)
      }
    }
  }

  let labelsShown = 0
  let visibleCount = 0
  const order = []
  for (let i = 0; i < nodes.length; i++) {
    if (!visible[i]) continue
    if (i === activeIdx) continue
    order.push(i)
  }
  if (activeIdx >= 0 && visible[activeIdx]) order.push(activeIdx)

  for (const i of order) {
    const n = nodes[i]
    const sx = screenX[i]
    const sy = screenY[i]
    visibleCount++

    const isFocused = i === activeIdx
    const isNeighbor =
      activeLinks.size > 0 &&
      (con.linksByNode.get(i) || []).some((li) => activeLinks.has(li))

    const pulse = 1 + 0.13 * Math.sin(time * 1.05 + n.phase)
    const r = Math.max(1.8, n.rawR * pulse * Math.min(zoom, 1.85))
    const twinkleAlpha = 0.82 + 0.18 * Math.sin(time * 1.4 + n.phase * 2.1)
    const baseAlpha = (0.48 + Math.min(n.linkCount * 0.03, 0.48)) * twinkleAlpha

    ctx.beginPath()
    ctx.arc(sx, sy, r, 0, Math.PI * 2)
    ctx.fillStyle = n.heatColor
    ctx.globalAlpha = isFocused ? 1 : isNeighbor ? 0.95 : activeIdx >= 0 ? 0.08 : baseAlpha

    if (isFocused || isNeighbor) {
      ctx.shadowColor = n.heatColor
      ctx.shadowBlur = isFocused ? 18 : 9
    }
    ctx.fill()

    // Radiant twinkling halo on hub stars
    if (n.linkCount > 3 && !isFocused && activeIdx < 0) {
      const twinkle = 1 + 0.25 * Math.sin(time * 0.9 + n.phase * 1.7)
      ctx.beginPath()
      ctx.arc(sx, sy, r * 2.1, 0, Math.PI * 2)
      ctx.fillStyle = n.heatColor
      ctx.globalAlpha = (0.06 + Math.min(n.linkCount * 0.005, 0.08)) * twinkle
      ctx.fill()
    }

    ctx.shadowBlur = 0
    ctx.globalAlpha = 1

    if (isFocused) {
      drawNodeLabel(ctx, n, sx, sy, r, true, true, isDark, zoom)
      labelsShown++
    } else if (zoom > 1.5) {
      const cardW = Math.min(200, 90 + zoom * 25)
      const cardH = 48
      if (canPlace(sx - cardW / 2, sy + r + 5, cardW, cardH)) {
        claim(sx - cardW / 2, sy + r + 5, cardW, cardH)
        drawNodeLabel(ctx, n, sx, sy, r, false, isNeighbor, isDark, zoom)
        labelsShown++
      }
    } else if (con.compactLabels || zoom > 0.45 || isNeighbor) {
      const lw = con.compactLabels ? 62 : 155
      const lh = con.compactLabels ? 12 : 16
      if (canPlace(sx + r + 5, sy - 8, lw, lh)) {
        claim(sx + r + 5, sy - 8, lw, lh)
        drawNodeLabel(ctx, n, sx, sy, r, false, isNeighbor, isDark, zoom)
        labelsShown++
      }
    }
  }

  // --- 4. Official Hindsight Minimal HUD & Legends ---
  const s = t()
  const mono = '11px "SF Mono", "Fira Code", Consolas, monospace'
  const bold = '600 10px Inter, -apple-system, "Segoe UI", sans-serif'

  // Top-left instructions
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.font = mono
  ctx.fillStyle = isDark ? '#52525b' : '#a1a1aa'
  ctx.fillText(s.instructions, 14, 20)

  // Top-left heat gradient legend (Entities or single-type filter)
  let nextLegendY = 40
  if (con.heatLegendLabel) {
    ctx.font = bold
    ctx.fillStyle = isDark ? '#a1a1aa' : '#52525b'
    ctx.fillText(
      con.heatLegendLabel === 'recency' ? s.legendRecency : s.legendLinks,
      14,
      nextLegendY,
    )
    const [lo, hi] = con.heatLegendEndpoints || [s.legendFew, s.legendMany]
    ctx.font = mono
    const gradW = Math.max(88, ctx.measureText(lo).width + ctx.measureText(hi).width + 16)
    for (let gx = 0; gx < gradW; gx++) {
      ctx.fillStyle = heatColor(gx / gradW)
      ctx.fillRect(14 + gx, nextLegendY + 6, 1, 6)
    }
    ctx.fillStyle = isDark ? '#a1a1aa' : '#71717a'
    ctx.fillText(lo, 14, nextLegendY + 24)
    ctx.textAlign = 'right'
    ctx.fillText(hi, 14 + gradW, nextLegendY + 24)
    ctx.textAlign = 'left'
    nextLegendY += 44
  }

  // Top-left node-size legend (Entities mode)
  if (con.sizeLegendLabel) {
    ctx.font = bold
    ctx.fillStyle = isDark ? '#a1a1aa' : '#52525b'
    ctx.fillText(s.legendCoocc, 14, nextLegendY)
    ctx.font = mono
    ctx.fillStyle = isDark ? '#a1a1aa' : '#71717a'
    ctx.fillText(s.legendFew, 14, nextLegendY + 17)
    const fewW = ctx.measureText(s.legendFew).width
    const startX = 14 + fewW + 10
    ctx.fillStyle = isDark ? '#a1a1aa' : '#52525b'
    for (const [dx, rad] of [
      [2, 2.2],
      [14, 4.2],
      [30, 6.2],
    ]) {
      ctx.beginPath()
      ctx.arc(startX + dx, nextLegendY + 13, rad, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = isDark ? '#a1a1aa' : '#71717a'
    ctx.fillText(s.legendMany, startX + 44, nextLegendY + 17)
  }

  // Bottom-left HUD stats
  ctx.textAlign = 'left'
  ctx.font = mono
  ctx.fillStyle = '#71717a'
  ctx.fillText(
    s.hudStats(nodes.length, visibleCount, labelsShown, linksDrawn, zoom.toFixed(2)),
    14,
    H - 12,
  )

  // Bottom-right link type legend
  ctx.textAlign = 'right'
  ctx.font = bold
  let legendX = W - 14
  const linkLabels = {
    semantic: s.linkSemantic,
    temporal: s.linkTemporal,
    entity: s.linkEntity,
    causal: s.linkCausal,
    cooccurrence: s.linkCoocc,
  }
  for (const [type, color] of Object.entries(LINK_TYPE_COLORS).reverse()) {
    if (!con.linkTypes.has(type)) continue
    const label = linkLabels[type] || type
    const tw = ctx.measureText(label).width
    ctx.fillStyle = isDark ? '#a1a1aa' : '#52525b'
    ctx.fillText(label, legendX, H - 12)
    legendX -= tw + 5
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(legendX, H - 15, 3, 0, Math.PI * 2)
    ctx.fill()
    legendX -= 14
  }

  ctx.restore()

  // Keep running smooth 60fps loop while visible
  con.rafId = requestAnimationFrame(renderConstellationFrame)
}

function ensureAnimationLoop() {
  if (!con.rafId && state.tab === 'nebula') {
    con.lastFrameMs = performance.now()
    con.rafId = requestAnimationFrame(renderConstellationFrame)
  }
}

function resizeCanvas() {
  const stage = el('canvas-stage')
  const canvas = el('nebula-canvas')
  const rect = stage.getBoundingClientRect()
  if (rect.width < 10 || rect.height < 10) return
  con.W = rect.width
  con.H = rect.height
  con.dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.floor(rect.width * con.dpr)
  canvas.height = Math.floor(rect.height * con.dpr)
}

// ---------------------------------------------------------------------------
// Safe DOM Hover Tooltip (official Hindsight metadata card style, zero raw innerHTML)
// ---------------------------------------------------------------------------

function updateHoverTooltip(mx, my) {
  const tip = el('hover-tooltip')
  const idx = con.hoverIndex
  if (idx < 0 || con.isDragging) {
    tip.classList.add('hidden')
    con.prevHoverIndex = -1
    return
  }
  const item = con.preparedNodes[idx]
  if (!item) {
    tip.classList.add('hidden')
    return
  }

  if (idx !== con.prevHoverIndex) {
    con.prevHoverIndex = idx
    const node = item.node
    const s = t()
    tip.replaceChildren()

    // Header row: type badge + links count
    const head = document.createElement('div')
    head.className = 'tooltip-head'
    const badge = document.createElement('span')
    badge.className = 'tooltip-badge'
    badge.style.color = item.heatColor
    badge.style.background = hexToRgba(item.color, 0.14)
    badge.textContent = clusterLabelText(node.kind || 'world')
    const links = document.createElement('span')
    links.className = 'tooltip-links'
    links.textContent =
      node.kind === 'entity'
        ? `${s.mentions(node.mentionCount || 1)} · ${s.linksWord(item.linkCount)}`
        : s.linksWord(item.linkCount)
    head.append(badge, links)
    tip.append(head)

    // Body text
    const body = document.createElement('div')
    body.className = 'tooltip-body'
    body.textContent = node.text || node.label || node.id
    tip.append(body)

    // Compact metadata rows
    const rows = []
    if (node.context) rows.push(['Context', node.context])
    if (node.date) rows.push(['Date', String(node.date).slice(0, 16).replace('T', ' ')])
    if (rows.length > 0) {
      const grid = document.createElement('div')
      grid.className = 'tooltip-grid'
      for (const [k, v] of rows) {
        const row = document.createElement('div')
        row.className = 'tooltip-row'
        const rk = document.createElement('span')
        rk.className = 'tooltip-key'
        rk.textContent = k
        const rv = document.createElement('span')
        rv.className = 'tooltip-val'
        rv.textContent = v
        row.append(rk, rv)
        grid.append(row)
      }
      tip.append(grid)
    }

    // Entities / Tags chips
    const chips = []
    if (typeof node.entities === 'string' && node.entities.trim()) {
      for (const ent of node.entities.split(',')) {
        if (ent.trim()) chips.push(ent.trim())
      }
    }
    if (Array.isArray(node.tags)) {
      for (const tag of node.tags) chips.push('#' + tag)
    }
    if (chips.length > 0) {
      const chipRow = document.createElement('div')
      chipRow.className = 'tooltip-chips'
      for (const c of chips.slice(0, 6)) {
        const span = document.createElement('span')
        span.className = 'tooltip-chip'
        span.textContent = c
        chipRow.append(span)
      }
      tip.append(chipRow)
    }
  }

  tip.classList.remove('hidden')
  const tipW = tip.offsetWidth || 260
  const tipH = tip.offsetHeight || 90
  const tx = mx + 18 + tipW > con.W ? Math.max(8, mx - tipW - 16) : mx + 18
  const ty = Math.min(con.H - tipH - 12, Math.max(8, my + 14))
  tip.style.left = tx + 'px'
  tip.style.top = ty + 'px'
}

// ---------------------------------------------------------------------------
// Node Inspector Drawer
// ---------------------------------------------------------------------------

function selectNodeByIndex(idx) {
  const item = idx >= 0 ? con.preparedNodes[idx] : null
  const node = item ? item.node : null
  state.selectedNodeId = node ? node.id : null
  state.selectedDetail = null
  const inspector = el('inspector')
  if (!node) {
    inspector.classList.add('hidden')
    return
  }

  inspector.classList.remove('hidden')
  renderInspector(item, null)

  kettu.postMessage({
    type: 'inspect_node',
    bankId: state.activeBankId,
    nodeId: node.id,
    kind: node.kind === 'entity' ? 'entity' : 'memory',
  })
}

function renderInspector(item, detail) {
  const node = item.node
  const s = t()
  const badge = el('inspector-kind')
  badge.className = 'kind-badge ' + (node.kind || 'world')
  badge.textContent = clusterLabelText(node.kind || 'world')

  el('inspector-date').textContent =
    detail && (detail.mentioned_at || detail.date || detail.last_seen)
      ? String(detail.mentioned_at || detail.date || detail.last_seen).slice(0, 10)
      : node.date
        ? String(node.date).slice(0, 10)
        : ''

  if (node.kind === 'entity') {
    el('inspector-title').textContent = (detail && detail.canonical_name) || node.label
    const obsList = detail && Array.isArray(detail.observations) ? detail.observations : []
    el('inspector-text').textContent =
      obsList.length > 0
        ? obsList.map((o) => '• ' + o.text).join('\n\n')
        : s.mentions(node.mentionCount || 1)
  } else {
    el('inspector-title').textContent = node.label
    el('inspector-text').textContent = (detail && detail.text) || node.text || node.label
  }

  const metaList = el('inspector-meta-list')
  metaList.replaceChildren()
  const metaPairs = [['ID', node.id]]
  if (detail && detail.context) metaPairs.push(['Context', String(detail.context)])
  else if (node.context) metaPairs.push(['Context', String(node.context)])
  if (detail && detail.document_id) metaPairs.push(['Document', String(detail.document_id)])
  if (node.kind === 'entity') {
    metaPairs.push(['Mentions', String((detail && detail.mention_count) || node.mentionCount || 1)])
  }
  for (const [k, v] of metaPairs) {
    const dt = document.createElement('dt')
    dt.textContent = k
    const dd = document.createElement('dd')
    dd.textContent = v
    metaList.append(dt, dd)
  }
  el('inspector-meta-block').classList.toggle('hidden', metaPairs.length === 0)

  const tagsBox = el('inspector-tags')
  tagsBox.replaceChildren()
  const chips = []
  const rawTags = (detail && Array.isArray(detail.tags) ? detail.tags : node.tags) || []
  for (const tag of rawTags) chips.push('#' + tag)
  if (detail && Array.isArray(detail.entities)) {
    for (const ent of detail.entities) {
      chips.push(String(typeof ent === 'string' ? ent : ent.name || ent.text || ''))
    }
  } else if (typeof node.entities === 'string' && node.entities.trim()) {
    for (const ent of node.entities.split(',')) {
      if (ent.trim()) chips.push(ent.trim())
    }
  }
  for (const text of chips.filter(Boolean).slice(0, 18)) {
    const span = document.createElement('span')
    span.className = 'chip'
    span.textContent = text
    tagsBox.append(span)
  }
  el('inspector-tags-block').classList.toggle('hidden', chips.length === 0)

  // Connected neighbor stars
  const nodeIdx = con.nodeIndexMap.get(node.id)
  const linkIdxs = nodeIdx !== undefined ? con.linksByNode.get(nodeIdx) || [] : []
  const neighborSet = new Set()
  for (const li of linkIdxs) {
    const lnk = con.linksWithIndices[li]
    const other = lnk.a === nodeIdx ? lnk.b : lnk.a
    neighborSet.add(other)
  }
  const neighborsBox = el('inspector-neighbors')
  neighborsBox.replaceChildren()
  for (const nIdx of Array.from(neighborSet).slice(0, 12)) {
    const target = con.preparedNodes[nIdx]
    if (!target) continue
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'neighbor-btn'
    const dot = document.createElement('span')
    dot.className = 'swatch'
    dot.style.background = target.heatColor
    const lbl = document.createElement('span')
    lbl.className = 'neighbor-label'
    lbl.textContent = target.node.label
    btn.append(dot, lbl)
    btn.onclick = () => selectNodeByIndex(nIdx)
    neighborsBox.append(btn)
  }
  el('inspector-neighbors-block').classList.toggle('hidden', neighborSet.size === 0)

  const canInvalidate = node.kind === 'world' || node.kind === 'experience'
  el('inspector-invalidate').classList.toggle('hidden', !canInvalidate)
}

// ---------------------------------------------------------------------------
// Mental Models Studio
// ---------------------------------------------------------------------------

function renderModelsList() {
  const list = el('models-list')
  list.replaceChildren()
  const q = state.modelFilter.trim().toLowerCase()
  const filtered = state.mentalModels.filter((m) => {
    if (!q) return true
    return (
      String(m.name || '').toLowerCase().includes(q) ||
      String(m.source_query || '').toLowerCase().includes(q) ||
      (Array.isArray(m.tags) && m.tags.some((tag) => String(tag).toLowerCase().includes(q)))
    )
  })

  if (filtered.length === 0) {
    const p = document.createElement('p')
    p.className = 'field-caption'
    p.style.padding = '12px'
    p.textContent = t().noModelsMatch
    list.append(p)
    return
  }

  for (const m of filtered) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'model-item' + (m.id === state.selectedModelId ? ' active' : '')
    const top = document.createElement('div')
    top.className = 'model-item-top'
    const name = document.createElement('span')
    name.className = 'model-item-name'
    name.textContent = m.name || m.id
    top.append(name)

    const status = document.createElement('span')
    const hasContent = Boolean((m.content && String(m.content).trim()) || m.last_refreshed_at)
    status.className = 'kind-badge ' + (m.is_stale ? 'stale' : hasContent ? 'fresh' : '')
    status.textContent = m.is_stale ? t().stale : hasContent ? t().upToDate : t().unbuilt
    top.append(status)

    const query = document.createElement('span')
    query.className = 'model-item-query'
    query.textContent = m.source_query || ''

    btn.append(top, query)
    btn.onclick = () => {
      state.selectedModelId = m.id
      renderModelsList()
      renderSelectedModel()
      if (!m.content || !m.source_query) {
        kettu.postMessage({
          type: 'get_mental_model',
          bankId: state.activeBankId,
          modelId: m.id,
        })
      }
    }
    list.append(btn)
  }
}

function renderSelectedModel() {
  const model = state.mentalModels.find((m) => m.id === state.selectedModelId) || null
  el('model-empty').classList.toggle('hidden', Boolean(model))
  el('model-article').classList.toggle('hidden', !model)
  if (!model) return

  const s = t()
  el('model-name').textContent = model.name || model.id
  const badge = el('model-status-badge')
  const hasContent = Boolean((model.content && String(model.content).trim()) || model.last_refreshed_at)
  badge.className = 'kind-badge ' + (model.is_stale ? 'stale' : hasContent ? 'fresh' : '')
  badge.textContent = model.is_stale ? s.stale : hasContent ? s.upToDate : s.unbuilt

  el('model-refreshed').textContent = model.last_refreshed_at
    ? s.refreshedAt(String(model.last_refreshed_at).slice(0, 16).replace('T', ' '))
    : ''

  el('model-query-text').textContent = model.source_query || '—'

  const tagsEl = el('model-tags')
  tagsEl.replaceChildren()
  if (Array.isArray(model.tags)) {
    for (const tag of model.tags) {
      const chip = document.createElement('span')
      chip.className = 'chip'
      chip.textContent = '#' + tag
      tagsEl.append(chip)
    }
  }

  const contentEl = el('model-content')
  if (model.content && String(model.content).trim()) {
    renderSafeMarkdown(contentEl, model.content)
  } else {
    contentEl.replaceChildren()
    const p = document.createElement('p')
    p.className = 'field-caption'
    p.textContent = s.noContentYet
    contentEl.append(p)
  }
}

function openModelDialog(model) {
  state.editingModelId = model ? model.id : null
  el('model-dialog-title').textContent = model ? t().editModelTitle : t().newModelTitle
  el('dlg-model-name').value = model ? model.name || '' : ''
  el('dlg-model-query').value = model ? model.source_query || '' : ''
  el('dlg-model-tags').value = model && Array.isArray(model.tags) ? model.tags.join(', ') : ''
  el('dlg-model-auto').checked = Boolean(
    model && model.trigger && model.trigger.refresh_after_consolidation,
  )
  el('model-dialog').showModal()
}

function openConfirmDialog(title, message, onConfirm) {
  el('confirm-title').textContent = title
  el('confirm-message').textContent = message
  state.confirmAction = onConfirm
  el('confirm-dialog').showModal()
}

// ---------------------------------------------------------------------------
// Tab switching & Bank selector
// ---------------------------------------------------------------------------

function switchTab(tab) {
  state.tab = tab
  for (const btn of document.querySelectorAll('.tab-btn')) {
    const active = btn.dataset.tab === tab
    btn.classList.toggle('active', active)
    btn.setAttribute('aria-selected', String(active))
  }
  el('panel-nebula').classList.toggle('active', tab === 'nebula')
  el('panel-models').classList.toggle('active', tab === 'models')
  el('panel-reflect').classList.toggle('active', tab === 'reflect')

  if (tab === 'nebula') {
    requestAnimationFrame(() => {
      resizeCanvas()
      ensureAnimationLoop()
    })
  }
}

function renderBankSelect() {
  const select = el('bank-select')
  select.replaceChildren()
  for (const b of state.banks) {
    const opt = document.createElement('option')
    opt.value = b.bank_id
    opt.textContent = b.fact_count > 0 ? `${b.bank_id} (${b.fact_count})` : b.bank_id
    if (b.bank_id === state.activeBankId) opt.selected = true
    select.append(opt)
  }
}

function requestFullRefresh() {
  setStatusPill(t().loading)
  hideBanner()
  kettu.postMessage({
    type: 'init',
    bankId: state.activeBankId || undefined,
    graphMode: state.graphMode,
    factType: state.factType,
    q: state.searchQ,
    limit: 200,
  })
}

function requestGraphReload() {
  setStatusPill(t().loading)
  kettu.postMessage({
    type: 'load_graph',
    bankId: state.activeBankId || undefined,
    graphMode: state.graphMode,
    factType: state.factType,
    q: state.searchQ,
    limit: 200,
  })
}

// ---------------------------------------------------------------------------
// Host message listener (`ui.postMessage` -> `kettu.onMessage`)
// ---------------------------------------------------------------------------

kettu.onMessage((msg) => {
  if (!msg || typeof msg !== 'object') return

  if (msg.type === 'config_error' || msg.type === 'error') {
    setStatusPill(t().disconnected, 'err')
    showBanner(msg.message || 'Request failed.', true, true)
    if (state.reflectRunning) {
      state.reflectRunning = false
      el('reflect-submit').disabled = false
      el('reflect-submit').textContent = t().runReflect
    }
    return
  }

  if (msg.type === 'state') {
    if (msg.warning) showBanner(msg.warning, false, true)
    else hideBanner()

    state.activeBankId = msg.activeBankId || ''
    state.banks = Array.isArray(msg.banks) ? msg.banks : []
    state.stats = msg.stats || null
    state.mentalModels = Array.isArray(msg.mentalModels) ? msg.mentalModels : []
    if (!state.mentalModels.some((m) => m.id === state.selectedModelId)) {
      state.selectedModelId = state.mentalModels[0] ? state.mentalModels[0].id : null
    }

    renderBankSelect()
    const totalNodes =
      state.stats && typeof state.stats.total_nodes === 'number'
        ? state.stats.total_nodes
        : msg.graph && typeof msg.graph.totalNodes === 'number'
          ? msg.graph.totalNodes
          : 0
    setStatusPill(t().connected(totalNodes), 'ok')

    if (msg.graph) {
      loadGraphIntoConstellation(msg.graph)
    }
    renderModelsList()
    renderSelectedModel()
    return
  }

  if (msg.type === 'graph_data') {
    hideBanner()
    state.stats = msg.stats || state.stats
    const totalNodes =
      state.stats && typeof state.stats.total_nodes === 'number'
        ? state.stats.total_nodes
        : msg.graph.totalNodes || 0
    setStatusPill(t().connected(totalNodes), 'ok')
    selectNodeByIndex(-1)
    loadGraphIntoConstellation(msg.graph)
    return
  }

  if (msg.type === 'node_detail') {
    const idx =
      state.selectedNodeId && con.nodeIndexMap.has(state.selectedNodeId)
        ? con.nodeIndexMap.get(state.selectedNodeId)
        : -1
    if (idx >= 0) {
      state.selectedDetail = msg.detail
      renderInspector(con.preparedNodes[idx], msg.detail)
    }
    return
  }

  if (msg.type === 'memory_invalidated') {
    selectNodeByIndex(-1)
    requestGraphReload()
    return
  }

  if (msg.type === 'mental_model_detail') {
    if (msg.model && msg.model.id) {
      const idx = state.mentalModels.findIndex((m) => m.id === msg.model.id)
      if (idx !== -1) state.mentalModels[idx] = { ...state.mentalModels[idx], ...msg.model }
      else state.mentalModels.push(msg.model)
      renderModelsList()
      if (state.selectedModelId === msg.model.id) renderSelectedModel()
    }
    return
  }

  if (
    msg.type === 'mental_models_data' ||
    msg.type === 'mental_model_saved' ||
    msg.type === 'mental_model_deleted'
  ) {
    state.mentalModels = Array.isArray(msg.mentalModels) ? msg.mentalModels : []
    if (msg.created && msg.created.id) {
      state.selectedModelId = msg.created.id
    } else if (!state.mentalModels.some((m) => m.id === state.selectedModelId)) {
      state.selectedModelId = state.mentalModels[0] ? state.mentalModels[0].id : null
    }
    renderModelsList()
    renderSelectedModel()
    return
  }

  if (msg.type === 'mental_model_refreshed') {
    const btn = el('btn-model-refresh')
    btn.textContent = t().refreshing
    setTimeout(() => {
      btn.textContent = t().refresh
      kettu.postMessage({ type: 'list_mental_models', bankId: state.activeBankId })
    }, 2200)
    return
  }

  if (msg.type === 'reflect_result') {
    state.reflectRunning = false
    el('reflect-submit').disabled = false
    el('reflect-submit').textContent = t().runReflect

    el('reflect-placeholder').classList.add('hidden')
    el('reflect-result').classList.remove('hidden')
    el('reflect-meta-badge').textContent = `${msg.bankId} · ${msg.budget}`

    const usage = msg.result && msg.result.usage
    el('reflect-meta-usage').textContent =
      usage && typeof usage.total_tokens === 'number' ? `${usage.total_tokens} tokens` : ''

    const md = el('reflect-markdown')
    if (msg.result && msg.result.abstained) {
      renderSafeMarkdown(md, t().abstained)
    } else {
      renderSafeMarkdown(md, (msg.result && msg.result.text) || '')
    }

    const basedOn = msg.result && msg.result.basedOn ? msg.result.basedOn : {}
    const facts = Array.isArray(basedOn.memories) ? basedOn.memories : []
    const models = Array.isArray(basedOn.mental_models) ? basedOn.mental_models : []
    const totalEvidence = facts.length + models.length
    const evBox = el('reflect-evidence')
    evBox.classList.toggle('hidden', totalEvidence === 0)
    el('reflect-evidence-summary').textContent = t().supportingMemories(totalEvidence)
    const evList = el('reflect-evidence-list')
    evList.replaceChildren()
    for (const m of models) {
      const div = document.createElement('div')
      div.className = 'evidence-item'
      const preview = String(m.text || m.id || '').slice(0, 260)
      div.textContent = `[mental-model: ${m.id || ''}] ${preview}${String(m.text || '').length > 260 ? '…' : ''}`
      evList.append(div)
    }
    for (const f of facts) {
      const div = document.createElement('div')
      div.className = 'evidence-item'
      div.textContent = `[${f.type || 'fact'}] ${f.text || ''}`
      evList.append(div)
    }
  }
})

// ---------------------------------------------------------------------------
// DOM & Canvas Event Bindings
// ---------------------------------------------------------------------------

for (const btn of document.querySelectorAll('.tab-btn')) {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab))
}

el('bank-select').addEventListener('change', (e) => {
  state.activeBankId = e.target.value
  selectNodeByIndex(-1)
  requestFullRefresh()
})

el('btn-refresh').addEventListener('click', () => requestFullRefresh())
el('banner-retry').addEventListener('click', () => requestFullRefresh())

for (const btn of document.querySelectorAll('.seg-btn')) {
  btn.addEventListener('click', () => {
    state.graphMode = btn.dataset.graphMode
    for (const b of document.querySelectorAll('.seg-btn')) {
      b.classList.toggle('active', b === btn)
    }
    el('type-filters').classList.toggle('hidden', state.graphMode === 'entity')
    el('graph-search-form').classList.toggle('hidden', state.graphMode === 'entity')
    requestGraphReload()
  })
}

for (const btn of document.querySelectorAll('.pill-btn')) {
  btn.addEventListener('click', () => {
    state.factType = btn.dataset.factType || ''
    for (const b of document.querySelectorAll('.pill-btn')) {
      b.classList.toggle('active', b === btn)
    }
    requestGraphReload()
  })
}

el('graph-search-form').addEventListener('submit', (e) => {
  e.preventDefault()
  state.searchQ = el('graph-search-input').value.trim()
  requestGraphReload()
})

el('toggle-motion').addEventListener('click', () => {
  con.motionEnabled = !con.motionEnabled
  el('toggle-motion').textContent = con.motionEnabled ? '⏸' : '▶'
})

el('zoom-in').addEventListener('click', () => {
  con.targetZoom = Math.min(6, con.targetZoom * 1.25)
})

el('zoom-out').addEventListener('click', () => {
  con.targetZoom = Math.max(0.08, con.targetZoom / 1.25)
})

el('zoom-fit').addEventListener('click', () => {
  fitCamera(false)
})

el('inspector-close').addEventListener('click', () => selectNodeByIndex(-1))

el('inspector-reflect').addEventListener('click', () => {
  const idx =
    state.selectedNodeId && con.nodeIndexMap.has(state.selectedNodeId)
      ? con.nodeIndexMap.get(state.selectedNodeId)
      : -1
  if (idx < 0) return
  const node = con.preparedNodes[idx].node
  const topic = node.label || node.text || ''
  switchTab('reflect')
  el('reflect-query').value =
    lang === 'zh'
      ? `请结合全部记忆，归纳与「${topic}」相关的背景、演进与关键结论。`
      : `Synthesize everything known across memory about "${topic}", including context and key conclusions.`
  el('reflect-query').focus()
})

el('inspector-invalidate').addEventListener('click', () => {
  const idx =
    state.selectedNodeId && con.nodeIndexMap.has(state.selectedNodeId)
      ? con.nodeIndexMap.get(state.selectedNodeId)
      : -1
  if (idx < 0) return
  const node = con.preparedNodes[idx].node
  openConfirmDialog(t().invalidateConfirmTitle, t().invalidateConfirmMsg, () => {
    kettu.postMessage({
      type: 'invalidate_memory',
      bankId: state.activeBankId,
      memoryId: node.id,
    })
  })
})

// Official Constellation Canvas interactions (cursor-anchored zoom, smooth pan, click-to-inspect)
const canvas = el('nebula-canvas')

canvas.addEventListener('pointerdown', (e) => {
  con.isDragging = true
  con.dragStartX = e.clientX
  con.dragStartY = e.clientY
  con.panStartX = con.panX
  con.panStartY = con.panY
  canvas.classList.add('dragging')
  el('hover-tooltip').classList.add('hidden')
  canvas.setPointerCapture(e.pointerId)
})

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect()
  con.mouseX = e.clientX - rect.left
  con.mouseY = e.clientY - rect.top
  if (con.isDragging) {
    con.targetPanX = con.panStartX + (e.clientX - con.dragStartX)
    con.targetPanY = con.panStartY + (e.clientY - con.dragStartY)
  }
})

canvas.addEventListener('pointerup', (e) => {
  if (con.isDragging) {
    const dx = Math.abs(e.clientX - con.dragStartX)
    const dy = Math.abs(e.clientY - con.dragStartY)
    if (dx < 4 && dy < 4) {
      selectNodeByIndex(con.hoverIndex)
    }
  }
  con.isDragging = false
  canvas.classList.remove('dragging')
})

canvas.addEventListener('pointerleave', () => {
  con.mouseX = -1
  con.mouseY = -1
  con.isDragging = false
  con.hoverIndex = -1
  canvas.classList.remove('dragging')
  el('hover-tooltip').classList.add('hidden')
})

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    const factor = e.deltaY > 0 ? 0.9 : 1.1
    const nextZoom = Math.max(0.05, Math.min(8, con.targetZoom * factor))
    const rect = canvas.getBoundingClientRect()
    const mx = e.clientX - rect.left - con.W / 2
    const my = e.clientY - rect.top - con.H / 2
    const wx = (mx - con.panX) / con.zoom
    const wy = (my - con.panY) / con.zoom
    con.zoom = con.targetZoom = nextZoom
    con.panX = con.targetPanX = mx - wx * nextZoom
    con.panY = con.targetPanY = my - wy * nextZoom
  },
  { passive: false },
)

// Mental model actions
el('models-filter').addEventListener('input', (e) => {
  state.modelFilter = e.target.value
  renderModelsList()
})

el('btn-new-model').addEventListener('click', () => openModelDialog(null))
el('btn-new-model-empty').addEventListener('click', () => openModelDialog(null))

el('btn-model-edit').addEventListener('click', () => {
  const model = state.mentalModels.find((m) => m.id === state.selectedModelId)
  if (model) openModelDialog(model)
})

el('btn-model-refresh').addEventListener('click', () => {
  if (!state.selectedModelId) return
  kettu.postMessage({
    type: 'refresh_mental_model',
    bankId: state.activeBankId,
    modelId: state.selectedModelId,
  })
})

el('btn-model-delete').addEventListener('click', () => {
  const model = state.mentalModels.find((m) => m.id === state.selectedModelId)
  if (!model) return
  openConfirmDialog(t().deleteModelTitle, t().deleteModelMsg(model.name || model.id), () => {
    kettu.postMessage({
      type: 'delete_mental_model',
      bankId: state.activeBankId,
      modelId: model.id,
    })
  })
})

el('model-dialog-close').addEventListener('click', () => el('model-dialog').close())
el('model-dialog-cancel').addEventListener('click', () => el('model-dialog').close())

el('model-form').addEventListener('submit', (e) => {
  e.preventDefault()
  const name = el('dlg-model-name').value.trim()
  const sourceQuery = el('dlg-model-query').value.trim()
  const tags = el('dlg-model-tags')
    .value.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const refreshAfterConsolidation = el('dlg-model-auto').checked
  if (!name || !sourceQuery) return

  if (state.editingModelId) {
    kettu.postMessage({
      type: 'update_mental_model',
      bankId: state.activeBankId,
      modelId: state.editingModelId,
      name,
      sourceQuery,
      tags,
      refreshAfterConsolidation,
    })
  } else {
    kettu.postMessage({
      type: 'create_mental_model',
      bankId: state.activeBankId,
      name,
      sourceQuery,
      tags,
      refreshAfterConsolidation,
    })
  }
  el('model-dialog').close()
})

el('confirm-cancel').addEventListener('click', () => {
  state.confirmAction = null
  el('confirm-dialog').close()
})

el('confirm-ok').addEventListener('click', () => {
  const fn = state.confirmAction
  state.confirmAction = null
  el('confirm-dialog').close()
  if (fn) fn()
})

// Reflect form
el('reflect-form').addEventListener('submit', (e) => {
  e.preventDefault()
  if (state.reflectRunning) return
  const query = el('reflect-query').value.trim()
  if (!query) return
  state.reflectRunning = true
  el('reflect-submit').disabled = true
  el('reflect-submit').textContent = t().runningReflect
  kettu.postMessage({
    type: 'reflect',
    bankId: state.activeBankId,
    query,
    budget: el('reflect-budget').value,
    tags: el('reflect-tags').value.trim(),
  })
})

// Kettu theme & locale hooks
kettu.onLocale((nextLocale) => {
  lang = getLang(nextLocale)
  applyLocale()
})

window.addEventListener('resize', () => resizeCanvas())
if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => resizeCanvas()).observe(el('canvas-stage'))
}

// Boot
applyLocale()
resizeCanvas()
requestFullRefresh()
