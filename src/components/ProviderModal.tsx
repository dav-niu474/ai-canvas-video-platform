import { useEffect, useMemo, useState } from 'react'
import {
  KIND_LABEL, PRESET_PROVIDERS, VALIDATION_PROVIDER, uid,
  type Defaults, type Kind, type Provider,
} from '../types'
import './ProviderModal.css'

interface Props {
  providers: Provider[]
  defaults: Defaults
  onClose: () => void
  onChange: (p: Provider[], d: Defaults) => void
}

const KINDS: Kind[] = ['text', 'image', 'video', 'audio']
const KIND_ICON: Record<Kind, string> = { text: '文', image: '图', video: '视', audio: '音' }
const API_TYPES = ['OpenAI 兼容', 'Anthropic', 'Google Gemini', '火山引擎', 'ComfyUI', '自定义 HTTP']

function inferApiType(p: Provider): string {
  if (p.id === VALIDATION_PROVIDER.id) return 'Muse 验证通道'
  const u = (p.baseUrl + p.name).toLowerCase()
  if (u.includes('anthropic') || u.includes('claude')) return 'Anthropic'
  if (u.includes('generativelanguage') || u.includes('gemini')) return 'Google Gemini'
  if (u.includes('volces') || u.includes('火山') || u.includes('豆包') || u.includes('即梦')) return '火山引擎'
  if (u.includes('comfy') || u.includes('localhost')) return 'ComfyUI'
  return 'OpenAI 兼容'
}

function hostOf(url: string): string {
  try { return new URL(url).host } catch { return url || '—' }
}

