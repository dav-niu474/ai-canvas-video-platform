export type NodeType = 'text' | 'storyboard' | 'image' | 'video' | 'audio' | 'sticky' | 'group'
export type Kind = 'text' | 'image' | 'video' | 'audio'
export type Track = 'video' | 'voice' | 'music' | 'subtitle'

export interface Take { id: string; label: string; hue: number; createdAt: number }
export interface CNode {
  id: string; type: NodeType; title: string; x: number; y: number
  prompt: string; content: string; aspect: string; duration: number
  providerId: string; model: string; order: number; shot: string
  takes: Take[]; starTakeId: string; annotations: string[]; versions: string[]
  imageUrl?: string
  quality?: string; resolution?: string; qty?: number; transparent?: boolean
  reasoning?: string; voice?: string; speed?: string
  firstFrameId?: string; lastFrameId?: string
  status: 'idle' | 'queued' | 'generating' | 'done' | 'failed'
}
export interface CEdge { id: string; from: string; to: string }
export interface Clip {
  id: string; track: Track; title: string; start: number; duration: number
  nodeId: string; volume: number; fadeIn: number; fadeOut: number
  transition: string; text: string; hue: number
}
export interface Project {
  id: string; name: string; hue: number; updatedAt: number
  nodes: CNode[]; edges: CEdge[]; clips: Clip[]
}
export interface PModel { name: string; kind: Kind }
export interface Provider { id: string; name: string; baseUrl: string; apiKey: string; models: PModel[]; preset?: boolean; apiType?: string }
export type Defaults = Record<Kind, string>

export const uid = () => Math.random().toString(36).slice(2, 10)
export const KIND_LABEL: Record<Kind, string> = { text: '文本', image: '图片', video: '视频', audio: '音频' }
export const NODE_LABEL: Record<NodeType, string> = {
  text: '文本', storyboard: '分镜', image: '图片', video: '视频', audio: '音频', sticky: '便签', group: '组',
}
export const nodeKind = (t: NodeType): Kind =>
  t === 'image' ? 'image' : t === 'video' ? 'video' : t === 'audio' ? 'audio' : 'text'

function inferPresetApiType(name: string, baseUrl: string): string {
  const u = (baseUrl + name).toLowerCase()
  if (u.includes('anthropic') || u.includes('claude')) return 'Anthropic'
  if (u.includes('generativelanguage') || u.includes('gemini')) return 'Google Gemini'
  if (u.includes('volces') || u.includes('火山') || u.includes('豆包') || u.includes('即梦')) return '火山引擎'
  if (u.includes('comfy') || u.includes('localhost')) return 'ComfyUI'
  return 'OpenAI 兼容'
}

const preset = (name: string, baseUrl: string, models: [string, Kind][]): Provider => ({
  id: 'p-' + name.replace(/[^a-z0-9]+/gi, '-').toLowerCase(), name, baseUrl, apiKey: '', preset: true,
  apiType: inferPresetApiType(name, baseUrl),
  models: models.map(([n, kind]) => ({ name: n, kind })),
})

export const PRESET_PROVIDERS: Provider[] = [
  preset('OpenAI', 'https://api.openai.com/v1', [['gpt-5', 'text'], ['gpt-image-1', 'image']]),
  preset('Anthropic Claude', 'https://api.anthropic.com', [['claude-sonnet', 'text']]),
  preset('Google Gemini', 'https://generativelanguage.googleapis.com', [['gemini-pro', 'text'], ['gemini-image', 'image'], ['veo', 'video']]),
  preset('DeepSeek', 'https://api.deepseek.com', [['deepseek-chat', 'text']]),
  preset('通义千问', 'https://dashscope.aliyuncs.com/compatible-mode/v1', [['qwen-max', 'text'], ['wanx', 'image'], ['wan-video', 'video']]),
  preset('Kimi', 'https://api.moonshot.cn/v1', [['kimi-k2', 'text']]),
  preset('豆包 / 火山引擎', 'https://ark.cn-beijing.volces.com/api/v3', [['doubao-pro', 'text'], ['seedream', 'image']]),
  preset('即梦 Seedance', 'https://ark.cn-beijing.volces.com/api/v3', [['seedance', 'video']]),
  preset('可灵 Kling', 'https://api.klingai.com', [['kling-video', 'video'], ['kling-image', 'image']]),
  preset('MiniMax', 'https://api.minimax.chat/v1', [['minimax-text', 'text'], ['hailuo-video', 'video'], ['speech', 'audio']]),
  preset('Runway', 'https://api.runwayml.com', [['gen-video', 'video']]),
  preset('Pika', 'https://api.pika.art', [['pika-video', 'video']]),
  preset('Luma', 'https://api.lumalabs.ai', [['dream-machine', 'video']]),
  preset('fal.ai', 'https://fal.run', [['fal-image', 'image'], ['fal-video', 'video']]),
  preset('Replicate', 'https://api.replicate.com/v1', [['replicate-image', 'image'], ['replicate-video', 'video']]),
  preset('ComfyUI', 'http://localhost:8188', [['comfy-workflow', 'image'], ['comfy-video', 'video']]),
  preset('ElevenLabs', 'https://api.elevenlabs.io', [['eleven-tts', 'audio']]),
]

export const VALIDATION_PROVIDER: Provider = {
  id: 'muse-validation', name: 'Muse 验证通道', baseUrl: '', apiKey: '', preset: true, apiType: 'Muse 验证通道',
  models: [
    { name: 'muse-verify-text', kind: 'text' }, { name: 'muse-verify-image', kind: 'image' },
    { name: 'muse-verify-video', kind: 'video' }, { name: 'muse-verify-audio', kind: 'audio' },
  ],
}

