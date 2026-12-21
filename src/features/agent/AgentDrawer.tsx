import { useEffect, useMemo, useRef, useState } from 'react'
import { uid, nodeKind, channelFor, NODE_LABEL, type Clip, type CNode, type Defaults, type Project, type Provider } from '../../types'
import { AGENT_MODES, brainChannel, buildContext, callBrain, type AgentMode, type AiProposal } from './brain'
import './AgentDrawer.css'

interface Props {
  project: Project
  providers: Provider[]
  defaults: Defaults
  selectedId: string
  viewMode: 'canvas' | 'storyboard' | 'timeline'
  /** 底部 Copilot：展开为对话卡 / 收起为浮动输入条 */
  expanded: boolean
  onExpandedChange: (v: boolean) => void
  /** 节点面板打开时自动避让（隐藏，关闭后恢复原状态） */
  panelOpen: boolean
  onOpenProviders: () => void
  onGenerateNode: (id: string) => Promise<{ ok: boolean; error?: string }>
  onApplyProject: (p: Project) => void
}

interface ProposalItem {
  id: string
  label: string
  detail: string
  before?: string
  after?: string
  cost: string
  apply: (p: Project) => Project
}
interface ProposalGroup {
  key: string
  title: string
  desc: string
  items: ProposalItem[]
}

const SHOTS = ['远景', '中景', '近景', '特写', '过肩镜头', '俯拍']
const PROMPT_SUFFIX = '，电影感光影，镜头运动克制，主体清晰，画面细节丰富，色彩统一'

function makeNode(defaults: Defaults, part: Partial<CNode> & Pick<CNode, 'type' | 'title' | 'x' | 'y'>): CNode {
  const channel = channelFor(defaults, nodeKind(part.type))
  return {
    id: uid(), prompt: '', content: '', aspect: '16:9', duration: 5,
    providerId: channel.providerId, model: channel.model, order: 0,
    shot: '中景', takes: [], starTakeId: '', annotations: [], versions: [],
    status: 'idle', ...part,
  }
}

function splitSentences(text: string): string[] {
  return text.split(/(?<=[。！？!?；;])|\n+/).map(s => s.trim()).filter(s => s.length >= 4)
}

