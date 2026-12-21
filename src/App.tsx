import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Project, Provider, Defaults, Kind, TemplateSpec, seedProject, uid,
  VALIDATION_PROVIDER, DEFAULT_DEFAULTS,
} from './types'
import Home from './components/Home'
import Canvas from './components/Canvas'
import NodePanel from './components/NodePanel'
import Storyboard from './components/Storyboard'
import Timeline from './components/Timeline'
import ProviderModal from './components/ProviderModal'
import AgentDrawer from './components/AgentDrawer'
import CommandPalette from './components/CommandPalette'
import Library from './components/Library'
import { Template, Asset, instantiateTemplate } from './library'

type Mode = 'canvas' | 'storyboard' | 'timeline'
const LS = 'ai-canvas-v3'
interface Store { projects: Project[]; providers: Provider[]; defaults: Defaults }
const KINDS: Kind[] = ['text', 'image', 'video', 'audio']

function normalizeProject(p: Project): Project {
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

function load(): Store {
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

export default function App() {
  const [store, setStore] = useState<Store>(load)
  const [openId, setOpenId] = useState('')
  const [mode, setMode] = useState<Mode>('canvas')
  const [selectedId, setSelectedId] = useState('')
  const [showProvider, setShowProvider] = useState(false)
  const [showAgent, setShowAgent] = useState(false)
  const [showCmd, setShowCmd] = useState(false)
  const [libraryTab, setLibraryTab] = useState<'templates' | 'assets' | null>(null)
  const [queue, setQueue] = useState<{ id: string; label: string; state: string }[]>([])
  const [toast, setToast] = useState('')
  const [panelAction, setPanelAction] = useState<{ kind: 'local' | 'info'; nonce: number } | null>(null)
  const [saveOk, setSaveOk] = useState(true)
  const toastTimer = useRef<number | undefined>(undefined)
  const generatingRef = useRef(new Set<string>())

  useEffect(() => {
    try { localStorage.setItem(LS, JSON.stringify(store)); setSaveOk(true) }
    catch { setSaveOk(false) }
  }, [store])
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setShowCmd(v => !v) }
      if (e.key === 'Escape') { setShowCmd(false); setLibraryTab(null) }
    }
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [])
  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const project = store.projects.find(p => p.id === openId)
  const selected = project?.nodes.find(n => n.id === selectedId)
  const say = (t: string) => {
    window.clearTimeout(toastTimer.current)
    setToast(t)
    toastTimer.current = window.setTimeout(() => setToast(''), 2600)
  }
  const saveNow = () => {
    try {
      localStorage.setItem(LS, JSON.stringify(store))
      setSaveOk(true)
      say('已保存到本地项目库')
    } catch {
      setSaveOk(false)
      say('保存失败：浏览器本地存储不可用或空间已满，改动尚未落盘')
    }
  }
  const updateProject = (p: Project) =>
    setStore(s => ({ ...s, projects: s.projects.map(x => x.id === p.id ? { ...p, updatedAt: Date.now() } : x) }))
  const createProject = (name = '未命名工程') => {
    const p = seedProject(name); p.nodes = []; p.edges = []; p.clips = []
    setStore(s => ({ ...s, projects: [p, ...s.projects] })); setOpenId(p.id); setMode('canvas'); setSelectedId('')
  }
  const templateProject = (name: string, spec?: TemplateSpec) => {
    const p = seedProject(name, spec)
    setStore(s => ({ ...s, projects: [p, ...s.projects] })); setOpenId(p.id); setMode('canvas'); setLibraryTab(null); setSelectedId('')
    say('已从模板创建：' + name)
  }
  const importProject = (raw: unknown) => {
    const candidate = raw && typeof raw === 'object'
      ? ((raw as { project?: unknown }).project ?? raw)
      : null
    if (!candidate || typeof candidate !== 'object' || !Array.isArray((candidate as Project).nodes)) {
      say('导入失败：请选择导出的画布 JSON 文件')
      return
    }
    const source = candidate as Project
    const p = normalizeProject({
      ...source,
      id: uid(),
      name: typeof source.name === 'string' && source.name.trim() ? source.name : '导入的画布',
      hue: typeof source.hue === 'number' ? source.hue : 222,
      updatedAt: Date.now(),
    })
    setStore(s => ({ ...s, projects: [p, ...s.projects] }))
    setOpenId(p.id); setMode('canvas'); setSelectedId('')
    say('已导入画布：' + p.name)
  }
  const applyTemplate = (t: Template, replace: boolean) => {
    const data = instantiateTemplate(t, store.defaults)
    if (replace && project) {
      updateProject({ ...project, ...data }); setSelectedId(''); setMode('canvas')
      say('已应用模板到当前画布：' + t.name)
    } else {
      const p: Project = { ...data, id: uid(), updatedAt: Date.now() }
      setStore(s => ({ ...s, projects: [p, ...s.projects] })); setOpenId(p.id); setMode('canvas'); setSelectedId('')
      say('已从模板创建：' + t.name)
    }
    setLibraryTab(null)
  }
  const insertAsset = (a: Asset) => {
    if (!project) { say('先打开或新建一个项目再插入素材'); return }
    if (a.cat === '提示词' && selected) {
      const sep = (selected.prompt || selected.content) ? ' ' : ''
      const merged = (selected.prompt || selected.content) + sep + a.prompt
      updateProject({ ...project, nodes: project.nodes.map(n => n.id === selected.id
        ? { ...n, prompt: merged, content: (n.type === 'text' || n.type === 'sticky') ? merged : n.content } : n) })
      setMode('canvas'); setLibraryTab(null); say('提示词已插入节点「' + selected.title + '」面板')
      return
    }
    const off = (project.nodes.length % 5) * 46
    const node = {
      id: uid(), type: a.nodeType, title: a.name, x: 240 + off, y: 200 + off,
      prompt: a.prompt, content: a.nodeType === 'sticky' || a.nodeType === 'text' ? a.prompt : '',
      aspect: '16:9', duration: 5, providerId: 'muse-validation',
      model: 'muse-verify-' + (a.nodeType === 'image' ? 'image' : a.nodeType === 'video' ? 'video' : a.nodeType === 'audio' ? 'audio' : 'text'),
      order: Math.max(-1, ...project.nodes.map(n => n.order)) + 1, shot: '中景',
      takes: [], starTakeId: '', annotations: [], versions: [], status: 'idle' as const,
      imageUrl: a.imageUrl,
    }
    const edges = selected && a.cat !== '提示词'
      ? [...project.edges, { id: uid(), from: node.id, to: selected.id }] : project.edges
    updateProject({ ...project, nodes: [...project.nodes, node], edges })
    setSelectedId(node.id); setMode('canvas'); setLibraryTab(null)
    say(selected && a.cat !== '提示词' ? '素材已插入并连到「' + selected.title + '」作参考' : '素材已插入画布：' + a.name)
  }
  const generateNode = (nodeId: string, qty = 1, silent = false, delayMs = 0) => {
    if (!project) return
    const n = project.nodes.find(x => x.id === nodeId); if (!n) return
    if (n.type === 'sticky' || n.type === 'group') {
      if (!silent) say('便签 / 组节点不参与生成')
      return
    }
    const genKey = project.id + ':' + nodeId
    if (generatingRef.current.has(genKey) || n.status === 'queued' || n.status === 'generating') {
      if (!silent) say('该节点正在生成中，请勿重复提交')
      return
    }
    const count = Math.min(4, Math.max(1, Math.round(qty) || 1))
    generatingRef.current.add(genKey)
    const qid = uid(), pid = project.id
    setQueue(q => [...q, { id: qid, label: n.title, state: '排队' }])
    const patch = (fn: (x: Project['nodes'][0]) => Project['nodes'][0]) =>
      setStore(s => ({ ...s, projects: s.projects.map(p => p.id === pid ? { ...p, nodes: p.nodes.map(x => x.id === nodeId ? fn(x) : x) } : p) }))
    patch(x => ({ ...x, status: 'queued' }))
    window.setTimeout(() => { setQueue(q => q.map(x => x.id === qid ? { ...x, state: '生成中' } : x)); patch(x => ({ ...x, status: 'generating' })) }, 500 + delayMs)
    window.setTimeout(() => {
      generatingRef.current.delete(genKey)
      setQueue(q => q.map(x => x.id === qid ? { ...x, state: '完成 · 验证样例' } : x))
      patch(x => {
        const takes = Array.from({ length: count }, (_, i) => ({ id: uid(), label: 'Take ' + (x.takes.length + i + 1), hue: (x.order * 47 + i * 40 + 210) % 360, createdAt: Date.now() }))
        return { ...x, status: 'done', takes: [...x.takes, ...takes], starTakeId: x.starTakeId || takes[0].id,
          content: x.content || '验证样例：' + (x.prompt || x.title),
          versions: [...x.versions, new Date().toLocaleTimeString() + ` 生成 ${count} 个 Take（验证通道）`] }
      })
      window.setTimeout(() => setQueue(q => q.filter(x => x.id !== qid)), 3200)
    }, 1800 + delayMs)
  }
  const runAll = () => {
    if (!project) { say('先打开或新建一个项目再运行'); return }
    const targets = project.nodes.filter(n =>
      n.type !== 'sticky' && n.type !== 'group'
      && n.status !== 'queued' && n.status !== 'generating'
      && !generatingRef.current.has(project.id + ':' + n.id))
    if (!targets.length) {
      say(project.nodes.some(n => n.type !== 'sticky' && n.type !== 'group')
        ? '可运行节点都已在生成队列中，请勿重复提交'
        : '画布为空，先添加节点')
      return
    }
    targets.forEach((n, i) => generateNode(n.id, 1, true, i * 350))
    say('已提交 ' + targets.length + ' 个节点到生成队列（验证通道）')
  }
  const cmdItems = useMemo(() => {
    const needProject = (label: string) => () => say(`「${label}」需先打开或新建一个项目`)
    const items = [
      { label: '回到主页', hint: '创作首页', run: () => setOpenId('') },
      { label: '新建工程', hint: '空白画布', run: () => createProject() },
      { label: '供应商设置', hint: '渠道与四类默认', run: () => setShowProvider(true) },
      { label: '模板库', hint: '分类 / 搜索 / 应用 / 我的模板', run: () => setLibraryTab('templates') },
      { label: '素材库', hint: '角色 / 场景 / 道具 / 风格 / 提示词', run: () => setLibraryTab('assets') },
      project
        ? { label: 'Agent 副驾驶', hint: '提案制助手', run: () => setShowAgent(true) }
        : { label: 'Agent 副驾驶', hint: '需先打开项目', run: needProject('Agent 副驾驶') },
      project
        ? { label: '画布模式', hint: '生成编排', run: () => setMode('canvas') }
        : { label: '画布模式', hint: '需先打开项目', run: needProject('画布模式') },
      project
        ? { label: '分镜板模式', hint: '叙事排序', run: () => setMode('storyboard') }
        : { label: '分镜板模式', hint: '需先打开项目', run: needProject('分镜板模式') },
      project
        ? { label: '时间线模式', hint: '剪辑交付', run: () => setMode('timeline') }
        : { label: '时间线模式', hint: '需先打开项目', run: needProject('时间线模式') },
      { label: '运行全部节点', hint: project ? '验证通道队列' : '需先打开项目', run: runAll },
      ...(project?.nodes.map(n => ({ label: '定位节点：' + n.title, hint: n.type, run: () => { setMode('canvas'); setSelectedId(n.id) } })) ?? []),
    ]
    return items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project])

  const library = libraryTab && <Library initialTab={libraryTab} project={project ?? null}
    hasSelection={!!selected} onClose={() => setLibraryTab(null)}
    onApplyTemplate={applyTemplate} onInsertAsset={insertAsset} say={say} />
  const providerModal = showProvider && <ProviderModal providers={store.providers} defaults={store.defaults}
    onClose={() => setShowProvider(false)}
    onChange={(providers, defaults) => setStore(s => ({ ...s, providers, defaults }))} />

  if (!project) return (
    <div className="app">
      <Home projects={store.projects} providers={store.providers} defaults={store.defaults}
        onOpen={id => { setOpenId(id); setMode('canvas'); setSelectedId('') }}
        onCreate={() => createProject()}
        onDelete={id => setStore(s => ({ ...s, projects: s.projects.filter(p => p.id !== id) }))}
        onTemplate={templateProject}
        onSearch={() => setShowCmd(true)}
        onProviders={() => setShowProvider(true)}
        onImport={importProject} />
      {library}
      {providerModal}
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
        <span className="save-state"><i />{saveOk ? '已保存到本地' : '本地保存失败'}</span>
        <div className="spacer" />
        <button className="pill" onClick={saveNow}>▣ 保存</button>
        <button className={'pill' + (libraryTab === 'templates' ? ' on' : '')} aria-pressed={libraryTab === 'templates'} onClick={() => setLibraryTab('templates')}>▦ 模板</button>
        <button className={'pill' + (libraryTab === 'assets' ? ' on' : '')} aria-pressed={libraryTab === 'assets'} onClick={() => setLibraryTab('assets')}>◈ 素材</button>
        <button className={'pill' + (showProvider ? ' on' : '')} aria-pressed={showProvider} onClick={() => setShowProvider(true)}>⚙ 供应商 <b className="badge">{store.providers.length}</b></button>
        <button className={'pill agent-pill' + (showAgent ? ' on' : '')} aria-pressed={showAgent} onClick={() => setShowAgent(true)}>✦ Agent</button>
        <div className="seg">
          {([['canvas', '画布'], ['storyboard', '分镜板'], ['timeline', '时间线']] as [Mode, string][]).map(([m, label]) =>
            <button key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}>{label}</button>)}
        </div>
        <button className={'pill search-pill' + (showCmd ? ' on' : '')} aria-pressed={showCmd} onClick={() => setShowCmd(true)}>⌕ <span>⌘K</span></button>
        <button className="run-btn" onClick={runAll}>▶ 运行</button>
      </header>
      {queue.length > 0 && <div className="queue-bar">
        {queue.map(q => <span key={q.id} className={'q' + (q.state.includes('完成') ? ' done' : '')}>{q.label} · {q.state}</span>)}
        <span className="q-note">验证通道 · 非真实供应商生成</span>
      </div>}
      <main className="stage">
        {mode === 'canvas' && <>
          <Canvas key={project.id} project={project} defaults={store.defaults} selectedId={selectedId} onSelect={setSelectedId} onChange={updateProject} onOpenAssets={() => setLibraryTab('assets')}
            onNodeToolbar={(action, n) => {
              if (action === 'delete') {
                updateProject({ ...project, nodes: project.nodes.filter(x => x.id !== n.id), edges: project.edges.filter(e => e.from !== n.id && e.to !== n.id), clips: project.clips.filter(c => c.nodeId !== n.id) })
                setSelectedId(''); say('已删除节点：' + n.title)
              } else if (action === 'copy') {
                const text = n.prompt || n.content || ''
                const done = () => say(text ? '提示词已复制' : '该节点暂无提示词可复制')
                if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, done)
                else {
                  const ta = document.createElement('textarea'); ta.value = text
                  document.body.appendChild(ta); ta.select()
                  try { document.execCommand('copy') } catch { /* fallback */ }
                  ta.remove(); done()
                }
              } else if (action === 'ref') {
                const ref = { ...n, id: uid(), type: 'image' as const, title: n.title + ' · 参考图', x: n.x + 320, y: n.y, order: Math.max(-1, ...project.nodes.map(x => x.order)) + 1, takes: [], starTakeId: '', annotations: [], versions: [], status: 'idle' as const }
                updateProject({ ...project, nodes: [...project.nodes, ref], edges: [...project.edges, { id: uid(), from: n.id, to: ref.id }] })
                setSelectedId(ref.id); say('已转参考图节点并连线')
              } else setPanelAction({ kind: action, nonce: Date.now() })
            }} />
          {selected && <NodePanel key={selected.id} node={selected} project={project} providers={store.providers} defaults={store.defaults}
            onChange={n => updateProject({ ...project, nodes: project.nodes.map(x => x.id === n.id ? n : x) })}
            onDelete={() => { updateProject({ ...project, nodes: project.nodes.filter(x => x.id !== selected.id), edges: project.edges.filter(e => e.from !== selected.id && e.to !== selected.id), clips: project.clips.filter(c => c.nodeId !== selected.id) }); setSelectedId('') }}
            onDuplicate={() => {
              const takes = selected.takes.map(t => ({ ...t, id: uid() }))
              const starIdx = selected.takes.findIndex(t => t.id === selected.starTakeId)
              const copy = {
                ...selected, id: uid(), title: selected.title + ' 副本',
                x: selected.x + 40, y: selected.y + 40,
                order: Math.max(-1, ...project.nodes.map(x => x.order)) + 1,
                takes, starTakeId: starIdx >= 0 ? takes[starIdx].id : '',
                annotations: [...selected.annotations], versions: [...selected.versions],
                status: selected.status === 'queued' || selected.status === 'generating' ? 'idle' as const : selected.status,
              }
              updateProject({ ...project, nodes: [...project.nodes, copy] }); setSelectedId(copy.id)
            }}
            onGenerate={qty => generateNode(selected.id, qty)} onClose={() => setSelectedId('')}
            onProjectChange={updateProject} onOpenProviders={() => setShowProvider(true)} actionSignal={panelAction} />}
        </>}
        {mode === 'storyboard' && <Storyboard project={project} defaults={store.defaults} onChange={updateProject} onSelectNode={setSelectedId} onLocateNode={id => { setSelectedId(id); setMode('canvas') }} onRunNode={id => generateNode(id, 1)} />}
        {mode === 'timeline' && <Timeline project={project} onChange={updateProject} onSelectNode={id => { setSelectedId(id); setMode('canvas') }} />}
      </main>
      {library}
      {providerModal}
      {showAgent && <AgentDrawer project={project} defaults={store.defaults} onClose={() => setShowAgent(false)}
        onApplyProject={p => { updateProject(p); say('Agent 提案已应用，可在画布查看') }} />}
      {showCmd && <CommandPalette onClose={() => setShowCmd(false)} items={cmdItems} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
