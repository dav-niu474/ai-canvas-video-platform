import { useEffect, useMemo, useRef, useState } from 'react'
import { uid, nodeKind, channelFor, type Clip, type CNode, type Defaults, type Project } from '../types'
import './AgentDrawer.css'

interface Props {
  project: Project
  defaults: Defaults
  onClose: () => void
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

  return groups
}

export default function AgentDrawer({ project, defaults, onClose, onApplyProject }: Props) {
  const groups = useMemo(() => buildProposals(project, defaults), [project, defaults])
  const allItems = useMemo(() => groups.flatMap(g => g.items), [groups])
  const [checked, setChecked] = useState<Set<string>>(() => new Set())
  const [receipt, setReceipt] = useState<{ at: number; labels: string[]; prev: Project } | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // 提案随项目变化重算时，只默认勾选从未见过的新提案；已见过的保留用户勾选状态，不重置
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

  const applySelected = () => {
    if (!selected.length) return
    const next = selected.reduce((p, item) => item.apply(p), project)
    setReceipt({ at: Date.now(), labels: selected.map(i => i.label), prev: project })
    onApplyProject(next)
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

        <div className="ad-rule-note">
          <strong>提案制 · 本地规则</strong>
          <span>以下提案由本地规则分析当前画布与时间线生成，不调用大模型、不产生调用费用；后续若接入真实生成，费用取决于供应商定价、目前未知。逐项勾选后才会应用到项目，应用前不会改动任何节点。</span>
        </div>

        <div className="ad-body">
          {receipt && (
            <div className="ad-receipt">
              <div className="ad-receipt-head">
                <strong>✓ 已应用 {receipt.labels.length} 项提案</strong>
                <span>{new Date(receipt.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </div>
              <ul>{receipt.labels.map((l, i) => <li key={i}>{l}</li>)}</ul>
              <div className="ad-receipt-actions">
                <button onClick={() => { onApplyProject(receipt.prev); setReceipt(null) }}>撤销本次应用</button>
                <button className="ghost" onClick={() => setReceipt(null)}>知道了</button>
              </div>
            </div>
          )}

          {groups.length === 0 && !receipt && (
            <div className="ad-empty">
              <p>当前项目结构完整：分镜、提示词、字幕与配乐都没有明显缺口。</p>
              <p>新增文本或镜头后，再打开助手即可获得新的提案。</p>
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
        </div>

        <footer className="ad-foot">
          <div className="ad-foot-meta">
            <span>已选 {selected.length} 项</span>
            <small>本地规则应用无调用费用 · 真实生成费用未知（当前走验证通道）</small>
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