export default function ProviderModal({ providers, defaults, onClose, onChange }: Props) {
  const all = useMemo(
    () => providers.some(p => p.id === VALIDATION_PROVIDER.id) ? providers : [VALIDATION_PROVIDER, ...providers],
    [providers],
  )
  const [selId, setSelId] = useState(all[0]?.id ?? '')
  const [query, setQuery] = useState('')
  const [keyDraft, setKeyDraft] = useState('')
  const [apiTypes, setApiTypes] = useState<Record<string, string>>({})
  const [newModel, setNewModel] = useState('')
  const [newKind, setNewKind] = useState<Kind>('text')
  const [notice, setNotice] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  const sel = all.find(p => p.id === selId) ?? all[0]
  const isValidation = sel?.id === VALIDATION_PROVIDER.id
  const filtered = all.filter(p =>
    (p.name + p.baseUrl).toLowerCase().includes(query.trim().toLowerCase()))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => { setKeyDraft(''); setConfirmDel(false) }, [selId])

  const patch = (id: string, part: Partial<Provider>) =>
    onChange(all.map(p => p.id === id ? { ...p, ...part } : p), defaults)

  const setDefault = (kind: Kind, providerId: string, model: string) =>
    onChange(all, { ...defaults, [kind]: `${providerId}|${model}` })

  const isDefault = (kind: Kind, providerId: string, model: string) =>
    defaults[kind] === `${providerId}|${model}`

  const defaultInfo = (kind: Kind) => {
    const [pid, model] = (defaults[kind] ?? '').split('|')
    const p = all.find(x => x.id === pid)
    return { pid, model: model ?? '', providerName: p?.name ?? '未设置', ready: !!p && (p.id === VALIDATION_PROVIDER.id || !!p.apiKey) }
  }

  const addCustom = () => {
    const p: Provider = {
      id: 'custom-' + uid(), name: '自定义供应商', baseUrl: 'https://', apiKey: '',
      models: [{ name: 'my-model', kind: 'text' }],
    }
    onChange([...all, p], defaults)
    setSelId(p.id)
    setNotice('已添加自定义供应商，填写地址与密钥后即可设为默认。')
  }

  const usePreset = (preset: Provider) => {
    const existing = all.find(p => p.id === preset.id || p.name === preset.name)
    const nextDefaults = { ...defaults }
    for (const kind of KINDS) {
      const m = preset.models.find(x => x.kind === kind)
      if (m) nextDefaults[kind] = `${existing?.id ?? preset.id}|${m.name}`
    }
    if (existing) {
      onChange(all, nextDefaults)
      setSelId(existing.id)
      setNotice(`已将「${existing.name}」设为其覆盖类型的默认渠道${existing.apiKey ? '' : '，还差填入密钥即可真实生成'}。`)
    } else {
      onChange([...all, { ...preset, models: preset.models.map(m => ({ ...m })) }], nextDefaults)
      setSelId(preset.id)
      setNotice(`已添加「${preset.name}」并设为默认，填入密钥即可真实生成。`)
    }
  }

  const removeProvider = () => {
    if (!sel || isValidation) return
    const rest = all.filter(p => p.id !== sel.id)
    const nextDefaults = { ...defaults }
    for (const kind of KINDS) {
      if (nextDefaults[kind].startsWith(sel.id + '|')) {
        const vm = VALIDATION_PROVIDER.models.find(m => m.kind === kind)
        nextDefaults[kind] = `${VALIDATION_PROVIDER.id}|${vm?.name ?? ''}`
      }
    }
    onChange(rest, nextDefaults)
    setSelId(rest[0]?.id ?? '')
    setNotice(`已删除「${sel.name}」，相关默认已回退到验证通道。`)
  }

  const commitKey = () => {
    if (!sel || !keyDraft.trim()) return
    patch(sel.id, { apiKey: keyDraft.trim() })
    setKeyDraft('')
    setNotice(`「${sel.name}」密钥已保存到本地（掩码存储，不回显明文）。`)
  }

  const addModel = () => {
    if (!sel || !newModel.trim()) return
    if (sel.models.some(m => m.name === newModel.trim() && m.kind === newKind)) {
      setNotice('该模型已存在。'); return
    }
    patch(sel.id, { models: [...sel.models, { name: newModel.trim(), kind: newKind }] })
    setNewModel('')
  }

  if (!sel) return null

  return (
    <div className="pm-overlay" onClick={onClose}>
      <div className="pm" role="dialog" aria-label="模型供应商" onClick={e => e.stopPropagation()}>
        <header className="pm-head">
          <div>
            <h2>模型供应商</h2>
            <p>按供应商名称管理渠道；文本 / 图片 / 视频 / 音频各设一个默认渠道。密钥仅保存在本机，掩码显示、不回显明文。</p>
          </div>
          <button className="pm-close" onClick={onClose} aria-label="关闭">✕</button>
        </header>

        <div className="pm-body">
          {/* 左：渠道列表 */}
          <aside className="pm-list">
            <input className="pm-search" placeholder="搜索供应商…" value={query}
              onChange={e => setQuery(e.target.value)} />
            <div className="pm-list-scroll">
              {filtered.map(p => {
                const state = p.id === VALIDATION_PROVIDER.id ? 'verify' : p.apiKey ? 'ready' : 'idle'
                return (
                  <button key={p.id} className={`pm-item ${p.id === sel.id ? 'active' : ''}`}
                    onClick={() => setSelId(p.id)}>
                    <span className={`pm-dot ${state}`} title={state === 'ready' ? '已配置密钥' : state === 'verify' ? '验证通道' : '未配置密钥'} />
                    <span className="pm-item-text">
                      <strong>{p.name}</strong>
                      <small>{p.id === VALIDATION_PROVIDER.id ? '本地模拟 · 不计费' : hostOf(p.baseUrl)}</small>
                    </span>
                    <em>{p.models.length} 模型</em>
                  </button>
                )
              })}
              {filtered.length === 0 && <p className="pm-none">没有匹配「{query}」的供应商</p>}
            </div>
            <button className="pm-add-custom" onClick={addCustom}>＋ 自定义供应商</button>
            <p className="pm-list-note">
              <span className="pm-dot ready" /> 已配置
              <span className="pm-dot verify" /> 验证通道
              <span className="pm-dot idle" /> 未配置
            </p>
          </aside>

          {/* 右：默认卡片 + 详情 + 预置墙 */}
          <section className="pm-right">
            <div className="pm-defaults">
              {KINDS.map(kind => {
                const info = defaultInfo(kind)
                return (
                  <div key={kind} className="pm-default-card">
                    <div className="pm-default-head">
                      <span className={`pm-kind kind-${kind}`}>{KIND_ICON[kind]}</span>
                      <span>{KIND_LABEL[kind]}默认</span>
                      <span className={`pm-dot ${info.ready ? 'ready' : 'idle'}`} />
                    </div>
                    <strong title={`${info.providerName} / ${info.model}`}>{info.providerName}</strong>
                    <select value={defaults[kind]} aria-label={`${KIND_LABEL[kind]}默认渠道`}
                      onChange={e => {
                        const [pid, model] = e.target.value.split('|')
                        setDefault(kind, pid, model)
                        setSelId(pid)
                      }}>
                      {all.flatMap(p => p.models.filter(m => m.kind === kind).map(m => (
                        <option key={`${p.id}|${m.name}`} value={`${p.id}|${m.name}`}>
                          {p.name} · {m.name}
                        </option>
                      )))}
                    </select>
                  </div>
                )
              })}
            </div>

            {notice && <div className="pm-notice">{notice}<button onClick={() => setNotice('')}>✕</button></div>}

            <div className="pm-detail">
              <div className="pm-detail-head">
                <h3>{sel.name}</h3>
                <span className="pm-badge">{isValidation ? '验证通道' : sel.preset ? '预置供应商' : '自定义'}</span>
                <span className="pm-spacer" />
                {!isValidation && (confirmDel ? (
                  <span className="pm-confirm">
                    <button className="danger" onClick={removeProvider}>确认删除渠道</button>
                    <button onClick={() => setConfirmDel(false)}>取消</button>
                  </span>
                ) : (
                  <button className="pm-del" onClick={() => setConfirmDel(true)}>删除渠道</button>
                ))}
              </div>

              <div className="pm-fields">
                <label>名称
                  <input value={sel.name} disabled={isValidation}
                    onChange={e => patch(sel.id, { name: e.target.value })} />
                </label>
                <label>接口类型
                  <select disabled={isValidation}
                    value={apiTypes[sel.id] ?? inferApiType(sel)}
                    onChange={e => setApiTypes(s => ({ ...s, [sel.id]: e.target.value }))}>
                    {(isValidation ? ['Muse 验证通道'] : API_TYPES).map(t =>
                      <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="wide">接口地址 Base URL
                  <input value={sel.baseUrl} disabled={isValidation} placeholder="https://api.example.com/v1"
                    onChange={e => patch(sel.id, { baseUrl: e.target.value })} />
                </label>
                <label className="wide">API 密钥
                  <span className="pm-key-row">
                    <input type="password" autoComplete="off" disabled={isValidation}
                      placeholder={isValidation ? '验证通道无需密钥'
                        : sel.apiKey ? '••••••••••••（已保存，输入新密钥可覆盖）' : '粘贴密钥，保存后仅掩码显示'}
                      value={keyDraft}
                      onChange={e => setKeyDraft(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') commitKey() }} />
                    <button disabled={isValidation || !keyDraft.trim()} onClick={commitKey}>保存密钥</button>
                    {sel.apiKey && !isValidation && (
                      <button className="ghost" onClick={() => { patch(sel.id, { apiKey: '' }); setNotice(`已清除「${sel.name}」的密钥。`) }}>清除</button>
                    )}
                  </span>
                  <small>密钥只存本机浏览器，不上传、不回显明文，也没有明文查看开关。</small>
                </label>
              </div>

              <div className="pm-models-head">
                <h4>模型与能力</h4>
                <span>{sel.models.length} 个模型 · 点「设为默认」切换对应类型的默认渠道</span>
              </div>
              <div className="pm-models">
                {sel.models.map(m => {
                  const active = isDefault(m.kind, sel.id, m.name)
                  return (
                    <div key={`${m.kind}-${m.name}`} className={`pm-model ${active ? 'active' : ''}`}>
                      <span className={`pm-kind kind-${m.kind}`}>{KIND_LABEL[m.kind]}</span>
                      <span className="pm-model-name" title={m.name}>{m.name}</span>
                      {active
                        ? <span className="pm-is-default">✓ {KIND_LABEL[m.kind]}默认</span>
                        : <button onClick={() => { setDefault(m.kind, sel.id, m.name); setNotice(`已将 ${sel.name} · ${m.name} 设为${KIND_LABEL[m.kind]}默认。`) }}>设为默认</button>}
                      <button className="pm-model-del" title="删除模型" disabled={isValidation}
                        onClick={() => patch(sel.id, { models: sel.models.filter(x => !(x.name === m.name && x.kind === m.kind)) })}>✕</button>
                    </div>
                  )
                })}
                {sel.models.length === 0 && <p className="pm-none">还没有模型，在下方添加第一个。</p>}
              </div>
              {!isValidation && (
                <div className="pm-add-model">
                  <input placeholder="模型名，如 gpt-image-1" value={newModel}
                    onChange={e => setNewModel(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') addModel() }} />
                  <select value={newKind} onChange={e => setNewKind(e.target.value as Kind)}>
                    {KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}能力</option>)}
                  </select>
                  <button onClick={addModel} disabled={!newModel.trim()}>＋ 添加模型</button>
                </div>
              )}
            </div>

            <div className="pm-presets">
              <div className="pm-presets-head">
                <h4>预置供应商</h4>
                <span>{PRESET_PROVIDERS.length} 家按名称列出 · 一键使用会设为其覆盖类型的默认渠道</span>
              </div>
              <div className="pm-preset-wall">
                {PRESET_PROVIDERS.map(p => {
                  const existing = all.find(x => x.id === p.id || x.name === p.name)
                  const kinds = [...new Set(p.models.map(m => m.kind))]
                  return (
                    <div key={p.id} className={`pm-preset ${existing?.id === sel.id ? 'active' : ''}`}>
                      <div className="pm-preset-top">
                        <strong>{p.name}</strong>
                        {existing && <span className={`pm-dot ${existing.apiKey ? 'ready' : 'idle'}`} />}
                      </div>
                      <small>{hostOf(p.baseUrl)}</small>
                      <div className="pm-preset-tags">
                        {kinds.map(k => <span key={k} className={`pm-kind kind-${k}`}>{KIND_LABEL[k]}</span>)}
                        <span className="pm-preset-count">{p.models.length} 模型</span>
                      </div>
                      <button onClick={() => usePreset(p)}>
                        {existing ? (existing.apiKey ? '设为默认使用' : '使用并填密钥') : '一键使用'}
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        </div>

        <footer className="pm-foot">
          <span>改动即时保存到本地 · 未填密钥的渠道生成时会明确提示，不会假装已调用</span>
          <button className="pm-done" onClick={onClose}>完成</button>
        </footer>
      </div>
    </div>
  )
}

export { ProviderModal }
