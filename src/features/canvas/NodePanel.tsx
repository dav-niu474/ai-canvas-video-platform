import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CNode, Project, Provider, Defaults, NODE_LABEL, KIND_LABEL, nodeKind, uid,
} from '../../types'
import './NodePanel.css'

export interface NodePanelProps {
  node: CNode
  project: Project
  providers: Provider[]
  defaults: Defaults
  onChange: (n: CNode) => void
  onDelete: () => void
  onDuplicate: () => void
  onGenerate: (qty: number) => void
  onClose: () => void
  onProjectChange?: (p: Project) => void
  onOpenProviders?: () => void
  actionSignal?: { kind: 'local' | 'info'; nonce: number } | null
}

const TYPE_COLOR: Record<CNode['type'], string> = {
  text: '#60a5fa', storyboard: '#f59e0b', image: '#34d399', video: '#a78bfa',
  audio: '#2dd4bf', sticky: '#fbbf24', group: '#94a3b8',
}
const TYPE_ICON: Record<CNode['type'], string> = {
  text: 'M7 3h7l4 4v14H7z M14 3v4h4 M10 12h5M10 16h5',
  storyboard: 'M4 6h16v12H4z M4 10h16M8.5 6L10 10M13.5 6L15 10M18.5 6L20 10',
  image: 'M4 5h16v14H4z M4 16l5-5 3 3 3-3 5 5 M9 9h.01',
  video: 'M4 6h13v12H4z M17 10l3-2v8l-3-2 M8.5 9.5l4 2.5-4 2.5z',
  audio: 'M5 10v4M9 7v10M13 4v16M17 8v8M21 11v2',
  sticky: 'M6 3h12v12l-4 4H6z M14 19v-4h4 M9 8h6M9 12h4',
  group: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
}
const ASPECTS = ['16:9', '9:16', '1:1', '4:3', '21:9']
const SHOTS = ['远景', '全景', '中景', '近景', '特写', '大特写']
const STATUS_LABEL: Record<CNode['status'], string> = {
  idle: '待生成', queued: '排队中', generating: '生成中…', done: '已生成', failed: '生成失败',
}
const PROMPT_GROUPS: [string, string[]][] = [
  ['风格', ['电影感冷暖对比', '雨夜霓虹', '国风留白', '赛博都市', '高级产品光', '纪实手持', '治愈田园', '悬疑暗调']],
  ['镜头语言', ['缓慢推镜', '环绕展示', '航拍拉远', '过肩对峙', '特写转场', '跟拍长镜头']],
]

type Pop = 'model' | 'params' | 'refs' | 'library' | ''