function buildProposals(project: Project, defaults: Defaults): ProposalGroup[] {
  const groups: ProposalGroup[] = []
  const maxX = project.nodes.reduce((m, n) => Math.max(m, n.x), 0)

  /* 1) 拆分镜：文本节点按句拆成镜头 */
  const textNode = project.nodes.find(n => n.type === 'text' && (n.content || n.prompt).trim())
  const sentences = textNode ? splitSentences(textNode.content || textNode.prompt) : []
  const storyboardNodes = project.nodes.filter(n => n.type === 'storyboard')
  const storyboardCount = storyboardNodes.length
  const norm = (t: string) => t.replace(/[\s。！？!?；;，,、：:「」『』“”"'']/g, '')
  const existingContent = new Set(storyboardNodes.flatMap(n => [norm(n.prompt), norm(n.content), norm(n.title)]).filter(Boolean))
  const seenSentences = new Set<string>()
  const newSentences = sentences.filter(s => {
    const k = norm(s)
    if (!k || existingContent.has(k) || seenSentences.has(k)) return false
    seenSentences.add(k)
    return true
  })
  if (textNode && newSentences.length) {
    const baseX = maxX + 440
    const skipped = sentences.length - newSentences.length
    groups.push({
      key: 'storyboard',
      title: '拆分镜',
      desc: `把「${textNode.title}」按叙事句拆分：${newSentences.length} 句尚无对应分镜${skipped ? `，${skipped} 句已有分镜内容已跳过` : ''}（现有 ${storyboardCount} 个分镜），逐项勾选要新增的。`,
      items: newSentences.map((s, i) => {
        const shot = SHOTS[i % SHOTS.length]
        const duration = Math.min(8, Math.max(3, Math.round(s.length / 6)))
        return {
          id: `sb-${norm(s).slice(0, 24)}`,
          label: `分镜 ${storyboardCount + i + 1} · ${shot} · ${duration}s`,
          detail: s,
          after: `+ 新增分镜节点（${shot}，${duration} 秒），自动连线自「${textNode.title}」`,
          cost: '本地规则无调用费用 · 后续生成费用未知（取决于供应商定价）',
          apply: (p: Project) => {
            const node = makeNode(defaults, {
              type: 'storyboard', title: `分镜 ${storyboardCount + i + 1} · ${s.slice(0, 10)}`,
              x: baseX, y: 120 + i * 300, prompt: s, shot, duration,
              order: Math.max(-1, ...p.nodes.map(x => x.order)) + 1,
            })
            return {
              ...p, updatedAt: Date.now(),
              nodes: [...p.nodes, node],
              edges: [...p.edges, { id: uid(), from: textNode.id, to: node.id }],
            }
          },
        }
      }),
    })
  }

  /* 2) 优化提示词：缺光影/镜头描述的生成节点 */
  const weak = project.nodes.filter(n =>
    (n.type === 'image' || n.type === 'video' || n.type === 'storyboard')
    && n.prompt.trim() && !n.prompt.includes('电影感光影'))
  if (weak.length) {
    groups.push({
      key: 'prompt',
      title: '优化提示词',
      desc: `${weak.length} 个生成节点的提示词缺少光影与镜头语言，补齐后出图/出片更稳定。`,
      items: weak.map(n => ({
        id: `pr-${n.id}`,
        label: n.title,
        detail: n.prompt.length < 18 ? '提示词偏短，主体与氛围信息不足' : '缺少光影、镜头运动与画质描述',
        before: n.prompt,
        after: n.prompt.replace(/[。．.]$/, '') + PROMPT_SUFFIX + '。',
        cost: '本地规则无调用费用 · 不触发重新生成',
        apply: (p: Project) => ({
          ...p, updatedAt: Date.now(),
          nodes: p.nodes.map(x => x.id === n.id && !x.prompt.includes('电影感光影')
            ? { ...x, versions: [...x.versions, x.prompt], prompt: x.prompt.replace(/[。．.]$/, '') + PROMPT_SUFFIX + '。' }
            : x),
        }),
      })),
    })
  }

  /* 3) 补字幕与音乐：时间线轨道缺口 */
  const videoEnd = project.clips.filter(c => c.track === 'video')
    .reduce((m, c) => Math.max(m, c.start + c.duration), 0)
  const hasSubtitle = project.clips.some(c => c.track === 'subtitle')
  const hasMusic = project.clips.some(c => c.track === 'music')
  const voiceClips = project.clips.filter(c => c.track === 'voice' && c.text.trim())
  const trackItems: ProposalItem[] = []

  if (videoEnd > 0 && !hasSubtitle) {
    const lines = voiceClips.length
      ? voiceClips.map(c => ({ text: c.text, start: c.start, duration: c.duration }))
      : sentences.slice(0, 6).map((s, i, arr) => ({
          text: s, start: (videoEnd / arr.length) * i, duration: videoEnd / arr.length,
        }))
    if (lines.length) {
      trackItems.push({
        id: 'subtitle-track',
        label: `补字幕轨 · ${lines.length} 条`,
        detail: voiceClips.length ? '按旁白轨文本与时间对齐生成字幕' : '按剧本文本均分到成片时长生成字幕',
        after: lines.map(l => `${l.start.toFixed(1)}s「${l.text.slice(0, 18)}」`).join('；'),
        cost: '本地规则无调用费用',
        apply: (p: Project) => p.clips.some(c => c.track === 'subtitle') ? p : ({
          ...p, updatedAt: Date.now(),
          clips: [...p.clips, ...lines.map((l): Clip => ({
            id: uid(), track: 'subtitle', title: l.text.slice(0, 14),
            start: Math.round(l.start * 10) / 10, duration: Math.round(l.duration * 10) / 10,
            nodeId: '', volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切',
            text: l.text, hue: 45,
          }))],
        }),
      })
    }
  }

  if (videoEnd > 0 && !hasMusic) {
    trackItems.push({
      id: 'music-track',
      label: `补配乐 · 全长 ${videoEnd.toFixed(0)}s`,
      detail: '新增配乐音频节点并在音乐轨铺满成片，首尾自动淡入淡出',
      after: '+ 音频节点「背景配乐」+ 音乐轨片段（淡入 0.5s / 淡出 1s）',
      cost: '本地规则无调用费用 · 后续生成费用未知（取决于供应商定价）',
      apply: (p: Project) => {
        const node = makeNode(defaults, {
          type: 'audio', title: '背景配乐', x: maxX + 440, y: 120 + p.nodes.length * 40,
          prompt: '克制的钢琴与弦乐铺底，情绪随剧情推进，不抢旁白。',
          duration: Math.round(videoEnd),
          order: Math.max(-1, ...p.nodes.map(x => x.order)) + 1,
        })
        const clip: Clip = {
          id: uid(), track: 'music', title: '背景配乐', start: 0, duration: videoEnd,
          nodeId: node.id, volume: 35, fadeIn: 0.5, fadeOut: 1,
          transition: '淡入淡出', text: '', hue: 280,
        }
        return { ...p, updatedAt: Date.now(), nodes: [...p.nodes, node], clips: [...p.clips, clip] }
      },
    })
  }

  if (trackItems.length) {
    groups.push({
      key: 'tracks',
      title: '补字幕与音乐',
      desc: '时间线还缺的轨道一次补齐，应用后可在时间线里再微调。',
      items: trackItems,
    })
  }

  /* 4) 补镜头：分镜缺下游画面 / 景别单一 */
  const shotItems: ProposalItem[] = []
  for (const sb of storyboardNodes) {
    const hasVisual = project.edges.some(e => e.from === sb.id
      && ['image', 'video'].includes(project.nodes.find(n => n.id === e.to)?.type ?? ''))
    if (!hasVisual) {
      shotItems.push({
        id: `shot-visual-${sb.id}`,
        label: `给「${sb.title}」补关键帧`,
        detail: '该分镜还没有下游图片/视频节点，叙事到画面断链',
        after: '+ 新增图片节点并连线自分镜，提示词继承分镜内容',
        cost: '本地规则无调用费用 · 后续生成费用未知（取决于供应商定价）',
        apply: (p: Project) => {
          if (p.edges.some(e => e.from === sb.id)) return p
          const node = makeNode(defaults, {
            type: 'image', title: sb.title + ' · 关键帧', x: sb.x + 420, y: sb.y,
            prompt: sb.prompt || sb.content, aspect: sb.aspect,
            order: Math.max(-1, ...p.nodes.map(x => x.order)) + 1,
          })
          return { ...p, updatedAt: Date.now(), nodes: [...p.nodes, node],
            edges: [...p.edges, { id: uid(), from: sb.id, to: node.id }] }
        },
      })
    }
  }
  const shotKinds = new Set(storyboardNodes.map(n => n.shot).filter(Boolean))
  if (storyboardNodes.length >= 2 && shotKinds.size <= 1) {
    shotItems.push({
      id: 'shot-closeup',
      label: '补一个特写镜头',
      detail: `现有 ${storyboardNodes.length} 个分镜景别单一（${[...shotKinds][0] ?? '未定'}），缺情绪落点`,
      after: '+ 新增特写分镜节点（3 秒），可在分镜板调序',
      cost: '本地规则无调用费用 · 后续生成费用未知（取决于供应商定价）',
      apply: (p: Project) => {
        const node = makeNode(defaults, {
          type: 'storyboard', title: '分镜 · 情绪特写', x: maxX + 440, y: 120,
          prompt: '人物面部特写，情绪转折瞬间，浅景深，环境光勾勒轮廓。',
          shot: '特写', duration: 3,
          order: Math.max(-1, ...p.nodes.map(x => x.order)) + 1,
        })
        return { ...p, updatedAt: Date.now(), nodes: [...p.nodes, node] }
      },
    })
  }
  if (shotItems.length) {
    groups.push({
      key: 'shots', title: '补镜头',
      desc: '叙事链条上的缺口：分镜没有画面、或景别缺少变化。',
      items: shotItems,
    })
  }

  return groups
}

/** 把大脑返回的提案映射成可应用的 diff 项；无法落地的（目标节点不存在）直接丢弃并计数。 */
function aiToItems(list: AiProposal[], project: Project, defaults: Defaults): { items: ProposalItem[]; dropped: number } {
  const items: ProposalItem[] = []
  let dropped = 0
  const maxX = project.nodes.reduce((m, n) => Math.max(m, n.x), 0)
  list.forEach((a, i) => {
    const cost = '提案由大脑生成 · 应用本身无费用 · 后续生成费用未知（取决于供应商定价）'
    if (a.kind === 'prompt') {
      const target = project.nodes.find(n => n.title === a.targetTitle)
        ?? project.nodes.find(n => a.targetTitle && n.title.includes(a.targetTitle))
      if (!target || !a.prompt) { dropped++; return }
      items.push({
        id: `ai-${i}-${target.id}`, label: a.title, detail: a.detail,
        before: target.prompt || target.content, after: a.prompt, cost,
        apply: (p: Project) => ({
          ...p, updatedAt: Date.now(),
          nodes: p.nodes.map(x => x.id === target.id
            ? { ...x, versions: [...x.versions, x.prompt], prompt: a.prompt! } : x),
        }),
      })
    } else if (a.kind === 'storyboard' || a.kind === 'shot') {
      items.push({
        id: `ai-${i}-sb`, label: a.title, detail: a.detail,
        after: `+ 新增分镜节点（${a.shot ?? '中景'}，${a.duration ?? 4} 秒）：${a.prompt ?? ''}`,
        cost,
        apply: (p: Project) => {
          const node = makeNode(defaults, {
            type: 'storyboard', title: a.title.slice(0, 24), x: maxX + 440, y: 120 + i * 300,
            prompt: a.prompt ?? a.detail, shot: a.shot ?? '中景', duration: a.duration ?? 4,
            order: Math.max(-1, ...p.nodes.map(x => x.order)) + 1,
          })
          return { ...p, updatedAt: Date.now(), nodes: [...p.nodes, node] }
        },
      })
    } else if (a.kind === 'music') {
      const videoEnd = project.clips.filter(c => c.track === 'video')
        .reduce((m, c) => Math.max(m, c.start + c.duration), 0) || 9
      items.push({
        id: `ai-${i}-music`, label: a.title, detail: a.detail,
        after: `+ 配乐音频节点 + 音乐轨片段（${videoEnd.toFixed(0)}s）：${a.prompt ?? ''}`,
        cost,
        apply: (p: Project) => {
          const node = makeNode(defaults, {
            type: 'audio', title: '背景配乐', x: maxX + 440, y: 120 + p.nodes.length * 40,
            prompt: a.prompt ?? '克制的钢琴与弦乐铺底，不抢旁白。', duration: Math.round(videoEnd),
            order: Math.max(-1, ...p.nodes.map(x => x.order)) + 1,
          })
          const clip: Clip = {
            id: uid(), track: 'music', title: '背景配乐', start: 0, duration: videoEnd,
            nodeId: node.id, volume: 35, fadeIn: 0.5, fadeOut: 1, transition: '淡入淡出', text: '', hue: 280,
          }
          return { ...p, updatedAt: Date.now(), nodes: [...p.nodes, node], clips: [...p.clips, clip] }
        },
      })
    } else {
      const voice = project.clips.filter(c => c.track === 'voice' && c.text.trim())
      if (!voice.length) { dropped++; return }
      items.push({
        id: `ai-${i}-sub`, label: a.title, detail: a.detail,
        after: `+ 字幕轨 ${voice.length} 条，按旁白时间对齐`, cost,
        apply: (p: Project) => p.clips.some(c => c.track === 'subtitle') ? p : ({
          ...p, updatedAt: Date.now(),
          clips: [...p.clips, ...voice.map((c): Clip => ({
            id: uid(), track: 'subtitle', title: c.text.slice(0, 14), start: c.start,
            duration: c.duration, nodeId: '', volume: 100, fadeIn: 0, fadeOut: 0,
            transition: '硬切', text: c.text, hue: 45,
          }))],
        }),
      })
    }
  })
  return { items, dropped }
}

type BatchState = 'idle' | 'queued' | 'running' | 'done' | 'failed'

/* ================= 对话式 Agent =================
   消息流为唯一交互面：用户气泡 → 思考中 → Agent 回复（流式打字）
   → 提案卡 / 批量卡内嵌消息流，逐项勾选、应用、撤销都在卡内完成。 */

interface ProposalMsg {
  kind: 'proposals'
  id: string
  source: string
  groups: ProposalGroup[]
  checked: Set<string>
  applied?: { count: number; prev: Project; at: number }
  undone?: boolean
}
interface BatchMsg {
  kind: 'batch'
  id: string
  sel: Set<string>
  confirm: boolean
  running: boolean
  states: Record<string, { state: BatchState; error?: string }>
  receipt?: { done: number; total: number; failures: string[]; at: number }
}
type Msg =
  | { kind: 'user'; id: string; text: string }
  | { kind: 'agent'; id: string; text: string; shown: number }
  | { kind: 'thinking'; id: string; label: string }
  | { kind: 'error'; id: string; text: string; retryText: string }
  | ProposalMsg
  | BatchMsg

const QUICK = [
  { label: '拆分镜', text: '把剧本拆成分镜' },
  { label: '优化提示词', text: '优化各节点的提示词' },
  { label: '补镜头', text: '检查叙事缺口，补缺失的镜头' },
  { label: '批量生成', text: '批量生成全部节点' },
  { label: '检查一致性', text: '检查全片一致性：景别、画幅、提示词与轨道缺口' },
]

const EXAMPLES = [
  '把开场拆细一点，补一个情绪特写',
  '哪些节点的提示词太弱？帮我优化',
  '检查一致性，看看还缺什么',
]

function intentOf(text: string): 'storyboard' | 'prompt' | 'shots' | 'batch' | 'check' | 'all' {
  if (/批量|全部生成|一键生成/.test(text)) return 'batch'
  if (/拆|分镜/.test(text) && !/补/.test(text)) return 'storyboard'
  if (/提示词|优化/.test(text)) return 'prompt'
  if (/补.*镜头|缺口|关键帧/.test(text)) return 'shots'
  if (/一致|检查|缺什么|质检/.test(text)) return 'check'
  return 'all'
}

export default function AgentDrawer({ project, providers, defaults, selectedId, viewMode, expanded, onExpandedChange, panelOpen, onOpenProviders, onGenerateNode, onApplyProject }: Props) {
  const brain = useMemo(() => brainChannel(providers, defaults), [providers, defaults])
  const context = useMemo(() => buildContext(project, selectedId, defaults), [project, selectedId, defaults])
  const [mode, setMode] = useState<AgentMode>(
    viewMode === 'storyboard' ? 'director' : viewMode === 'timeline' ? 'edit' : 'generate')
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [removedCtx, setRemovedCtx] = useState<Set<string>>(new Set())
  const bodyRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const barInputRef = useRef<HTMLInputElement>(null)
  const modeLabel = AGENT_MODES.find(m => m.key === mode)?.label ?? '导演助手'
  const projectRef = useRef(project)
  projectRef.current = project

  const doneCount = project.nodes.filter(n => n.status === 'done').length
  const generatable = project.nodes.filter(n => n.type !== 'sticky' && n.type !== 'group')

  /* 上下文 chips：选中 + 上游 + 下游，可逐个移除（移除后不带入分析） */
  const ctxChips = useMemo(() => {
    const chips: { key: string; label: string; role: string }[] = []
    if (context.selectedTitle) chips.push({ key: 'sel:' + context.selectedTitle, label: context.selectedTitle, role: '选中' })
    context.upstream.forEach(t => chips.push({ key: 'up:' + t, label: t, role: '上游' }))
    context.downstream.forEach(t => chips.push({ key: 'down:' + t, label: t, role: '下游' }))
    return chips
  }, [context])
  const activeCtx = ctxChips.filter(c => !removedCtx.has(c.key))

  /* Esc 收起对话卡回浮动条（对话保留） */
  useEffect(() => {
    if (!expanded || panelOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onExpandedChange(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded, panelOpen, onExpandedChange])

  /* 展开时聚焦输入框并滚到最新消息；收起不抢焦点 */
  useEffect(() => {
    if (!expanded || panelOpen) return
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
    inputRef.current?.focus({ preventScroll: true })
  }, [expanded, panelOpen])

  /* 新消息自动滚到底 */
  useEffect(() => {
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgs])

  /* 流式打字：agent 消息 shown 逐步推进到全文 */
  useEffect(() => {
    const streaming = msgs.find(m => m.kind === 'agent' && m.shown < m.text.length)
    if (!streaming || streaming.kind !== 'agent') return
    const t = window.setTimeout(() => {
      setMsgs(prev => prev.map(m => m.id === streaming.id && m.kind === 'agent'
        ? { ...m, shown: Math.min(m.text.length, m.shown + 3) } : m))
    }, 24)
    return () => window.clearTimeout(t)
  }, [msgs])

  const patchMsg = (id: string, fn: (m: Msg) => Msg) =>
    setMsgs(prev => prev.map(m => (m.id === id ? fn(m) : m)))

  const agentSay = (text: string) =>
    setMsgs(prev => [...prev, { kind: 'agent', id: uid(), text, shown: 0 }])

  const localReply = (intent: ReturnType<typeof intentOf>): { text: string; groups: ProposalGroup[] } => {
    const all = buildProposals(projectRef.current, defaults)
    const pick = (keys: string[]) => all.filter(g => keys.includes(g.key))
    const groups = intent === 'storyboard' ? pick(['storyboard'])
      : intent === 'prompt' ? pick(['prompt'])
      : intent === 'shots' ? pick(['shots', 'tracks'])
      : all
    const total = groups.reduce((s, g) => s + g.items.length, 0)
    if (!total) {
      return {
        groups: [],
        text: intent === 'check'
          ? '我检查了一遍：分镜、提示词、镜头链、字幕与配乐都没有明显缺口，结构是完整的。想推进的话可以直接让我批量生成。'
          : '这一项我看过了，当前没有需要改的——对应内容已经齐了。换个指令试试，或让我做一次全面检查。',
      }
    }
    const names = groups.map(g => `「${g.title}」${g.items.length} 项`).join('、')
    return {
      groups,
      text: `看完了。${intent === 'check' ? '一致性检查发现' : '我准备了'} ${names}，都在下面这张卡里——逐项勾选，确认后再应用，应用后也能一键撤销。`,
    }
  }

  const send = async (raw: string) => {
    const text = raw.trim()
    if (!text || busy) return
    setInput('')
    onExpandedChange(true)
    setBusy(true)
    const thinkId = uid()
    setMsgs(prev => [
      ...prev,
      { kind: 'user', id: uid(), text },
      { kind: 'thinking', id: thinkId, label: brain.ready ? `正在调用 ${brain.provider?.name} · ${brain.model} 分析…` : '正在分析画布与时间线…' },
    ])
    const intent = intentOf(text)
    const finishThinking = () => setMsgs(prev => prev.filter(m => m.id !== thinkId))

    /* 批量生成：直接给批量卡，不走提案 */
    if (intent === 'batch') {
      await new Promise(r => setTimeout(r, 450))
      finishThinking()
      agentSay(`好，这是批量生成卡：勾选要生成的节点，确认成本后开始，进度就在这张卡里。当前走验证通道产出样例 Take，真实供应商单价未知、我不编造。`)
      setMsgs(prev => [...prev, {
        kind: 'batch', id: uid(),
        sel: new Set(generatable.filter(n => n.status !== 'done').map(n => n.id)),
        confirm: false, running: false, states: {},
      }])
      setBusy(false)
      return
    }

    if (brain.ready) {
      try {
        const excluded = ctxChips.filter(c => removedCtx.has(c.key)).map(c => c.label)
        const ctxText = context.summary + (excluded.length ? `\n用户已从上下文移除：${excluded.join('、')}，不要针对它们提提案。` : '')
        const result = await callBrain(brain, mode, text, ctxText)
        const { items, dropped } = aiToItems(result.proposals, projectRef.current, defaults)
        finishThinking()
        if (!items.length) throw new Error('大脑提案无法落到当前项目节点')
        agentSay(`${result.summary || '分析完成。'}共 ${items.length} 条提案${dropped ? `（${dropped} 条因目标节点不存在已丢弃）` : ''}，勾选后应用。`)
        setMsgs(prev => [...prev, {
          kind: 'proposals', id: uid(),
          source: `大脑 ${result.modelLabel} 真实调用`,
          groups: [{ key: 'ai', title: '大脑提案', desc: `由 ${result.modelLabel} 基于上下文生成，应用无费用，后续生成费用未知。`, items }],
          checked: new Set(items.map(i => i.id)),
        }])
      } catch (e) {
        finishThinking()
        setMsgs(prev => [...prev, {
          kind: 'error', id: uid(),
          text: `大脑调用失败：${e instanceof Error ? e.message : String(e)}。可以重试，或先用本地规则分析。`,
          retryText: text,
        }])
      } finally {
        setBusy(false)
      }
      return
    }

    /* 本地规则兜底（明确标注） */
    await new Promise(r => setTimeout(r, 650))
    finishThinking()
    const { text: reply, groups } = localReply(intent)
    agentSay(reply)
    if (groups.length) {
      setMsgs(prev => [...prev, {
        kind: 'proposals', id: uid(),
        source: `本地规则兜底（${brain.reason}）`,
        groups,
        checked: new Set(groups.flatMap(g => g.items.map(i => i.id))),
      }])
    }
    setBusy(false)
  }

  const sendLocalFallback = (text: string) => {
    const intent = intentOf(text)
    const { text: reply, groups } = localReply(intent === 'batch' ? 'all' : intent)
    agentSay(`先用本地规则看：${reply}`)
    if (groups.length) {
      setMsgs(prev => [...prev, {
        kind: 'proposals', id: uid(), source: '本地规则兜底（大脑调用失败后）',
        groups, checked: new Set(groups.flatMap(g => g.items.map(i => i.id))),
      }])
    }
  }

  /* ---- 提案卡内应用 / 撤销 ---- */
  const applyProposalMsg = (msg: ProposalMsg) => {
    const items = msg.groups.flatMap(g => g.items).filter(i => msg.checked.has(i.id))
    if (!items.length || msg.applied) return
    const prev = projectRef.current
    const next = items.reduce((p, item) => item.apply(p), prev)
    onApplyProject(next)
    patchMsg(msg.id, m => m.kind === 'proposals'
      ? { ...m, applied: { count: items.length, prev, at: Date.now() }, undone: false } : m)
    agentSay(`✓ 已应用 ${items.length} 项（${items.map(i => i.label).join('、')}）。来源：${msg.source}；应用无费用，后续生成费用未知。不满意可以在卡里撤销。`)
  }

  const undoProposalMsg = (msg: ProposalMsg) => {
    if (!msg.applied || msg.undone) return
    onApplyProject(msg.applied.prev)
    patchMsg(msg.id, m => m.kind === 'proposals' ? { ...m, undone: true } : m)
    agentSay('已撤销这次应用，画布恢复到应用前。卡里的勾选还在，改完可以重新应用。')
  }

  /* ---- 批量卡内运行 / 重试 ---- */
  const runBatchMsg = async (msg: BatchMsg, ids: string[]) => {
    if (msg.running || !ids.length) return
    patchMsg(msg.id, m => m.kind === 'batch' ? {
      ...m, running: true, confirm: false,
      states: { ...m.states, ...Object.fromEntries(ids.map(id => [id, { state: 'queued' as BatchState }])) },
    } : m)
    const failures: string[] = []
    let done = 0
    for (const id of ids) {
      const node = projectRef.current.nodes.find(n => n.id === id)
      patchMsg(msg.id, m => m.kind === 'batch'
        ? { ...m, states: { ...m.states, [id]: { state: 'running' } } } : m)
      const r = await onGenerateNode(id)
      if (r.ok) {
        done++
        patchMsg(msg.id, m => m.kind === 'batch'
          ? { ...m, states: { ...m.states, [id]: { state: 'done' } } } : m)
      } else {
        failures.push(`${node?.title ?? id}：${r.error ?? '生成失败'}`)
        patchMsg(msg.id, m => m.kind === 'batch'
          ? { ...m, states: { ...m.states, [id]: { state: 'failed', error: r.error } } } : m)
      }
    }
    patchMsg(msg.id, m => m.kind === 'batch'
      ? { ...m, running: false, receipt: { done, total: ids.length, failures, at: Date.now() } } : m)
    agentSay(failures.length
      ? `批量生成完成 ${done}/${ids.length}，${failures.length} 项失败（${failures.join('；')}），卡里可以单独重试。产出为验证样例 Take，单价未知。`
      : `✓ 批量生成完成 ${done}/${ids.length}，回执在卡里。产出为验证样例 Take，真实供应商单价未知。`)
  }

  const autoGrow = () => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(120, el.scrollHeight) + 'px'
  }

  return (
    <div className={`ad-copilot view-${viewMode}${expanded ? ' expanded' : ''}${panelOpen ? ' avoid' : ''}`}
      aria-hidden={panelOpen || undefined}>
      {!expanded ? (
        <form className="ad-bar" aria-label="Agent Copilot"
          onSubmit={e => { e.preventDefault(); void send(input) }}>
          <button type="button" className="ad-bar-mode" aria-label={`展开${modeLabel}对话`}
            title={brain.ready ? `大脑 ${brain.provider?.name} · ${brain.model}（真实调用）` : `本地规则兜底（${brain.reason}）`}
            onClick={() => onExpandedChange(true)}>
            <span className="ad-bar-spark">✦</span>
            <span>{busy ? '思考中…' : modeLabel}</span>
            <i className={`ad-bar-dot${brain.ready ? ' ready' : ''}`} />
          </button>
          <input ref={barInputRef} value={input} disabled={busy}
            placeholder={busy ? '助手正在处理…' : '跟导演助手说要改什么，如：把开场拆细一点'}
            aria-label="给 Agent 发指令"
            onChange={e => setInput(e.target.value)} />
          <button type="submit" className="ad-send ad-bar-send" disabled={busy || !input.trim()} aria-label="发送">↑</button>
          <button type="button" className="ad-bar-expand" aria-label="展开 Agent 对话" title="展开对话"
            onClick={() => onExpandedChange(true)}>⌃</button>
        </form>
      ) : (
      <section className="ad-shell ad-chat" role="dialog" aria-label="Agent 助手">
        <header className="ad-head">
          <span className="ad-avatar">✦</span>
          <div className="ad-head-text">
            <h2>{modeLabel}</h2>
            <p>{project.name} · {project.nodes.length} 节点 · 已生成 {doneCount} · {brain.ready ? `大脑 ${brain.provider?.name} · ${brain.model}` : '本地规则兜底'}</p>
          </div>
          {!brain.ready && <button className="ad-head-config" onClick={onOpenProviders}>去配置渠道</button>}
          <button className="ad-close ad-collapse" onClick={() => onExpandedChange(false)} aria-label="收起为浮动条" title="收起（Esc）">⌄</button>
        </header>

        <div className="ad-modes" role="tablist" aria-label="Agent 模式">
          {AGENT_MODES.map(m => (
            <button key={m.key} role="tab" aria-selected={mode === m.key} aria-pressed={mode === m.key}
              className={mode === m.key ? 'on' : ''} title={m.hint}
              onClick={() => setMode(m.key)}>{m.label}</button>
          ))}
        </div>

        <div className="ad-body ad-msgs" ref={bodyRef}>
          {msgs.length === 0 && (
            <div className="ad-welcome">
              <span className="ad-welcome-avatar">✦</span>
              <h3>我是导演助手，直接跟我说要改什么</h3>
              <p>{brain.ready
                ? `大脑已接通 ${brain.provider?.name} · ${brain.model}，分析会真实调用；提案先给你勾选确认，应用后可撤销，成本未知不编造。`
                : `当前是本地规则兜底（${brain.reason}），提案由本地规则生成并明确标注；去供应商设置接上文本渠道后即可真实调用。`}</p>
              <div className="ad-examples">
                {EXAMPLES.map(ex => (
                  <button key={ex} onClick={() => void send(ex)}>{ex}</button>
                ))}
              </div>
            </div>
          )}

          {msgs.map(m => {
            if (m.kind === 'user') return (
              <div key={m.id} className="ad-msg user"><div className="ad-bubble">{m.text}</div></div>
            )
            if (m.kind === 'thinking') return (
              <div key={m.id} className="ad-msg agent">
                <span className="ad-msg-avatar">✦</span>
                <div className="ad-bubble thinking"><span className="ad-dots"><i /><i /><i /></span>{m.label}</div>
              </div>
            )
            if (m.kind === 'agent') return (
              <div key={m.id} className="ad-msg agent">
                <span className="ad-msg-avatar">✦</span>
                <div className="ad-bubble">{m.text.slice(0, m.shown)}{m.shown < m.text.length && <span className="ad-caret" />}</div>
              </div>
            )
            if (m.kind === 'error') return (
              <div key={m.id} className="ad-msg agent">
                <span className="ad-msg-avatar err">!</span>
                <div className="ad-bubble err">
                  <p>{m.text}</p>
                  <div className="ad-err-actions">
                    <button className="primary" disabled={busy} onClick={() => void send(m.retryText)}>重试</button>
                    <button disabled={busy} onClick={() => sendLocalFallback(m.retryText)}>用本地规则分析</button>
                  </div>
                </div>
              </div>
            )
            if (m.kind === 'proposals') {
              const items = m.groups.flatMap(g => g.items)
              const selCount = items.filter(i => m.checked.has(i.id)).length
              return (
                <div key={m.id} className="ad-msg agent wide">
                  <span className="ad-msg-avatar">✦</span>
                  <div className="ad-card">
                    <div className="ad-card-head">
                      <strong>提案 · {selCount}/{items.length} 已选</strong>
                      <em>{m.source}</em>
                    </div>
                    {m.groups.map(g => (
                      <section key={g.key} className="ad-group">
                        <div className="ad-group-head"><h3>{g.title}</h3>
                          <span>{g.items.filter(i => m.checked.has(i.id)).length}/{g.items.length}</span></div>
                        <p className="ad-group-desc">{g.desc}</p>
                        {g.items.map(item => {
                          const on = m.checked.has(item.id)
                          return (
                            <label key={item.id} className={`ad-item ${on ? 'on' : ''}`}>
                              <input type="checkbox" checked={on} disabled={!!m.applied && !m.undone}
                                onChange={() => patchMsg(m.id, x => {
                                  if (x.kind !== 'proposals') return x
                                  const checked = new Set(x.checked)
                                  if (checked.has(item.id)) checked.delete(item.id); else checked.add(item.id)
                                  return { ...x, checked }
                                })} />
                              <span className="ad-item-main">
                                <span className="ad-item-top"><strong>{item.label}</strong><em>{item.cost}</em></span>
                                <span className="ad-item-detail">{item.detail}</span>
                                {(item.before || item.after) && (
                                  <span className="ad-diff">
                                    {item.before && <span className="ad-diff-before">− {item.before}</span>}
                                    {item.after && <span className="ad-diff-after">+ {item.after}</span>}
                                  </span>
                                )}
                              </span>
                            </label>
                          )
                        })}
                      </section>
                    ))}
                    <div className="ad-card-foot">
                      {m.applied && !m.undone ? (
                        <>
                          <span className="ad-applied-note">✓ 已应用 {m.applied.count} 项 · {new Date(m.applied.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                          <button className="ad-undo" onClick={() => undoProposalMsg(m)}>撤销本次应用</button>
                        </>
                      ) : (
                        <>
                          <button className="ghost" onClick={() => patchMsg(m.id, x => x.kind === 'proposals'
                            ? { ...x, checked: selCount === items.length ? new Set() : new Set(items.map(i => i.id)) } : x)}>
                            {selCount === items.length ? '清空' : '全选'}
                          </button>
                          <button className="primary" disabled={!selCount} onClick={() => applyProposalMsg(m)}>
                            {m.undone ? `重新应用所选（${selCount}）` : `应用所选（${selCount}）`}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )
            }
            /* batch */
            const targets = generatable.filter(n => m.sel.has(n.id))
            const finished = targets.filter(n => ['done', 'failed'].includes(m.states[n.id]?.state ?? '')).length
            return (
              <div key={m.id} className="ad-msg agent wide">
                <span className="ad-msg-avatar">✦</span>
                <div className="ad-card">
                  <div className="ad-card-head">
                    <strong>批量生成 · {m.sel.size}/{generatable.length} 已选</strong>
                    <em>验证通道 · 单价未知</em>
                  </div>
                  <div className="ad-batch-tools">
                    <button onClick={() => patchMsg(m.id, x => x.kind === 'batch' ? { ...x, sel: new Set(generatable.map(n => n.id)) } : x)}>全选可生成</button>
                    <button onClick={() => patchMsg(m.id, x => x.kind === 'batch' ? { ...x, sel: new Set(generatable.filter(n => n.status !== 'done').map(n => n.id)) } : x)}>只选未生成</button>
                    <button onClick={() => patchMsg(m.id, x => x.kind === 'batch' ? { ...x, sel: new Set() } : x)}>清空</button>
                  </div>
                  {generatable.map(n => {
                    const st = m.states[n.id]
                    return (
                      <label key={n.id} className={`ad-batch-row ${m.sel.has(n.id) ? 'on' : ''}`}>
                        <input type="checkbox" checked={m.sel.has(n.id)} disabled={m.running}
                          onChange={() => patchMsg(m.id, x => {
                            if (x.kind !== 'batch') return x
                            const sel = new Set(x.sel)
                            if (sel.has(n.id)) sel.delete(n.id); else sel.add(n.id)
                            return { ...x, sel }
                          })} />
                        <span className="ad-batch-title">{n.title}</span>
                        <em>{NODE_LABEL[n.type]} · {n.model}</em>
                        <span className={`ad-batch-state ${st?.state ?? ''}`}>
                          {st?.state === 'queued' ? '排队'
                            : st?.state === 'running' ? '生成中…'
                            : st?.state === 'done' ? '✓ 完成'
                            : st?.state === 'failed' ? `✕ ${st.error ?? '失败'}`
                            : n.status === 'done' ? '已生成' : '待生成'}
                        </span>
                        {st?.state === 'failed' && !m.running && (
                          <button className="ad-retry" onClick={e => { e.preventDefault(); void runBatchMsg(m, [n.id]) }}>重试</button>
                        )}
                      </label>
                    )
                  })}
                  {(m.running || finished > 0) && targets.length > 0 && (
                    <div className="ad-progress" aria-label="批量生成进度">
                      <i style={{ width: `${Math.round((finished / targets.length) * 100)}%` }} />
                      <span>{finished}/{targets.length}</span>
                    </div>
                  )}
                  {m.receipt && !m.running && (
                    <p className="ad-batch-receipt">
                      回执：完成 {m.receipt.done}/{m.receipt.total}
                      {m.receipt.failures.length ? ` · 失败 ${m.receipt.failures.join('；')}` : ' · 无失败'}
                      {' '}· {new Date(m.receipt.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      {' '}· 验证样例 Take，单价未知
                    </p>
                  )}
                  {m.confirm ? (
                    <div className="ad-cost-confirm">
                      <strong>成本确认</strong>
                      <p>将生成 {targets.length} 个节点（{[...new Set(targets.map(n => n.model))].join('、')}）。当前为验证通道，不产生真实费用；接入真实供应商后单价取决于其定价、目前未知，届时会在此显示预估再确认。</p>
                      <div>
                        <button className="primary" onClick={() => void runBatchMsg(m, targets.map(n => n.id))}>确认并开始生成</button>
                        <button onClick={() => patchMsg(m.id, x => x.kind === 'batch' ? { ...x, confirm: false } : x)}>取消</button>
                      </div>
                    </div>
                  ) : (
                    <button className="ad-batch-run" disabled={!targets.length || m.running} aria-pressed={m.running}
                      onClick={() => patchMsg(m.id, x => x.kind === 'batch' ? { ...x, confirm: true } : x)}>
                      {m.running ? '批量生成中…' : `批量生成所选（${targets.length}）`}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="ad-composer">
          <div className="ad-ctx-bar" aria-label="上下文">
            <span className="ad-ctx-label">上下文</span>
            {activeCtx.length === 0 && <span className="ad-ctx-empty">整项目分析（未选中节点）</span>}
            {activeCtx.map(c => (
              <span key={c.key} className={`ad-chip ${c.role === '选中' ? 'sel' : ''}`}>
                <em>{c.role}</em>{c.label}
                <button aria-label={`移除上下文 ${c.label}`} title="移除后不带入分析"
                  onClick={() => setRemovedCtx(s => new Set([...s, c.key]))}>✕</button>
              </span>
            ))}
            {removedCtx.size > 0 && (
              <button className="ad-ctx-restore" onClick={() => setRemovedCtx(new Set())}>恢复全部</button>
            )}
          </div>
          <div className="ad-quick">
            {QUICK.map(q => (
              <button key={q.label} disabled={busy} onClick={() => void send(q.text)}>{q.label}</button>
            ))}
          </div>
          <div className="ad-input-row">
            <textarea ref={inputRef} value={input} rows={1}
              placeholder={busy ? '助手正在处理…' : '跟导演助手说要改什么，如：把开场拆细一点'}
              onChange={e => { setInput(e.target.value); autoGrow() }}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input) }
              }} />
            <button className="ad-send" disabled={busy || !input.trim()} aria-label="发送"
              onClick={() => void send(input)}>↑</button>
          </div>
          <p className="ad-composer-note">Enter 发送 · Shift+Enter 换行 · 提案确认后才应用 · {brain.ready ? `大脑 ${brain.provider?.name} · ${brain.model}` : '本地规则兜底'} · 成本未知不编造</p>
        </div>
      </section>
      )}
    </div>
  )
}

export { AgentDrawer }
