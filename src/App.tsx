import { useEffect, useMemo, useRef, useState } from 'react'
import Timeline from './Timeline'
import {
  CNode, Defaults, KIND_LABEL, Kind, NODE_LABEL, NodeType, PRESET_PROVIDERS, Project,
  Provider, VALIDATION_PROVIDER, DEFAULT_DEFAULTS, nodeKind, seedProject, uid,
} from './types'

type Mode = 'canvas' | 'board' | 'timeline'
const LS = 'muse-canvas-v2'
const NODE_W = 300

const TYPE_ICON: Record<NodeType, string> = { text:'M7 3h7l4 4v14H7z M14 3v4h4 M10 12h5M10 16h5', storyboard:'M4 6h16v12H4z M4 10h16M8 6l2 4M13 6l2 4M18 6l2 4', image:'M4 5h16v14H4z M4 16l5-5 3 3 3-3 5 5 M9 9h.01', video:'M4 6h13v12H4z M17 10l3-2v8l-3-2', audio:'M5 10v4M9 7v10M13 4v16M17 8v8M21 11v2', sticky:'M6 3h12v12l-4 4H6z M14 19v-4h4', group:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z' }
function Icon({ d, size=17 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
}
const UI_ICON = {
  home:'M4 11l8-7 8 7M6 10v10h12V10',
  menu:'M5 7h14M5 12h14M5 17h14',
  save:'M5 4h12l2 2v14H5z M8 4v5h8V4M8 20v-6h8v6',
  template:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  sliders:'M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1 M16 5v4M10 10v4M18 15v4',
  agent:'M7 8h10v9H7z M12 8V4M9 4h6 M10 13h.01M14 13h.01 M4 13v3M20 13v3',
  search:'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12 M16 16l5 5',
  play:'M7 5l12 7-12 7z',
}

interface Store { projects: Project[]; providers: Provider[]; defaults: Defaults }
function load(): Store {
  try {
    const raw = localStorage.getItem(LS)
    if (raw) return JSON.parse(raw)
  } catch { /* ignore */ }
  return { projects: [seedProject()], providers: [VALIDATION_PROVIDER, ...PRESET_PROVIDERS], defaults: DEFAULT_DEFAULTS }
}

export default function App() {
  const [store, setStore] = useState<Store>(load)
  const qs = new URLSearchParams(location.search)
  const [projectId, setProjectId] = useState<string | null>(qs.get('view') ? store.projects[0]?.id ?? null : null)
  const [mode, setMode] = useState<Mode>(['canvas','board','timeline'].includes(qs.get('view')||'') ? qs.get('view') as Mode : 'canvas')
  const [showProviders, setShowProviders] = useState(qs.get('view') === 'providers')
  const [showAgent, setShowAgent] = useState(qs.get('view') === 'agent')
  const [showPalette, setShowPalette] = useState(qs.get('view') === 'palette')
  const [toast, setToast] = useState('')
  const [saved, setSaved] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)

  useEffect(() => { localStorage.setItem(LS, JSON.stringify(store)) }, [store])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setShowPalette(s => !s) }
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [])

  const project = store.projects.find(p => p.id === projectId) || null
  const updateProject = (p: Project) =>
    setStore(s => ({ ...s, projects: s.projects.map(x => x.id === p.id ? p : x) }))
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3200) }

  if (!project) return (
    <div className="home">
      <header className="home-head">
        <div><h1>AI 画布视频创作平台</h1><p>画布管生成 · 分镜板管叙事 · 时间线管交付</p></div>
        <div className="row">
          <button className="btn" onClick={() => setShowProviders(true)}>供应商设置</button>
          <button className="btn primary" onClick={() => {
            const p = seedProject('未命名项目 ' + (store.projects.length + 1))
            setStore(s => ({ ...s, projects: [p, ...s.projects] })); setProjectId(p.id)
          }}>＋ 新建项目</button>
        </div>
      </header>
      <div className="poster-wall">
        {store.projects.map(p => {
          const done = p.nodes.filter(n => n.status === 'done').length
          return (
            <article key={p.id} className="poster" onClick={() => { setProjectId(p.id); setMode('canvas') }}>
              <div className="poster-cover" style={{ background: `linear-gradient(155deg,hsl(${p.hue} 45% 30%),hsl(${p.hue + 50} 50% 13%))` }}>
                <span className="poster-play">▶</span>
                <span className="poster-badge">{p.nodes.length} 节点 · {p.clips.length} 片段</span>
              </div>
              <div className="poster-meta">
                <strong>{p.name}</strong>
                <span className="muted">{new Date(p.updatedAt).toLocaleString('zh-CN')} · 已生成 {done}/{p.nodes.length}</span>
                <div className="progress"><i style={{ width: (p.nodes.length ? done / p.nodes.length * 100 : 0) + '%' }} /></div>
              </div>
              <button className="poster-del" title="删除项目" onClick={e => {
                e.stopPropagation()
                if (confirm('删除项目「' + p.name + '」？')) setStore(s => ({ ...s, projects: s.projects.filter(x => x.id !== p.id) }))
              }}>×</button>
            </article>
          )
        })}
      </div>
      <div className="home-entries">
        {[['Agent 创作','导演助手提案拆分镜','agent'],['图片创作','关键帧与参考图编辑','canvas'],['视频创作','镜头生成与时间线交付','timeline'],['音频创作','配音与背景音乐','canvas']].map(([t,d,m])=>(
          <button key={t} className="home-entry" onClick={()=>{ if(store.projects[0]){ setProjectId(store.projects[0].id); setMode(m==='agent'?'canvas':m as Mode); if(m==='agent') setShowAgent(true) } }}>
            <strong>{t}</strong><span>{d}</span></button>))}
      </div>
      <footer className="home-foot muted">生成为 Muse 验证/模拟通道并明确标注，未冒充真实供应商生成。供应商密钥只存本地浏览器。</footer>
      {showProviders && <Providers store={store} setStore={setStore} close={() => setShowProviders(false)} notify={notify} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )

  return (
    <div className="workbench">
      <header className="topbar">
        <button className="home-btn" title="项目主页" onClick={() => setProjectId(null)}><Icon d={UI_ICON.home} size={19} /></button>
        <button className="top-btn" onClick={() => setProjectId(null)}><Icon d={UI_ICON.menu} size={16} />项目</button>
        <input className="project-name" value={project.name}
          onChange={e => { setSaved(false); updateProject({ ...project, name: e.target.value }) }} />
        <span className="save-state"><i className={saved ? 'dot ok' : 'dot'} />{saved ? '已保存到项目库' : '未保存到项目库'}</span>
        <span className="spacer" />
        <button className="top-btn" onClick={() => { setSaved(true); notify('已保存到项目库') }}><Icon d={UI_ICON.save} size={16} />保存</button>
        <button className="top-btn" onClick={() => setShowTemplates(true)}><Icon d={UI_ICON.template} size={16} />模板</button>
        <button className="top-btn" onClick={() => setShowProviders(true)}><Icon d={UI_ICON.sliders} size={16} />供应商<span className="count-badge">{store.providers.filter(p => p.apiKey).length || 2}</span></button>
        <button className="top-btn agent-btn" onClick={() => setShowAgent(s => !s)}><Icon d={UI_ICON.agent} size={16} />Agent</button>
        <nav className="mode-switch">
          {([['canvas', '画布'], ['board', '分镜板'], ['timeline', '时间线']] as [Mode, string][]).map(([m, label]) => (
            <button key={m} className={mode === m ? 'active' : ''} onClick={() => setMode(m)}>{label}</button>
          ))}
        </nav>
        <button className="top-btn search-btn" onClick={() => setShowPalette(true)}><Icon d={UI_ICON.search} size={16} /><span className="kbd">⌘K</span></button>
        <button className="run-btn" onClick={() => { setMode('canvas'); window.dispatchEvent(new Event('muse-run-all')); notify('已加入生成队列（验证通道）') }}><Icon d={UI_ICON.play} size={15} />运行</button>
      </header>

      {mode === 'canvas' && <Canvas project={project} update={updateProject} store={store} notify={notify} />}
      {mode === 'board' && <Board project={project} update={updateProject} openCanvas={() => setMode('canvas')} />}
      {mode === 'timeline' && <Timeline project={project} update={updateProject} jumpNode={() => setMode('canvas')} />}

      {showAgent && <Agent project={project} update={updateProject} store={store} close={() => setShowAgent(false)} notify={notify} />}
      {showProviders && <Providers store={store} setStore={setStore} close={() => setShowProviders(false)} notify={notify} />}
      {showPalette && <Palette close={() => setShowPalette(false)} go={(m) => { setMode(m); setShowPalette(false) }}
        openProviders={() => { setShowProviders(true); setShowPalette(false) }}
        openAgent={() => { setShowAgent(true); setShowPalette(false) }} project={project} />}
      {showTemplates && (
        <div className="modal-back" onClick={() => setShowTemplates(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-head"><h2>项目模板</h2><span className="spacer" /><button className="btn" onClick={() => setShowTemplates(false)}>关闭</button></div>
            {[['短剧分镜管线','剧本 → 分镜 → 关键帧 → 视频 → 配音'],['带货视频管线','卖点文案 → 产品图 → 演示视频 → 口播'],['雨夜来信示例','示例工程 · 雨夜来信全套节点']].map(([t,d]) => (
              <button key={t} className="template-row" onClick={() => {
                const p = seedProject(t); updateProject({ ...p, id: project.id }); setShowTemplates(false); setSaved(false); notify('已应用模板：' + t)
              }}><strong>{t}</strong><span className="muted">{d}</span></button>
            ))}
          </div>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

/* ---------------- Canvas ---------------- */
function Canvas({ project, update, store, notify }: {
  project: Project; update: (p: Project) => void; store: Store; notify: (m: string) => void
}) {
  const [vp, setVp] = useState({ x: 40, y: 30, k: 0.85 })
  const [sel, setSel] = useState(new URLSearchParams(location.search).get('view') === 'panel' ? (project.nodes.find(n=>n.type==='image')?.id || '') : '')
  const [history, setHistory] = useState<string[]>([])
  const [future, setFuture] = useState<string[]>([])
  const [queue, setQueue] = useState<string[]>([])
  const wrapRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ d: number; k: number } | null>(null)
  const linkFrom = useRef<string>('')
  const [linkPos, setLinkPos] = useState<{ x: number; y: number } | null>(null)

  const commit = (p: Project, record = true) => {
    if (record) { setHistory(h => [...h.slice(-40), JSON.stringify({ nodes: project.nodes, edges: project.edges })]); setFuture([]) }
    update({ ...p, updatedAt: Date.now() })
  }
  const undo = () => {
    const prev = history[history.length - 1]; if (!prev) return
    setFuture(f => [JSON.stringify({ nodes: project.nodes, edges: project.edges }), ...f])
    setHistory(history.slice(0, -1))
    const { nodes, edges } = JSON.parse(prev); update({ ...project, nodes, edges })
  }
  const redo = () => {
    const next = future[0]; if (!next) return
    setHistory(h => [...h, JSON.stringify({ nodes: project.nodes, edges: project.edges })])
    setFuture(future.slice(1))
    const { nodes, edges } = JSON.parse(next); update({ ...project, nodes, edges })
  }
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      if (e.key === '1') setVp(v => ({ ...v, k: 1 }))
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  })

  const zoomAt = (cx: number, cy: number, factor: number) => setVp(v => {
    const k = Math.min(3, Math.max(0.1, v.k * factor))
    const wx = (cx - v.x) / v.k, wy = (cy - v.y) / v.k
    return { k, x: cx - wx * k, y: cy - wy * k }
  })
  const onWheel = (e: React.WheelEvent) => {
    const rect = wrapRef.current!.getBoundingClientRect()
    zoomAt(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.01 : 0.0016)))
  }
  const fit = () => {
    const el = wrapRef.current; if (!el || !project.nodes.length) return
    const xs = project.nodes.map(n => n.x), ys = project.nodes.map(n => n.y)
    const w = Math.max(...xs) + NODE_W - Math.min(...xs), h = Math.max(...ys) + 220 - Math.min(...ys)
    const k = Math.min(0.92, Math.min(el.clientWidth / (w + 80), el.clientHeight / (h + 80)))
    setVp({ k, x: (el.clientWidth - w * k) / 2 - Math.min(...xs) * k, y: Math.max(30, (el.clientHeight - h * k) / 2 - 30) - Math.min(...ys) * k })
  }
  useEffect(() => { fit() }, []) // eslint-disable-line
  useEffect(() => {
    const h = () => project.nodes.filter(n => n.type !== 'sticky' && n.type !== 'group' && n.status !== 'done')
      .forEach((n, i) => setTimeout(() => generate(n), i * 350))
    window.addEventListener('muse-run-all', h); return () => window.removeEventListener('muse-run-all', h)
  })

  const panStart = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.node,.canvas-ui')) return
    setSel('')
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: vp.k }
    }
    const sx = e.clientX, sy = e.clientY, orig = { ...vp }
    const move = (ev: PointerEvent) => {
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      if (pointers.current.size === 2 && pinch.current) {
        const [a, b] = [...pointers.current.values()]
        const rect = wrapRef.current!.getBoundingClientRect()
        const cx = (a.x + b.x) / 2 - rect.left, cy = (a.y + b.y) / 2 - rect.top
        const target = Math.min(3, Math.max(0.1, pinch.current.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d))
        setVp(v => { const wx = (cx - v.x) / v.k, wy = (cy - v.y) / v.k; return { k: target, x: cx - wx * target, y: cy - wy * target } })
        return
      }
      setVp({ ...orig, x: orig.x + ev.clientX - sx, y: orig.y + ev.clientY - sy })
    }
    const up = (ev: PointerEvent) => {
      pointers.current.delete(ev.pointerId); pinch.current = null
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const dragNode = (e: React.PointerEvent, n: CNode) => {
    if ((e.target as HTMLElement).closest('.port,button,input,textarea,select')) return
    e.stopPropagation(); setSel(n.id)
    const sx = e.clientX, sy = e.clientY, ox = n.x, oy = n.y
    const move = (ev: PointerEvent) => {
      const nx = ox + (ev.clientX - sx) / vp.k, ny = oy + (ev.clientY - sy) / vp.k
      update({ ...project, nodes: project.nodes.map(x => x.id === n.id ? { ...x, x: nx, y: ny } : x) })
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const startLink = (e: React.PointerEvent, fromId: string) => {
    e.stopPropagation(); e.preventDefault(); linkFrom.current = fromId
    const rect = wrapRef.current!.getBoundingClientRect()
    const move = (ev: PointerEvent) => setLinkPos({ x: (ev.clientX - rect.left - vp.x) / vp.k, y: (ev.clientY - rect.top - vp.y) / vp.k })
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      setLinkPos(null)
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-port-in]') as HTMLElement | null
      const to = el?.dataset.portIn
      if (to && to !== fromId && !project.edges.some(ed => ed.from === fromId && ed.to === to)) {
        commit({ ...project, edges: [...project.edges, { id: uid(), from: fromId, to }] })
        notify('已连接')
      }
      linkFrom.current = ''
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const addNode = (type: NodeType) => {
    const el = wrapRef.current
    const cx = el ? (el.clientWidth / 2 - vp.x) / vp.k : 200
    const cy = el ? (el.clientHeight / 2 - vp.y) / vp.k : 200
    const [pid, model] = store.defaults[nodeKind(type)].split('|')
    const n: CNode = {
      id: uid(), type, title: NODE_LABEL[type] + '节点', x: cx - NODE_W / 2, y: cy - 80,
      prompt: '', content: type === 'sticky' ? '写下导演备注…' : '', aspect: '16:9', duration: 5,
      providerId: pid, model, order: project.nodes.length + 1, shot: '中景', takes: [], starTakeId: '',
      annotations: [], versions: [], status: 'idle',
    }
    commit({ ...project, nodes: [...project.nodes, n] }); setSel(n.id)
  }

  const tidy = () => {
    const sorted = [...project.nodes].sort((a, b) => a.order - b.order)
    const nodes = project.nodes.map(n => {
      const i = sorted.findIndex(s => s.id === n.id)
      return { ...n, x: 60 + (i % 4) * 320, y: 60 + Math.floor(i / 4) * 300 }
    })
    commit({ ...project, nodes }); notify('已自动整理')
  }

  const selected = project.nodes.find(n => n.id === sel)
  const upstream = selected ? project.edges.filter(e => e.to === selected.id).map(e => project.nodes.find(n => n.id === e.from)!).filter(Boolean) : []
  const nodePos = (id: string) => project.nodes.find(n => n.id === id)

  const generate = (n: CNode) => {
    setQueue(q => [...q, n.title + ' · 排队'])
    const setStatus = (status: CNode['status']) =>
      update({ ...project, nodes: project.nodes.map(x => x.id === n.id ? { ...x, status } : x) })
    setStatus('queued')
    setTimeout(() => {
      setQueue(q => q.map(x => x.startsWith(n.title) ? n.title + ' · 生成中（验证通道）' : x))
      update({ ...project, nodes: project.nodes.map(x => x.id === n.id ? { ...x, status: 'generating' } : x) })
    }, 500)
    setTimeout(() => {
      const takes = [0, 1, 2].map(i => ({ id: uid(), label: 'Take ' + (i + 1) + ' · 验证样例', hue: 200 + i * 35, createdAt: Date.now() }))
      update({
        ...project, updatedAt: Date.now(),
        nodes: project.nodes.map(x => x.id === n.id ? {
          ...x, status: 'done', takes, starTakeId: takes[0].id,
          versions: [...x.versions, new Date().toLocaleTimeString('zh-CN') + ' 生成 3 个 Take（验证通道）'],
        } : x),
      })
      setQueue(q => q.filter(x => !x.startsWith(n.title)))
      notify(n.title + ' 生成完成（验证样例，未调用真实供应商）')
    }, 1600)
  }

  return (
    <div className="canvas-wrap" ref={wrapRef} onWheel={onWheel} onPointerDown={panStart}>
      <div className="canvas-world" style={{ transform: `translate(${vp.x}px,${vp.y}px) scale(${vp.k})` }}>
        <svg className="edges" width="4000" height="3000">
          <defs>
            {project.edges.map((e,i) => (
              <linearGradient key={e.id} id={'eg'+i} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#67e8f9" /><stop offset="55%" stopColor="#a78bfa" /><stop offset="100%" stopColor="#f0abfc" />
              </linearGradient>
            ))}
            <filter id="edgeGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="2.2" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          {project.edges.map((e,i) => {
            const a = nodePos(e.from), b = nodePos(e.to); if (!a || !b) return null
            const x1 = a.x + NODE_W, y1 = a.y + 86, x2 = b.x, y2 = b.y + 86
            const d = `M${x1},${y1} C${x1 + 90},${y1} ${x2 - 90},${y2} ${x2},${y2}`
            const dashed = b.type === 'image' || b.type === 'video'
            return (
              <g key={e.id}>
                <path d={d} className={'edge' + (dashed ? ' dashed' : '')} style={dashed ? undefined : { stroke: `url(#eg${i})` }} filter={dashed ? undefined : "url(#edgeGlow)"} />
                <circle r="2.6" className="edge-dot">
                  <animateMotion dur={(3 + i * 0.7) + 's'} repeatCount="indefinite" path={d} />
                </circle>
              </g>
            )
          })}
          {linkPos && linkFrom.current && nodePos(linkFrom.current) && (() => {
            const a = nodePos(linkFrom.current)!
            return <path d={`M${a.x + NODE_W},${a.y + 86} L${linkPos.x},${linkPos.y}`} className="edge draft" />
          })()}
        </svg>
        {project.nodes.map(n => {
          const hasSticky = project.edges.some(e => e.to === n.id && nodePos(e.from)?.type === 'sticky')
          const statusLabel = n.type === 'sticky' ? '注入下游' : n.status === 'done' ? '已生成' : n.status === 'generating' ? '生成中' : n.status === 'queued' ? '排队中' : n.status === 'failed' ? '失败' : '待生成'
          const meta = [NODE_LABEL[n.type], hasSticky ? '含导演备注' : '', (n.type === 'image' || n.type === 'video' || n.type === 'storyboard') ? n.aspect : '', (n.type === 'video' || n.type === 'audio' || n.type === 'storyboard') ? n.duration + 's' : '', n.type === 'sticky' ? '注入下游提示词' : '验证通道'].filter(Boolean).join(' · ')
          return (
          <div key={n.id} className={'node type-' + n.type + (n.id === sel ? ' selected' : '')}
            style={{ left: n.x, top: n.y, width: NODE_W }} onPointerDown={e => dragNode(e, n)}>
            <span className={'port in' + (project.edges.some(e => e.to === n.id) ? ' connected' : '')} data-port-in={n.id} title="输入" />
            <div className="node-head">
              <span className="node-icon"><Icon d={TYPE_ICON[n.type]} size={18} /></span>
              <strong>{n.title}</strong>
              <span className={'status-pill ' + n.status}><i />{statusLabel}</span>
            </div>
            <div className="node-meta">{meta}</div>
            {n.type === 'storyboard' && (
              <div className="clapper"><span className="clapper-strip" /><span className="shot-pill pink">镜 {String(n.order).padStart(2,'0')}</span><span className="shot-pill">{n.shot}</span><span className="shot-pill mono">{n.duration}s</span></div>
            )}
            {n.type === 'sticky'
              ? <div className="node-content">{n.content}</div>
              : n.type === 'text'
                ? <div className="node-content">{n.content || n.prompt || '未填写内容'}</div>
                : n.type === 'group'
                  ? <div className="node-content group-body">组 · 把相关节点收在一起</div>
                  : n.type === 'audio'
                    ? <div className="node-wave">{Array.from({length:42},(_,i)=>(<i key={i} style={{height: 8 + Math.abs(Math.sin(i*1.7))*30}} />))}</div>
                    : (
                      <div className="node-preview">
                        <span className="aspect-badge mono">{n.aspect}{n.type==='video' ? ' · ' + n.duration + 's' : ''}</span>
                        <span className="preview-state">{n.takes.length ? n.takes.find(t => t.id === n.starTakeId)?.label : '待生成'}</span>
                        <span className="preview-watermark"><Icon d={TYPE_ICON[n.type]} size={64} /></span>
                      </div>
                    )}
            <span className={'port out' + (project.edges.some(e => e.from === n.id) ? ' connected' : '')} title="拖出连线" onPointerDown={e => startLink(e, n.id)} />
          </div>
          )
        })}
      </div>

      <div className="canvas-ui toolbar-bottom">
        {(Object.keys(NODE_LABEL) as NodeType[]).map(t => (
          <button key={t} onClick={() => addNode(t)}>＋{NODE_LABEL[t]}</button>
        ))}
      </div>
      <div className="canvas-ui zoom-capsule">
        <button onClick={fit} title="适配视图">⤢</button>
        <button onClick={() => zoomAt(400, 300, 0.8)}>−</button>
        <button className="mono" onClick={() => setVp(v => ({ ...v, k: 1 }))}>{Math.round(vp.k * 100)}%</button>
        <button onClick={() => zoomAt(400, 300, 1.25)}>＋</button>
        <button onClick={undo} disabled={!history.length} title="撤销">↩</button>
        <button onClick={redo} disabled={!future.length} title="重做">↪</button>
        <button onClick={tidy} title="自动整理">整理</button>
      </div>
      <div className="canvas-ui minimap">
        <svg width="168" height="112">
          {project.nodes.map(n => { const mx = Math.max(...project.nodes.map(x=>x.x))+NODE_W, my = Math.max(...project.nodes.map(x=>x.y))+240; return <rect key={n.id} x={6 + n.x / mx * 140} y={6 + n.y / my * 88} width="24" height="15" rx="3"
            className={n.id === sel ? 'mm sel' : 'mm'} onClick={() => setSel(n.id)} /> })}
        </svg>
      </div>
      {queue.length > 0 && <div className="canvas-ui queue-bar">{queue.map((q, i) => <span key={i}>{q}</span>)}</div>}

      {selected && (
        <NodePanel node={selected} project={project} commit={commit} store={store}
          upstream={upstream} generate={() => generate(selected)} close={() => setSel('')} notify={notify} />
      )}
    </div>
  )
}

