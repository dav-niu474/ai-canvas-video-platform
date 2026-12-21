import { useRef, useState } from 'react'
import type { Project } from '../types'
import {
  Template, Asset, PRESET_TEMPLATES, PRESET_ASSETS,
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

/* Muse parity: right drawer, plain list rows — no category/search/cover wall */
export default function Library({ initialTab, project, onClose, onApplyTemplate, onInsertAsset, say }: Props) {
  const [tab, setTab] = useState(initialTab)
  const [lib, setLibState] = useState<LibStore>(loadLib)
  const [confirmReplace, setConfirmReplace] = useState('')
  const [saveName, setSaveName] = useState('')
  const [showSave, setShowSave] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)

  const setLib = (fn: (s: LibStore) => LibStore) => setLibState(s => {
    const next = fn(s)
    if (!saveLib(next)) say('本地存储空间不足，未能保存')
    return next
  })
  const templates = [...lib.myTemplates, ...PRESET_TEMPLATES]

  const apply = (t: Template) => {
    if (project && project.nodes.length > 0 && confirmReplace !== t.id) { setConfirmReplace(t.id); return }
    onApplyTemplate(t, !!project)
  }
  const saveCurrent = () => {
    if (!project) return
    const t = projectToTemplate(project, saveName.trim() || project.name + ' 模板')
    setLib(s => ({ ...s, myTemplates: [t, ...s.myTemplates] }))
    setShowSave(false); setSaveName(''); say('已保存为我的模板：' + t.name)
  }
  const exportTpl = (t: Template) => {
    const blob = new Blob([JSON.stringify(t, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = t.name + '.json'; a.click()
    URL.revokeObjectURL(a.href)
  }
  const importTpl = (f: File) => f.text().then(txt => {
    try {
      const t = JSON.parse(txt) as Template
      if (!t.name || !Array.isArray(t.nodes)) throw new Error('bad')
      setLib(s => ({ ...s, myTemplates: [{ ...t, id: 'mine-' + Date.now(), mine: true }, ...s.myTemplates] }))
      say('模板已导入：' + t.name)
    } catch { say('导入失败：不是有效的模板 JSON') }
  })

  return (
    <div className="lib-mask" onClick={onClose}>
      <aside className={'lib ' + tab} onClick={e => e.stopPropagation()}>
        <header className="lib-head">
          <div className="lib-tabs">
            <button className={tab === 'templates' ? 'on' : ''} onClick={() => setTab('templates')}>模板</button>
            <button className={tab === 'assets' ? 'on' : ''} onClick={() => setTab('assets')}>素材</button>
          </div>
          <button className="lib-close" onClick={onClose} aria-label="关闭">✕</button>
        </header>

        {tab === 'templates' ? (
          <div className="lib-body">
            <div className="lib-actions">
              {project && <button onClick={() => setShowSave(v => !v)}>保存当前画布为模板</button>}
              <button onClick={() => importRef.current?.click()}>导入 JSON</button>
              <input ref={importRef} type="file" accept=".json" hidden
                onChange={e => { const f = e.target.files?.[0]; if (f) importTpl(f); e.target.value = '' }} />
            </div>
            {showSave && (
              <div className="lib-inline">
                <input autoFocus placeholder={'模板名（默认：' + (project?.name ?? '') + ' 模板）'}
                  value={saveName} onChange={e => setSaveName(e.target.value)} />
                <button className="lib-primary" onClick={saveCurrent}>保存</button>
              </div>
            )}
            {templates.map(t => (
              <div key={t.id} className="lib-row">
                <span className="lib-swatch" style={{ background: `linear-gradient(135deg,hsl(${t.hue} 55% 32%),hsl(${(t.hue + 60) % 360} 55% 20%))` }} />
                <div className="lib-row-main">
                  <strong>{t.name}{t.mine ? ' · 我的' : ''}</strong>
                  <small>{t.desc}</small>
                  <small>{t.nodes.length} 节点 · {templateDuration(t)}s · {t.aspect} · {t.difficulty}</small>
                </div>
                {t.mine && <>
                  <button className="lib-ghost" onClick={() => exportTpl(t)}>导出</button>
                  <button className="lib-ghost danger" onClick={() =>
                    setLib(s => ({ ...s, myTemplates: s.myTemplates.filter(x => x.id !== t.id) }))}>删除</button>
                </>}
                <button className="lib-primary" onClick={() => apply(t)}>
                  {confirmReplace === t.id ? '确认替换当前画布' : '应用'}
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="lib-body">
            <p className="lib-note">点击插入为便签节点，连到选中节点作参考。</p>
            {(['风格', '镜头'] as const).map(cat => (
              <section key={cat}>
                <h3 className="lib-cat">{cat}</h3>
                {PRESET_ASSETS.filter(a => a.cat === cat).map(a => (
                  <button key={a.id} className="lib-row clickable" onClick={() => onInsertAsset(a)}>
                    <span className="lib-swatch" style={{ background: `linear-gradient(135deg,hsl(${a.hue} 55% 32%),hsl(${(a.hue + 60) % 360} 55% 20%))` }} />
                    <span className="lib-row-main">
                      <strong>{a.name}</strong>
                      <small>{a.desc}</small>
                    </span>
                    <span className="lib-ghost">插入便签</span>
                  </button>
                ))}
              </section>
            ))}
          </div>
        )}
      </aside>
    </div>
  )
}
