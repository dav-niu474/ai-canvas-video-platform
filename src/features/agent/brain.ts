import { channelFor, NODE_LABEL, type Defaults, type Project, type Provider } from '../../types'

export type AgentMode = 'generate' | 'director' | 'edit'
export const AGENT_MODES: { key: AgentMode; label: string; hint: string }[] = [
  { key: 'generate', label: '生成助手', hint: '画布：写提示词、拆分镜、批量生成、审 Take' },
  { key: 'director', label: '导演助手', hint: '分镜板：拆镜头、找叙事缺口、估时长节奏' },
  { key: 'edit', label: '剪辑助手', hint: '时间线：对齐配音、补字幕配乐、导出前质检' },
]

export interface BrainChannel {
  provider: Provider | null
  model: string
  /** 可真实调用：非验证通道且已填 Base URL 与 Key（Key 仅本机保存，不回显） */
  ready: boolean
  reason: string
}

export function brainChannel(providers: Provider[], defaults: Defaults): BrainChannel {
  const ch = channelFor(defaults, 'text')
  const provider = providers.find(p => p.id === ch.providerId) ?? null
  if (!provider || provider.id === 'muse-validation') {
    return { provider, model: ch.model, ready: false, reason: '文本默认渠道是 Muse 验证通道，未配置真实供应商' }
  }
  if (!provider.baseUrl.trim()) return { provider, model: ch.model, ready: false, reason: `「${provider.name}」未填服务地址` }
  if (!provider.apiKey.trim()) return { provider, model: ch.model, ready: false, reason: `「${provider.name}」未填 API Key（仅保存在本机浏览器）` }
  return { provider, model: ch.model, ready: true, reason: '' }
}

/** OpenAI 兼容 chat completions 地址：Base URL 已带 /vN 时直接拼，否则补 /v1。 */
export function chatUrl(baseUrl: string): string {
  const b = baseUrl.trim().replace(/\/+$/, '')
  if (/\/chat\/completions$/i.test(b)) return b
  if (/\/v\d+$/i.test(b) || /\/compatible-mode\/v\d+$/i.test(b)) return b + '/chat/completions'
  return b + '/v1/chat/completions'
}

export interface AgentContext {
  selectedTitle: string
  upstream: string[]
  downstream: string[]
  summary: string
}

/** 上下文自动组装：选中节点 + 上下游 + 项目设置，用户不用复述。 */
export function buildContext(project: Project, selectedId: string, defaults: Defaults): AgentContext {
  const sel = project.nodes.find(n => n.id === selectedId)
  const titleOf = (id: string) => project.nodes.find(n => n.id === id)?.title ?? id
  const upstream = sel ? project.edges.filter(e => e.to === sel.id).map(e => titleOf(e.from)) : []
  const downstream = sel ? project.edges.filter(e => e.from === sel.id).map(e => titleOf(e.to)) : []
  const counts = project.nodes.reduce<Record<string, number>>((m, n) => {
    m[NODE_LABEL[n.type]] = (m[NODE_LABEL[n.type]] ?? 0) + 1; return m
  }, {})
  const aspects = [...new Set(project.nodes.map(n => n.aspect).filter(Boolean))]
  const videoEnd = project.clips.filter(c => c.track === 'video')
    .reduce((m, c) => Math.max(m, c.start + c.duration), 0)
  const lines = [
    `项目「${project.name}」：${project.nodes.length} 个节点（${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join('、') || '空'}），画幅 ${aspects.join('/') || '未定'}，时间线成片约 ${videoEnd.toFixed(0)} 秒。`,
    `四类默认渠道：文本 ${channelFor(defaults, 'text').model} / 图片 ${channelFor(defaults, 'image').model} / 视频 ${channelFor(defaults, 'video').model} / 音频 ${channelFor(defaults, 'audio').model}。`,
    sel
      ? `当前选中节点：「${sel.title}」（${NODE_LABEL[sel.type]}，${sel.aspect}，${sel.duration}s，模型 ${sel.model}，状态 ${sel.status}）。提示词：${(sel.prompt || sel.content || '（空）').slice(0, 300)}`
      : '当前未选中节点，请基于整个项目分析。',
    sel ? `上游依赖：${upstream.join('、') || '无'}；下游供给：${downstream.join('、') || '无'}。` : '',
    '节点清单：' + project.nodes.slice(0, 30).map(n =>
      `- [${NODE_LABEL[n.type]}] ${n.title}｜${(n.prompt || n.content || '空').slice(0, 60)}`).join('\n'),
  ].filter(Boolean)
  return { selectedTitle: sel?.title ?? '', upstream, downstream, summary: lines.join('\n') }
}