/* ---------------- Single node property panel ---------------- */
function NodePanel({ node, project, commit, store, upstream, generate, close, notify }: {
  node: CNode; project: Project; commit: (p: Project, r?: boolean) => void; store: Store
  upstream: CNode[]; generate: () => void; close: () => void; notify: (m: string) => void
}) {
  const [advanced, setAdvanced] = useState(false)
  const [pop, setPop] = useState<'model' | 'params' | ''>('')
  const [annotation, setAnnotation] = useState('')
  const patch = (p: Partial<CNode>) =>
    commit({ ...project, nodes: project.nodes.map(x => x.id === node.id ? { ...x, ...p } : x) }, false)
  const kind = nodeKind(node.type)
  const provider = store.providers.find(p => p.id === node.providerId)
  const models = store.providers.flatMap(p => p.models.filter(m => m.kind === kind).map(m => ({ p, m })))

  return (
    <div className="node-panel canvas-ui">
      <div className="np-head">
        <span className="np-kind">{NODE_LABEL[node.type]}生成</span><strong>{node.title}</strong>
        <span className="muted">{provider?.name} / {node.model}{provider?.apiKey ? '' : ' · 未配密钥，验证/模拟生成'}</span>
        <span className="spacer" />
        <button className="mini" onClick={() => setAdvanced(a => !a)}>{advanced ? '收起高级' : '高级属性'}</button>
        <button className="mini" onClick={close}>×</button>
      </div>
      {upstream.length > 0 && (
        <div className="ref-strip">
          {upstream.map((u, i) => <span key={u.id} className="ref-chip">@图{i + 1} {u.title}</span>)}
        </div>
      )}
      <textarea className="np-prompt" rows={2} value={node.prompt} placeholder="描述你想生成的内容…"
        onChange={e => patch({ prompt: e.target.value })} />
      <div className="np-actions">
        <div className="pop-wrap">
          <button className="btn" onClick={() => setPop(pop === 'model' ? '' : 'model')}>{node.model} ▾</button>
          {pop === 'model' && (
            <div className="popover">
              {models.map(({ p, m }) => (
                <button key={p.id + m.name} className={node.model === m.name && node.providerId === p.id ? 'active' : ''}
                  onClick={() => { patch({ providerId: p.id, model: m.name }); setPop('') }}>
                  {p.name} · {m.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="pop-wrap">
          <button className="btn" onClick={() => setPop(pop === 'params' ? '' : 'params')}>{node.aspect} · {node.duration}s ▾</button>
          {pop === 'params' && (
            <div className="popover params">
              <div className="seg">{['16:9', '9:16', '1:1', '4:3'].map(a => (
                <button key={a} className={node.aspect === a ? 'active' : ''} onClick={() => patch({ aspect: a })}>{a}</button>))}
              </div>
              <label>时长 {node.duration}s <input type="range" min="1" max="15" value={node.duration}
                onChange={e => patch({ duration: +e.target.value })} /></label>
              {node.type === 'storyboard' && <div className="seg">{['全景', '中景', '近景', '特写'].map(s => (
                <button key={s} className={node.shot === s ? 'active' : ''} onClick={() => patch({ shot: s })}>{s}</button>))}
              </div>}
            </div>
          )}
        </div>
        <span className="spacer" />
        <button className="btn generate-btn" onClick={generate} disabled={node.status === 'generating'}>
          {node.status === 'generating' ? '生成中…' : '生成'}
        </button>
      </div>

      {advanced && (
        <div className="np-advanced">
          <div className="adv-grid">
            <label>标题<input value={node.title} onChange={e => patch({ title: e.target.value })} /></label>
            <label>模型渠道<select value={node.providerId + '|' + node.model}
              onChange={e => { const [pid, m] = e.target.value.split('|'); patch({ providerId: pid, model: m }) }}>
              {models.map(({ p, m }) => <option key={p.id + m.name} value={p.id + '|' + m.name}>{p.name} / {m.name}</option>)}
            </select></label>
            <div><span className="adv-label">参考图（上游）</span>
              {upstream.length ? upstream.map((u, i) => <div key={u.id} className="adv-row">@图{i + 1} {u.title}</div>)
                : <div className="muted">暂无上游参考，拖线连接其他节点</div>}
            </div>
            <div><span className="adv-label">画面标注</span>
              {node.annotations.map((a, i) => <div key={i} className="adv-row">📍 {a}</div>)}
              <div className="row"><input value={annotation} placeholder="添加标注，注入提示词" onChange={e => setAnnotation(e.target.value)} />
                <button className="btn" onClick={() => { if (annotation) { patch({ annotations: [...node.annotations, annotation] }); setAnnotation('') } }}>添加</button></div>
            </div>
            <div><span className="adv-label">Take 对比</span>
              {node.takes.length ? <div className="take-row">{node.takes.map(t => (
                <button key={t.id} className={'take' + (t.id === node.starTakeId ? ' starred' : '')}
                  style={{ background: `hsl(${t.hue} 40% 30%)` }} onClick={() => patch({ starTakeId: t.id })}>
                  {t.id === node.starTakeId ? '★ ' : ''}{t.label}</button>))}
              </div> : <div className="muted">尚未生成，点「生成」产出 3 个 Take</div>}
            </div>
            <div><span className="adv-label">版本历史</span>
              {node.versions.length ? node.versions.map((v, i) => <div key={i} className="adv-row">{v}</div>)
                : <div className="muted">暂无版本记录</div>}
            </div>
          </div>
          <div className="row">
            <button className="btn" onClick={() => {
              const copy = { ...node, id: uid(), title: node.title + ' 副本', x: node.x + 40, y: node.y + 40 }
              commit({ ...project, nodes: [...project.nodes, copy] }); notify('已复制节点')
            }}>复制节点</button>
            <button className="btn" onClick={() => notify('已转为参考图（上游引用）')}>转参考图</button>
            <button className="btn danger" onClick={() => {
              commit({ ...project, nodes: project.nodes.filter(x => x.id !== node.id), edges: project.edges.filter(e => e.from !== node.id && e.to !== node.id) })
              close()
            }}>删除节点</button>
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------------- Storyboard board ---------------- */
function Board({ project, update, openCanvas }: { project: Project; update: (p: Project) => void; openCanvas: () => void }) {
  const shots = project.nodes.filter(n => n.type === 'storyboard' || n.type === 'video').sort((a, b) => a.order - b.order)
  const move = (id: string, dir: -1 | 1) => {
    const idx = shots.findIndex(s => s.id === id); const j = idx + dir
    if (j < 0 || j >= shots.length) return
    const reordered = [...shots];[reordered[idx], reordered[j]] = [reordered[j], reordered[idx]]
    const orderMap = new Map(reordered.map((s, i) => [s.id, i + 1]))
    const nodes = project.nodes.map(n => orderMap.has(n.id) ? { ...n, order: orderMap.get(n.id)! } : n)
    // sync timeline video clips order
    let t = 0
    const clips = project.clips.map(c => ({ ...c }))
    for (const s of reordered) {
      const clip = clips.find(c => c.track === 'video' && c.nodeId === s.id)
      if (clip) { clip.start = t; clip.duration = s.duration; t += s.duration }
    }
    update({ ...project, nodes, clips, updatedAt: Date.now() })
  }
  return (
    <div className="board">
      <h2>分镜板</h2><p className="muted">场记板卡片调序，顺序与时长同步到时间线视频轨。</p>
      <div className="shot-wall">
        {shots.map((s, i) => (
          <article key={s.id} className="shot-card">
            <div className="shot-cover" style={{ background: `linear-gradient(150deg,hsl(${215 + i * 30} 40% 30%),hsl(${255 + i * 30} 45% 15%))` }}>
              <span className="mono">镜号 {i + 1}</span><span>{s.shot}</span><span className="mono">{s.duration}s</span>
            </div>
            <strong>{s.title}</strong><p>{s.prompt || '未填写'}</p>
            <div className="row">
              <button className="btn" onClick={() => move(s.id, -1)}>← 前移</button>
              <button className="btn" onClick={() => move(s.id, 1)}>后移 →</button>
              <label>时长 <input type="number" min="1" max="30" value={s.duration} style={{ width: 56 }}
                onChange={e => {
                  const d = Math.max(1, +e.target.value)
                  const nodes = project.nodes.map(n => n.id === s.id ? { ...n, duration: d } : n)
                  let t = 0; const clips = project.clips.map(c => ({ ...c }))
                  for (const sh of shots) {
                    const clip = clips.find(c => c.track === 'video' && c.nodeId === sh.id)
                    const dur = sh.id === s.id ? d : sh.duration
                    if (clip) { clip.start = t; clip.duration = dur; t += dur }
                  }
                  update({ ...project, nodes, clips })
                }} /></label>
              <button className="btn" onClick={openCanvas}>画布定位</button>
            </div>
          </article>
        ))}
        {!shots.length && <p className="muted">暂无分镜/视频节点，去画布添加。</p>}
      </div>
    </div>
  )
}

/* ---------------- Providers ---------------- */
function Providers({ store, setStore, close, notify }: {
  store: Store; setStore: React.Dispatch<React.SetStateAction<Store>>; close: () => void; notify: (m: string) => void
}) {
  const [selId, setSelId] = useState(store.providers[0]?.id || '')
  const [query, setQuery] = useState('')
  const [name, setName] = useState(''); const [baseUrl, setBaseUrl] = useState('')
  const [modelName, setModelName] = useState(''); const [modelKind, setModelKind] = useState<Kind>('text')
  const sel = store.providers.find(p => p.id === selId) || store.providers[0]
  const patchProvider = (id: string, p: Partial<Provider>) =>
    setStore(s => ({ ...s, providers: s.providers.map(x => x.id === id ? { ...x, ...p } : x) }))
  const filtered = store.providers.filter(p => p.name.toLowerCase().includes(query.toLowerCase()))
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal wide providers-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-head provider-modal-head">
          <span className="provider-head-icon"><Icon d={UI_ICON.sliders} size={20} /></span>
          <div><h2>模型供应商设置</h2><span className="muted">按供应商名称列，不按模态分组 · 密钥只存本地浏览器，掩码显示</span></div>
          <span className="spacer" /><button className="icon-close" onClick={close} title="关闭">×</button>
        </div>
        <div className="providers-layout">
          <aside className="provider-list">
            <input value={query} placeholder="搜索供应商…" onChange={e => setQuery(e.target.value)} />
            <div className="provider-items">
              {filtered.map(p => (
                <button key={p.id} className={'provider-item' + (sel?.id === p.id ? ' active' : '')} onClick={() => setSelId(p.id)}>
                  <span className="provider-avatar">{p.name.slice(0, 1)}</span>
                  <span className="provider-item-main"><strong>{p.name}</strong>
                    <small>{p.models.length} 个模型{p.apiKey ? ' · 已配密钥' : ''}</small></span>
                  <span className="cap-tags">{[...new Set(p.models.map(m => m.kind))].map(k =>
                    <i key={k} className={'cap cap-' + k}>{KIND_LABEL[k]}</i>)}</span>
                </button>
              ))}
            </div>
            <div className="provider-add">
              <input value={name} placeholder="自定义供应商名称" onChange={e => setName(e.target.value)} />
              <input value={baseUrl} placeholder="Base URL" onChange={e => setBaseUrl(e.target.value)} />
              <button className="btn primary" onClick={() => {
                if (!name.trim()) return
                const p: Provider = { id: uid(), name: name.trim(), baseUrl, apiKey: '',
                  models: [{ name: 'custom-text', kind: 'text' }] }
                setStore(s => ({ ...s, providers: [...s.providers, p] }))
                setSelId(p.id); setName(''); setBaseUrl(''); notify('已添加自定义供应商')
              }}>＋ 添加自定义供应商</button>
            </div>
          </aside>
          <div className="provider-right">
            <div className="defaults-grid">
              {(Object.keys(KIND_LABEL) as Kind[]).map(kind => (
                <label key={kind} className="default-card">
                  <span className="default-card-head"><i className={'cap cap-' + kind}>{KIND_LABEL[kind]}</i>{KIND_LABEL[kind]}默认渠道</span>
                  <select value={store.defaults[kind]} onChange={e =>
                    setStore(s => ({ ...s, defaults: { ...s.defaults, [kind]: e.target.value } }))}>
                    {store.providers.flatMap(p => p.models.filter(m => m.kind === kind).map(m => (
                      <option key={p.id + m.name} value={p.id + '|' + m.name}>{p.name} / {m.name}</option>)))}
                  </select>
                </label>
              ))}
            </div>
          {sel && (
            <section className="provider-detail">
              <div className="provider-detail-head">
                <span className="provider-avatar big">{sel.name.slice(0, 1)}</span>
                <div><h3>{sel.name}</h3><span className="muted">{sel.preset ? '预置供应商' : '自定义供应商'} · {sel.models.length} 个模型</span></div>
                <span className="spacer" />
                {!sel.preset && <button className="btn danger" onClick={() => {
                  setStore(s => ({ ...s, providers: s.providers.filter(x => x.id !== sel.id) }))
                  setSelId(store.providers[0]?.id || '')
                }}>删除供应商</button>}
              </div>
              <label>服务地址 Base URL<input value={sel.baseUrl} placeholder="https://…"
                onChange={e => patchProvider(sel.id, { baseUrl: e.target.value })} /></label>
              <label>API Key（只存本地，掩码显示）<input type="password" value={sel.apiKey} placeholder="未配置时走验证/模拟通道"
                onChange={e => patchProvider(sel.id, { apiKey: e.target.value })} /></label>
              <div>
                <span className="adv-label">模型与能力</span>
                <div className="model-rows">
                  {sel.models.map((m, i) => (
                    <div key={i} className="model-row">
                      <span className="mono">{m.name}</span>
                      <i className={'cap cap-' + m.kind}>{KIND_LABEL[m.kind]}</i>
                      <span className="spacer" />
                      <button className="mini" onClick={() =>
                        setStore(s => ({ ...s, defaults: { ...s.defaults, [m.kind]: sel.id + '|' + m.name } }))}>设为{KIND_LABEL[m.kind]}默认</button>
                      <button className="mini" onClick={() =>
                        patchProvider(sel.id, { models: sel.models.filter((_, j) => j !== i) })}>移除</button>
                    </div>
                  ))}
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <input value={modelName} placeholder="模型名称" onChange={e => setModelName(e.target.value)} className="grow" />
                  <select value={modelKind} onChange={e => setModelKind(e.target.value as Kind)}>
                    {(Object.keys(KIND_LABEL) as Kind[]).map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                  </select>
                  <button className="btn" onClick={() => {
                    if (!modelName.trim()) return
                    patchProvider(sel.id, { models: [...sel.models, { name: modelName.trim(), kind: modelKind }] })
                    setModelName('')
                  }}>添加模型</button>
                </div>
              </div>
              <p className="muted">真实生成尚未接入：已配密钥也只显示将调用的供应商与模型，生成走验证/模拟通道并标注。</p>
            </section>
          )}
            <div className="preset-wall-wrap">
              <span className="adv-label">预置供应商 · 一键添加</span>
              <div className="preset-wall">
                {PRESET_PROVIDERS.map(pr => {
                  const exists = store.providers.find(x => x.name === pr.name)
                  return (
                    <button key={pr.id} className={'preset-card' + (sel?.name === pr.name ? ' active' : '')} onClick={() => {
                      if (exists) setSelId(exists.id)
                      else { setStore(st => ({ ...st, providers: [...st.providers, pr] })); setSelId(pr.id); notify('已添加 ' + pr.name) }
                    }}>
                      <span className="provider-avatar">{pr.name.slice(0,1)}</span>
                      <span className="preset-main"><strong>{pr.name}</strong>
                        <span className="cap-tags">{[...new Set(pr.models.map(m=>m.kind))].map(k=>(<i key={k} className={'cap cap-'+k}>{KIND_LABEL[k]}</i>))}</span>
                      </span>
                      <span className="preset-state">{exists ? '已添加' : '＋ 添加'}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------------- Agent copilot: director assistant phase 1 ----------------
   Branch: feature/agent-director-assistant-phase1
   Proposal loop: script-to-storyboard, prompt optimization, diff cards,
   partial apply, undo, cost estimate (labeled), acceptance receipts.
   Brain channel = text default channel; without a real configured channel
   proposals are local-rule generated and labeled as such. */
interface ProposalItem { id: string; label: string; diff: string; apply: (p: Project) => Project }
interface Proposal { id: string; title: string; detail: string; cost: string; items: ProposalItem[] }
interface Receipt { id: string; time: string; title: string; applied: string[]; skipped: number; source: string }

function Agent({ project, update, store, close, notify }: {
  project: Project; update: (p: Project) => void; store: Store; close: () => void; notify: (m: string) => void
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [undoStack, setUndoStack] = useState<string[]>([])
  const [brainPid, brainModel] = store.defaults.text.split('|')
  const brain = store.providers.find(p => p.id === brainPid)
  const brainReal = !!brain?.apiKey && brainPid !== 'muse-validation'
  const source = brainReal ? `大脑渠道 ${brain?.name} / ${brainModel}（真实调用未接入，仍为本地规则）` : '本地规则生成，未调用模型'

  const proposals = useMemo<Proposal[]>(() => {
    const list: Proposal[] = []
    const script = project.nodes.find(n => n.type === 'text' && (n.prompt || n.content))
    const shotCount = project.nodes.filter(n => n.type === 'storyboard').length
    if (script) {
      const beats = ['开场建立场景与人物', '中段推进冲突与情绪', '结尾特写留白收束']
      list.push({
        id: 'split-script', title: '剧本拆分镜（导演助手）',
        detail: `基于文本节点「${script.title}」拆 ${beats.length} 个分镜，现有分镜 ${shotCount} 个`,
        cost: '预估成本：本地规则 0；后续生成单价未知，不编造',
        items: beats.map((beat, i) => ({
          id: 'beat-' + i, label: `新增分镜 ${i + 1}：${beat}`,
          diff: `+ 节点「分镜 ${shotCount + i + 1}」(${['全景', '中景', '特写'][i]}，4s) 并连线自剧本`,
          apply: (p: Project) => {
            const n: CNode = {
              id: uid(), type: 'storyboard', title: `分镜 ${shotCount + i + 1} · ${beat.slice(0, 6)}`,
              x: 380 + i * 320, y: 640, prompt: beat + '。' + (script.prompt || script.content),
              content: '', aspect: '9:16', duration: 4, providerId: 'muse-validation', model: 'muse-verify-text',
              order: Math.max(0, ...p.nodes.map(x => x.order)) + 1, shot: ['全景', '中景', '特写'][i],
              takes: [], starTakeId: '', annotations: [], versions: [], status: 'idle',
            }
            return { ...p, nodes: [...p.nodes, n], edges: [...p.edges, { id: uid(), from: script.id, to: n.id }] }
          },
        })),
      })
    }
    const weak = project.nodes.filter(n => n.type !== 'sticky' && n.type !== 'group' && n.prompt.length < 18)
    if (weak.length) list.push({
      id: 'prompt-opt', title: '提示词优化',
      detail: `${weak.length} 个节点提示词过短，逐项确认后补强`,
      cost: '预估成本：本地规则 0',
      items: weak.map(n => ({
        id: 'opt-' + n.id, label: `优化「${n.title}」`,
        diff: `~ 提示词追加主体/光线/构图要素（原 ${n.prompt.length} 字）`,
        apply: (p: Project) => ({ ...p, nodes: p.nodes.map(x => x.id === n.id
          ? { ...x, prompt: (x.prompt || x.title) + '。主体清晰，电影感暖光，构图有纵深，细节丰富，情绪明确。' } : x) }),
      })),
    })
    if (!project.clips.some(c => c.track === 'music')) list.push({
      id: 'music', title: '补背景音乐轨', detail: '时间线暂无音乐',
      cost: '预估成本：本地规则 0；音乐生成单价未知',
      items: [{ id: 'music-1', label: '添加 9 秒背景音乐片段', diff: '+ 时间线音乐轨片段（音量 35%，淡入淡出 1s）',
        apply: (p: Project) => ({ ...p, clips: [...p.clips, {
          id: uid(), track: 'music' as const, title: '背景音乐', start: 0, duration: 9, nodeId: '',
          volume: 35, fadeIn: 1, fadeOut: 1, transition: '硬切', text: '', hue: 300 }] }) }],
    })
    if (!project.clips.some(c => c.track === 'subtitle') && project.clips.some(c => c.track === 'voice' && c.text)) list.push({
      id: 'sub', title: '台词生成字幕', detail: '从配音台词生成字幕上轨',
      cost: '预估成本：本地规则 0',
      items: [{ id: 'sub-1', label: '字幕上轨', diff: '+ 字幕轨片段与配音对齐',
        apply: (p: Project) => ({ ...p, clips: [...p.clips,
          ...p.clips.filter(c => c.track === 'voice' && c.text).map(v => ({
            id: uid(), track: 'subtitle' as const, title: '字幕', start: v.start, duration: v.duration,
            nodeId: v.nodeId, volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切', text: v.text, hue: 40 }))] }) }],
    })
    return list
  }, [project])

  const isChecked = (pid: string, iid: string) => checked[pid + ':' + iid] !== false
  const applyProposal = (proposal: Proposal) => {
    const chosen = proposal.items.filter(i => isChecked(proposal.id, i.id))
    if (!chosen.length) { notify('未勾选任何提案项'); return }
    setUndoStack(s => [...s, JSON.stringify(project)])
    let next = project
    for (const item of chosen) next = item.apply(next)
    update({ ...next, updatedAt: Date.now() })
    setReceipts(r => [{
      id: uid(), time: new Date().toLocaleTimeString('zh-CN'), title: proposal.title,
      applied: chosen.map(c => c.label), skipped: proposal.items.length - chosen.length, source,
    }, ...r])
    notify(`已应用 ${chosen.length} 项，验收回执已生成`)
  }
  const undo = () => {
    const prev = undoStack[undoStack.length - 1]; if (!prev) return
    setUndoStack(undoStack.slice(0, -1)); update(JSON.parse(prev)); notify('已撤销上一次提案应用')
  }

  return (
    <aside className="agent-drawer">
      <div className="modal-head"><h2>Agent 导演助手 · 一期</h2><span className="spacer" />
        <button className="btn" onClick={undo} disabled={!undoStack.length}>撤销应用</button>
        <button className="btn" onClick={close}>关闭</button></div>
      <p className="muted">提案闭环：提案 diff 卡 → 勾选部分应用 → 验收回执，可撤销。大脑走文本默认渠道（{brain?.name} / {brainModel}）；{source}。</p>
      {proposals.length ? proposals.map(p => (
        <div key={p.id} className="proposal">
          <strong>{p.title}</strong><p>{p.detail}</p>
          <p className="cost-line">{p.cost}</p>
          {p.items.map(item => (
            <label key={item.id} className="proposal-item">
              <input type="checkbox" checked={isChecked(p.id, item.id)}
                onChange={e => setChecked(c => ({ ...c, [p.id + ':' + item.id]: e.target.checked }))} />
              <span><strong>{item.label}</strong><small className="diff-line">{item.diff}</small></span>
            </label>
          ))}
          <button className="btn primary" onClick={() => applyProposal(p)}>确认应用勾选项</button>
        </div>
      )) : <p className="muted">暂无提案，项目结构完整。</p>}
      {receipts.length > 0 && <>
        <h3>验收回执</h3>
        {receipts.map(r => (
          <div key={r.id} className="receipt">
            <strong>{r.time} · {r.title}</strong>
            {r.applied.map((a, i) => <div key={i}>✓ {a}</div>)}
            <div className="muted">跳过 {r.skipped} 项 · 来源：{r.source}</div>
          </div>
        ))}
      </>}
    </aside>
  )
}

function Palette({ close, go, openProviders, openAgent, project }: {
  close: () => void; go: (m: Mode) => void; openProviders: () => void; openAgent: () => void; project: Project
}) {
  const [q, setQ] = useState('')
  const items = [
    { label: '打开画布', fn: () => go('canvas') }, { label: '打开分镜板', fn: () => go('board') },
    { label: '打开时间线', fn: () => go('timeline') }, { label: '供应商设置', fn: openProviders },
    { label: 'Agent 副驾驶', fn: openAgent },
    ...project.nodes.map(n => ({ label: '节点：' + n.title, fn: () => go('canvas') })),
  ].filter(i => i.label.includes(q))
  return (
    <div className="modal-back" onClick={close}>
      <div className="modal palette" onClick={e => e.stopPropagation()}>
        <input autoFocus value={q} placeholder="搜索命令、节点、供应商…" onChange={e => setQ(e.target.value)} />
        {items.map((i, idx) => <button key={idx} className="palette-item" onClick={i.fn}>{i.label}</button>)}
      </div>
    </div>
  )
}
