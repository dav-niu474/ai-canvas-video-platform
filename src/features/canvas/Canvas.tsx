import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Project, CNode, CEdge, Clip, Defaults, NodeType, NODE_LABEL, nodeKind, channelFor, uid,
} from '../../types'
import './Canvas.css'

export interface CanvasProps {
  project: Project
  defaults: Defaults
  selectedId: string
  onSelect: (id: string) => void
  onChange: (p: Project) => void
  onNodeToolbar?: (action: 'local' | 'ref' | 'copy' | 'info' | 'delete', n: CNode) => void
  onOpenAssets?: () => void
}

const NODE_W = 232
const NODE_H: Record<NodeType, number> = {
  text: 164, storyboard: 226, image: 218, video: 218, audio: 182, sticky: 164, group: 164,
}
const TYPE_COLOR: Record<NodeType, string> = {
  text: '#60a5fa', storyboard: '#f59e0b', image: '#34d399', video: '#a78bfa',
  audio: '#2dd4bf', sticky: '#fbbf24', group: '#94a3b8',
}
const TYPE_ICON: Record<NodeType, string> = {
  text: 'M5 5h14M12 5v14',
  storyboard: 'M4 6h16v12H4z M4 10h16M8.5 6L10 10M13.5 6L15 10M18.5 6L20 10',
  image: 'M4 5h16v14H4z M4 16l5-5 3 3 3-3 5 5 M9 9h.01',
  video: 'M4 6h13v12H4z M17 10l3-2v8l-3-2 M8.5 9.5l4 2.5-4 2.5z',
  audio: 'M5 10v4M9 7v10M13 4v16M17 8v8M21 11v2',
  sticky: 'M6 3h12v12l-4 4H6z M14 19v-4h4 M9 8h6M9 12h4',
  group: 'M9 4L7 20M17 4l-2 16M4 9h17M3 15h17',
}
const UI_ICON = {
  undo: 'M9 14L4 9l5-5 M4 9h9a7 7 0 0 1 0 14h-3',
  redo: 'M15 14l5-5-5-5 M20 9h-9a7 7 0 0 0 0 14h3',
  tidy: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h13M20 18h0 M16 4v4M10 10v4M19 16v4',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  hand: 'M8 12V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5v-1a1.5 1.5 0 0 1 3 0V11m0-6a1.5 1.5 0 0 1 3 0v7m0-4a1.5 1.5 0 0 1 3 0v4a7 7 0 0 1-7 7h-1.2a7 7 0 0 1-5.6-2.8L4 13.6a1.6 1.6 0 0 1 2.6-1.7L8 13.5',
  target: 'M12 3v3m0 12v3M3 12h3m12 0h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  upload: 'M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 16v4h16v-4',
  organize: 'M6 5h4v4H6zM14 5h4v4h-4zM10 15h4v4h-4zM8 9v3h4m4-3v3h-4m0 3v0',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  library: 'M5 4v16M9 4v16M13.5 5l4.8 14.4M5 4h4M5 20h4M9 4h3M9 20h3',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
}
function Icon({ d, size = 17 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

interface Vp { x: number; y: number; k: number }
interface Pt { x: number; y: number }
const clampK = (k: number) => Math.min(3, Math.max(0.08, k))
const STATUS_LABEL: Record<CNode['status'], string> = {
  idle: '待生成', queued: '排队中', generating: '生成中', done: '已生成', failed: '生成失败',
}

export default function Canvas({ project, defaults, selectedId, onSelect, onChange, onNodeToolbar, onOpenAssets }: CanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [vp, setVp] = useState<Vp>({ x: 48, y: 36, k: 0.82 })
  const [multi, setMulti] = useState<Set<string>>(new Set())
  const [history, setHistory] = useState<string[]>([])
  const [future, setFuture] = useState<string[]>([])
  const [marquee, setMarquee] = useState<{ a: Pt; b: Pt } | null>(null)
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] })
  const [quick, setQuick] = useState<{ sx: number; sy: number; wx: number; wy: number } | null>(null)
  const [linkDraft, setLinkDraft] = useState<{ fromId: string; dir: 'out' | 'in'; pos: Pt; hoverId: string } | null>(null)
  const [selEdge, setSelEdge] = useState('')
  const [handTool, setHandTool] = useState(true)
  const [toolbarAction, setToolbarAction] = useState('')
  const [showShortcuts, setShowShortcuts] = useState(false)
  const uploadRef = useRef<HTMLInputElement>(null)

  const projectRef = useRef(project); projectRef.current = project
  const defaultsRef = useRef(defaults); defaultsRef.current = defaults
  const vpRef = useRef(vp); vpRef.current = vp
  const selRef = useRef(selectedId); selRef.current = selectedId
  const multiRef = useRef(multi); multiRef.current = multi
  const pointers = useRef(new Map<number, Pt>())
  const pinch = useRef<{ d: number; k: number } | null>(null)
  const fitted = useRef(false)

  const nodeById = useMemo(() => new Map(project.nodes.map(n => [n.id, n])), [project.nodes])
  const upstreamIds = useMemo(() => new Set(
    selectedId ? project.edges.filter(e => e.to === selectedId).map(e => e.from) : []),
  [project.edges, selectedId])
  const downstreamIds = useMemo(() => new Set(
    selectedId ? project.edges.filter(e => e.from === selectedId).map(e => e.to) : []),
  [project.edges, selectedId])
  const stickyTargets = useMemo(() => new Set(
    project.edges.filter(e => nodeById.get(e.from)?.type === 'sticky').map(e => e.to)),
  [project.edges, nodeById])

  const snapshot = () => JSON.stringify({ nodes: projectRef.current.nodes, edges: projectRef.current.edges, clips: projectRef.current.clips })
  const pushHistory = useCallback(() => {
    setHistory(h => [...h.slice(-49), snapshot()]); setFuture([])
  }, [])
  const commit = useCallback((p: Project, record = true) => {
    if (record) pushHistory()
    onChange({ ...p, updatedAt: Date.now() })
  }, [onChange, pushHistory])

  const historyRef = useRef<string[]>([]); historyRef.current = history
  const futureRef = useRef<string[]>([]); futureRef.current = future
  const undo = useCallback(() => {
    const prev = historyRef.current[historyRef.current.length - 1]; if (!prev) return
    setFuture(f => [snapshot(), ...f])
    setHistory(h => h.slice(0, -1))
    const { nodes, edges, clips } = JSON.parse(prev) as { nodes: CNode[]; edges: CEdge[]; clips?: Clip[] }
    onChange({ ...projectRef.current, nodes, edges, clips: clips ?? projectRef.current.clips, updatedAt: Date.now() })
  }, [onChange])
  const redo = useCallback(() => {
    const next = futureRef.current[0]; if (!next) return
    setHistory(h => [...h, snapshot()])
    setFuture(f => f.slice(1))
    const { nodes, edges, clips } = JSON.parse(next) as { nodes: CNode[]; edges: CEdge[]; clips?: Clip[] }
    onChange({ ...projectRef.current, nodes, edges, clips: clips ?? projectRef.current.clips, updatedAt: Date.now() })
  }, [onChange])

  const toWorld = useCallback((clientX: number, clientY: number): Pt => {
    const rect = wrapRef.current!.getBoundingClientRect()
    const v = vpRef.current
    return { x: (clientX - rect.left - v.x) / v.k, y: (clientY - rect.top - v.y) / v.k }
  }, [])

  const zoomAt = useCallback((cx: number, cy: number, factor: number) => {
    setVp(v => {
      const k = clampK(v.k * factor)
      const wx = (cx - v.x) / v.k, wy = (cy - v.y) / v.k
      return { k, x: cx - wx * k, y: cy - wy * k }
    })
  }, [])
  const zoomCenter = useCallback((factor: number) => {
    const el = wrapRef.current; if (!el) return
    zoomAt(el.clientWidth / 2, el.clientHeight / 2, factor)
  }, [zoomAt])

  const fit = useCallback(() => {
    const el = wrapRef.current; const nodes = projectRef.current.nodes
    if (!el || !nodes.length) { setVp({ x: 48, y: 36, k: 0.82 }); return }
    const minX = Math.min(...nodes.map(n => n.x)), minY = Math.min(...nodes.map(n => n.y))
    const maxX = Math.max(...nodes.map(n => n.x + NODE_W))
    const maxY = Math.max(...nodes.map(n => n.y + NODE_H[n.type]))
    const w = maxX - minX, h = maxY - minY
    const k = clampK(Math.min(1, (el.clientWidth - 120) / w, (el.clientHeight - 190) / h))
    setVp({ k, x: (el.clientWidth - w * k) / 2 - minX * k, y: (el.clientHeight - 70 - h * k) / 2 - minY * k })
  }, [])

  /* Muse spec: initial zoom 0.82, fit only on demand */

  /* wheel: cursor-centred zoom (trackpad pinch arrives as ctrl+wheel) */
  useEffect(() => {
    const el = wrapRef.current; if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.cvx-ui-scroll')) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      zoomAt(e.clientX - rect.left, e.clientY - rect.top,
        Math.exp(-e.deltaY * (e.ctrlKey || e.metaKey ? 0.012 : 0.0016)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const deleteSelection = useCallback(() => {
    const p = projectRef.current
    if (selEdge) {
      commit({ ...p, edges: p.edges.filter(e => e.id !== selEdge) }); setSelEdge(''); return
    }
    const ids = new Set(multiRef.current)
    if (selRef.current) ids.add(selRef.current)
    if (!ids.size) return
    commit({
      ...p,
      nodes: p.nodes.filter(n => !ids.has(n.id)),
      edges: p.edges.filter(e => !ids.has(e.from) && !ids.has(e.to)),
      clips: p.clips.filter(c => !ids.has(c.nodeId)),
    })
    setMulti(new Set()); onSelect('')
  }, [commit, onSelect, selEdge])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable],.npx-panel')) return
      if (e.key === 'Escape' && document.querySelector('.npx-popover,.npx-info-pop')) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelection() }
      else if (e.key === 'Escape') { setQuick(null); setMulti(new Set()); setSelEdge(''); onSelect('') }
      else if (e.key === '1' && mod) { e.preventDefault(); zoomCenter(1 / vpRef.current.k) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [undo, redo, deleteSelection, onSelect, zoomCenter])

  /* ---------- add / tidy ---------- */
  const addNode = useCallback((type: NodeType, at?: Pt) => {
    const p = projectRef.current; const el = wrapRef.current
    const center = at ?? (el
      ? { x: (el.clientWidth / 2 - vpRef.current.x) / vpRef.current.k - NODE_W / 2,
          y: (el.clientHeight / 2 - vpRef.current.y) / vpRef.current.k - NODE_H[type] / 2 }
      : { x: 200, y: 200 })
    const jitter = (p.nodes.length % 5) * 26
    const channel = channelFor(defaultsRef.current, nodeKind(type))
    const n: CNode = {
      id: uid(), type, title: NODE_LABEL[type] + '节点',
      x: at ? center.x : center.x + jitter, y: at ? center.y : center.y + jitter,
      prompt: '', content: type === 'sticky' ? '写下导演备注…' : type === 'text' ? '' : '',
      aspect: p.nodes.find(x => x.type === 'image' || x.type === 'video' || x.type === 'storyboard')?.aspect ?? '16:9',
      duration: 5, providerId: channel.providerId,
      model: channel.model,
      order: Math.max(0, ...p.nodes.map(x => x.order)) + 1, shot: '中景',
      takes: [], starTakeId: '', annotations: [], versions: [], status: 'idle',
    }
    commit({ ...p, nodes: [...p.nodes, n] })
    setMulti(new Set()); onSelect(n.id); setQuick(null)
  }, [commit, onSelect])

  const tidy = useCallback(() => {
    const p = projectRef.current
    const sorted = [...p.nodes].sort((a, b) => a.order - b.order)
    const pos = new Map(sorted.map((n, i) => [n.id, { x: 60 + (i % 4) * 360, y: 60 + Math.floor(i / 4) * 310 }]))
    commit({ ...p, nodes: p.nodes.map(n => ({ ...n, ...pos.get(n.id) })) })
    requestAnimationFrame(fit)
  }, [commit, fit])

  /* ---------- background: pan / pinch / marquee ---------- */
  const onBackgroundDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.cvx-node,.cvx-ui,.cvx-edge-hit,.cvx-edge-del')) return
    setQuick(null); setSelEdge('')
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), k: vpRef.current.k }
    }
    const marqueeMode = e.shiftKey || e.altKey
    const startWorld = toWorld(e.clientX, e.clientY)
    const sx = e.clientX, sy = e.clientY, orig = { ...vpRef.current }
    let moved = false
    const move = (ev: PointerEvent) => {
      pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      if (pointers.current.size === 2 && pinch.current) {
        const [a, b] = [...pointers.current.values()]
        const rect = wrapRef.current!.getBoundingClientRect()
        const cx = (a.x + b.x) / 2 - rect.left, cy = (a.y + b.y) / 2 - rect.top
        const target = clampK(pinch.current.k * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.current.d))
        setVp(v => {
          const wx = (cx - v.x) / v.k, wy = (cy - v.y) / v.k
          return { k: target, x: cx - wx * target, y: cy - wy * target }
        })
        moved = true; return
      }
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > 3) moved = true
      if (marqueeMode) setMarquee({ a: startWorld, b: toWorld(ev.clientX, ev.clientY) })
      else setVp({ ...orig, x: orig.x + ev.clientX - sx, y: orig.y + ev.clientY - sy })
    }
    const up = (ev: PointerEvent) => {
      pointers.current.delete(ev.pointerId); pinch.current = null
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      if (marqueeMode) {
        const end = toWorld(ev.clientX, ev.clientY)
        const x1 = Math.min(startWorld.x, end.x), x2 = Math.max(startWorld.x, end.x)
        const y1 = Math.min(startWorld.y, end.y), y2 = Math.max(startWorld.y, end.y)
        const hit = projectRef.current.nodes.filter(n =>
          n.x < x2 && n.x + NODE_W > x1 && n.y < y2 && n.y + NODE_H[n.type] > y1)
        setMulti(new Set(hit.map(n => n.id)))
        onSelect(hit[hit.length - 1]?.id ?? '')
        setMarquee(null)
      } else if (!moved) {
        setMulti(new Set()); onSelect('')
      }
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.cvx-node,.cvx-ui')) return
    const rect = wrapRef.current!.getBoundingClientRect()
    const w = toWorld(e.clientX, e.clientY)
    setQuick({
      sx: Math.min(e.clientX - rect.left, rect.width - 196),
      sy: Math.min(e.clientY - rect.top, rect.height - 330),
      wx: w.x - NODE_W / 2, wy: w.y - 60,
    })
  }

  /* ---------- node drag with snap alignment ---------- */
  const onNodeDown = (e: React.PointerEvent, n: CNode) => {
    if ((e.target as HTMLElement).closest('.cvx-port,button,input,textarea,select')) return
    e.stopPropagation(); setSelEdge(''); setQuick(null)
    let dragIds: Set<string>
    if (e.shiftKey) {
      dragIds = new Set(multiRef.current)
      if (dragIds.has(n.id)) dragIds.delete(n.id); else dragIds.add(n.id)
      setMulti(dragIds); onSelect(n.id)
      if (!dragIds.has(n.id)) return
    } else if (multiRef.current.has(n.id) && multiRef.current.size > 1) {
      dragIds = new Set(multiRef.current); onSelect(n.id)
    } else {
      dragIds = new Set([n.id]); setMulti(new Set()); onSelect(n.id)
    }
    const p0 = projectRef.current
    const origins = new Map(p0.nodes.filter(x => dragIds.has(x.id)).map(x => [x.id, { x: x.x, y: x.y }]))
    const others = p0.nodes.filter(x => !dragIds.has(x.id))
    const sx = e.clientX, sy = e.clientY
    let recorded = false
    const move = (ev: PointerEvent) => {
      const k = vpRef.current.k
      let dx = (ev.clientX - sx) / k, dy = (ev.clientY - sy) / k
      if (Math.abs(dx) + Math.abs(dy) < 0.5) return
      if (!recorded) { recorded = true; pushHistory() }
      /* snap primary node's edges/centre to other nodes */
      const o = origins.get(n.id)!
      const thr = 7 / k
      const vLines: number[] = [], hLines: number[] = []
      let bestVx = thr + 1, bestHy = thr + 1
      const myV = [o.x + dx, o.x + dx + NODE_W / 2, o.x + dx + NODE_W]
      const myH = [o.y + dy, o.y + dy + NODE_H[n.type] / 2, o.y + dy + NODE_H[n.type]]
      for (const t of others) {
        for (const tx of [t.x, t.x + NODE_W / 2, t.x + NODE_W]) {
          for (const mx of myV) {
            const d = tx - mx
            if (Math.abs(d) < Math.abs(bestVx)) { bestVx = d; vLines.length = 0; vLines.push(tx) }
          }
        }
        for (const ty of [t.y, t.y + NODE_H[t.type] / 2, t.y + NODE_H[t.type]]) {
          for (const my of myH) {
            const d = ty - my
            if (Math.abs(d) < Math.abs(bestHy)) { bestHy = d; hLines.length = 0; hLines.push(ty) }
          }
        }
      }
      if (Math.abs(bestVx) <= thr) dx += bestVx; else vLines.length = 0
      if (Math.abs(bestHy) <= thr) dy += bestHy; else hLines.length = 0
      setGuides({ v: vLines, h: hLines })
      const p = projectRef.current
      onChange({
        ...p, updatedAt: Date.now(),
        nodes: p.nodes.map(x => {
          const oo = origins.get(x.id)
          return oo ? { ...x, x: oo.x + dx, y: oo.y + dy } : x
        }),
      })
    }
    const up = () => {
      setGuides({ v: [], h: [] })
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  /* ---------- link drag from 9px ports ---------- */
  const onPortDown = (e: React.PointerEvent, nodeId: string, dir: 'out' | 'in') => {
    e.stopPropagation(); e.preventDefault()
    const move = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY)
        ?.closest('[data-cvx-node]') as HTMLElement | null
      setLinkDraft({ fromId: nodeId, dir, pos: toWorld(ev.clientX, ev.clientY), hoverId: el?.dataset.cvxNode ?? '' })
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      setLinkDraft(null)
      const el = document.elementFromPoint(ev.clientX, ev.clientY)
        ?.closest('[data-cvx-node]') as HTMLElement | null
      const target = el?.dataset.cvxNode
      if (!target || target === nodeId) return
      const from = dir === 'out' ? nodeId : target
      const to = dir === 'out' ? target : nodeId
      const p = projectRef.current
      if (p.edges.some(ed => ed.from === from && ed.to === to)) return
      commit({ ...p, edges: [...p.edges, { id: uid(), from, to }] })
      onSelect(to)
    }
    setLinkDraft({ fromId: nodeId, dir, pos: toWorld(e.clientX, e.clientY), hoverId: '' })
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const edgePath = (a: CNode, b: CNode) => {
    const x1 = a.x + NODE_W, y1 = a.y + NODE_H[a.type] / 2
    const x2 = b.x, y2 = b.y + NODE_H[b.type] / 2
    const bend = Math.max(56, Math.abs(x2 - x1) * 0.42)
    return { d: `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`, x1, y1, x2, y2 }
  }

  const uploadImage = (file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const p = projectRef.current
      const channel = channelFor(defaultsRef.current, 'image')
      const n: CNode = {
        id: uid(), type: 'image', title: file.name.replace(/\.[^.]+$/, '') || '上传图片',
        x: 160 + (p.nodes.length % 5) * 36, y: 160 + (p.nodes.length % 4) * 36,
        prompt: '', content: '', aspect: '16:9', duration: 5, providerId: channel.providerId,
        model: channel.model, order: Math.max(-1, ...p.nodes.map(x => x.order)) + 1, shot: '中景',
        takes: [], starTakeId: '', annotations: [], versions: [], status: 'done', imageUrl: String(reader.result),
      }
      commit({ ...p, nodes: [...p.nodes, n] }); onSelect(n.id)
    }
    reader.readAsDataURL(file)
  }

  /* minimap geometry */
  const mm = useMemo(() => {
    const W = 176, H = 118, pad = 10
    const el = wrapRef.current
    const view = el ? {
      x: -vp.x / vp.k, y: -vp.y / vp.k, w: el.clientWidth / vp.k, h: el.clientHeight / vp.k,
    } : { x: 0, y: 0, w: 1200, h: 800 }
    const xs = [...project.nodes.map(n => n.x), view.x]
    const ys = [...project.nodes.map(n => n.y), view.y]
    const xe = [...project.nodes.map(n => n.x + NODE_W), view.x + view.w]
    const ye = [...project.nodes.map(n => n.y + NODE_H[n.type]), view.y + view.h]
    const minX = Math.min(...xs), minY = Math.min(...ys)
    const bw = Math.max(1, Math.max(...xe) - minX), bh = Math.max(1, Math.max(...ye) - minY)
    const s = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh)
    const ox = (W - bw * s) / 2 - minX * s, oy = (H - bh * s) / 2 - minY * s
    return { W, H, s, ox, oy, view }
  }, [project.nodes, vp])

  const minimapJump = (e: React.PointerEvent) => {
    e.stopPropagation()
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const jump = (cx: number, cy: number) => {
      const el = wrapRef.current; if (!el) return
      const wx = (cx - rect.left - mm.ox) / mm.s, wy = (cy - rect.top - mm.oy) / mm.s
      setVp(v => ({ ...v, x: el.clientWidth / 2 - wx * v.k, y: el.clientHeight / 2 - wy * v.k }))
    }
    jump(e.clientX, e.clientY)
    const move = (ev: PointerEvent) => jump(ev.clientX, ev.clientY)
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const dotGap = 26 * vp.k
  const dockTypes: NodeType[] = ['text', 'storyboard', 'image', 'video', 'audio', 'group', 'sticky']

  return (
    <div ref={wrapRef} className="cvx-wrap"
      style={{
        backgroundSize: `${dotGap}px ${dotGap}px`,
        backgroundPosition: `${vp.x}px ${vp.y}px`,
      }}
      onPointerDown={onBackgroundDown} onDoubleClick={onDoubleClick}>
      <div className="cvx-world" style={{ transform: `translate(${vp.x}px,${vp.y}px) scale(${vp.k})` }}>
        <svg className="cvx-edges" width="1" height="1">
          <defs>
            {project.edges.map(ed => {
              const a = nodeById.get(ed.from), b = nodeById.get(ed.to)
              if (!a || !b) return null
              const { x1, x2 } = edgePath(a, b)
              return (
                <linearGradient key={ed.id} id={'cvx-eg-' + ed.id} gradientUnits="userSpaceOnUse"
                  x1={x1} x2={x2} y1="0" y2="0">
                  <stop offset="0%" stopColor={TYPE_COLOR[a.type]} />
                  <stop offset="55%" stopColor="#a78bfa" />
                  <stop offset="100%" stopColor={TYPE_COLOR[b.type]} />
                </linearGradient>
              )
            })}
            <filter id="cvx-edge-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.4" result="b" />
              <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>

          {guides.v.map((x, i) => (
            <line key={'v' + i} className="cvx-guide" x1={x} x2={x} y1={-4000} y2={4000} />
          ))}
          {guides.h.map((y, i) => (
            <line key={'h' + i} className="cvx-guide" x1={-4000} x2={4000} y1={y} y2={y} />
          ))}

          {project.edges.map((ed, i) => {
            const a = nodeById.get(ed.from), b = nodeById.get(ed.to)
            if (!a || !b) return null
            const { d } = edgePath(a, b)
            const dashed = b.type === 'image' || b.type === 'video'
            const rel = !selectedId ? '' : ed.to === selectedId ? ' upstream'
              : ed.from === selectedId ? ' downstream' : ' dim'
            return (
              <g key={ed.id}>
                <path d={d} className="cvx-edge-hit"
                  onPointerDown={e => { e.stopPropagation(); setSelEdge(ed.id) }} />
                <path d={d}
                  className={'cvx-edge' + (dashed ? ' dashed' : '') + rel + (selEdge === ed.id ? ' picked' : '')}
                  style={{ stroke: `url(#cvx-eg-${ed.id})` }}
                  filter={dashed ? undefined : 'url(#cvx-edge-glow)'} />
                <circle r="2.6" className={'cvx-edge-dot' + rel}>
                  <animateMotion dur={(3.2 + (i % 5) * 0.6) + 's'} repeatCount="indefinite" path={d} />
                </circle>
              </g>
            )
          })}

          {linkDraft && nodeById.get(linkDraft.fromId) && (() => {
            const a = nodeById.get(linkDraft.fromId)!
            const sx = linkDraft.dir === 'out' ? a.x + NODE_W : a.x
            const sy = a.y + NODE_H[a.type] / 2
            const bend = Math.max(56, Math.abs(linkDraft.pos.x - sx) * 0.42) * (linkDraft.dir === 'out' ? 1 : -1)
            return <path className="cvx-edge draft"
              d={`M${sx},${sy} C${sx + bend},${sy} ${linkDraft.pos.x - bend},${linkDraft.pos.y} ${linkDraft.pos.x},${linkDraft.pos.y}`} />
          })()}

          {marquee && (
            <rect className="cvx-marquee"
              x={Math.min(marquee.a.x, marquee.b.x)} y={Math.min(marquee.a.y, marquee.b.y)}
              width={Math.abs(marquee.b.x - marquee.a.x)} height={Math.abs(marquee.b.y - marquee.a.y)} />
          )}
        </svg>

        {selEdge && (() => {
          const ed = project.edges.find(e => e.id === selEdge)
          const a = ed && nodeById.get(ed.from), b = ed && nodeById.get(ed.to)
          if (!ed || !a || !b) return null
          const mx = (a.x + NODE_W + b.x) / 2
          const my = (a.y + NODE_H[a.type] / 2 + b.y + NODE_H[b.type] / 2) / 2
          return (
            <button className="cvx-edge-del" style={{ left: mx, top: my }} title="删除连线"
              onPointerDown={e => e.stopPropagation()}
              onClick={() => { commit({ ...project, edges: project.edges.filter(e => e.id !== ed.id) }); setSelEdge('') }}>
              ×
            </button>
          )
        })()}

        {project.nodes.map(n => (
          <NodeCard key={n.id} n={n}
            selected={n.id === selectedId}
            multiSelected={multi.has(n.id)}
            rel={!selectedId || n.id === selectedId ? ''
              : upstreamIds.has(n.id) ? 'upstream' : downstreamIds.has(n.id) ? 'downstream' : 'dim'}
            hasDirectorNote={stickyTargets.has(n.id)}
            linkHover={linkDraft?.hoverId === n.id && linkDraft.fromId !== n.id}
            connectedIn={project.edges.some(e => e.to === n.id)}
            connectedOut={project.edges.some(e => e.from === n.id)}
            onDown={e => onNodeDown(e, n)}
            onPort={(e, dir) => onPortDown(e, n.id, dir)} />
        ))}
      </div>


      {/* floating node toolbar (Muse parity): above selected node, centred slightly right */}
      {selectedId && multi.size <= 1 && nodeById.get(selectedId) && (() => {
        const n = nodeById.get(selectedId)!
        const cx = Math.max(250, Math.min((wrapRef.current?.clientWidth ?? 1440) - 250, vp.x + (n.x + NODE_W / 2) * vp.k + 22))
        const top = Math.max(10, vp.y + n.y * vp.k - 56)
        const items = [
          ['local', '局部编辑', 'M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'],
          ['ref', '转参考图', 'M4 5h16v14H4z M4 16l5-5 3 3 3-3 5 5 M9 9h.01'],
          ['copy', '复制提示词', 'M9 9h11v11H9z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'],
          ['info', '信息', 'M12 16v-5M12 8h.01'],
          ['delete', '删除', 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6'],
        ] as const
        return (
          <div className="cvx-ui cvx-node-toolbar" style={{ left: cx, top }}
            onPointerDown={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}>
            {items.map(([action, label, d]) => (
              <button key={action} className={'cvx-ntb-btn' + (action === 'delete' ? ' danger' : '') + (toolbarAction === action ? ' on' : '')} aria-pressed={toolbarAction === action}
                onClick={() => { setToolbarAction(action); onNodeToolbar?.(action, n) }}>
                {action === 'info'
                  ? <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d={d} /></svg>
                  : <Icon d={d} size={19} />}
                {label}
              </button>
            ))}
          </div>
        )
      })()}

      {/* quick-add menu (double-click blank) */}
      {quick && (
        <div className="cvx-ui cvx-quick" style={{ left: quick.sx, top: quick.sy }}
          onPointerDown={e => e.stopPropagation()}>
          <div className="cvx-quick-title">快速添加节点</div>
          {dockTypes.map(t => (
            <button key={t} onClick={() => addNode(t, { x: quick.wx, y: quick.wy })}>
              <span className="cvx-quick-icon" style={{ color: TYPE_COLOR[t], background: TYPE_COLOR[t] + '22' }}>
                <Icon d={TYPE_ICON[t]} size={15} />
              </span>
              {NODE_LABEL[t]}节点
            </button>
          ))}
        </div>
      )}

      {/* zoom capsule, bottom-left: fit / minus / slider / percent / plus / shortcuts */}
      <div className="cvx-ui cvx-zoom" onPointerDown={e => e.stopPropagation()}>
        <button onClick={fit} title="适配视图" aria-label="适配视图"><Icon d={UI_ICON.fit} size={17} /></button>
        <button onClick={() => zoomCenter(0.85)} title="缩小" aria-label="缩小"><Icon d={UI_ICON.minus} size={17} /></button>
        <input className="cvx-zoom-slider" type="range" min="10" max="300" value={Math.round(vp.k * 100)}
          aria-label="画布缩放" onChange={e => zoomCenter((+e.target.value / 100) / vp.k)} />
        <button className="cvx-zoom-pct" title="恢复 100%"
          onClick={() => zoomCenter(1 / vp.k)}>{Math.round(vp.k * 100)}%</button>
        <button onClick={() => zoomCenter(1.18)} title="放大" aria-label="放大"><Icon d={UI_ICON.plus} size={17} /></button>
        <button className={showShortcuts ? 'on' : ''} aria-pressed={showShortcuts} title="快捷键" aria-label="快捷键"
          onClick={() => setShowShortcuts(v => !v)}><Icon d={UI_ICON.keyboard} size={18} /></button>
        {showShortcuts && (
          <div className="cvx-shortcuts">
            <strong>快捷键</strong><span>滚轮 / 双指：缩放</span><span>拖拽空白：平移</span>
            <span>Shift + 拖拽：框选</span><span>⌘Z / ⇧⌘Z：撤销 / 重做</span><span>Delete：删除选中</span>
          </div>
        )}
      </div>

      {/* hint */}

      {/* minimap */}
      <div className="cvx-ui cvx-minimap" onPointerDown={minimapJump} title="小地图：点击定位">
        <svg width={mm.W} height={mm.H}>
          {project.edges.map(ed => {
            const a = nodeById.get(ed.from), b = nodeById.get(ed.to)
            if (!a || !b) return null
            return <line key={ed.id} className="cvx-mm-edge"
              x1={mm.ox + (a.x + NODE_W) * mm.s} y1={mm.oy + (a.y + NODE_H[a.type] / 2) * mm.s}
              x2={mm.ox + b.x * mm.s} y2={mm.oy + (b.y + NODE_H[b.type] / 2) * mm.s} />
          })}
          {project.nodes.map(n => (
            <rect key={n.id} rx="2.5"
              className={'cvx-mm-node' + (n.id === selectedId ? ' sel' : '')}
              x={mm.ox + n.x * mm.s} y={mm.oy + n.y * mm.s}
              width={Math.max(7, NODE_W * mm.s)} height={Math.max(5, NODE_H[n.type] * mm.s)}
              style={{ fill: TYPE_COLOR[n.type] }} />
          ))}
          <rect className="cvx-mm-view"
            x={mm.ox + mm.view.x * mm.s} y={mm.oy + mm.view.y * mm.s}
            width={mm.view.w * mm.s} height={mm.view.h * mm.s} rx="4" />
        </svg>
      </div>

      {/* bottom dock: icon-only, hand selected white circle */}
      <div className="cvx-ui cvx-dock" onPointerDown={e => e.stopPropagation()}>
        <button className={'cvx-dock-btn cvx-hand' + (handTool ? ' selected' : '')} title="手型工具（拖拽平移）"
          aria-label="手型工具" aria-pressed={handTool} onClick={() => setHandTool(true)}><Icon d={UI_ICON.hand} size={21} /></button>
        <button className="cvx-dock-btn" title="撤销 (⌘Z)" aria-label="撤销" disabled={!history.length} onClick={undo}><Icon d={UI_ICON.undo} size={20} /></button>
        <button className="cvx-dock-btn" title="重做 (⇧⌘Z)" aria-label="重做" disabled={!future.length} onClick={redo}><Icon d={UI_ICON.redo} size={20} /></button>
        <button className="cvx-dock-btn" title="定位 / 适配全部节点" aria-label="定位全部节点" onClick={fit}><Icon d={UI_ICON.target} size={20} /></button>
        <button className="cvx-dock-btn" title="上传图片" aria-label="上传图片" onClick={() => uploadRef.current?.click()}><Icon d={UI_ICON.upload} size={20} /></button>
        <input ref={uploadRef} type="file" accept="image/*" hidden onChange={e => { uploadImage(e.target.files?.[0]); e.target.value = '' }} />
        <span className="cvx-dock-sep" />
        {dockTypes.map(t => (
          <button key={t} className="cvx-dock-btn" title={'添加' + NODE_LABEL[t] + '节点'} aria-label={'添加' + NODE_LABEL[t] + '节点'} onClick={() => addNode(t)}>
            <span style={{ color: TYPE_COLOR[t] }}><Icon d={TYPE_ICON[t]} size={21} /></span>
          </button>
        ))}
        <span className="cvx-dock-sep" />
        <button className="cvx-dock-btn" title="自动整理布局" aria-label="自动整理布局" onClick={tidy}><Icon d={UI_ICON.organize} size={20} /></button>
        <button className="cvx-dock-btn danger" title="删除选中" aria-label="删除选中" disabled={!selectedId && !multi.size && !selEdge} onClick={deleteSelection}><Icon d={UI_ICON.trash} size={20} /></button>
        <button className="cvx-dock-btn assets" title="素材库" aria-label="素材库" onClick={() => onOpenAssets?.()}><Icon d={UI_ICON.library} size={21} /></button>
      </div>

      {multi.size > 1 && (
        <div className="cvx-ui cvx-multi-bar" onPointerDown={e => e.stopPropagation()}>
          已选 {multi.size} 个节点
          <button onClick={deleteSelection}>删除</button>
          <button onClick={() => { setMulti(new Set()); onSelect('') }}>取消</button>
        </div>
      )}
    </div>
  )
}

/* ---------------- node card ---------------- */
function NodeCard({ n, selected, multiSelected, rel, hasDirectorNote, linkHover,
  connectedIn, connectedOut, onDown, onPort }: {
  n: CNode; selected: boolean; multiSelected: boolean; rel: string
  hasDirectorNote: boolean; linkHover: boolean
  connectedIn: boolean; connectedOut: boolean
  onDown: (e: React.PointerEvent) => void
  onPort: (e: React.PointerEvent, dir: 'out' | 'in') => void
}) {
  const color = TYPE_COLOR[n.type]
  const starTake = n.takes.find(t => t.id === n.starTakeId)
  const hue = starTake?.hue ?? (n.type === 'video' ? 258 : n.type === 'image' ? 222 : 322)
  const statusLabel = n.type === 'sticky' ? '导演备注' : n.type === 'group' ? '不生成' : STATUS_LABEL[n.status]
  const meta = [
    NODE_LABEL[n.type],
    (n.type === 'image' || n.type === 'video' || n.type === 'storyboard') ? n.aspect : '',
    (n.type === 'video' || n.type === 'audio' || n.type === 'storyboard') ? n.duration + 's' : '',
    n.type === 'storyboard' ? n.shot : '',
    n.takes.length ? n.takes.length + ' Take' : '',
    n.annotations.length ? n.annotations.length + ' 标注' : '',
    n.type === 'sticky' ? '导演备注 · 不生成' : n.type === 'group' ? '组 · 不生成' : n.model,
  ].filter(Boolean).join(' · ')

  return (
    <div data-cvx-node={n.id}
      className={'cvx-node type-' + n.type + (selected ? ' selected' : '')
        + (multiSelected ? ' multi' : '') + (rel ? ' rel-' + rel : '')
        + (linkHover ? ' link-hover' : '')}
      style={{
        left: n.x, top: n.y, width: NODE_W, height: NODE_H[n.type],
        ['--cvx-c' as string]: color,
      }}
      onPointerDown={onDown}>
      <span className={'cvx-port in' + (connectedIn ? ' connected' : '')} title="输入端点：拖拽连线"
        onPointerDown={e => onPort(e, 'in')} />
      <span className={'cvx-port out' + (connectedOut ? ' connected' : '')} title="输出端点：拖出连线"
        onPointerDown={e => onPort(e, 'out')} />

      <div className="cvx-node-head">
        <span className="cvx-node-icon"><Icon d={TYPE_ICON[n.type]} size={18} /></span>
        <strong title={n.title}>{n.title}</strong>
        <span className={'cvx-status ' + (n.type === 'sticky' || n.type === 'group' ? 'done' : n.status)}>
          <i />{statusLabel}
        </span>
      </div>
      <div className="cvx-node-meta">
        <span>{meta}</span>
        {hasDirectorNote && n.type !== 'sticky' && <span className="cvx-director-chip">导演备注</span>}
      </div>

      {(n.type === 'image' || n.type === 'video' || n.type === 'storyboard') && (
        <div className="cvx-preview"
          style={{ background: `linear-gradient(150deg,hsl(${hue} 48% 34%),hsl(${hue + 46} 52% 16%) 72%)` }}>
          {n.imageUrl && <img className="cvx-preview-img" src={n.imageUrl} alt={n.title} draggable={false} />}
          {n.type === 'storyboard' && (
            <div className="cvx-clapper">
              <span className="cvx-clapper-strip" />
              <span className="cvx-clapper-pill hot">镜 {String(Math.max(1, n.order)).padStart(2, '0')}</span>
              <span className="cvx-clapper-pill">{n.shot}</span>
              <span className="cvx-clapper-pill mono">{n.duration}s</span>
            </div>
          )}
          <span className="cvx-badge tl mono">{n.aspect}</span>
          {n.type === 'video' && <span className="cvx-badge br mono">{n.duration}s</span>}
          {n.type === 'video' && <span className="cvx-play">▶</span>}
          <span className="cvx-preview-state">
            {n.status === 'generating' ? '生成中…'
              : starTake ? '★ ' + starTake.label
              : n.prompt ? n.prompt.slice(0, 26) + (n.prompt.length > 26 ? '…' : '') : '待生成'}
          </span>
          <span className="cvx-watermark"><Icon d={TYPE_ICON[n.type]} size={76} /></span>
          {n.status === 'generating' && <span className="cvx-shimmer" />}
        </div>
      )}

      {n.type === 'audio' && (
        <div className="cvx-wave-box">
          <span className="cvx-wave-play">▶</span>
          <div className="cvx-wave">
            {Array.from({ length: 44 }, (_, i) => (
              <i key={i} style={{ height: 7 + Math.abs(Math.sin(i * 1.63) * 0.72 + Math.sin(i * 0.41) * 0.28) * 34 }} />
            ))}
          </div>
          <span className="cvx-badge br mono">{n.duration}s</span>
          <span className="cvx-watermark"><Icon d={TYPE_ICON.audio} size={64} /></span>
        </div>
      )}

      {(n.type === 'text' || n.type === 'sticky' || n.type === 'group') && (
        <div className={'cvx-node-body' + (n.type === 'sticky' ? ' sticky' : '')}>
          {n.type === 'group'
            ? '组 · 把相关节点收在一起整理（组本身不参与生成）'
            : (n.content || n.prompt || (n.type === 'sticky' ? '写下导演备注…' : '未填写内容'))}
          <span className="cvx-watermark"><Icon d={TYPE_ICON[n.type]} size={64} /></span>
        </div>
      )}

      {(n.status === 'generating' || n.status === 'queued') && <span className="cvx-progress"><i /></span>}
    </div>
  )
}