export interface AiProposal {
  kind: 'storyboard' | 'prompt' | 'shot' | 'music' | 'subtitle'
  title: string
  detail: string
  prompt?: string
  targetTitle?: string
  shot?: string
  duration?: number
}

export interface BrainResult {
  source: 'ai' | 'local'
  modelLabel: string
  summary: string
  proposals: AiProposal[]
  error?: string
}

const SYSTEM = `你是 AI 画布视频创作平台的导演助手。基于给定的项目上下文，提出可执行的改进提案。
只输出 JSON，不要 Markdown 代码块，格式：
{"summary":"一句话判断","proposals":[{"kind":"storyboard|prompt|shot|music|subtitle","title":"提案标题","detail":"为什么","prompt":"新增节点或优化后的提示词（kind=prompt 时为完整新提示词）","targetTitle":"kind=prompt 时要优化的节点标题","shot":"景别（可选）","duration":5}]}
规则：最多 6 条；kind=storyboard 是从剧本拆新分镜，shot 是补一个缺失镜头，prompt 是优化已有节点提示词，music/subtitle 是补配乐/字幕。不要编造价格。`

function parseProposals(text: string): { summary: string; proposals: AiProposal[] } {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('模型回复不是 JSON 提案格式')
  const data = JSON.parse(cleaned.slice(start, end + 1)) as { summary?: unknown; proposals?: unknown }
  const kinds = ['storyboard', 'prompt', 'shot', 'music', 'subtitle']
  const proposals = (Array.isArray(data.proposals) ? data.proposals : [])
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
    .filter(p => kinds.includes(String(p.kind)) && typeof p.title === 'string')
    .slice(0, 6)
    .map(p => ({
      kind: p.kind as AiProposal['kind'],
      title: String(p.title).slice(0, 60),
      detail: String(p.detail ?? '').slice(0, 200),
      prompt: typeof p.prompt === 'string' ? p.prompt.slice(0, 600) : undefined,
      targetTitle: typeof p.targetTitle === 'string' ? p.targetTitle : undefined,
      shot: typeof p.shot === 'string' ? p.shot : undefined,
      duration: typeof p.duration === 'number' ? Math.min(15, Math.max(2, p.duration)) : undefined,
    }))
  if (!proposals.length) throw new Error('模型未给出可用提案')
  return { summary: String(data.summary ?? '').slice(0, 200), proposals }
}

/** 真实调用文本默认渠道；任何失败都抛错，由调用方走本地规则兜底并标注。 */
export async function callBrain(
  brain: BrainChannel, mode: AgentMode, instruction: string, context: string,
): Promise<BrainResult> {
  if (!brain.ready || !brain.provider) throw new Error(brain.reason || '大脑渠道未配置')
  const modeLabel = AGENT_MODES.find(m => m.key === mode)?.label ?? '导演助手'
  const ctrl = new AbortController()
  const timer = window.setTimeout(() => ctrl.abort(), 45000)
  try {
    const res = await fetch(chatUrl(brain.provider.baseUrl), {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + brain.provider.apiKey,
      },
      body: JSON.stringify({
        model: brain.model,
        temperature: 0.6,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: `模式：${modeLabel}\n用户指令：${instruction || '全面检查这个项目，给出最值得做的改进提案'}\n\n项目上下文：\n${context}` },
        ],
      }),
    })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`渠道返回 HTTP ${res.status}${body ? '：' + body.slice(0, 120) : ''}`)
    }
    const data = await res.json() as { choices?: { message?: { content?: string } }[] }
    const content = data.choices?.[0]?.message?.content ?? ''
    if (!content.trim()) throw new Error('渠道返回空内容')
    const parsed = parseProposals(content)
    return {
      source: 'ai',
      modelLabel: `${brain.provider.name} · ${brain.model}`,
      summary: parsed.summary,
      proposals: parsed.proposals,
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('渠道调用超时（45 秒）')
    throw e instanceof Error ? e : new Error(String(e))
  } finally {
    window.clearTimeout(timer)
  }
}
