import { useEffect, useMemo, useRef, useState } from 'react'
import './CommandPalette.css'

interface Props {
  onClose: () => void
  items: { label: string; hint: string; run: () => void }[]
}

export default function CommandPalette({ onClose, items }: Props) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter(i => (i.label + ' ' + i.hint).toLowerCase().includes(q))
  }, [items, query])

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => { setActive(0) }, [query])
  useEffect(() => {
    listRef.current?.querySelector('.cp-item.active')
      ?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const runAt = (idx: number) => {
    const item = filtered[idx]
    if (!item) return
    onClose()
    item.run()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose() }
    else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive(a => Math.min(a + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive(a => Math.max(a - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      runAt(active)
    }
  }

  return (
    <div className="cp-overlay" onClick={onClose}>
      <div className="cp" role="dialog" aria-label="命令面板" onClick={e => e.stopPropagation()}>
        <div className="cp-input-row">
          <span className="cp-search-icon">⌕</span>
          <input
            ref={inputRef}
            className="cp-input"
            placeholder="输入命令或搜索功能…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
          <kbd>ESC</kbd>
        </div>

        <div className="cp-list" ref={listRef}>
          {filtered.length === 0 ? (
            <p className="cp-empty">没有匹配「{query}」的命令</p>
          ) : filtered.map((item, i) => (
            <button
              key={`${item.label}-${i}`}
              className={`cp-item ${i === active ? 'active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => runAt(i)}
            >
              <span className="cp-item-label">{item.label}</span>
              <span className="cp-item-hint">{item.hint}</span>
              {i === active && <kbd>↵</kbd>}
            </button>
          ))}
        </div>

        <footer className="cp-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>↵</kbd> 执行</span>
          <span><kbd>ESC</kbd> 关闭</span>
          <span className="cp-foot-count">{filtered.length} 条命令</span>
        </footer>
      </div>
    </div>
  )
}

export { CommandPalette }
