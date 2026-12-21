import { useMemo, useState } from 'react'
import type { Project, TemplateSpec } from '../types'
import './Home.css'

interface Props {
  projects: Project[]
  onOpen: (id: string) => void
  onCreate: () => void
  onDelete: (id: string) => void
  onTemplate: (name: string, spec?: TemplateSpec) => void
  onOpenLibrary: (tab: 'templates' | 'assets') => void
}

// 入口/模板均以示例管线起步，差异在画幅、额外节点与轨道片段，meta 与实际创建一致
const ENTRIES: { key: string; name: string; desc: string; icon: string; hue: number; spec: TemplateSpec }[] = [
  { key: 'agent', name: 'Agent 提案成片', desc: '示例管线起步，进项目后用 Agent 提案拆分镜 / 补字幕配乐', icon: '✦', hue: 258, spec: { aspect: '16:9', hue: 258 } },
  { key: 'image', name: '图片创作', desc: '1:1 示例管线 + 额外图片节点，适合关键帧 / 海报位', icon: '▣', hue: 205, spec: { aspect: '1:1', hue: 205, extra: 'image' } },
  { key: 'video', name: '视频创作', desc: '16:9 示例管线 + 额外视频节点，适合多镜头组接', icon: '▶', hue: 168, spec: { aspect: '16:9', hue: 168, extra: 'video' } },
  { key: 'audio', name: '音频创作', desc: '示例管线 + 额外音频节点，适合旁白与配乐并行', icon: '♪', hue: 32, spec: { aspect: '16:9', hue: 32, extra: 'audio' } },
]

const TEMPLATES: { name: string; desc: string; meta: string; hue: number; spec: TemplateSpec }[] = [
  { name: '短剧 · 竖屏连载', desc: '9:16 示例管线起步，含配音与字幕片段，可再改分镜', meta: '6 节点 · 9:16 · 含字幕片段', hue: 222, spec: { aspect: '9:16', hue: 222, subtitle: true } },
  { name: '产品广告 · 30 秒', desc: '示例管线 + 额外图片节点，预留卖点关键帧位', meta: '7 节点 · 16:9', hue: 190, spec: { aspect: '16:9', hue: 190, extra: 'image' } },
  { name: 'MV · 节奏剪辑', desc: '示例管线 + 配乐节点与音乐轨片段，切镜需手动对节拍', meta: '7 节点 · 16:9 · 含音乐轨片段', hue: 285, spec: { aspect: '16:9', hue: 285, music: true } },
  { name: '绘本动画', desc: '4:3 示例管线 + 额外图片节点，逐页插画位', meta: '7 节点 · 4:3', hue: 130, spec: { aspect: '4:3', hue: 130, extra: 'image' } },
  { name: '口播带货', desc: '9:16 示例管线起步，含字幕片段，口播内容自行填写', meta: '6 节点 · 9:16 · 含字幕片段', hue: 18, spec: { aspect: '9:16', hue: 18, subtitle: true } },
  { name: '纪录片旁白', desc: '示例管线起步，含字幕片段；长文本拆段可用 Agent 提案', meta: '6 节点 · 16:9 · 含字幕片段', hue: 45, spec: { aspect: '16:9', hue: 45, subtitle: true } },
]

const NAV = [
  { key: 'workbench', label: '工作台', icon: '▦' },
  { key: 'projects', label: '全部项目', icon: '▤' },
  { key: 'templates', label: '模板库', icon: '❏' },
  { key: 'assets', label: '素材库', icon: '◈' },
  { key: 'trash', label: '回收站', icon: '⌫' },
]

function relTime(ts: number): string {
  const diff = Date.now() - ts
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} 小时前`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d} 天前`
  return new Date(ts).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

function projectStats(p: Project) {
  const work = p.nodes.filter(n => n.type !== 'sticky' && n.type !== 'group')
  const done = work.filter(n => n.status === 'done').length
  const busy = work.some(n => n.status === 'generating' || n.status === 'queued')
  const progress = work.length ? Math.round((done / work.length) * 100) : 0
  const seconds = p.clips.filter(c => c.track === 'video')
    .reduce((max, c) => Math.max(max, c.start + c.duration), 0)
  const shots = p.nodes.filter(n => n.type === 'storyboard' || n.type === 'video').length
  return { done, total: work.length, busy, progress, seconds, shots }
}