export const DEFAULT_DEFAULTS: Defaults = {
  text: 'muse-validation|muse-verify-text', image: 'muse-validation|muse-verify-image',
  video: 'muse-validation|muse-verify-video', audio: 'muse-validation|muse-verify-audio',
}

/** 解析某类默认渠道 "providerId|model"，无效时回退验证通道。 */
export function channelFor(defaults: Defaults, kind: Kind): { providerId: string; model: string } {
  const raw = defaults?.[kind] ?? ''
  const i = raw.indexOf('|')
  if (i > 0 && i < raw.length - 1) return { providerId: raw.slice(0, i), model: raw.slice(i + 1) }
  return { providerId: VALIDATION_PROVIDER.id, model: 'muse-verify-' + kind }
}

export interface TemplateSpec {
  aspect?: string
  hue?: number
  /** 额外追加一个该类型节点（入口/模板差异化） */
  extra?: NodeType
  /** 追加一条字幕轨片段 */
  subtitle?: boolean
  /** 追加配乐音频节点 + 音乐轨片段 */
  music?: boolean
}

const node = (p: Partial<CNode> & { type: NodeType; title: string; x: number; y: number }): CNode => ({
  id: uid(), prompt: '', content: '', aspect: '16:9', duration: 5, providerId: 'muse-validation',
  model: 'muse-verify-' + nodeKind(p.type), order: 0, shot: '中景', takes: [], starTakeId: '',
  annotations: [], versions: [], status: 'idle', ...p,
})

export function seedProject(name = '示例工程 · 雨夜来信', spec: TemplateSpec = {}): Project {
  const aspect = spec.aspect ?? '16:9'
  const t = node({ type: 'text', title: '剧本梗概', x: 40, y: 300, order: 0, prompt: '雨夜，便利店店员收到一封来自十年前的信，决定去赴约。', content: '雨夜，便利店店员收到一封来自十年前的信，决定去赴约。' })
  const s = node({ type: 'storyboard', title: '分镜 1 · 开场', x: 460, y: 260, order: 1, duration: 4, aspect, shot: '景别未定', prompt: '雨夜街道，便利店暖光溢出，店员推门望向雨幕。' })
  const img = node({ type: 'image', title: '关键帧', x: 880, y: 260, order: 2, aspect, prompt: '电影感，雨夜便利店，暖黄灯光与冷蓝雨幕对比，写实。' })
  const v = node({ type: 'video', title: '镜头 1 视频', x: 1300, y: 260, order: 3, duration: 5, aspect, prompt: '女孩缓慢回头看向镜头，雨丝与街道倒影。' })
  const sticky = node({ type: 'sticky', title: '导演备注', x: 460, y: 640, order: 4, content: '全片冷蓝雨幕 + 暖黄灯光，镜头运动克制，人物不看镜头。' })
  const a = node({ type: 'audio', title: '旁白配音', x: 880, y: 640, order: 5, duration: 4, prompt: '那天雨下得很大，她却记得回头。' })
  const clips: Clip[] = [
    { id: uid(), track: 'video', title: '分镜 1 · 开场', start: 0, duration: 4, nodeId: s.id, volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切', text: '', hue: 215 },
    { id: uid(), track: 'video', title: '镜头 1 视频', start: 4, duration: 5, nodeId: v.id, volume: 100, fadeIn: 0, fadeOut: 0, transition: '叠化', text: '', hue: 265 },
    { id: uid(), track: 'voice', title: '旁白配音', start: 0, duration: 4, nodeId: a.id, volume: 100, fadeIn: 0.2, fadeOut: 0.2, transition: '硬切', text: '那天雨下得很大，她却记得回头。', hue: 160 },
  ]
  const nodes = [t, s, img, v, sticky, a]
  const edges: CEdge[] = [
    { id: uid(), from: t.id, to: s.id }, { id: uid(), from: s.id, to: img.id },
    { id: uid(), from: img.id, to: v.id }, { id: uid(), from: sticky.id, to: s.id }, { id: uid(), from: sticky.id, to: img.id },
    { id: uid(), from: s.id, to: a.id }, { id: uid(), from: img.id, to: a.id },
  ]
  if (spec.subtitle) {
    clips.push({ id: uid(), track: 'subtitle', title: '字幕', start: 0, duration: 4, nodeId: a.id, volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切', text: '那天雨下得很大，她却记得回头。', hue: 45 })
  }
  if (spec.music) {
    const m = node({ type: 'audio', title: '背景配乐', x: 1300, y: 640, order: nodes.length, duration: 9, prompt: '克制的钢琴与弦乐铺底，不抢旁白。' })
    nodes.push(m); edges.push({ id: uid(), from: s.id, to: m.id })
    clips.push({ id: uid(), track: 'music', title: '背景配乐', start: 0, duration: 9, nodeId: m.id, volume: 35, fadeIn: 0.5, fadeOut: 1, transition: '淡入淡出', text: '', hue: 280 })
  }
  if (spec.extra) {
    const titles: Partial<Record<NodeType, string>> = { image: '额外关键帧', video: '额外镜头视频', audio: '额外配音', text: '补充文案', storyboard: '分镜 2 · 续' }
    const ex = node({ type: spec.extra, title: titles[spec.extra] ?? NODE_LABEL[spec.extra] + '节点', x: 1300, y: 640, order: nodes.length, aspect, duration: 5 })
    nodes.push(ex)
    const from = spec.extra === 'image' ? img : spec.extra === 'video' ? v : s
    edges.push({ id: uid(), from: from.id, to: ex.id })
  }
  return {
    id: uid(), name, hue: spec.hue ?? 222, updatedAt: Date.now(),
    nodes, edges, clips,
  }
}
