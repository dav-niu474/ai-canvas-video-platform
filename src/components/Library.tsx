import { useMemo, useRef, useState } from 'react'
import type { Project } from '../types'
import { NODE_LABEL, uid } from '../types'
import {
  Template, Asset, PRESET_TEMPLATES, PRESET_ASSETS, TEMPLATE_CATS, ASSET_CATS,
  templateDuration, projectToTemplate, loadLib, saveLib, LibStore,
} from '../library'
import './Library.css'

interface Props {
  initialTab: 'templates' | 'assets'
  project: Project | null
  hasSelection: boolean
  onClose: () => void
  onApplyTemplate: (t: Template, replace: boolean) => void
  onInsertAsset: (a: Asset) => void
  say: (t: string) => void
}

export default function Library({ initialTab, project, hasSelection, onClose, onApplyTemplate, onInsertAsset, say }: Props) {
  const [tab, setTab] = useState(initialTab)
  const [lib, setLibState] = useState<LibStore>(loadLib)
  const [tCat, setTCat] = useState<string>('全部')
  const [aCat, setACat] = useState<string>('全部')
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState<Template | null>(null)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState('')
  const [saveName, setSaveName] = useState('')
  const [showSave, setShowSave] = useState(false)
  const [newPrompt, setNewPrompt] = useState('')
  const [showAddPrompt, setShowAddPrompt] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  const uploadRef = useRef<HTMLInputElement>(null)

  const setLib = (fn: (s: LibStore) => LibStore) => setLibState(s => {
    const next = fn(s)
    if (!saveLib(next)) say('本地存储空间不足，素材/模板未能保存（图片素材最占空间）')
    return next
  })
  const toggleFav = (kind: 'favTemplates' | 'favAssets', id: string) =>
    setLib(s => ({ ...s, [kind]: s[kind].includes(id) ? s[kind].filter(x => x !== id) : [...s[kind], id] }))

  const allTemplates = useMemo(() => [...lib.myTemplates, ...PRESET_TEMPLATES], [lib.myTemplates])
  const templates = allTemplates.filter(t =>
    (tCat === '全部' || t.cat === tCat)
    && (t.name + t.desc + t.cat).toLowerCase().includes(query.trim().toLowerCase()))
  const allAssets = useMemo(() => [...lib.myAssets, ...PRESET_ASSETS], [lib.myAssets])
  const assets = allAssets.filter(a =>
    (aCat === '全部' || (aCat === '收藏' ? lib.favAssets.includes(a.id) : aCat === '我的素材' ? a.mine : a.cat === aCat))
    && (a.name + a.desc + a.cat + a.prompt).toLowerCase().includes(query.trim().toLowerCase()))

  const apply = (t: Template) => {
    if (project && project.nodes.length > 0 && !confirmReplace) { setConfirmReplace(true); return }
    onApplyTemplate(t, !!project)
  }
  const saveCurrent = () => {
    if (!project) return
    const name = saveName.trim() || project.name + ' 模板'
    const t = projectToTemplate(project, name)
    setLib(s => ({ ...s, myTemplates: [t, ...s.myTemplates] }))
    setShowSave(false); setSaveName(''); setTCat('我的模板')
    say('已保存为我的模板：' + name)
  }
  const exportTemplate = (t: Template) => {
    const blob = new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = t.name.replace(/[\\/:*?"<>|]/g, '_') + '.template.json'
    a.click(); URL.revokeObjectURL(a.href)
    say('模板 JSON 已导出：' + t.name)
  }
  const importTemplate = (f: File) => {
    f.text().then(text => {
      try {
        const raw = JSON.parse(text)
        const list = Array.isArray(raw) ? raw : [raw]
        const valid = list.filter((t: Template) => t && typeof t.name === 'string'
          && Array.isArray(t.nodes) && Array.isArray(t.edges))
        if (!valid.length) { say('导入失败：文件里没有有效的模板（需含 name/nodes/edges）'); return }
        const mine = valid.map((t: Template) => ({
          ...t, id: 'mine-' + uid(), cat: '我的模板', mine: true,
          desc: t.desc || '导入的模板', hue: t.hue ?? 222, aspect: t.aspect ?? '16:9',
          difficulty: t.difficulty ?? '进阶', clips: Array.isArray(t.clips) ? t.clips : [],
        }))
        setLib(s => ({ ...s, myTemplates: [...mine, ...s.myTemplates] }))
        setTCat('我的模板'); say('已导入 ' + mine.length + ' 个模板到「我的模板」')
      } catch { say('导入失败：不是有效的 JSON 文件') }
    })
  }
  const uploadImage = (f: File) => {
    if (!f.type.startsWith('image/')) { say('只能上传图片素材'); return }
    if (f.size > 2_500_000) { say('图片超过 2.5MB，本地存储放不下，请压缩后再传'); return }
    const reader = new FileReader()
    reader.onload = () => {
      const a: Asset = {
        id: 'mine-' + uid(), name: f.name.replace(/\.[^.]+$/, ''), cat: '我的素材',
        desc: '本地上传图片', hue: 210, icon: '▣', prompt: '', nodeType: 'image',
        imageUrl: String(reader.result), mine: true,
      }
      setLib(s => ({ ...s, myAssets: [a, ...s.myAssets] }))
      setACat('我的素材'); say('图片素材已保存到本地素材库')
    }
    reader.readAsDataURL(f)
  }
  const addPromptAsset = () => {
    const text = newPrompt.trim(); if (!text) return
    const a: Asset = {
      id: 'mine-' + uid(), name: text.slice(0, 14) + (text.length > 14 ? '…' : ''), cat: '提示词',
      desc: '我的提示词素材', hue: 258, icon: '✎', prompt: text, nodeType: 'image', mine: true,
    }
    setLib(s => ({ ...s, myAssets: [a, ...s.myAssets] }))
    setNewPrompt(''); setShowAddPrompt(false); setACat('提示词')
    say('提示词素材已保存')
  }
  const renameMine = (kind: 'template' | 'asset', id: string, old: string) => {
    const name = window.prompt('重命名', old)?.trim()
    if (!name || name === old) return
    if (kind === 'template') setLib(s => ({ ...s, myTemplates: s.myTemplates.map(t => t.id === id ? { ...t, name } : t) }))
    else setLib(s => ({ ...s, myAssets: s.myAssets.map(a => a.id === id ? { ...a, name } : a) }))
    say('已重命名为：' + name)
  }

  return (
    <div className="lib-mask" onPointerDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lib">
        <header className="lib-head">
          <div className="lib-tabs">
            <button className={tab === 'templates' ? 'on' : ''} onClick={() => { setTab('templates'); setDetail(null) }}>
              ❏ 模板库 <em>{allTemplates.length}</em></button>
            <button className={tab === 'assets' ? 'on' : ''} onClick={() => setTab('assets')}>
              ◈ 素材库 <em>{allAssets.length}</em></button>
          </div>
          <input className="lib-search" placeholder={tab === 'templates' ? '搜索模板…' : '搜索素材 / 提示词…'}
            value={query} onChange={e => setQuery(e.target.value)} />
          <button className="lib-close" onClick={onClose} title="关闭">✕</button>
        </header>

        {tab === 'templates' && (
          <div className="lib-body">
            <div className="lib-main">
              <div className="lib-cats">
                {TEMPLATE_CATS.map(c => (
                  <button key={c} className={tCat === c ? 'on' : ''} onClick={() => setTCat(c)}>{c}</button>
                ))}
                <span className="lib-spacer" />
                {project && <button className="lib-act" onClick={() => setShowSave(v => !v)}>＋ 保存当前画布为模板</button>}
                <button className="lib-act" onClick={() => importRef.current?.click()}>导入 JSON</button>
                <input ref={importRef} type="file" accept=".json,application/json" hidden
                  onChange={e => { const f = e.target.files?.[0]; if (f) importTemplate(f); e.target.value = '' }} />
              </div>
              {showSave && project && (
                <div className="lib-inline">
                  <input autoFocus placeholder={'模板名（默认：' + project.name + ' 模板）'} value={saveName}
                    onChange={e => setSaveName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') saveCurrent() }} />
                  <button className="lib-primary" onClick={saveCurrent}>保存</button>
                  <button onClick={() => setShowSave(false)}>取消</button>
                  <small>{project.nodes.length} 节点 · {project.edges.length} 连线 · {project.clips.length} 时间线片段将一并保存</small>
                </div>
              )}
              {templates.length === 0
                ? <div className="lib-empty">{tCat === '我的模板' ? '还没有我的模板：在画布里点「保存当前画布为模板」，或导入模板 JSON。' : '没有匹配的模板，换个关键词试试。'}</div>
                : <div className="lib-grid">
                  {templates.map(t => (
                    <article key={t.id} className={'lib-card' + (detail?.id === t.id ? ' sel' : '')}
                      onClick={() => { setDetail(t); setConfirmReplace(false) }}>
                      <div className="lib-cover" style={{ background: `linear-gradient(140deg,hsl(${t.hue} 52% 34%),hsl(${t.hue + 48} 48% 16%) 70%)` }}>
                        <span className="lib-cover-nodes">
                          {t.nodes.slice(0, 7).map(n => <i key={n.id} title={n.title} />)}
                        </span>
                        <span className="lib-cover-cat">{t.cat}</span>
                        <button className={'lib-fav' + (lib.favTemplates.includes(t.id) ? ' on' : '')}
                          title="收藏" onClick={e => { e.stopPropagation(); toggleFav('favTemplates', t.id) }}>★</button>
                      </div>
                      <div className="lib-card-meta">
                        <strong title={t.name}>{t.name}</strong>
                        <small>{t.desc}</small>
                        <em>{t.nodes.length} 节点 · {templateDuration(t) ? templateDuration(t) + 's' : '未排片'} · {t.aspect} · {t.difficulty}</em>
                      </div>
                    </article>
                  ))}
                </div>}
            </div>
            {detail && (
              <aside className="lib-detail">
                <div className="lib-detail-cover" style={{ background: `linear-gradient(140deg,hsl(${detail.hue} 52% 34%),hsl(${detail.hue + 48} 48% 16%) 70%)` }}>
                  <strong>{detail.name}</strong><span>{detail.cat} · {detail.aspect} · {detail.difficulty}</span>
                </div>
                <p>{detail.desc}</p>
                <h4>节点结构 · {detail.nodes.length} 节点 / {detail.edges.length} 连线 / {detail.clips.length} 片段</h4>
                <ol className="lib-structure">
                  {detail.nodes.map(n => (
                    <li key={n.id}><span className="lib-node-type">{NODE_LABEL[n.type]}</span>
                      <b>{n.title}</b><small>{n.prompt || n.content}</small></li>
                  ))}
                </ol>
                {confirmReplace
                  ? <div className="lib-confirm">
                    <p>应用将替换当前画布的全部节点与时间线，确定吗？</p>
                    <div><button className="lib-danger" onClick={() => onApplyTemplate(detail, true)}>确认替换</button>
                      <button onClick={() => setConfirmReplace(false)}>取消</button></div>
                  </div>
                  : <button className="lib-primary big" onClick={() => apply(detail)}>
                    {project ? '应用到当前画布' : '用此模板新建项目'}</button>}
                <div className="lib-detail-acts">
                  <button onClick={() => exportTemplate(detail)}>导出 JSON</button>
                  {detail.mine && <button onClick={() => renameMine('template', detail.id, detail.name)}>重命名</button>}
                  {detail.mine && (confirmDelete === detail.id
                    ? <button className="danger" onClick={() => {
                      setLib(s => ({ ...s, myTemplates: s.myTemplates.filter(t => t.id !== detail.id) }))
                      setDetail(null); setConfirmDelete(''); say('我的模板已删除')
                    }}>确认删除</button>
                    : <button className="danger" onClick={() => setConfirmDelete(detail.id)}>删除</button>)}
                </div>
              </aside>
            )}
          </div>
        )}

        {tab === 'assets' && (
          <div className="lib-body">
            <div className="lib-main">
              <div className="lib-cats">
                {ASSET_CATS.map(c => (
                  <button key={c} className={aCat === c ? 'on' : ''} onClick={() => setACat(c)}>{c}</button>
                ))}
                <span className="lib-spacer" />
                <button className="lib-act" onClick={() => uploadRef.current?.click()}>＋ 上传图片素材</button>
                <button className="lib-act" onClick={() => setShowAddPrompt(v => !v)}>＋ 新建提示词素材</button>
                <input ref={uploadRef} type="file" accept="image/*" hidden
                  onChange={e => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.target.value = '' }} />
              </div>
              {showAddPrompt && (
                <div className="lib-inline">
                  <input autoFocus placeholder="输入提示词素材内容…" value={newPrompt}
                    onChange={e => setNewPrompt(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') addPromptAsset() }} />
                  <button className="lib-primary" onClick={addPromptAsset}>保存</button>
                  <button onClick={() => setShowAddPrompt(false)}>取消</button>
                </div>
              )}
              <p className="lib-hint">
                {project
                  ? hasSelection
                    ? '点击素材插入画布并连到当前选中节点作参考；提示词素材直接写入选中节点面板。'
                    : '点击素材插入画布为新节点；提示词素材将新建文本节点承载。'
                  : '先打开或新建一个项目，再把素材插入画布；这里可以先收藏、上传和管理素材。'}
              </p>
              {assets.length === 0
                ? <div className="lib-empty">{aCat === '收藏' ? '还没有收藏素材，点卡片右上角 ★ 收藏。' : aCat === '我的素材' ? '还没有我的素材，上传本地图片或新建提示词素材。' : '没有匹配的素材，换个关键词试试。'}</div>
                : <div className="lib-grid assets">
                  {assets.map(a => (
                    <article key={a.id} className="lib-card asset">
                      <div className="lib-cover asset-cover"
                        style={a.imageUrl ? undefined : { background: `linear-gradient(140deg,hsl(${a.hue} 48% 32%),hsl(${a.hue + 48} 46% 15%) 72%)` }}>
                        {a.imageUrl
                          ? <img src={a.imageUrl} alt={a.name} />
                          : <span className="lib-asset-icon">{a.icon}</span>}
                        <span className="lib-cover-cat">{a.mine ? '我的素材' : a.cat}</span>
                        <button className={'lib-fav' + (lib.favAssets.includes(a.id) ? ' on' : '')}
                          title="收藏" onClick={() => toggleFav('favAssets', a.id)}>★</button>
                      </div>
                      <div className="lib-card-meta">
                        <strong title={a.name}>{a.name}</strong>
                        <small>{a.cat === '提示词' || a.prompt ? a.prompt : a.desc}</small>
                        <div className="lib-asset-acts">
                          <button className="lib-primary" disabled={!project}
                            onClick={() => onInsertAsset(a)}>
                            {a.cat === '提示词' ? (hasSelection ? '插入提示词' : '建文本节点') : '插入画布'}</button>
                          {a.mine && <button onClick={() => renameMine('asset', a.id, a.name)}>重命名</button>}
                          {a.mine && (confirmDelete === a.id
                            ? <button className="danger" onClick={() => {
                              setLib(s => ({ ...s, myAssets: s.myAssets.filter(x => x.id !== a.id) }))
                              setConfirmDelete(''); say('素材已删除')
                            }}>确认删除</button>
                            : <button className="danger" onClick={() => setConfirmDelete(a.id)}>删除</button>)}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
