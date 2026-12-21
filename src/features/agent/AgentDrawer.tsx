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
  onClose: () => void
  onOpenProviders: () => void
  onGenerateNode: (id: string) => Promise<{ ok: boolean; error?: string }>
  onApplyProject: (p: Project) => void
}

interface Receipt {
  id: string
  at: number
  title: string
  source: string
  lines: string[]
  failures: string[]
  prev?: Project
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

export default function AgentDrawer({ project, providers, defaults, selectedId, viewMode, onClose, onOpenProviders, onGenerateNode, onApplyProject }: Props) {
  const brain = useMemo(() => brainChannel(providers, defaults), [providers, defaults])
  const context = useMemo(() => buildContext(project, selectedId, defaults), [project, selectedId, defaults])
  const [mode, setMode] = useState<AgentMode>(
    viewMode === 'storyboard' ? 'director' : viewMode === 'timeline' ? 'edit' : 'generate')
  const [instruction, setInstruction] = useState('')
  const [analyzing, setAnalyzing] = useState(false)
  const [aiGroup, setAiGroup] = useState<ProposalGroup | null>(null)
  const [brainNote, setBrainNote] = useState('')
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [checked, setChecked] = useState<Set<string>>(() => new Set())
  const [batchSel, setBatchSel] = useState<Set<string>>(() => new Set())
  const [batchConfirm, setBatchConfirm] = useState(false)
  const [batchState, setBatchState] = useState<Record<string, { state: BatchState; error?: string }>>({})
  const [batchRunning, setBatchRunning] = useState(false)

  const localGroups = useMemo(() => buildProposals(project, defaults), [project, defaults])
  const groups = useMemo(
    () => (aiGroup ? [aiGroup, ...localGroups] : localGroups),
    [aiGroup, localGroups])
  const allItems = useMemo(() => groups.flatMap(g => g.items), [groups])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const seenRef = useRef(new Set<string>())
  useEffect(() => {
    const fresh = allItems.filter(i => !seenRef.current.has(i.id))
    if (!fresh.length) return
    fresh.forEach(i => seenRef.current.add(i.id))
    setChecked(prev => new Set([...prev, ...fresh.map(i => i.id)]))
  }, [allItems])

  const selected = allItems.filter(i => checked.has(i.id))
  const toggle = (id: string) => setChecked(s => {
    const next = new Set(s)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  const pushReceipt = (r: Omit<Receipt, 'id' | 'at'>) =>
    setReceipts(prev => [{ ...r, id: uid(), at: Date.now() }, ...prev].slice(0, 6))

  const analyze = async () => {
    if (analyzing) return
    if (!brain.ready) {
      setBrainNote(`本地规则兜底：${brain.reason}。下方提案由本地规则分析画布与时间线生成，不调用大模型。`)
      return
    }
    setAnalyzing(true)
    setBrainNote(`正在调用 ${brain.provider?.name} · ${brain.model} 分析…`)
    try {
      const result = await callBrain(brain, mode, instruction.trim(), context.summary)
      const { items, dropped } = aiToItems(result.proposals, project, defaults)
      if (!items.length) throw new Error('大脑提案无法落到当前项目节点')
      setAiGroup({
        key: 'ai', title: '大脑提案',
        desc: result.summary || `由 ${result.modelLabel} 基于选中节点与上下游上下文生成。`,
        items,
      })
      setBrainNote(`✓ 已真实调用 ${result.modelLabel}，生成 ${items.length} 条提案${dropped ? `（${dropped} 条因目标节点不存在已丢弃）` : ''}。逐项勾选后应用。`)
    } catch (e) {
      setAiGroup(null)
      setBrainNote(`大脑调用失败，已回退本地规则兜底：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setAnalyzing(false)
    }
  }

  const applySelected = () => {
    if (!selected.length) return
    const next = selected.reduce((p, item) => item.apply(p), project)
    pushReceipt({
      title: `已应用 ${selected.length} 项提案`,
      source: aiGroup && selected.some(i => aiGroup.items.includes(i))
        ? `大脑 ${brain.provider?.name ?? ''} · ${brain.model} + 本地规则`
        : '本地规则（未调用大模型）',
      lines: selected.map(i => i.label),
      failures: [],
      prev: project,
    })
    onApplyProject(next)
  }

  /* ---- 批量生成编排 ---- */
  const generatable = project.nodes.filter(n => n.type !== 'sticky' && n.type !== 'group')
  const batchTargets = generatable.filter(n => batchSel.has(n.id))
  const batchDone = batchTargets.filter(n => batchState[n.id]?.state === 'done').length
  const batchFailed = batchTargets.filter(n => batchState[n.id]?.state === 'failed')

  const runBatch = async (ids: string[]) => {
    if (batchRunning || !ids.length) return
    setBatchRunning(true)
    setBatchConfirm(false)
    setBatchState(prev => {
      const next = { ...prev }
      ids.forEach(id => { next[id] = { state: 'queued' } })
      return next
    })
    const failures: string[] = []
    let done = 0
    for (const id of ids) {
      const node = project.nodes.find(n => n.id === id)
      setBatchState(prev => ({ ...prev, [id]: { state: 'running' } }))
      const r = await onGenerateNode(id)
      if (r.ok) {
        done++
        setBatchState(prev => ({ ...prev, [id]: { state: 'done' } }))
      } else {
        failures.push(`${node?.title ?? id}：${r.error ?? '生成失败'}`)
        setBatchState(prev => ({ ...prev, [id]: { state: 'failed', error: r.error } }))
      }
    }
    setBatchRunning(false)
    pushReceipt({
      title: `批量生成完成 ${done}/${ids.length}`,
      source: '验证通道（真实供应商生成未接入，产出为验证样例 Take）· 单价未知',
      lines: ids.map(id => project.nodes.find(n => n.id === id)?.title ?? id),
      failures,
    })
  }

  const doneCount = project.nodes.filter(n => n.status === 'done').length

  return (
    <div className="ad-overlay" onClick={onClose}>
      <aside className="ad" role="dialog" aria-label="Agent 助手" onClick={e => e.stopPropagation()}>
        <header className="ad-head">
          <span className="ad-avatar">✦</span>
          <div className="ad-head-text">
            <h2>导演助手</h2>
            <p>{project.name} · {project.nodes.length} 节点 · 已生成 {doneCount}</p>
          </div>
          <button className="ad-close" onClick={onClose} aria-label="关闭">✕</button>
        </header>

        <div className="ad-modes" role="tablist" aria-label="Agent 模式">
          {AGENT_MODES.map(m => (
            <button key={m.key} role="tab" aria-selected={mode === m.key} aria-pressed={mode === m.key}
              className={mode === m.key ? 'on' : ''} title={m.hint}
              onClick={() => setMode(m.key)}>{m.label}</button>
          ))}
        </div>

        <div className={`ad-brain ${brain.ready ? 'ready' : ''}`}>
          <div className="ad-brain-top">
            <strong>{brain.ready ? '● 大脑已接通' : '○ 本地规则兜底'}</strong>
            <span>{brain.provider?.name ?? '未配置'} · {brain.model}</span>
            {!brain.ready && <button onClick={onOpenProviders}>去配置渠道</button>}
          </div>
          <p>{brain.ready
            ? '分析将真实调用文本默认渠道（OpenAI 兼容接口），Key 仅保存在本机浏览器、不回显。提案逐项勾选确认后才应用，成本未知不编造。'
            : `${brain.reason}。在供应商设置里把文本默认渠道切到已填地址与 Key 的供应商后，即可真实调用；当前提案由本地规则生成。`}</p>
          <p className="ad-context">
            上下文已自动带入：{context.selectedTitle
              ? <>选中「{context.selectedTitle}」· 上游 {context.upstream.length} · 下游 {context.downstream.length}</>
              : '未选中节点（整项目分析）'} · 项目设置与四类默认渠道
          </p>
          <div className="ad-ask">
            <input value={instruction} onChange={e => setInstruction(e.target.value)}
              placeholder="给助手的指令，如：把开场拆细一点，补情绪特写"
              onKeyDown={e => { if (e.key === 'Enter') void analyze() }} />
            <button className={analyzing ? 'on' : ''} aria-pressed={analyzing}
              disabled={analyzing} onClick={() => void analyze()}>
              {analyzing ? '分析中…' : '分析并提案'}
            </button>
          </div>
          {brainNote && <p className="ad-brain-note">{brainNote}</p>}
        </div>

        <div className="ad-body">
          {receipts.map(r => (
            <div className="ad-receipt" key={r.id}>
              <div className="ad-receipt-head">
                <strong>{r.failures.length ? '⚠' : '✓'} {r.title}</strong>
                <span>{new Date(r.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </div>
              <p className="ad-receipt-source">来源：{r.source}</p>
              <ul>{r.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
              {r.failures.length > 0 && (
                <ul className="ad-receipt-fail">{r.failures.map((l, i) => <li key={i}>失败 · {l}</li>)}</ul>
              )}
              <div className="ad-receipt-actions">
                {r.prev && <button onClick={() => {
                  onApplyProject(r.prev!)
                  setReceipts(prev => prev.filter(x => x.id !== r.id))
                }}>撤销本次应用</button>}
                <button className="ghost" onClick={() => setReceipts(prev => prev.filter(x => x.id !== r.id))}>知道了</button>
              </div>
            </div>
          ))}

          {groups.length === 0 && receipts.length === 0 && (
            <div className="ad-empty">
              <p>当前项目结构完整：分镜、提示词、镜头、字幕与配乐都没有明显缺口。</p>
              <p>在上方输入指令让助手分析，或新增文本/镜头后再打开。</p>
            </div>
          )}

          {groups.map(g => (
            <section key={g.key} className="ad-group">
              <div className="ad-group-head">
                <h3>{g.title}</h3>
                <span>{g.items.filter(i => checked.has(i.id)).length}/{g.items.length} 已选</span>
              </div>
              <p className="ad-group-desc">{g.desc}</p>
              {g.items.map(item => {
                const on = checked.has(item.id)
                return (
                  <label key={item.id} className={`ad-item ${on ? 'on' : ''}`}>
                    <input type="checkbox" checked={on} onChange={() => toggle(item.id)} />
                    <span className="ad-item-main">
                      <span className="ad-item-top">
                        <strong>{item.label}</strong>
                        <em>{item.cost}</em>
                      </span>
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

          <section className="ad-group ad-batch">
            <div className="ad-group-head">
              <h3>批量生成编排</h3>
              <span>{batchSel.size}/{generatable.length} 已选</span>
            </div>
            <p className="ad-group-desc">勾选节点一键排队生成，逐个推进并显示进度；失败项可单独重试。当前走验证通道产出样例 Take，真实供应商单价未知、不编造。</p>
            <div className="ad-batch-tools">
              <button aria-pressed={generatable.length > 0 && generatable.every(n => batchSel.has(n.id))}
                onClick={() => setBatchSel(new Set(generatable.map(n => n.id)))}>全选可生成</button>
              <button onClick={() => setBatchSel(new Set(
                generatable.filter(n => n.status !== 'done').map(n => n.id)))}>只选未生成</button>
              <button onClick={() => setBatchSel(new Set())}>清空</button>
            </div>
            {generatable.map(n => {
              const st = batchState[n.id]
              return (
                <label key={n.id} className={`ad-batch-row ${batchSel.has(n.id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={batchSel.has(n.id)} disabled={batchRunning}
                    onChange={() => setBatchSel(s => {
                      const next = new Set(s)
                      if (next.has(n.id)) next.delete(n.id); else next.add(n.id)
                      return next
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
                  {st?.state === 'failed' && !batchRunning && (
                    <button className="ad-retry" onClick={e => {
                      e.preventDefault(); void runBatch([n.id])
                    }}>重试</button>
                  )}
                </label>
              )
            })}
            {batchTargets.length > 0 && (batchRunning || batchDone > 0 || batchFailed.length > 0) && (
              <div className="ad-progress" aria-label="批量生成进度">
                <i style={{ width: `${Math.round(((batchDone + batchFailed.length) / Math.max(1, batchTargets.length)) * 100)}%` }} />
                <span>{batchDone + batchFailed.length}/{batchTargets.length}</span>
              </div>
            )}
            {batchConfirm ? (
              <div className="ad-cost-confirm">
                <strong>成本确认</strong>
                <p>将生成 {batchTargets.length} 个节点（{[...new Set(batchTargets.map(n => n.model))].join('、')}）。
                  当前为验证通道，不产生真实费用；接入真实供应商后单价取决于其定价、目前未知，届时会在此显示预估再确认。</p>
                <div>
                  <button className="primary" onClick={() => void runBatch(batchTargets.map(n => n.id))}>
                    确认并开始生成
                  </button>
                  <button onClick={() => setBatchConfirm(false)}>取消</button>
                </div>
              </div>
            ) : (
              <button className="ad-batch-run" disabled={!batchTargets.length || batchRunning}
                aria-pressed={batchRunning}
                onClick={() => setBatchConfirm(true)}>
                {batchRunning ? '批量生成中…' : `批量生成所选（${batchTargets.length}）`}
              </button>
            )}
          </section>
        </div>

        <footer className="ad-foot">
          <div className="ad-foot-meta">
            <span>已选 {selected.length} 项提案</span>
            <small>{brain.ready ? `大脑 ${brain.provider?.name} · ${brain.model}` : '本地规则兜底'} · 应用无费用 · 真实生成费用未知</small>
          </div>
          <button className="ad-select-all" disabled={!allItems.length}
            onClick={() => setChecked(prev => {
              const next = new Set(prev)
              const allOn = allItems.every(i => next.has(i.id))
              allItems.forEach(i => allOn ? next.delete(i.id) : next.add(i.id))
              return next
            })}>
            {allItems.length && allItems.every(i => checked.has(i.id)) ? '清空' : '全选'}
          </button>
          <button className="ad-apply" disabled={!selected.length} onClick={applySelected}>
            应用所选提案
          </button>
        </footer>
      </aside>
    </div>
  )
}

export { AgentDrawer }
