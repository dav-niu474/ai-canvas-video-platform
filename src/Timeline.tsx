import { useEffect, useRef, useState } from 'react'
import type { Clip, Project, Track } from './types'
import { uid } from './types'

const TRACKS: { id: Track; label: string; icon: string; hint: string }[] = [
  { id: 'video', label: '视频轨', icon: '▦', hint: '主轨磁吸 · 拖拽重排' },
  { id: 'voice', label: '配音轨', icon: '🎙', hint: '+ 配音' },
  { id: 'music', label: '音乐轨', icon: '♪', hint: '+ 音乐' },
  { id: 'subtitle', label: '字幕轨', icon: '▤', hint: '+ 字幕' },
]

export default function Timeline({ project, update, jumpNode }: {
  project: Project
  update: (p: Project) => void
  jumpNode: (id: string) => void
}) {
  const [sel, setSel] = useState('')
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState<Record<string, boolean>>({})
  const [msg, setMsg] = useState('')
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight })
  useEffect(() => { const h = () => setWin({ w: window.innerWidth, h: window.innerHeight }); window.addEventListener('resize', h); return () => window.removeEventListener('resize', h) }, [])
  const raf = useRef(0)
  const last = useRef(0)
  const clips = project.clips
  const total = Math.max(14, ...clips.map(c => c.start + c.duration)) + 2
  const PX = Math.max(64, Math.floor((win.w - 168 - 24) / total))
  const ROW_H = Math.max(84, Math.min(148, Math.floor((win.h - 64 - 318 - 34) / 4)))
  const selected = clips.find(c => c.id === sel)

  useEffect(() => {
    if (!playing) return
    last.current = performance.now()
    const step = (t: number) => {
      const dt = (t - last.current) / 1000
      last.current = t
      setPlayhead(p => {
        const n = p + dt
        if (n >= total - 2) { setPlaying(false); return total - 2 }
        return n
      })
      raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf.current)
  }, [playing, total])

  const setClips = (next: Clip[]) => update({ ...project, clips: next, updatedAt: Date.now() })
  const patch = (id: string, p: Partial<Clip>) => setClips(clips.map(c => c.id === id ? { ...c, ...p } : c))

  const dragClip = (e: React.PointerEvent, clip: Clip, mode: 'move' | 'left' | 'right') => {
    e.preventDefault(); e.stopPropagation(); setSel(clip.id)
    const sx = e.clientX, orig = { ...clip }
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - sx) / PX
      if (mode === 'move') {
        let start = Math.max(0, Math.round((orig.start + d) * 10) / 10)
        // snap to neighbours / playhead
        for (const o of clips) {
          if (o.id === clip.id) continue
          for (const edge of [o.start, o.start + o.duration]) if (Math.abs(start - edge) < 0.15) start = edge
        }
        patch(clip.id, { start })
      } else if (mode === 'left') {
        const start = Math.min(orig.start + orig.duration - 0.5, Math.max(0, orig.start + d))
        patch(clip.id, { start: Math.round(start * 10) / 10, duration: Math.round((orig.duration - (start - orig.start)) * 10) / 10 })
      } else {
        patch(clip.id, { duration: Math.max(0.5, Math.round((orig.duration + d) * 10) / 10) })
      }
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const split = () => {
    if (!selected) return
    const c = selected
    if (playhead <= c.start + 0.2 || playhead >= c.start + c.duration - 0.2) { setMsg('播放头不在选中片段内，无法分割'); return }
    const left = { ...c, duration: Math.round((playhead - c.start) * 10) / 10 }
    const right = { ...c, id: uid(), start: playhead, duration: Math.round((c.start + c.duration - playhead) * 10) / 10 }
    setClips(clips.flatMap(x => x.id === c.id ? [left, right] : [x])); setMsg('已在播放头处分割')
  }
  const duplicate = () => {
    if (!selected) return
    const c = { ...selected, id: uid(), start: selected.start + selected.duration, title: selected.title + ' 副本' }
    setClips([...clips, c]); setSel(c.id)
  }
  const remove = () => { if (selected) { setClips(clips.filter(c => c.id !== selected.id)); setSel('') } }

  const addClip = (track: Track) => {
    const end = Math.max(0, ...clips.filter(c => c.track === track).map(c => c.start + c.duration))
    const titles: Record<Track, string> = { video: '新镜头', voice: '新配音', music: '背景音乐', subtitle: '新字幕' }
    const c: Clip = {
      id: uid(), track, title: titles[track], start: end, duration: track === 'music' ? 9 : 3, nodeId: '',
      volume: track === 'music' ? 40 : 100, fadeIn: 0.3, fadeOut: 0.3, transition: '硬切',
      text: track === 'subtitle' ? '输入字幕文字' : '', hue: track === 'music' ? 300 : track === 'subtitle' ? 40 : 200,
    }
    setClips([...clips, c]); setSel(c.id)
  }

  const subtitlesFromVoice = () => {
    const voices = clips.filter(c => c.track === 'voice' && c.text)
    if (!voices.length) { setMsg('没有带台词的配音片段'); return }
    const subs: Clip[] = voices.map(v => ({
      id: uid(), track: 'subtitle' as Track, title: '字幕', start: v.start, duration: v.duration, nodeId: v.nodeId,
      volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切', text: v.text, hue: 40,
    }))
    setClips([...clips.filter(c => c.track !== 'subtitle'), ...subs]); setMsg('已从配音台词生成字幕上轨')
  }

  const exportDraft = () => {
    const draft = {
      name: project.name, format: 'jianying-draft-json (兼容结构)', duration: total - 2,
      tracks: TRACKS.map(t => ({
        type: t.id, segments: clips.filter(c => c.track === t.id).sort((a, b) => a.start - b.start).map(c => ({
          title: c.title, start: c.start, duration: c.duration, volume: c.volume,
          fadeIn: c.fadeIn, fadeOut: c.fadeOut, transition: c.transition, text: c.text, nodeId: c.nodeId,
        })),
      })),
    }
    download(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }), project.name + '-剪映草稿.json')
    setMsg('剪映草稿 JSON 已导出')
  }

  const exportWebm = async () => {
    const canvas = document.createElement('canvas'); canvas.width = 720; canvas.height = 1280
    const ctx = canvas.getContext('2d')!
    const stream = canvas.captureStream(30)
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm' })
    const chunks: Blob[] = []
    rec.ondataavailable = e => chunks.push(e.data)
    const done = new Promise<void>(r => { rec.onstop = () => r() })
    rec.start(); setMsg('正在浏览器端合成 WebM…')
    const dur = Math.min(total - 2, 30); const t0 = performance.now()
    await new Promise<void>(resolve => {
      const draw = () => {
        const t = (performance.now() - t0) / 1000
        const clip = clips.find(c => c.track === 'video' && t >= c.start && t < c.start + c.duration)
        const sub = clips.find(c => c.track === 'subtitle' && t >= c.start && t < c.start + c.duration)
        ctx.fillStyle = clip ? `hsl(${clip.hue} 35% 22%)` : '#111'; ctx.fillRect(0, 0, 720, 1280)
        ctx.fillStyle = '#fff'; ctx.font = 'bold 44px sans-serif'; ctx.textAlign = 'center'
        ctx.fillText(clip ? clip.title : '（空）', 360, 620)
        ctx.font = '28px sans-serif'; ctx.fillStyle = '#bbb'
        ctx.fillText('验证/模拟通道占位画面', 360, 680)
        if (sub) { ctx.fillStyle = '#fff'; ctx.font = '36px sans-serif'; ctx.fillText(sub.text, 360, 1180) }
        if (t < dur) requestAnimationFrame(draw); else resolve()
      }
      draw()
    })
    rec.stop(); await done
    const blob = new Blob(chunks, { type: 'video/webm' })
    download(blob, project.name + '.webm')
    setMsg(`WebM 已导出（${(blob.size / 1024).toFixed(0)} KB，720×1280；真 MP4 需服务端转码，未实现）`)
  }

  const currentVideo = clips.find(c => c.track === 'video' && playhead >= c.start && playhead < c.start + c.duration)
  const currentSub = clips.find(c => c.track === 'subtitle' && playhead >= c.start && playhead < c.start + c.duration)

  return (
    <div className="timeline">
      <div className="tl-preview">
        <div className="tl-screen" style={{ background: currentVideo ? `linear-gradient(160deg,hsl(${currentVideo.hue} 40% 26%),hsl(${currentVideo.hue + 40} 45% 14%))` : '#141416' }}>
          <div className="tl-screen-title">{currentVideo ? currentVideo.title : '无画面'}</div>
          <div className="tl-screen-note">验证/模拟通道占位预览</div>
          {currentSub && <div className="tl-subtitle">{currentSub.text}</div>}
        </div>
        <div className="tl-controls">
          <button className="btn" onClick={() => { setPlayhead(0) }}>⏮</button>
          <button className="btn primary" onClick={() => setPlaying(!playing)}>{playing ? '暂停' : '播放'}</button>
          <span className="mono">{playhead.toFixed(1)}s / {(total - 2).toFixed(1)}s</span>
          <button className="btn" onClick={() => document.documentElement.requestFullscreen?.().catch(() => setMsg('全屏被浏览器拒绝'))}>全屏</button>
          <span className="spacer" />
          <button className="btn" onClick={split} disabled={!selected}>分割</button>
          <button className="btn" onClick={duplicate} disabled={!selected}>复制</button>
          <button className="btn danger" onClick={remove} disabled={!selected}>删除</button>
          <button className="btn" onClick={subtitlesFromVoice}>台词生成字幕</button>
          <button className="btn" onClick={exportDraft}>导出剪映草稿 JSON</button>
          <button className="btn primary" onClick={exportWebm}>导出 WebM</button>
        </div>
        <div className="tl-summary">
          <span><strong className="mono">{(total - 2).toFixed(1)}s</strong> 成片时长</span>
          <span><strong className="mono">{clips.length}</strong> 片段 · 四轨</span>
          <span className="muted">点片段编辑时长/音量/转场，拖边缘裁剪，播放头处可分割</span>
        </div>
        {selected && (
          <div className="tl-clip-editor">
            <strong>{selected.title}</strong>
            <label>开始 <input type="number" step="0.1" value={selected.start} onChange={e => patch(selected.id, { start: Math.max(0, +e.target.value) })} /></label>
            <label>时长 <input type="number" step="0.1" min="0.5" value={selected.duration} onChange={e => patch(selected.id, { duration: Math.max(0.5, +e.target.value) })} /></label>
            {(selected.track === 'voice' || selected.track === 'music') && <>
              <label>音量 {selected.volume}% <input type="range" min="0" max="100" value={selected.volume} onChange={e => patch(selected.id, { volume: +e.target.value })} /></label>
              <label>淡入 <input type="number" step="0.1" min="0" value={selected.fadeIn} onChange={e => patch(selected.id, { fadeIn: +e.target.value })} /></label>
              <label>淡出 <input type="number" step="0.1" min="0" value={selected.fadeOut} onChange={e => patch(selected.id, { fadeOut: +e.target.value })} /></label>
            </>}
            {selected.track === 'video' && <label>转场 <select value={selected.transition} onChange={e => patch(selected.id, { transition: e.target.value })}>
              <option>硬切</option><option>淡入淡出</option><option>叠化</option></select></label>}
            {selected.track === 'subtitle' && <label className="grow">字幕 <input value={selected.text} onChange={e => patch(selected.id, { text: e.target.value })} /></label>}
            {selected.nodeId && <button className="btn" onClick={() => jumpNode(selected.nodeId)}>定位画布节点</button>}
          </div>
        )}
        {msg && <div className="tl-msg">{msg}</div>}
      </div>

      <div className="tl-body">
        <div className="tl-headers">
          <div className="tl-ruler-head mono">时间线 · {clips.length} 片段</div>
          {TRACKS.map(t => (
            <div key={t.id} className="tl-head" style={{ height: ROW_H }}>
              <div className="tl-head-row"><span>{t.icon} {t.label}</span><span className="muted">{clips.filter(c => c.track === t.id).length}</span></div>
              <div className="tl-head-row sub">
                <button className="mini" onClick={() => setMuted(m => ({ ...m, [t.id]: !m[t.id] }))}>{muted[t.id] ? '已静音' : '静音'}</button>
                <button className="mini" onClick={() => addClip(t.id)}>{t.hint.startsWith('+') ? t.hint : '+ 片段'}</button>
              </div>
            </div>
          ))}
        </div>
        <div className="tl-scroll">
          <div className="tl-ruler" style={{ width: total * PX }}
            onPointerDown={e => {
              const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
              setPlayhead(Math.max(0, Math.min(total - 2, (e.clientX - rect.left) / PX)))
            }}>
            {Array.from({ length: Math.ceil(total) }, (_, i) => (
              <span key={i} className="tl-tick mono" style={{ left: i * PX }}>{i}s</span>
            ))}
          </div>
          <div className="tl-tracks" style={{ width: total * PX }}>
            {TRACKS.map(t => (
              <div key={t.id} className="tl-row" style={{ height: ROW_H }}>
                {clips.filter(c => c.track === t.id).map(c => (
                  <div key={c.id} className={'tl-clip' + (c.id === sel ? ' selected' : '') + (muted[t.id] ? ' muted' : '')}
                    style={{ left: c.start * PX, width: Math.max(36, c.duration * PX), background: `hsl(${c.hue} 32% ${c.id === sel ? 34 : 27}%)` }}
                    onPointerDown={e => dragClip(e, c, 'move')}
                    onDoubleClick={() => c.nodeId && jumpNode(c.nodeId)}>
                    <span className="tl-trim left" onPointerDown={e => dragClip(e, c, 'left')} />
                    <div className="tl-clip-title">{c.track === 'subtitle' ? c.text : c.title}</div>
                    <div className="tl-clip-sub mono">{c.duration.toFixed(1)}s{c.track !== 'video' && c.track !== 'subtitle' ? ` · 音量 ${c.volume}%` : ''}{c.transition !== '硬切' ? ` · ${c.transition}` : ''}</div>
                    {(c.track === 'voice' || c.track === 'music') && (
                      <div className="wave">{Array.from({ length: Math.max(8, Math.floor(c.duration * 8)) }, (_, i) => (
                        <i key={i} style={{ height: 4 + Math.abs(Math.sin(i * 1.7 + c.start)) * 12 }} />
                      ))}</div>
                    )}
                    <span className="tl-trim right" onPointerDown={e => dragClip(e, c, 'right')} />
                  </div>
                ))}
                {!clips.some(c => c.track === t.id) && <div className="tl-empty">暂无{t.label.replace('轨', '')}，点左侧添加</div>}
              </div>
            ))}
            <div className="tl-playhead" style={{ left: playhead * PX }} />
          </div>
        </div>
      </div>
    </div>
  )
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