function Icon({ d, size = 19 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export default function NodePanel({
  node, project, providers, defaults, onChange, onDelete, onDuplicate,
  onGenerate, onProjectChange, onOpenProviders, actionSignal,
}: NodePanelProps) {
  const [pop, setPop] = useState<Pop>('')
  const [advanced, setAdvanced] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const qty = node.qty ?? 1
  const quality = node.quality ?? '自动'
  const resolution = node.resolution ?? (node.type === 'video' ? '720p' : '2K')
  const reasoning = node.reasoning ?? '自动'
  const voice = node.voice ?? '默认音色'
  const speed = node.speed ?? '1.0x'
  const [annotation, setAnnotation] = useState('')
  const [modelQuery, setModelQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const annotationRef = useRef<HTMLInputElement>(null)
  const promptRef = useRef<HTMLTextAreaElement>(null)

  const kind = nodeKind(node.type)
  const provider = providers.find(p => p.id === node.providerId)
  const defaultKey = defaults[kind]
  const nonGenerative = node.type === 'sticky' || node.type === 'group'
  const generating = node.status === 'generating' || node.status === 'queued'

  const upstream = useMemo(() => project.edges
    .filter(e => e.to === node.id)
    .map(e => ({ edge: e, node: project.nodes.find(n => n.id === e.from) }))
    .filter((x): x is { edge: typeof x.edge; node: CNode } => !!x.node),
  [project, node.id])
  const downstreamCount = useMemo(
    () => project.edges.filter(e => e.from === node.id).length, [project, node.id])
  const refCandidates = useMemo(() => project.nodes.filter(n =>
    n.id !== node.id && !upstream.some(u => u.node.id === n.id)), [project, node.id, upstream])

  const modelGroups = useMemo(() => providers
    .map(p => ({ p, models: p.models.filter(m => m.kind === kind
      && (p.name + m.name).toLowerCase().includes(modelQuery.toLowerCase())) }))
    .filter(g => g.models.length), [providers, kind, modelQuery])

  const patch = (p: Partial<CNode>) => onChange({ ...node, ...p })
  const isTextLike = node.type === 'text' || node.type === 'sticky'
  const promptValue = isTextLike ? (node.content || node.prompt) : node.prompt
  const patchPrompt = (v: string) =>
    patch(isTextLike ? { content: v, prompt: v } : { prompt: v })

  /* toolbar signals: 局部编辑 / 信息 */
  useEffect(() => {
    if (!actionSignal) return
    if (actionSignal.kind === 'local') {
      setAdvanced(true)
      window.setTimeout(() => annotationRef.current?.focus(), 60)
    } else setInfoOpen(true)
  }, [actionSignal])

  useEffect(() => {
    if (!pop && !infoOpen) return
    const down = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) { setPop(''); setInfoOpen(false) }
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setPop(''); setInfoOpen(false) }
    }
    window.addEventListener('pointerdown', down)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('keydown', key)
    }
  }, [pop, infoOpen])

  const applyDefaultChannel = () => {
    const i = defaultKey.indexOf('|')
    if (i > 0) patch({ providerId: defaultKey.slice(0, i), model: defaultKey.slice(i + 1) })
    setPop('')
  }
  const removeRef = (edgeId: string) =>
    onProjectChange?.({ ...project, edges: project.edges.filter(e => e.id !== edgeId) })
  const addRef = (fromId: string) => {
    onProjectChange?.({ ...project, edges: [...project.edges, { id: uid(), from: fromId, to: node.id }] })
    setPop('')
  }

  const paramsLabel = (() => {
    switch (node.type) {
      case 'image': return `${quality} · ${resolution} · ${node.aspect} · ${qty} 张`
      case 'video': return `${resolution} · ${node.aspect} · ${node.duration}秒`
      case 'storyboard': return `自动 · ${node.aspect} · ${node.duration}s · ${node.shot}`
      case 'audio': return `${voice} · MP3 · ${speed}`
      case 'text': return `${reasoning} · 推理 · ${qty} 份`
      default: return '参数'
    }
  })()

  const imageRefs = upstream.filter(({ node: u }) => u.type === 'image' || u.type === 'video')
  const effectivePrompt = [
    ...upstream.filter(({ node: u }) => u.type === 'sticky').map(({ node: u }) => `${u.content || u.prompt}`),
    promptValue,
    ...node.annotations.map((a, i) => `【标注${i + 1}】${a}`),
  ].filter(Boolean).join('\n')
  const moveRef = (edgeId: string, dir: -1 | 1) => {
    if (!onProjectChange) return
    const edges = [...project.edges]
    const refIds = imageRefs.map(x => x.edge.id)
    const pos = refIds.indexOf(edgeId), swap = pos + dir
    if (swap < 0 || swap >= refIds.length) return
    const a = edges.findIndex(e => e.id === refIds[pos]), b = edges.findIndex(e => e.id === refIds[swap])
    ;[edges[a], edges[b]] = [edges[b], edges[a]]
    onProjectChange({ ...project, edges })
  }
  const convertToRef = () => {
    if (!onProjectChange || !(node.type === 'image' || node.type === 'video')) return
    const ref: CNode = { ...node, id: uid(), type: 'image', title: node.title + ' · 参考图', x: node.x + 320, y: node.y,
      order: Math.max(-1, ...project.nodes.map(x => x.order)) + 1, takes: [], starTakeId: '', annotations: [], versions: [], status: 'idle' }
    onProjectChange({ ...project, nodes: [...project.nodes, ref], edges: [...project.edges, { id: uid(), from: node.id, to: ref.id }] })
  }
  const modelBadge = (provider?.name ?? 'M').trim().charAt(0).toUpperCase() || 'M'

  return (
    <div ref={rootRef} className={'npx-panel' + (expanded ? ' expanded' : '') + (advanced ? ' advanced' : '')}
      onPointerDown={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}>
      {/* 参考内容 */}
      <div className="npx-ref-label">参考内容</div>
      <div className="npx-ref-row">
        {upstream.map(({ edge, node: u }, i) => (
          <span key={edge.id} className="npx-ref-tile"
            title={`@图${i + 1} · ${NODE_LABEL[u.type]} · ${u.title}`}
            style={{ color: TYPE_COLOR[u.type] }}>
            <Icon d={TYPE_ICON[u.type]} size={24} />
            <button className="npx-ref-remove" title="移除参考"
              onClick={() => removeRef(edge.id)}>×</button>
          </span>
        ))}
        <span className="npx-pop-wrap">
          <button className="npx-ref-add" title="添加参考内容"
            onClick={() => setPop(pop === 'refs' ? '' : 'refs')}>
            <Icon d="M12 5v14M5 12h14" size={20} />
          </button>
          {pop === 'refs' && (
            <div className="npx-popover npx-ref-pop">
              <div className="npx-pop-head"><strong>添加参考内容</strong></div>
              {refCandidates.length ? refCandidates.map(c => (
                <button key={c.id} className="npx-model-row" onClick={() => addRef(c.id)}>
                  <span style={{ color: TYPE_COLOR[c.type], display: 'inline-flex' }}>
                    <Icon d={TYPE_ICON[c.type]} size={17} />
                  </span>
                  <span className="npx-model-name">{c.title}</span>
                  <em className="npx-ref-kind">{NODE_LABEL[c.type]}</em>
                </button>
              )) : <div className="npx-pop-empty">画布上暂无其他节点可引用</div>}
            </div>
          )}
        </span>
        {downstreamCount > 0 && <span className="npx-ref-down">供给 {downstreamCount} 个下游</span>}
      </div>

      {/* borderless prompt */}
      <textarea ref={promptRef} className="npx-prompt" value={promptValue}
        placeholder={node.type === 'sticky' ? '导演备注：供下游节点参考…'
          : node.type === 'text' ? '写下剧本 / 文案内容，下游节点会引用它…'
          : node.type === 'storyboard' ? '描述这一镜的画面、动作与台词…'
          : node.type === 'image' ? '描述你想生成的画面，可用 @图1 引用参考内容…'
          : node.type === 'video' ? '描述镜头运动与画面变化，可用 @图1 引用参考内容…'
          : '写下要合成的旁白 / 台词…'}
        onChange={e => patchPrompt(e.target.value)}
        onKeyDown={e => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !generating && !nonGenerative) onGenerate(qty)
        }} />

      {/* bottom row: icons / model capsule / params capsule / advanced / generate */}
      <div className="npx-actions">
        <button className={'npx-icon-btn' + (expanded ? ' on' : '')}
          title={expanded ? '收起编辑区' : '展开编辑区'} aria-pressed={expanded}
          onClick={() => { setExpanded(v => !v); promptRef.current?.focus() }}>
          <Icon d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" size={20} />
        </button>
        <span className="npx-pop-wrap">
          <button className={'npx-icon-btn' + (pop === 'library' ? ' on' : '')} title="提示词库" aria-pressed={pop === 'library'}
            onClick={() => setPop(pop === 'library' ? '' : 'library')}>
            <Icon d="M6 3h12a1 1 0 0 1 1 1v17l-3.5-2.6L12 21l-3.5-2.6L5 21V4a1 1 0 0 1 1-1z" size={20} />
          </button>
          {pop === 'library' && (
            <div className="npx-popover npx-library-pop">
              {PROMPT_GROUPS.map(([group, items]) => (
                <section key={group} className="npx-library-group">
                  <h3>{group}</h3>
                  <div className="npx-library-chips">
                    {items.map(t => (
                      <button key={t} onClick={() => {
                        patchPrompt(promptValue ? promptValue.replace(/[。\s]+$/, '') + '，' + t + '。' : t + '。')
                        setPop(''); promptRef.current?.focus()
                      }}>{t}</button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </span>

        {!nonGenerative && <>
          <span className="npx-pop-wrap">
            <button className={'npx-model-capsule' + (pop === 'model' ? ' on' : '')} aria-pressed={pop === 'model'}
              onClick={() => setPop(pop === 'model' ? '' : 'model')}>
              <span className="npx-model-badge">{modelBadge}</span>
              <span className="npx-model-capsule-name">{node.model}</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            {pop === 'model' && (
              <div className="npx-popover npx-model-pop">
                <div className="npx-pop-head">
                  <strong>{KIND_LABEL[kind]}模型渠道</strong>
                  <button className="npx-pop-link" onClick={applyDefaultChannel}>恢复默认</button>
                </div>
                <input className="npx-model-search" value={modelQuery} placeholder="搜索供应商 / 模型…"
                  onChange={e => setModelQuery(e.target.value)} />
                <div className="npx-model-list">
                  {modelGroups.map(({ p, models }) => (
                    <div key={p.id} className="npx-model-group">
                      <div className="npx-model-group-name">
                        {p.name}
                        <span className={'npx-key-dot' + (p.apiKey ? ' ok' : '')}
                          title={p.apiKey ? '已配密钥' : '未配密钥'} />
                      </div>
                      {models.map(m => {
                        const active = node.providerId === p.id && node.model === m.name
                        const isDef = defaultKey === p.id + '|' + m.name
                        return (
                          <button key={p.id + m.name}
                            className={'npx-model-row' + (active ? ' active' : '')}
                            onClick={() => { patch({ providerId: p.id, model: m.name }); setPop('') }}>
                            <span className="npx-model-name">{m.name}</span>
                            {isDef && <em className="npx-default-tag">默认</em>}
                            {active && <span className="npx-check">✓</span>}
                          </button>
                        )
                      })}
                    </div>
                  ))}
                  {!modelGroups.length && <div className="npx-pop-empty">没有匹配的{KIND_LABEL[kind]}模型</div>}
                </div>
                <div className="npx-pop-note">当前走验证通道生成，不调用真实供应商</div>
              </div>
            )}
          </span>

          <span className="npx-pop-wrap">
            <button className={'npx-params-capsule' + (pop === 'params' ? ' on' : '')} aria-pressed={pop === 'params'}
              onClick={() => setPop(pop === 'params' ? '' : 'params')}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h9M19 7h1M4 12h3M13 12h7M4 17h11M21 17h-1" /><circle cx="16" cy="7" r="2.2" /><circle cx="10" cy="12" r="2.2" /><circle cx="18" cy="17" r="2.2" /></svg>
              {paramsLabel}
            </button>
            {pop === 'params' && (
              <div className="npx-popover npx-params-pop">
                <div className="npx-pop-head npx-params-title"><strong>{node.type === 'image' ? '图像设置' : node.type === 'video' ? '视频设置' : node.type === 'audio' ? '音频设置' : node.type === 'storyboard' ? '分镜设置' : '文本设置'}</strong></div>
                {node.type === 'text' && (<>
                  <div className="npx-param-row"><span className="npx-param-label">推理</span>
                    <div className="npx-seg">{['自动','低','中','高','极高'].map(q => (
                      <button key={q} className={reasoning===q?'active':''} onClick={() => patch({reasoning:q})}>{q}</button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">份数</span>
                    <div className="npx-seg">{[1,2,3,4].map(q => (
                      <button key={q} className={qty===q?'active':''} onClick={() => patch({qty:q})}>{q}</button>))}</div>
                    <span className="npx-param-hint">一次生成 {qty} 个 Take</span></div>
                </>)}
                {node.type === 'image' && (<>
                  <div className="npx-param-row"><span className="npx-param-label">质量</span>
                    <div className="npx-seg">{['自动','低','中','高','极高','最高'].map(q => (
                      <button key={q} className={quality===q?'active':''} onClick={() => patch({quality:q})}>{q}</button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">分辨率</span>
                    <div className="npx-seg">{['自动','1K','2K','4K'].map(r => (
                      <button key={r} className={resolution===r?'active':''} onClick={() => patch({resolution:r})}>{r}</button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">宽高比</span>
                    <div className="npx-seg npx-aspect-seg">{ASPECTS.map(a => (
                      <button key={a} className={node.aspect===a?'active':''} onClick={() => patch({aspect:a})}><span className={'npx-aspect-tile ratio-' + a.replace(':','-')} /><span>{a}</span></button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">生成张数</span>
                    <div className="npx-seg">{[1,2,3,4,6,8].map(q => (
                      <button key={q} className={qty===q?'active':''} onClick={() => patch({qty:q})}>{q} 张</button>))}</div></div>
                  <div className="npx-param-row npx-transparent-row"><span className="npx-param-label">透明背景</span>
                    <span className="npx-param-hint">开启后生成无背景的透明图像（仅部分模型可用）</span>
                    <button className={'npx-switch'+(node.transparent?' on':'')} role="switch" aria-checked={!!node.transparent} aria-label="透明背景"
                      onClick={() => patch({transparent:!node.transparent})}><span/></button></div>
                </>)}
                {node.type === 'storyboard' && (<>
                  <div className="npx-param-row"><span className="npx-param-label">景别</span>
                    <div className="npx-seg">{SHOTS.map(sh => (
                      <button key={sh} className={node.shot===sh?'active':''} onClick={() => patch({shot:sh})}>{sh}</button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">宽高比</span>
                    <div className="npx-seg npx-aspect-seg">{ASPECTS.map(a => (
                      <button key={a} className={node.aspect===a?'active':''} onClick={() => patch({aspect:a})}><span className={'npx-aspect-tile ratio-' + a.replace(':','-')} /><span>{a}</span></button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">时长</span>
                    <div className="npx-seg">{[3,4,5,8,10,15].map(d => (
                      <button key={d} className={node.duration===d?'active':''} onClick={() => patch({duration:d})}>{d} 秒</button>))}</div></div>
                </>)}
                {node.type === 'video' && (<>
                  <div className="npx-param-row"><span className="npx-param-label">分辨率</span>
                    <div className="npx-seg">{['480p','720p','1080p'].map(r => (
                      <button key={r} className={resolution===r?'active':''} onClick={() => patch({resolution:r})}>{r}</button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">宽高比</span>
                    <div className="npx-seg npx-aspect-seg">{ASPECTS.map(a => (
                      <button key={a} className={node.aspect===a?'active':''} onClick={() => patch({aspect:a})}><span className={'npx-aspect-tile ratio-' + a.replace(':','-')} /><span>{a}</span></button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">时长</span>
                    <div className="npx-seg">{[3,5,8,10,15].map(d => (
                      <button key={d} className={node.duration===d?'active':''} onClick={() => patch({duration:d})}>{d} 秒</button>))}</div>
</div>
                </>)}
                {node.type === 'audio' && (<>
                  <div className="npx-param-row"><span className="npx-param-label">音色</span>
                    <div className="npx-seg">{['默认音色','女声','男声','旁白','童声'].map(v => (
                      <button key={v} className={voice===v?'active':''} onClick={() => patch({voice:v})}>{v}</button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">语速</span>
                    <div className="npx-seg">{['0.8x','1.0x','1.2x','1.5x'].map(v => (
                      <button key={v} className={speed===v?'active':''} onClick={() => patch({speed:v})}>{v}</button>))}</div></div>
                  <div className="npx-param-row"><span className="npx-param-label">时长</span>
                    <div className="npx-seg">{[5,10,15,30,60].map(d => (
                      <button key={d} className={node.duration===d?'active':''} onClick={() => patch({duration:d})}>{d} 秒</button>))}</div></div>
                </>)}
              </div>
            )}
          </span>
        </>}

        <span className="npx-spacer" />
        {nonGenerative && (
          <span className="npx-gen-hint">
            {node.type === 'sticky' ? '便签不参与生成，内容作导演备注' : '组节点不参与生成，仅作整理'}
          </span>
        )}
        <button className={'npx-icon-btn' + (advanced ? ' on' : '')} title="高级属性" aria-pressed={advanced}
          onClick={() => setAdvanced(a => !a)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h9M19 7h1M4 12h3M13 12h7M4 17h11M21 17h-1" /><circle cx="16" cy="7" r="2.2" /><circle cx="10" cy="12" r="2.2" /><circle cx="18" cy="17" r="2.2" /></svg>
        </button>
        {!nonGenerative && (
          <button className={'npx-generate' + (generating ? ' busy' : '')}
            title={generating ? '生成中…' : `生成 ${qty} 个 Take（⌘↵）`}
            disabled={generating} onClick={() => onGenerate(qty)}>
            {generating
              ? <span className="npx-spinner" />
              : <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>}
          </button>
        )}
      </div>

      {/* 信息 popover */}
      {infoOpen && (
        <div className="npx-info-pop">
          <div className="npx-pop-head">
            <strong>节点信息</strong>
            <button className="npx-pop-link" onClick={() => setInfoOpen(false)}>关闭</button>
          </div>
          <dl className="npx-info-list">
            <div><dt>标题</dt><dd>{node.title}</dd></div>
            <div><dt>类型</dt><dd>{NODE_LABEL[node.type]}</dd></div>
            <div><dt>状态</dt><dd>{STATUS_LABEL[node.status]}</dd></div>
            <div><dt>渠道</dt><dd>{provider?.name ?? node.providerId} / {node.model}</dd></div>
            <div><dt>参考</dt><dd>{upstream.length} 个上游 · {downstreamCount} 个下游</dd></div>
            <div><dt>Take</dt><dd>{node.takes.length} 个{node.starTakeId ? '，已星选' : ''}</dd></div>
            <div><dt>标注</dt><dd>{node.annotations.length} 条</dd></div>
          </dl>
        </div>
      )}

      {/* advanced: single-column cards exactly as Muse reference */}
      {advanced && (
        <div className="npx-advanced">
          <div className="npx-adv-head">
            <strong>高级属性 · {NODE_LABEL[node.type]}节点</strong>
            <span className="npx-adv-status">{STATUS_LABEL[node.status]}</span>
            <button className="npx-adv-collapse" onClick={() => setAdvanced(false)}>收起 <span>⌄</span></button>
          </div>
          <label className="npx-adv-title-field"><span>标题</span>
            <input value={node.title} onChange={e => patch({ title: e.target.value })} />
          </label>
          <div className="npx-adv-meta">上游 {upstream.length} 个 · 下游 {downstreamCount} 个 · {paramsLabel.replaceAll(' · ', ' · ')}</div>

          {!nonGenerative && (
            <section className="npx-adv-card">
              <h3>模型渠道（{KIND_LABEL[kind]}）</h3>
              <label className="npx-adv-subfield"><span>供应商 + 模型</span>
                <select value={node.providerId + '|' + node.model} onChange={e => {
                  const i = e.target.value.indexOf('|')
                  patch({ providerId: e.target.value.slice(0, i), model: e.target.value.slice(i + 1) })
                }}>
                  {providers.flatMap(p => p.models.filter(m => m.kind === kind).map(m => (
                    <option key={p.id + m.name} value={p.id + '|' + m.name}>
                      {p.name} · {m.name}{defaultKey === p.id + '|' + m.name ? '（默认）' : ''}{p.id === 'muse-validation' ? '（验证样例）' : ''}
                    </option>
                  )))}
                </select>
              </label>
              <p>{provider?.id === 'muse-validation'
                ? `当前走 ${provider.name} · ${node.model}（免密钥）：任务经队列排队 → 生成中 → 完成，产出明确标注的验证样例；真实供应商接入后替换此通道。`
                : `当前选择 ${provider?.name ?? node.providerId} · ${node.model}；生成仍走验证通道，不调用真实供应商。`}</p>
              <button className="npx-adv-wide-btn" onClick={() => onOpenProviders?.()}>⚙ 渠道与供应商设置</button>
            </section>
          )}

          {!nonGenerative && (
            <section className="npx-adv-card">
              <h3>参考图 @图 编排 <small>点序号插入提示词，箭头调序，× 移除</small></h3>
              {imageRefs.length ? imageRefs.map(({ edge, node: u }, i) => (
                <div key={edge.id} className="npx-ref-order-row">
                  <button className="npx-ref-index" title="插入提示词" onClick={() => patchPrompt((promptValue ? promptValue + ' ' : '') + `@图${i + 1}`)}>@图{i + 1}</button>
                  <span>{u.title}</span>
                  <button aria-label="上移参考图" disabled={i === 0} onClick={() => moveRef(edge.id, -1)}>↑</button>
                  <button aria-label="下移参考图" disabled={i === imageRefs.length - 1} onClick={() => moveRef(edge.id, 1)}>↓</button>
                  <button aria-label="移除参考图" onClick={() => removeRef(edge.id)}>×</button>
                </div>
              )) : <p>还没有参考图。把上游图片/视频节点连到本节点，会按连线顺序标为 @图1、@图2，可在提示词里引用。</p>}
              <button className="npx-adv-wide-btn" onClick={() => setPop('refs')}>＋ 添加参考图（连线方式）</button>
            </section>
          )}

          <section className="npx-adv-card">
            <h3>实际生效提示词（便签、参考图与标注已注入）</h3>
            <p className="npx-effective">{effectivePrompt || '暂无提示词。'}</p>
          </section>

          {(node.type === 'image' || node.type === 'video' || node.type === 'storyboard') && (
            <section className="npx-adv-card">
              <h3>◎ 画面标注 <small>在预览上落钉，标注注入提示词</small></h3>
              <button className="npx-adv-wide-btn" onClick={() => annotationRef.current?.focus()}>◎ 开始标注画面</button>
              {node.annotations.length ? node.annotations.map((a, i) => (
                <div key={i} className="npx-annotation-row">
                  <span className="npx-pin">{i + 1}</span>
                  <input value={a} aria-label={`标注 ${i + 1}`} onChange={e => patch({ annotations: node.annotations.map((x, j) => j === i ? e.target.value : x) })} />
                  <button aria-label="删除标注" onClick={() => patch({ annotations: node.annotations.filter((_, j) => j !== i) })}>×</button>
                </div>
              )) : <p>还没有标注。适合圈出要改的位置：如「这里加一盏暖灯」「人物往左移」。</p>}
              <div className="npx-inline-form">
                <input ref={annotationRef} value={annotation} placeholder="添加标注说明…"
                  onChange={e => setAnnotation(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && annotation.trim()) { patch({ annotations: [...node.annotations, annotation.trim()] }); setAnnotation('') } }} />
                <button className="npx-small-btn" disabled={!annotation.trim()} onClick={() => { patch({ annotations: [...node.annotations, annotation.trim()] }); setAnnotation('') }}>添加</button>
              </div>
            </section>
          )}

          {node.type === 'video' && (
            <section className="npx-adv-card">
              <h3>首尾帧</h3>
              {(['firstFrameId', 'lastFrameId'] as const).map((key, i) => (
                <label key={key} className="npx-adv-subfield"><span>{i === 0 ? '首帧' : '尾帧'}</span>
                  <select value={node[key] ?? ''} onChange={e => patch({ [key]: e.target.value })}>
                    <option value="">未设置</option>
                    {project.nodes.filter(n => n.type === 'image').map(n => <option key={n.id} value={n.id}>{n.title}</option>)}
                  </select>
                </label>
              ))}
            </section>
          )}

          {!nonGenerative && (
            <section className="npx-adv-card">
              <h3>Take 候选对比 · 版本历史（{node.takes.length}） <small>星标采用版即节点输出</small></h3>
              {node.takes.length ? <>
                <div className="npx-take-row">
                  {node.takes.map(t => (
                    <button key={t.id} className={'npx-take' + (t.id === node.starTakeId ? ' starred' : '')}
                      style={{ background: `linear-gradient(150deg,hsl(${t.hue} 48% 36%),hsl(${t.hue + 44} 50% 18%))` }}
                      title={t.label} onClick={() => patch({ starTakeId: t.id })}>
                      <span className="npx-take-star">{t.id === node.starTakeId ? '★ 已采用' : '☆ 采用'}</span>
                      <span className="npx-take-label">{t.label}</span>
                    </button>
                  ))}
                </div>
                {node.versions.length > 0 && <div className="npx-version-list">{[...node.versions].reverse().map((v, i) => <div key={i} className="npx-adv-row"><span className="npx-version-dot" /><span className="npx-adv-row-text">{v}</span></div>)}</div>}
              </> : <>
                <p>还没有输出：生成后这里会出现 3 个 Take 候选，星选一个作为采用版，下游按采用版继续。</p>
                <button className="npx-adv-wide-btn primary" disabled={generating} onClick={() => onGenerate(qty)}>立即生成 Take 候选</button>
              </>}
            </section>
          )}

          {(node.type === 'image' || node.type === 'video') && (
            <button className="npx-adv-wide-btn" disabled={!node.takes.length} onClick={convertToRef}>
              {node.takes.length ? '转为参考图节点' : '转为参考图节点（生成后可用）'}
            </button>
          )}
          {nonGenerative && <section className="npx-adv-card"><p>{node.type === 'sticky' ? '便签连到下游后实时注入提示词，不调用模型。' : '组节点用于框选组织，不调用模型。'}</p></section>}
          <div className="npx-adv-actions">
            <button className="npx-small-btn" onClick={onDuplicate}>复制节点</button>
            <button className="npx-small-btn danger" onClick={onDelete}>删除节点</button>
          </div>
        </div>
      )}
    </div>
  )
}
