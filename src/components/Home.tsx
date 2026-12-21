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

// 首页按原版简洁形态：一句话入口 + 创作框 + 画布历史 + 素材，不做海报墙/统计/营销块
function relTime(ts: number): string {
  const min = Math.floor((Date.now() - ts) / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const h = Math.floor(min / 60)
  if (h < 24) return `${h} 小时前`
  return `${Math.floor(h / 24)} 天前`
}

export default function Home({ projects, onOpen, onCreate, onDelete, onTemplate, onOpenLibrary }: Props) {
  const [mode, setMode] = useState<'create' | 'canvas'>('create')
  const [kind, setKind] = useState('agent')
  const [idea, setIdea] = useState('')
  const [confirmId, setConfirmId] = useState('')
  const sorted = useMemo(() => [...projects].sort((a, b) => b.updatedAt - a.updatedAt), [projects])
  const hour = new Date().getHours()
  const greet = hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好'

  const start = () => {
    const name = idea.trim() ? idea.trim().slice(0, 24) : kind === 'agent' ? 'Agent 提案成片' : '未命名项目'
    const spec: TemplateSpec = kind === 'image' ? { aspect: '1:1', hue: 205, extra: 'image' }
      : kind === 'video' ? { aspect: '16:9', hue: 168, extra: 'video' }
      : kind === 'audio' ? { aspect: '16:9', hue: 32, extra: 'audio' }
      : { aspect: '16:9', hue: 258 }
    onTemplate(name, spec)
  }

  return (
    <div className="hm">
      <aside className="hm-side">
        <div className="hm-brand"><span className="hm-logo">▲</span><strong>AI 画布视频创作平台</strong></div>
        <nav className="hm-nav">
          <button onClick={onCreate}><span>⤢</span>画布</button>
          <button className="active"><span>▭</span>创作</button>
          <button onClick={() => onOpenLibrary('templates')}><span>▦</span>资产</button>
          <button onClick={() => onOpenLibrary('assets')}><span>▤</span>素材</button>
        </nav>
        <div className="hm-side-sec">
          <div className="hm-side-head"><span>创作对话</span><em>全部</em><button onClick={onCreate}>＋</button></div>
          <p>暂无对话</p>
        </div>
        <div className="hm-side-sec">
          <div className="hm-side-head"><span>画布历史</span><em>全部</em><button onClick={onCreate}>＋</button></div>
          {sorted.length === 0 ? <p>暂无画布</p> : sorted.slice(0, 8).map(p => (
            <div key={p.id} className="hm-hist" onClick={() => onOpen(p.id)}>
              <span title={p.name}>{p.name}</span>
              {confirmId === p.id
                ? <button className="danger" onClick={e => { e.stopPropagation(); onDelete(p.id); setConfirmId('') }}>确认删除</button>
                : <button title="删除（永久删除，无回收站）" onClick={e => { e.stopPropagation(); setConfirmId(p.id) }}>⌫</button>}
            </div>
          ))}
        </div>
      </aside>

      <main className="hm-main">
        <h1 className="hm-greet">{greet}，今天想要<em>创作</em>什么？</h1>
        <div className="hm-toggle">
          <button className={mode === 'create' ? 'active' : ''} onClick={() => setMode('create')}>创作</button>
          <button className={mode === 'canvas' ? 'active' : ''} onClick={() => { setMode('canvas'); onCreate() }}>画布</button>
        </div>

        <div className="hm-compose">
          <button className="hm-compose-plus" title="从模板开始" onClick={() => onOpenLibrary('templates')}>＋</button>
          <textarea value={idea} onChange={e => setIdea(e.target.value)} rows={3}
            placeholder="描述你想完成的任务，Agent 会先给出生成卡片，确认后再生成…"
            onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) start() }} />
          <div className="hm-compose-bar">
            <div className="hm-kinds">
              {[['agent', 'Agent 模式'], ['image', '图片创作'], ['video', '视频创作'], ['audio', '音频创作']].map(([k, label]) => (
                <button key={k} className={kind === k ? 'active' : ''} onClick={() => setKind(k)}>{label}</button>
              ))}
            </div>
            <button className="hm-model" onClick={() => onOpenLibrary('templates')}>选择模板 ▾</button>
            <span className="hm-spacer" />
            <button className="hm-send" title="开始创作" onClick={start}>➤</button>
          </div>
        </div>

        <section className="hm-sec">
          <h2>画布</h2>
          <div className="hm-list">
            {sorted.map(p => (
              <button key={p.id} className="hm-row" onClick={() => onOpen(p.id)}>
                <span className="hm-thumb" style={{ background: `linear-gradient(135deg,hsl(${p.hue} 45% 30%),hsl(${p.hue + 50} 45% 16%))` }} />
                <span className="hm-row-text"><strong>{p.name}</strong>
                  <small>{p.nodes.length} 节点 · {relTime(p.updatedAt)}更新</small></span>
                <span className="hm-row-arrow">→</span>
              </button>
            ))}
            <button className="hm-row hm-row-new" onClick={onCreate}>
              <span className="hm-thumb plus">＋</span>
              <span className="hm-row-text"><strong>新建画布</strong><small>从一张无限画布开始</small></span>
            </button>
          </div>
        </section>

        <section className="hm-sec">
          <h2>素材</h2>
          <p className="hm-sec-sub">来自提示词库</p>
          <button className="hm-assets-empty" onClick={() => onOpenLibrary('assets')}>
            打开素材库 · 角色 / 场景 / 道具 / 风格 / 提示词
          </button>
        </section>
      </main>
    </div>
  )
}

export { Home }