export default function Home({ projects, onOpen, onCreate, onDelete, onTemplate, onOpenLibrary }: Props) {
  const [nav, setNav] = useState('workbench')
  const [query, setQuery] = useState('')
  const [confirmId, setConfirmId] = useState('')

  const sorted = useMemo(
    () => [...projects].sort((a, b) => b.updatedAt - a.updatedAt)
      .filter(p => p.name.toLowerCase().includes(query.trim().toLowerCase())),
    [projects, query],
  )
  const totals = useMemo(() => ({
    nodes: projects.reduce((s, p) => s + p.nodes.length, 0),
    done: projects.reduce((s, p) => s + p.nodes.filter(n => n.status === 'done').length, 0),
    seconds: projects.reduce((s, p) => s + projectStats(p).seconds, 0),
  }), [projects])

  const scrollTo = (key: string) => {
    if (key === 'templates' || key === 'assets') { onOpenLibrary(key); return }
    setNav(key)
    document.getElementById(`hm-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="hm">
      <aside className="hm-side">
        <div className="hm-brand">
          <span className="hm-logo">◐</span>
          <div>
            <strong>画布制片厂</strong>
            <small>Canvas Studio</small>
          </div>
        </div>
        <button className="hm-new" onClick={onCreate}>＋ 新建项目</button>
        <nav className="hm-nav">
          {NAV.map(n => (
            <button key={n.key} className={nav === n.key ? 'active' : ''} onClick={() => scrollTo(n.key)}>
              <span className="hm-nav-icon">{n.icon}</span>{n.label}
              {n.key === 'projects' && <em>{projects.length}</em>}
              {n.key === 'templates' && <em>10+</em>}
            </button>
          ))}
        </nav>
        <div className="hm-side-foot">
          <div className="hm-usage">
            <div className="hm-usage-head"><span>本地已生成节点</span><span>{totals.done} 个</span></div>
            <div className="hm-bar"><i style={{ width: `${totals.nodes ? Math.round(totals.done / totals.nodes * 100) : 0}%` }} /></div>
            <small>全部项目累计（非本月用量，无配额统计）· 进度条为已生成节点占比 · 验证通道不计费</small>
          </div>
          <div className="hm-user"><span className="hm-avatar">M</span><span>本地工作区</span><span className="hm-dot" /></div>
        </div>
      </aside>

      <main className="hm-main">
        <header className="hm-head" id="hm-workbench">
          <div>
            <h1>工作台</h1>
            <p>{projects.length} 个项目 · {totals.nodes} 个节点 · 成片总时长 {totals.seconds.toFixed(0)} 秒</p>
          </div>
          <div className="hm-head-actions">
            <input className="hm-search" placeholder="搜索项目…" value={query}
              onChange={e => setQuery(e.target.value)} />
            <button className="hm-btn primary" onClick={onCreate}>＋ 新建项目</button>
          </div>
        </header>

        <section className="hm-entries">
          {ENTRIES.map(e => (
            <button key={e.key} className="hm-entry" onClick={() => onTemplate(e.name, e.spec)}>
              <span className="hm-entry-icon" style={{ background: `linear-gradient(135deg, hsl(${e.hue} 45% 32%), hsl(${e.hue + 40} 50% 20%))` }}>{e.icon}</span>
              <span className="hm-entry-text"><strong>{e.name}</strong><small>{e.desc}</small></span>
              <span className="hm-entry-arrow">→</span>
            </button>
          ))}
        </section>

        <section id="hm-projects" className="hm-section">
          <div className="hm-section-head">
            <h2>项目海报墙</h2>
            <span>{query ? `匹配 ${sorted.length} 个` : '按最近更新排序'}</span>
          </div>
          {sorted.length === 0 ? (
            <div className="hm-empty">
              <p>{query ? `没有匹配「${query}」的项目` : '还没有项目，从上方创作入口或模板开始第一部片子。'}</p>
              {!query && <button className="hm-btn primary" onClick={onCreate}>＋ 新建项目</button>}
            </div>
          ) : (
            <div className="hm-wall">
              {sorted.map(p => {
                const s = projectStats(p)
                return (
                  <article key={p.id} className="hm-card" onClick={() => onOpen(p.id)}>
                    <div className="hm-cover" style={{
                      background: `linear-gradient(140deg, hsl(${p.hue} 52% 34%) 0%, hsl(${p.hue + 45} 48% 18%) 62%, hsl(${p.hue + 90} 40% 12%) 100%)`,
                    }}>
                      <span className="hm-cover-grain" />
                      <span className="hm-cover-title">{p.name}</span>
                      <span className="hm-cover-play">▶</span>
                      <span className="hm-cover-badge">{s.seconds ? `${s.seconds.toFixed(0)}s` : '未排片'} · {s.shots} 镜头</span>
                      {s.busy && <span className="hm-cover-live"><i />生成中</span>}
                    </div>
                    <div className="hm-card-meta">
                      <div className="hm-card-row">
                        <strong title={p.name}>{p.name}</strong>
                        {confirmId === p.id ? (
                          <span className="hm-confirm" onClick={e => e.stopPropagation()}>
                            <button className="danger" onClick={() => { onDelete(p.id); setConfirmId('') }}>确认删除</button>
                            <button onClick={() => setConfirmId('')}>取消</button>
                          </span>
                        ) : (
                          <button className="hm-del" title="删除项目"
                            onClick={e => { e.stopPropagation(); setConfirmId(p.id) }}>⌫</button>
                        )}
                      </div>
                      <div className="hm-card-sub">
                        <span>{p.nodes.length} 节点</span><i>·</i>
                        <span>已完成 {s.done}/{s.total}</span><i>·</i>
                        <span>{relTime(p.updatedAt)}更新</span>
                      </div>
                      <div className="hm-progress">
                        <i style={{ width: `${s.progress}%` }} />
                      </div>
                      <div className="hm-card-foot">
                        <span>{s.progress === 100 ? '节点已全部生成（验证样例）' : s.progress > 0 ? `进度 ${s.progress}%` : '尚未生成'}</span>
                        <span className="hm-open-hint">打开画布 →</span>
                      </div>
                    </div>
                  </article>
                )
              })}
              <button className="hm-card hm-card-new" onClick={onCreate}>
                <span className="hm-plus">＋</span>
                <strong>新建空白项目</strong>
                <small>从一张无限画布开始</small>
              </button>
            </div>
          )}
        </section>

        <section id="hm-templates" className="hm-section">
          <div className="hm-section-head">
            <h2>模板库</h2>
            <button className="hm-btn" onClick={() => onOpenLibrary('templates')}>打开完整模板库 →</button>
          </div>
          <div className="hm-templates">
            {TEMPLATES.map(t => (
              <button key={t.name} className="hm-template" onClick={() => onOpenLibrary('templates')}>
                <span className="hm-template-cover" style={{
                  background: `linear-gradient(135deg, hsl(${t.hue} 45% 30%), hsl(${t.hue + 50} 45% 16%))`,
                }} />
                <span className="hm-template-text">
                  <strong>{t.name}</strong>
                  <small>{t.desc}</small>
                  <em>{t.meta}</em>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section id="hm-assets" className="hm-section hm-note">
          <div className="hm-section-head">
            <h2>素材库</h2>
            <button className="hm-btn" onClick={() => onOpenLibrary('assets')}>打开素材库 →</button>
          </div>
          <p>角色 / 场景 / 道具 / 风格 / 提示词五类预置素材，支持收藏、上传本地图片、新建提示词素材；打开项目后在画布顶栏「素材」里一键插入节点或作参考图。素材与我的模板保存在本机浏览器。</p>
        </section>
        <section id="hm-trash" className="hm-section hm-note">
          <h2>回收站</h2>
          <p>当前没有回收站：删除项目即永久删除、不可恢复。在海报墙卡片右上角点 ⌫ 删除，删除前会二次确认，请确认后再点「确认删除」。</p>
        </section>
      </main>
    </div>
  )
}

export { Home }
