import {
  type Project, type Provider, type Defaults, type Kind, seedProject,
  VALIDATION_PROVIDER, DEFAULT_DEFAULTS,
} from '../types'

export const LS = 'ai-canvas-v3'
export interface Store { projects: Project[]; providers: Provider[]; defaults: Defaults }
const KINDS: Kind[] = ['text', 'image', 'video', 'audio']

export function normalizeProject(p: Project): Project {
  const nodes = (Array.isArray(p?.nodes) ? p.nodes : []).map(n => ({
    ...n,
    takes: Array.isArray(n.takes) ? n.takes : [],
    annotations: Array.isArray(n.annotations) ? n.annotations : [],
    versions: Array.isArray(n.versions) ? n.versions : [],
    // 上次会话未完成的生成不会继续，加载时重置为待生成，避免永久卡在排队/生成中
    status: n.status === 'queued' || n.status === 'generating' ? 'idle' as const : (n.status ?? 'idle'),
  }))
  return {
    ...p, nodes,
    edges: Array.isArray(p?.edges) ? p.edges : [],
    clips: Array.isArray(p?.clips) ? p.clips : [],
  }
}

export function loadStore(): Store {
  try {
    const raw = localStorage.getItem(LS)
    if (raw) {
      const s = JSON.parse(raw)
      // 空项目数组是合法状态（用户删光了项目），不复活种子项目
      if (s && Array.isArray(s.projects)) {
        const projects = s.projects.map(normalizeProject)
        let providers: Provider[] = Array.isArray(s.providers)
          ? s.providers.filter((p: Provider) => p && typeof p.id === 'string')
            .map((p: Provider) => ({ ...p, models: Array.isArray(p.models) ? p.models : [] }))
          : []
        if (!providers.some(p => p.id === VALIDATION_PROVIDER.id)) {
          providers = [VALIDATION_PROVIDER, ...providers]
        }
        const rawDefaults = (s.defaults && typeof s.defaults === 'object') ? s.defaults : {}
        const defaults = { ...DEFAULT_DEFAULTS }
        for (const kind of KINDS) {
          const v = rawDefaults[kind]
          if (typeof v === 'string') {
            const i = v.indexOf('|')
            const pid = i > 0 ? v.slice(0, i) : ''
            const model = i > 0 ? v.slice(i + 1) : ''
            // 默认指向不存在的供应商/模型时回退验证通道
            if (providers.some(p => p.id === pid && p.models.some(m => m.name === model && m.kind === kind))) {
              defaults[kind] = v
            }
          }
        }
        return { projects, providers, defaults }
      }
    }
  } catch { /* 解析失败才回退种子 */ }
  return { projects: [seedProject()], providers: [VALIDATION_PROVIDER], defaults: DEFAULT_DEFAULTS }
}

