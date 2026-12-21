import { useMemo, useRef, useState } from 'react'
import type { Defaults, Kind, Project, Provider, TemplateSpec } from '../../types'
import { channelFor } from '../../types'
import './Home.css'

interface Props {
  projects: Project[]
  providers: Provider[]
  defaults: Defaults
  onOpen: (id: string) => void
  onCreate: () => void
  onDelete: (id: string) => void
  onTemplate: (name: string, spec?: TemplateSpec) => void
  onSearch: () => void
  onProviders: () => void
  onImport: (raw: unknown) => void
}

const MODES = [
  ['agent', 'Agent 模式'],
  ['image', '图片创作'],
  ['video', '视频创作'],
  ['audio', '音频创作'],
] as const

type Mode = typeof MODES[number][0]

function greeting() {
  const hour = new Date().getHours()
  if (hour < 5) return '夜深了'
  if (hour < 12) return '早上好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

function dateLabel(ts: number) {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function ClapperIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10.5h16M5.2 5.8 18.8 4l.7 4.2-13.6 1.7zM5 10.5v7.2A1.8 1.8 0 0 0 6.8 19.5h10.4a1.8 1.8 0 0 0 1.8-1.8v-7.2M8 5.4l2.2 3.8M12.7 4.8l2.2 3.8M17.4 4.2l1.7 3" />
    </svg>
  )
}

function SearchIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
}

function SlidersIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h9M18 7h1M5 17h3M12 17h7" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
}

function UploadIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15v4.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V15" /></svg>
}

function SendIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4 10.8 13.2M20 4l-6.2 16-3-6.8L4 10.2z" /></svg>
}

export default function Home({
  projects, providers, defaults, onOpen, onCreate, onDelete, onTemplate, onSearch, onProviders, onImport,
}: Props) {
  const [mode, setMode] = useState<Mode>('agent')
  const [idea, setIdea] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const sorted = useMemo(() => [...projects].sort((a, b) => b.updatedAt - a.updatedAt), [projects])

  const channelKind: Kind = mode === 'agent' ? 'text' : mode
  const channel = channelFor(defaults, channelKind)
  const provider = providers.find(p => p.id === channel.providerId)
  const channelLabel = provider?.id === 'muse-validation'
    ? 'Muse 验证通道（验证样例）'
    : provider ? `${provider.name} · ${channel.model}` : '未设默认渠道：运行走模拟生成'

  const start = () => {
    const name = idea.trim() ? idea.trim().slice(0, 24) : mode === 'agent' ? 'Agent 提案成片' : '未命名项目'
    const spec: TemplateSpec = mode === 'image' ? { aspect: '1:1', hue: 205, extra: 'image' }
      : mode === 'video' ? { aspect: '16:9', hue: 168, extra: 'video' }
      : mode === 'audio' ? { aspect: '16:9', hue: 32, extra: 'audio' }
      : { aspect: '16:9', hue: 258 }
    onTemplate(name, spec)
  }

  const importFile = async (file?: File) => {
    if (!file) return
    try {
      onImport(JSON.parse(await file.text()))
    } catch {
      onImport(null)
    }
  }

  return (
    <div className="hm">
      <header className="hm-topbar">
        <div className="hm-brand">
          <span className="hm-logo"><ClapperIcon /></span>
          <strong>AI 画布视频创作平台</strong>
        </div>
        <div className="hm-top-actions">
          <button className="hm-top-btn" onClick={onSearch}><SearchIcon /><span>搜一切</span><kbd>⌘K</kbd></button>
          <button className="hm-top-btn" onClick={onProviders}><SlidersIcon /><span>渠道</span></button>
          <span className="hm-version">v1.1.0</span>
        </div>
      </header>

      <main className="hm-main">
        <h1>{greeting()}，今天创作什么？</h1>
        <p className="hm-subtitle">描述任务新建画布，或继续下面的项目。</p>

        <section className="hm-compose" aria-label="新建创作">
          <textarea
            value={idea}
            rows={3}
            placeholder="描述你想完成的任务，Agent 会先给出生成卡片，确认后再生成…"
            onChange={e => setIdea(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) start() }}
          />
          <div className="hm-compose-bar">
            <div className="hm-modes" role="tablist" aria-label="创作模式">
              {MODES.map(([key, label]) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={mode === key}
                  className={mode === key ? 'active' : ''}
                  onClick={() => setMode(key)}
                >{label}</button>
              ))}
            </div>
            <span className="hm-channel">默认渠道：{channelLabel}</span>
            <span className="hm-spacer" />
            <button className="hm-send" title="开始创作" aria-label="开始创作" onClick={start}><SendIcon /></button>
          </div>
        </section>

        <section className="hm-projects" aria-label="项目">
          <div className="hm-projects-head">
            <h2>项目</h2>
            <div className="hm-project-actions">
              <input
                ref={fileRef}
                className="hm-file"
                type="file"
                accept="application/json,.json"
                onChange={e => { void importFile(e.target.files?.[0]); e.target.value = '' }}
              />
              <button className="hm-import" onClick={() => fileRef.current?.click()}><UploadIcon />导入画布</button>
              <button className="hm-new" onClick={onCreate}><span aria-hidden="true">＋</span>新建画布</button>
            </div>
          </div>

          <div className="hm-grid">
            {sorted.map((project, index) => {
              const runnable = project.nodes.filter(n => n.type !== 'sticky' && n.type !== 'group')
              const generated = runnable.filter(n => n.status === 'done' || n.takes.length > 0).length
              const progress = runnable.length ? Math.min(100, generated / runnable.length * 100) : 0
              const recent = [...runnable].reverse().find(n => n.status === 'done' && n.content)?.content
              return (
                <article
                  key={project.id}
                  className="hm-card"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpen(project.id)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(project.id) } }}
                >
                  <div
                    className="hm-cover"
                    style={{ background: `radial-gradient(120% 150% at 12% 0%, hsl(${project.hue} 48% 34%) 0%, hsl(${project.hue + 42} 42% 20%) 48%, hsl(${project.hue + 82} 38% 17%) 100%)` }}
                  >
                    <span className="hm-badge">{index === 0 ? '当前画布' : dateLabel(project.updatedAt)}</span>
                    <button
                      className={`hm-delete ${confirmId === project.id ? 'confirm' : ''}`}
                      title={confirmId === project.id ? '确认永久删除' : '删除项目'}
                      aria-label={confirmId === project.id ? '确认永久删除' : '删除项目'}
                      onClick={e => {
                        e.stopPropagation()
                        if (confirmId === project.id) { onDelete(project.id); setConfirmId('') }
                        else setConfirmId(project.id)
                      }}
                    >{confirmId === project.id ? '确认删除' : '×'}</button>
                  </div>
                  <div className="hm-card-info">
                    <h3 title={project.name}>{project.name}</h3>
                    <p>{project.nodes.length} 节点 · 已生成 {generated}/{runnable.length}</p>
                    <div className="hm-progress" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
                    {recent && <p className="hm-recent">最近生成：{recent}</p>}
                  </div>
                </article>
              )
            })}
          </div>

          {sorted.length <= 1 && (
            <p className="hm-empty">还没有已保存的画布。在上方描述任务开始，或新建画布后点「保存」，项目会出现在这里。</p>
          )}
        </section>
      </main>
    </div>
  )
}

export { Home }
