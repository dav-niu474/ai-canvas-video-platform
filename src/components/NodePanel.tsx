import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CNode, Project, Provider, Defaults, NODE_LABEL, KIND_LABEL, nodeKind,
} from '../types'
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
}

const TYPE_COLOR: Record<CNode['type'], string> = {
  text: '#38bdf8', storyboard: '#f472b6', image: '#a78bfa', video: '#818cf8',
  audio: '#34d399', sticky: '#fbbf24', group: '#94a3b8',
}
const ASPECTS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']
const SHOTS = ['全景', '中景', '近景', '特写', '过肩', '俯拍']
const STATUS_LABEL: Record<CNode['status'], string> = {
  idle: '待生成', queued: '排队中', generating: '生成中…', done: '已生成', failed: '生成失败',
}

type Pop = 'model' | 'params' | ''

export default function NodePanel({
  node, project, providers, defaults, onChange, onDelete, onDuplicate, onGenerate, onClose,
}: NodePanelProps) {
  const [pop, setPop] = useState<Pop>('')
  const [advanced, setAdvanced] = useState(false)
  const [qty, setQty] = useState(1)
  const [annotation, setAnnotation] = useState('')
  const [modelQuery, setModelQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)

  const kind = nodeKind(node.type)
  const color = TYPE_COLOR[node.type]
  const provider = providers.find(p => p.id === node.providerId)
  const defaultKey = defaults[kind]
  const isDefaultChannel = defaultKey === node.providerId + '|' + node.model

  const upstream = useMemo(() => project.edges
    .filter(e => e.to === node.id)
    .map(e => project.nodes.find(n => n.id === e.from))
    .filter((n): n is CNode => !!n), [project, node.id])
  const downstreamCount = useMemo(
    () => project.edges.filter(e => e.from === node.id).length, [project, node.id])

  const modelGroups = useMemo(() => providers
    .map(p => ({ p, models: p.models.filter(m => m.kind === kind
      && (p.name + m.name).toLowerCase().includes(modelQuery.toLowerCase())) }))
    .filter(g => g.models.length), [providers, kind, modelQuery])

  const patch = (p: Partial<CNode>) => onChange({ ...node, ...p })
  const isTextLike = node.type === 'text' || node.type === 'sticky'
  const promptValue = isTextLike ? (node.content || node.prompt) : node.prompt
  const patchPrompt = (v: string) =>
    patch(isTextLike ? { content: v, prompt: v } : { prompt: v })

  /* close popovers on outside click / Escape */
  useEffect(() => {
    if (!pop) return
    const down = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setPop('')
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPop('') }
    window.addEventListener('pointerdown', down)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('keydown', key)
    }
  }, [pop])

  const applyDefaultChannel = () => {
    const i = defaultKey.indexOf('|')
    if (i > 0) patch({ providerId: defaultKey.slice(0, i), model: defaultKey.slice(i + 1) })
    setPop('')
  }
  const nonGenerative = node.type === 'sticky' || node.type === 'group'

  const generating = node.status === 'generating' || node.status === 'queued'
  const paramsLabel = [
    (node.type === 'image' || node.type === 'video' || node.type === 'storyboard') ? node.aspect : '',
    (node.type === 'video' || node.type === 'audio' || node.type === 'storyboard') ? node.duration + 's' : '',
    node.type === 'storyboard' ? node.shot : '',
    qty > 1 ? '×' + qty : '',
  ].filter(Boolean).join(' · ') || '参数'

  return (
    <div ref={rootRef} className="npx-panel"
      style={{ ['--npx-c' as string]: color }}
      onPointerDown={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}>
      <span className="npx-gradient-line" />

      {/* header: type label + title + channel + status */}
      <div className="npx-head">
        <span className="npx-type-label">{NODE_LABEL[node.type]}{nonGenerative ? '' : '生成'}</span>
        <strong className="npx-title" title={node.title}>{node.title}</strong>
        <span className="npx-channel">
          {provider?.name ?? node.providerId} / {node.model}
          {isDefaultChannel && <em className="npx-default-tag">默认渠道</em>}
          {!nonGenerative && <em className="npx-verify-tag">当前走验证通道生成</em>}
        </span>
        <span className="npx-spacer" />
        <span className={'npx-status ' + node.status}><i />{STATUS_LABEL[node.status]}</span>
        <button className={'npx-ghost-btn' + (advanced ? ' on' : '')}
          onClick={() => setAdvanced(a => !a)}>
          高级 {advanced ? '▴' : '▾'}
        </button>
        <button className="npx-close" title="关闭面板" onClick={onClose}>×</button>
      </div>

      {/* reference strip: upstream nodes as @图N */}
      <div className="npx-ref-strip">
        <span className="npx-ref-label">参考</span>
        {upstream.length ? upstream.map((u, i) => (
          <span key={u.id} className={'npx-ref-chip' + (u.type === 'sticky' ? ' gold' : '')}
            title={NODE_LABEL[u.type] + ' · ' + u.title}>
            <b>@图{i + 1}</b>
            <span className="npx-ref-dot" style={{ background: TYPE_COLOR[u.type] }} />
            {u.title}
            {u.type === 'sticky' && <em>导演备注</em>}
          </span>
        )) : (
          <span className="npx-ref-empty">暂无上游参考 — 从其他节点端点拖线到本节点即可引用</span>
        )}
        {downstreamCount > 0 && <span className="npx-ref-down">→ 供给 {downstreamCount} 个下游</span>}
      </div>

      {/* prompt */}
      <div className="npx-prompt-box">
        <textarea
          className="npx-prompt" rows={3} value={promptValue}
          placeholder={node.type === 'sticky'
            ? '导演备注：供下游节点参考（便签不参与生成，当前验证通道不会真正注入提示词）…'
            : node.type === 'text'
              ? '写下剧本 / 文案内容，下游节点会引用它…'
              : '描述你想生成的内容，可用 @图1 引用上游参考…（⌘↵ 生成）'}
          onChange={e => patchPrompt(e.target.value)}
          onKeyDown={e => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !generating && !nonGenerative) onGenerate(qty)
          }} />
        <span className="npx-char-count">{promptValue.length} 字</span>
      </div>

      {/* action row: model / params popovers + circular generate */}
      <div className="npx-actions">
        {!nonGenerative && <>
        <div className="npx-pop-wrap">
          <button className={'npx-capsule' + (pop === 'model' ? ' on' : '')}
            onClick={() => setPop(pop === 'model' ? '' : 'model')}>
            <span className="npx-capsule-dot" style={{ background: color }} />
            <span className="npx-capsule-main">{node.model}</span>
            <span className="npx-capsule-sub">{provider?.name}</span>
            <span className="npx-caret">▾</span>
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
            </div>
          )}
        </div>

        <div className="npx-pop-wrap">
          <button className={'npx-capsule' + (pop === 'params' ? ' on' : '')}
            onClick={() => setPop(pop === 'params' ? '' : 'params')}>
            <span className="npx-capsule-main">{paramsLabel}</span>
            <span className="npx-caret">▾</span>
          </button>
          {pop === 'params' && (
            <div className="npx-popover npx-params-pop">
              {(node.type === 'image' || node.type === 'video' || node.type === 'storyboard') && (
                <div className="npx-param-row">
                  <span className="npx-param-label">画幅</span>
                  <div className="npx-seg">
                    {ASPECTS.map(a => (
                      <button key={a} className={node.aspect === a ? 'active' : ''}
                        onClick={() => patch({ aspect: a })}>{a}</button>
                    ))}
                  </div>
                </div>
              )}
              {(node.type === 'video' || node.type === 'audio' || node.type === 'storyboard') && (
                <div className="npx-param-row">
                  <span className="npx-param-label">时长</span>
                  <input type="range" min="1" max="15" step="1" value={node.duration}
                    onChange={e => patch({ duration: +e.target.value })} />
                  <span className="npx-param-value">{node.duration}s</span>
                </div>
              )}
              {node.type === 'storyboard' && (
                <div className="npx-param-row">
                  <span className="npx-param-label">景别</span>
                  <div className="npx-seg">
                    {SHOTS.map(s => (
                      <button key={s} className={node.shot === s ? 'active' : ''}
                        onClick={() => patch({ shot: s })}>{s}</button>
                    ))}
                  </div>
                </div>
              )}
              <div className="npx-param-row">
                <span className="npx-param-label">数量</span>
                <div className="npx-seg">
                  {[1, 2, 3, 4].map(q => (
                    <button key={q} className={qty === q ? 'active' : ''}
                      onClick={() => setQty(q)}>{q}</button>
                  ))}
                </div>
                <span className="npx-param-hint">一次生成 {qty} 个 Take</span>
              </div>
            </div>
          )}
        </div>

        </>}
        <span className="npx-spacer" />
        <span className="npx-gen-hint">
          {nonGenerative
            ? (node.type === 'sticky' ? '便签不参与生成，内容作导演备注' : '组节点不参与生成，仅作整理')
            : generating ? '生成中，请稍候' : node.takes.length ? '再次生成将新增 Take' : '⌘↵ 快速生成'}
        </span>
        {!nonGenerative && <button className={'npx-generate' + (generating ? ' busy' : '')}
          title={generating ? '生成中…' : `生成 ${qty} 个 Take（⌘↵）`}
          disabled={generating} onClick={() => onGenerate(qty)}>
          {generating
            ? <span className="npx-spinner" />
            : <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>}
        </button>}
      </div>

      {/* advanced drawer */}
      {advanced && (
        <div className="npx-advanced">
          <div className="npx-adv-grid">
            <label className="npx-field">
              <span>标题</span>
              <input value={node.title} onChange={e => patch({ title: e.target.value })} />
            </label>
            <label className="npx-field">
              <span>渠道选择（{KIND_LABEL[kind]}）</span>
              <select value={node.providerId + '|' + node.model}
                onChange={e => {
                  const i = e.target.value.indexOf('|')
                  patch({ providerId: e.target.value.slice(0, i), model: e.target.value.slice(i + 1) })
                }}>
                {providers.flatMap(p => p.models
                  .filter(m => m.kind === kind)
                  .map(m => (
                    <option key={p.id + m.name} value={p.id + '|' + m.name}>
                      {p.name} / {m.name}{defaultKey === p.id + '|' + m.name ? '（默认）' : ''}
                    </option>
                  )))}
              </select>
            </label>

            <div className="npx-field">
              <span>画面标注（注入提示词）</span>
              {node.annotations.map((a, i) => (
                <div key={i} className="npx-adv-row">
                  <span className="npx-pin">📍</span>
                  <span className="npx-adv-row-text">{a}</span>
                  <button className="npx-row-del" title="删除标注"
                    onClick={() => patch({ annotations: node.annotations.filter((_, j) => j !== i) })}>×</button>
                </div>
              ))}
              <div className="npx-inline-form">
                <input value={annotation} placeholder="添加标注，如：人物不看镜头"
                  onChange={e => setAnnotation(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && annotation.trim()) {
                      patch({ annotations: [...node.annotations, annotation.trim()] })
                      setAnnotation('')
                    }
                  }} />
                <button className="npx-small-btn" disabled={!annotation.trim()}
                  onClick={() => {
                    patch({ annotations: [...node.annotations, annotation.trim()] })
                    setAnnotation('')
                  }}>添加</button>
              </div>
            </div>

            <div className="npx-field">
              <span>Take 星选{node.takes.length ? `（${node.takes.length}）` : ''}</span>
              {node.takes.length ? (
                <div className="npx-take-row">
                  {node.takes.map(t => (
                    <button key={t.id}
                      className={'npx-take' + (t.id === node.starTakeId ? ' starred' : '')}
                      style={{ background: `linear-gradient(150deg,hsl(${t.hue} 48% 36%),hsl(${t.hue + 44} 50% 18%))` }}
                      title={t.label + ' · ' + new Date(t.createdAt).toLocaleTimeString('zh-CN')}
                      onClick={() => patch({ starTakeId: t.id })}>
                      <span className="npx-take-star">{t.id === node.starTakeId ? '★' : '☆'}</span>
                      <span className="npx-take-label">{t.label}</span>
                    </button>
                  ))}
                </div>
              ) : <div className="npx-adv-empty">尚未生成，点圆形生成键产出 Take 后在此星选</div>}
            </div>

            <div className="npx-field npx-field-wide">
              <span>版本历史</span>
              {node.versions.length ? (
                <div className="npx-version-list">
                  {[...node.versions].reverse().map((v, i) => (
                    <div key={i} className="npx-adv-row">
                      <span className="npx-version-dot" />
                      <span className="npx-adv-row-text">{v}</span>
                    </div>
                  ))}
                </div>
              ) : <div className="npx-adv-empty">暂无版本记录，生成后自动留痕</div>}
            </div>
          </div>

          <div className="npx-adv-actions">
            <button className="npx-small-btn" onClick={onDuplicate}>复制节点</button>
            <span className="npx-spacer" />
            <button className="npx-small-btn danger" onClick={onDelete}>删除节点</button>
          </div>
        </div>
      )}
    </div>
  )
}
