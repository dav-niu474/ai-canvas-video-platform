import { useMemo, useState } from 'react'
import type { Clip, Defaults, Project } from '../../types'
import { uid, channelFor } from '../../types'
import './Storyboard.css'

interface Props {
  project: Project
  defaults: Defaults
  onChange: (p: Project) => void
  onSelectNode: (id: string) => void
  onLocateNode?: (id: string) => void
  onRunNode?: (id: string) => void
}

const SHOTS = ['远景', '全景', '中景', '近景', '特写', '大特写']
const STATUS: Record<string, { label: string; cls: string }> = {
  idle: { label: '待生成', cls: 'idle' },
  queued: { label: '排队中', cls: 'queued' },
  generating: { label: '生成中', cls: 'gen' },
  done: { label: '已完成', cls: 'done' },
  failed: { label: '失败', cls: 'failed' },
}
const round1 = (n: number) => Math.round(n * 10) / 10
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`

/** 按镜头顺序重排视频轨：顺序与 start 与分镜墙严格同步（首尾相接）。 */
function reflowVideo(project: Project, nodes = project.nodes): Clip[] {
  const shotIds = nodes
    .filter(n => n.type === 'storyboard' || n.type === 'image' || n.type === 'video')
    .sort((a, b) => a.order - b.order)
    .map(n => n.id)
  const rank = new Map(shotIds.map((id, i) => [id, i]))
  let cursor = 0
  const video = project.clips
    .filter(c => c.track === 'video')
    .sort((a, b) => (rank.get(a.nodeId) ?? 999) - (rank.get(b.nodeId) ?? 999) || a.start - b.start)
    .map(c => {
      const next = { ...c, start: round1(cursor) }
      cursor += c.duration
      return next
    })
  const byId = new Map(video.map(c => [c.id, c]))
  return project.clips.map(c => byId.get(c.id) ?? c)
}

export default function Storyboard({ project, defaults, onChange, onSelectNode, onLocateNode, onRunNode }: Props) {
  const [sel, setSel] = useState('')
  const shots = useMemo(
    () => project.nodes.filter(n => n.type === 'storyboard' || n.type === 'image' || n.type === 'video').sort((a, b) => a.order - b.order),
    [project.nodes],
  )
  const total = shots.reduce((s, n) => {
    const clip = project.clips.find(c => c.track === 'video' && c.nodeId === n.id)
    return s + (clip?.duration ?? (n.type === 'image' ? 0 : n.duration))
  }, 0)
  const doneCount = shots.filter(n => n.status === 'done').length

  const commit = (nodes: Project['nodes'], clips?: Clip[]) => {
    const base = { ...project, nodes, clips: clips ?? project.clips, updatedAt: Date.now() }
    onChange({ ...base, clips: reflowVideo(base, nodes) })
  }

  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir
    if (j < 0 || j >= shots.length) return
    const orderOf = new Map(shots.map((n, i) => [n.id, i]))
    const a = shots[idx], b = shots[j]
    orderOf.set(a.id, j); orderOf.set(b.id, idx)
    commit(project.nodes.map(n => orderOf.has(n.id) ? { ...n, order: orderOf.get(n.id)! } : n))
  }

  const setDuration = (nodeId: string, delta: number) => {
    const node = project.nodes.find(n => n.id === nodeId)
    if (!node) return
    const clip = project.clips.find(c => c.track === 'video' && c.nodeId === nodeId)
    const dur = Math.max(0.5, round1((clip?.duration ?? node.duration) + delta))
    const nodes = project.nodes.map(n => n.id === nodeId ? { ...n, duration: dur } : n)
    const clips = clip
      ? project.clips.map(c => c.id === clip.id ? { ...c, duration: dur } : c)
      : [...project.clips, {
          id: uid(), track: 'video' as const, title: node.title, start: 0, duration: dur,
          nodeId, volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切', text: '',
          hue: (project.hue + shots.length * 28) % 360,
        }]
    commit(nodes, clips)
  }

  const patchNode = (nodeId: string, p: Partial<Project['nodes'][number]>) =>
    onChange({ ...project, nodes: project.nodes.map(n => n.id === nodeId ? { ...n, ...p } : n), updatedAt: Date.now() })

  const setLine = (nodeId: string, text: string) => {
    const voice = project.clips.find(c => c.track === 'voice' && c.nodeId === nodeId)
    const sub = project.clips.find(c => c.track === 'subtitle' && c.nodeId === nodeId)
    let clips = project.clips
    if (voice) clips = clips.map(c => c.id === voice.id ? { ...c, text } : c)
    if (sub) clips = clips.map(c => c.id === sub.id ? { ...c, text } : c)
    if (!voice && !sub && text) {
      const v = project.clips.find(c => c.track === 'video' && c.nodeId === nodeId)
      clips = [...clips, {
        id: uid(), track: 'voice', title: '配音', start: v?.start ?? 0, duration: v?.duration ?? 3,
        nodeId, volume: 100, fadeIn: 0.2, fadeOut: 0.2, transition: '硬切', text, hue: 160,
      }]
    }
    onChange({ ...project, clips, updatedAt: Date.now() })
  }

  const addShot = () => {
    const n = shots.length + 1
    const channel = channelFor(defaults, 'text')
    const node = {
      id: uid(), type: 'storyboard' as const, title: `分镜 ${n}`, x: 460 + (n - 1) * 420, y: 260,
      prompt: '', content: '', aspect: shots[0]?.aspect ?? '16:9', duration: 4, providerId: channel.providerId,
      model: channel.model, order: Math.max(-1, ...project.nodes.map(x => x.order)) + 1,
      shot: '中景', takes: [], starTakeId: '', annotations: [], versions: [], status: 'idle' as const,
    }
    const clip: Clip = {
      id: uid(), track: 'video', title: node.title, start: 0, duration: 4, nodeId: node.id,
      volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切', text: '',
      hue: (project.hue + n * 32) % 360,
    }
    commit([...project.nodes, node], [...project.clips, clip])
    setSel(node.id) // 留在分镜板，不跳画布；点「定位节点」才跳转
  }

  const removeShot = (nodeId: string) => {
    // 级联删除该镜头的全部片段（视频/配音/字幕/音乐）与相关连线
    const base = {
      ...project,
      nodes: project.nodes.filter(n => n.id !== nodeId),
      clips: project.clips.filter(c => c.nodeId !== nodeId),
      edges: project.edges.filter(e => e.from !== nodeId && e.to !== nodeId),
      updatedAt: Date.now(),
    }
    onChange({ ...base, clips: reflowVideo(base, base.nodes) })
    if (sel === nodeId) setSel('')
  }

  return (
    <section className="sb-root">
      <div className="sb-summary">
        <span>共 {shots.length} 个镜头 · 总时长 {Number.isInteger(total) ? total : total.toFixed(1)}s · 点卡片编辑，箭头调序</span>
        <button className="sb-add-small" onClick={addShot}>＋ 添加镜头</button>
      </div>

      {shots.length === 0 ? (
        <div className="sb-empty">
          <div className="sb-empty-icon">▦</div>
          <p>还没有镜头。添加第一个分镜，视频轨会自动生成对应片段。</p>
          <button className="sb-add" onClick={addShot}>＋ 添加镜头</button>
        </div>
      ) : (
        <div className="sb-wall">
          {shots.map((node, i) => {
            const clip = project.clips.find(c => c.track === 'video' && c.nodeId === node.id)
            const dur = clip?.duration ?? node.duration
            const hue = clip?.hue ?? (project.hue + i * 32) % 360
            const line = project.clips.find(c => (c.track === 'voice' || c.track === 'subtitle') && c.nodeId === node.id)?.text ?? ''
            const st = STATUS[node.status] ?? STATUS.idle
            return (
              <article
                key={node.id}
                className={'sb-card' + (sel === node.id ? ' selected' : '')}
                onClick={() => { setSel(node.id); onSelectNode(node.id) }}
              >
                <div className="sb-cover" style={{
                  background: `radial-gradient(120% 150% at ${18 + i * 18}% 0%, hsl(${hue} 48% 34%) 0%, hsl(${(hue + 45) % 360} 42% 18%) 55%, hsl(${(hue + 80) % 360} 38% 9%) 100%)`,
                }}>
                  <span className="sb-shotno">SHOT {String(i + 1).padStart(2, '0')}</span>
                  <span className="sb-cover-meta sb-mono" style={{ color: node.type === 'storyboard' ? '#f5b544' : node.type === 'image' ? '#34d399' : '#c4b5fd' }}>
                    {node.type === 'storyboard' ? '分镜' : node.type === 'image' ? '图片' : '视频'} · {node.aspect}
                    {node.type !== 'image' ? ` · ${Number.isInteger(dur) ? dur : dur.toFixed(1)}s` : ''}
                  </span>
                  <span className="sb-cover-status">{st.label}</span>
                </div>

                <div className="sb-body" onClick={e => e.stopPropagation()}>
                  <h3><i style={{ background: node.type === 'storyboard' ? '#f5b544' : node.type === 'image' ? '#34d399' : '#b48ce0' }} />{node.title}</h3>
                  <p className="sb-prompt">
                    {node.type === 'storyboard'
                      ? `${node.shot === '景别未定' ? '全景' : node.shot}：${node.prompt || '描述这一镜的画面与运镜。'}`
                      : node.prompt || '描述这一镜的画面。'}
                  </p>

                  {sel === node.id && (
                    <div className="sb-edit">
                      {node.type === 'storyboard' && (
                        <select className="sb-shot" value={SHOTS.includes(node.shot) ? node.shot : '全景'} aria-label="景别"
                          onChange={e => patchNode(node.id, { shot: e.target.value })}>
                          {SHOTS.map(sh => <option key={sh}>{sh}</option>)}
                        </select>
                      )}
                      <textarea value={node.prompt} aria-label="镜头提示词" rows={2}
                        onChange={e => patchNode(node.id, { prompt: e.target.value })} />
                      <label className="sb-line"><span>台词</span>
                        <input value={line} placeholder="这一镜的台词 / 旁白…" onChange={e => setLine(node.id, e.target.value)} />
                      </label>
                      <button className="sb-del" onClick={() => removeShot(node.id)}>删除镜头</button>
                    </div>
                  )}

                  <div className="sb-actions">
                    <button disabled={i === 0} onClick={() => move(i, -1)} title="左移（同步视频轨顺序）" aria-label="左移">‹</button>
                    <button disabled={i === shots.length - 1} onClick={() => move(i, 1)} title="右移（同步视频轨顺序）" aria-label="右移">›</button>
                    {node.type !== 'image' && (
                      <span className="sb-dur">
                        <button aria-label="时长减 0.5 秒" onClick={() => setDuration(node.id, -0.5)}>−</button>
                        <b className="sb-mono">{Number.isInteger(dur) ? dur : dur.toFixed(1)}s</b>
                        <button aria-label="时长加 0.5 秒" onClick={() => setDuration(node.id, 0.5)}>＋</button>
                      </span>
                    )}
                    <button className="sb-locate" onClick={() => { setSel(node.id); (onLocateNode ?? onSelectNode)(node.id) }}>◎ 画布定位</button>
                    <span className="sb-spacer" />
                    <button className="sb-run" onClick={() => onRunNode?.(node.id)}>▷ 运行</button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
