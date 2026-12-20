import { useEffect, useMemo, useState } from 'react'
import { Project, Provider, Defaults, seedProject, uid, VALIDATION_PROVIDER, DEFAULT_DEFAULTS } from './types'
import Home from './components/Home'
import Canvas from './components/Canvas'
import NodePanel from './components/NodePanel'
import Storyboard from './components/Storyboard'
import Timeline from './components/Timeline'
import ProviderModal from './components/ProviderModal'
import AgentDrawer from './components/AgentDrawer'
import CommandPalette from './components/CommandPalette'

type Mode = 'canvas' | 'storyboard' | 'timeline'
const LS = 'ai-canvas-v3'
interface Store { projects: Project[]; providers: Provider[]; defaults: Defaults }
function load(): Store {
  try { const raw = localStorage.getItem(LS); if (raw) { const s = JSON.parse(raw); if (s.projects?.length) return s } } catch { /* ignore */ }
  return { projects: [seedProject()], providers: [VALIDATION_PROVIDER], defaults: DEFAULT_DEFAULTS }
}

export default function App() {
  const [store, setStore] = useState<Store>(load)
  const [openId, setOpenId] = useState('')
  const [mode, setMode] = useState<Mode>('canvas')
  const [selectedId, setSelectedId] = useState('')
  const [showProvider, setShowProvider] = useState(false)
  const [showAgent, setShowAgent] = useState(false)
  const [showCmd, setShowCmd] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [queue, setQueue] = useState<{ id: string; label: string; state: string }[]>([])
  const [toast, setToast] = useState('')

  useEffect(() => { localStorage.setItem(LS, JSON.stringify(store)) }, [store])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setShowCmd(v => !v) }
      if (e.key === 'Escape') { setShowCmd(false); setShowTemplates(false) }
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [])

  const project = store.projects.find(p => p.id === openId)
  const selected = project?.nodes.find(n => n.id === selectedId)
  const say = (t: string) => { setToast(t); window.setTimeout(() => setToast(''), 2600) }
  const updateProject = (p: Project) =>
    setStore(s => ({ ...s, projects: s.projects.map(x => x.id === p.id ? { ...p, updatedAt: Date.now() } : x) }))
  const createProject = (name = '未命名工程') => {
    const p = seedProject(name); p.nodes = []; p.edges = []; p.clips = []
    setStore(s => ({ ...s, projects: [p, ...s.projects] })); setOpenId(p.id); setMode('canvas'); setSelectedId('')
  }
  const templateProject = (name: string) => {
    const p = seedProject(name)
    setStore(s => ({ ...s, projects: [p, ...s.projects] })); setOpenId(p.id); setMode('canvas'); setShowTemplates(false)
    say('已从模板创建：' + name)
  }
  const generateNode = (nodeId: string) => {
    if (!project) return
    const n = project.nodes.find(x => x.id === nodeId); if (!n) return
    const qid = uid(), pid = project.id
    setQueue(q => [...q, { id: qid, label: n.title, state: '排队' }])
    const patch = (fn: (x: Project['nodes'][0]) => Project['nodes'][0]) =>
      setStore(s => ({ ...s, projects: s.projects.map(p => p.id === pid ? { ...p, nodes: p.nodes.map(x => x.id === nodeId ? fn(x) : x) } : p) }))
    patch(x => ({ ...x, status: 'queued' }))
    window.setTimeout(() => { setQueue(q => q.map(x => x.id === qid ? { ...x, state: '生成中' } : x)); patch(x => ({ ...x, status: 'generating' })) }, 500)
    window.setTimeout(() => {
      setQueue(q => q.map(x => x.id === qid ? { ...x, state: '完成 · 验证样例' } : x))
      patch(x => {
        const takes = [0, 1, 2].map(i => ({ id: uid(), label: 'Take ' + (x.takes.length + i + 1), hue: (x.order * 47 + i * 40 + 210) % 360, createdAt: Date.now() }))
        return { ...x, status: 'done', takes: [...x.takes, ...takes], starTakeId: x.starTakeId || takes[0].id,
          content: x.content || '验证样例：' + (x.prompt || x.title),
          versions: [...x.versions, new Date().toLocaleTimeString() + ' 生成 3 个 Take（验证通道）'] }
      })
      window.setTimeout(() => setQueue(q => q.filter(x => x.id !== qid)), 3200)
    }, 1800)
  }
  const runAll = () => {
    if (!project) return
    const targets = project.nodes.filter(n => n.type !== 'sticky' && n.type !== 'group')
    if (!targets.length) { say('画布为空，先添加节点'); return }
    targets.forEach((n, i) => window.setTimeout(() => generateNode(n.id), i * 350))
    say('已提交 ' + targets.length + ' 个节点到生成队列（验证通道）')
  }
  const cmdItems = useMemo(() => [
    { label: '回到主页', hint: '项目海报墙', run: () => setOpenId('') },
    { label: '新建工程', hint: '空白画布', run: () => createProject() },
    { label: '画布模式', hint: '生成编排', run: () => setMode('canvas') },
    { label: '分镜板模式', hint: '叙事排序', run: () => setMode('storyboard') },
    { label: '时间线模式', hint: '剪辑交付', run: () => setMode('timeline') },
    { label: '供应商设置', hint: '渠道与四类默认', run: () => setShowProvider(true) },
    { label: 'Agent 副驾驶', hint: '提案制助手', run: () => setShowAgent(true) },
    { label: '运行全部节点', hint: '验证通道队列', run: runAll },
    ...(project?.nodes.map(n => ({ label: '定位节点：' + n.title, hint: n.type, run: () => { setMode('canvas'); setSelectedId(n.id) } })) ?? []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [project])

  if (!project) return (
    <div className="app">
      <Home projects={store.projects}
        onOpen={id => { setOpenId(id); setMode('canvas'); setSelectedId('') }}
        onCreate={() => createProject()}
        onDelete={id => setStore(s => ({ ...s, projects: s.projects.filter(p => p.id !== id) }))}
        onTemplate={templateProject} />
      {showCmd && <CommandPalette onClose={() => setShowCmd(false)} items={cmdItems} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )

  return (
    <div className="app">
      <header className="topbar">
        <button className="home-btn" title="主页" onClick={() => setOpenId('')}>⌂</button>
        <button className="pill" onClick={() => setOpenId('')}>☰ 项目</button>
        <div className="proj-name"><input value={project.name} onChange={e => updateProject({ ...project, name: e.target.value })} /></div>
        <span className="save-state"><i />已保存到本地</span>
        <div className="spacer" />
        <button className="pill" onClick={() => say('已保存到本地项目库')}>▣ 保存</button>
        <div className="menu-wrap">
          <button className="pill" onClick={() => setShowTemplates(v => !v)}>▦ 模板</button>
          {showTemplates && <div className="menu">
            {['短剧分镜管线', '带货视频管线', '雨夜来信示例'].map(t =>
              <button key={t} onClick={() => templateProject(t)}>{t}</button>)}
          </div>}
        </div>
        <button className="pill" onClick={() => setShowProvider(true)}>⚙ 供应商 <b className="badge">{store.providers.length}</b></button>
        <button className="pill agent-pill" onClick={() => setShowAgent(true)}>✦ Agent</button>
        <div className="seg">
          {([['canvas', '画布'], ['storyboard', '分镜板'], ['timeline', '时间线']] as [Mode, string][]).map(([m, label]) =>
            <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>{label}</button>)}
        </div>
        <button className="pill search-pill" onClick={() => setShowCmd(true)}>⌕ <span>⌘K</span></button>
        <button className="run-btn" onClick={runAll}>▶ 运行</button>
      </header>
      {queue.length > 0 && <div className="queue-bar">
        {queue.map(q => <span key={q.id} className={'q' + (q.state.includes('完成') ? ' done' : '')}>{q.label} · {q.state}</span>)}
        <span className="q-note">验证通道 · 非真实供应商生成</span>
      </div>}
      <main className="stage">
        {mode === 'canvas' && <>
          <Canvas project={project} selectedId={selectedId} onSelect={setSelectedId} onChange={updateProject} />
          {selected && <NodePanel node={selected} project={project} providers={store.providers} defaults={store.defaults}
            onChange={n => updateProject({ ...project, nodes: project.nodes.map(x => x.id === n.id ? n : x) })}
            onDelete={() => { updateProject({ ...project, nodes: project.nodes.filter(x => x.id !== selected.id), edges: project.edges.filter(e => e.from !== selected.id && e.to !== selected.id) }); setSelectedId('') }}
            onDuplicate={() => { const copy = { ...selected, id: uid(), title: selected.title + ' 副本', x: selected.x + 40, y: selected.y + 40 }; updateProject({ ...project, nodes: [...project.nodes, copy] }); setSelectedId(copy.id) }}
            onGenerate={() => generateNode(selected.id)} onClose={() => setSelectedId('')} />}
        </>}
        {mode === 'storyboard' && <Storyboard project={project} onChange={updateProject} onSelectNode={id => { setSelectedId(id); setMode('canvas') }} />}
        {mode === 'timeline' && <Timeline project={project} onChange={updateProject} onSelectNode={id => { setSelectedId(id); setMode('canvas') }} />}
      </main>
      {showProvider && <ProviderModal providers={store.providers} defaults={store.defaults}
        onClose={() => setShowProvider(false)}
        onChange={(providers, defaults) => setStore(s => ({ ...s, providers, defaults }))} />}
      {showAgent && <AgentDrawer project={project} onClose={() => setShowAgent(false)}
        onApplyProject={p => { updateProject(p); say('Agent 提案已应用，可在画布查看') }} />}
      {showCmd && <CommandPalette onClose={() => setShowCmd(false)} items={cmdItems} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
