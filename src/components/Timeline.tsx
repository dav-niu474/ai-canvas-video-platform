import { useEffect, useMemo, useRef, useState } from 'react'
import type { Clip, Project, Track } from '../types'
import { uid } from '../types'
import './Timeline.css'

interface Props {
  project: Project
  onChange: (p: Project) => void
  onSelectNode: (id: string) => void
}

const TRACKS: { id: Track; label: string; icon: string; add: string; toggle: string }[] = [
  { id: 'video', label: '视频轨', icon: '▦', add: '＋ 镜头', toggle: '显示' },
  { id: 'voice', label: '配音轨', icon: '🎙', add: '＋ 配音', toggle: '静音' },
  { id: 'music', label: '音乐轨', icon: '♪', add: '＋ 音乐', toggle: '静音' },
  { id: 'subtitle', label: '字幕轨', icon: '▤', add: '＋ 字幕', toggle: '显示' },
]
const TRANSITIONS = ['硬切', '叠化', '淡入淡出', '闪白', '推镜', '拉镜', '滑动']
/* 四轨行高权重：视频最高、字幕最矮，轨道头与轨道行共用同一组权重对齐 */
const ROW_WEIGHT: Record<Track, number> = { video: 1.35, voice: 1, music: 0.85, subtitle: 0.8 }
const round1 = (n: number) => Math.round(n * 10) / 10
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const tc = (s: number) => {
  const f = Math.floor((s % 1) * 30)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}:${String(f).padStart(2, '0')}`
}
const waveBars = (seed: string, n: number) => {
  let h = 0
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) % 9973
  return Array.from({ length: n }, (_, i) => 18 + Math.abs(Math.sin(i * 1.35 + h) * 0.65 + Math.sin(i * 0.37 + h * 2) * 0.35) * 72)
}

export default function Timeline({ project, onChange, onSelectNode }: Props) {
  const clips = project.clips
  const contentEnd = Math.max(0, ...clips.map(c => c.start + c.duration))
  /* 标尺贴合内容：总时长 + 约 15% 余量，片段约占 85% 宽度，右侧不留大片空白 */
  const total = Math.max(6, contentEnd + Math.max(1, contentEnd * 0.15))

  const [sel, setSel] = useState('')
  const [playhead, setPlayhead] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loop, setLoop] = useState(false)
  const [snap, setSnap] = useState(true)
  const [off, setOff] = useState<Partial<Record<Track, boolean>>>({})
  const [zoom, setZoom] = useState(56) // px / s
  const [msg, setMsg] = useState('')
  const [exporting, setExporting] = useState(-1) // -1 idle, else 0..100
  const stageRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const tracksRef = useRef<HTMLDivElement>(null)
  const stateRef = useRef({ playhead, loop, contentEnd })
  stateRef.current = { playhead, loop, contentEnd }

  const selected = clips.find(c => c.id === sel)
  const at = (track: Track, t: number) =>
    clips.filter(c => c.track === track && t >= c.start && t < c.start + c.duration)
      .sort((a, b) => b.start - a.start)[0]
  const curVideo = off.video ? undefined : at('video', playhead)
  const curSub = off.subtitle ? undefined : at('subtitle', playhead)
  const curVoice = off.voice ? undefined : at('voice', playhead)
  const curMusic = off.music ? undefined : at('music', playhead)
  const curNode = curVideo ? project.nodes.find(n => n.id === curVideo.nodeId) : undefined
  const progress = curVideo ? (playhead - curVideo.start) / Math.max(0.1, curVideo.duration) : 0

  /* ---------- playback ---------- */
  useEffect(() => {
    if (!playing) return
    let raf = 0, last = performance.now()
    const step = (t: number) => {
      const dt = (t - last) / 1000; last = t
      const s = stateRef.current
      const end = Math.max(0.1, s.contentEnd)
      let n = s.playhead + dt
      if (n >= end) {
        if (s.loop) n = 0
        else { setPlayhead(end); setPlaying(false); return }
      }
      setPlayhead(n)
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  /* ---------- clip ops ---------- */
  const setClips = (next: Clip[]) => onChange({ ...project, clips: next, updatedAt: Date.now() })
  const patch = (id: string, p: Partial<Clip>) => setClips(clips.map(c => c.id === id ? { ...c, ...p } : c))

  const snapTime = (t: number, selfId: string, alsoEnd = false) => {
    if (!snap) return round1(t)
    const points = [0, playhead, ...clips.filter(c => c.id !== selfId).flatMap(c => [c.start, c.start + c.duration])]
    for (const p of points) {
      if (Math.abs(t - p) < 8 / zoom) return round1(p)
      if (alsoEnd && Math.abs(t - p) < 8 / zoom) return round1(p)
    }
    return round1(t)
  }

  const dragClip = (e: React.PointerEvent, clip: Clip, mode: 'move' | 'left' | 'right') => {
    e.preventDefault(); e.stopPropagation(); setSel(clip.id)
    const sx = e.clientX, orig = { ...clip }
    /* 行高按权重不等分：按指针 Y 在轨道区中的位置换算目标轨 */
    const trackAtY = (clientY: number): Track => {
      const rect = tracksRef.current?.getBoundingClientRect()
      if (!rect) return clip.track
      const sum = TRACKS.reduce((a, t) => a + ROW_WEIGHT[t.id], 0)
      let acc = rect.top
      for (const t of TRACKS) {
        const h = rect.height * ROW_WEIGHT[t.id] / sum
        if (clientY < acc + h) return t.id
        acc += h
      }
      return TRACKS[TRACKS.length - 1].id
    }
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - sx) / zoom
      if (mode === 'move') {
        const start = Math.max(0, snapTime(orig.start + d, clip.id))
        const endSnap = snapTime(orig.start + d + orig.duration, clip.id)
        const finalStart = Math.abs(endSnap - (orig.start + d + orig.duration)) < Math.abs(start - (orig.start + d))
          ? Math.max(0, round1(endSnap - orig.duration)) : start
        patch(clip.id, { start: finalStart, track: trackAtY(ev.clientY) })
      } else if (mode === 'left') {
        const start = clamp(snapTime(orig.start + d, clip.id), 0, orig.start + orig.duration - 0.3)
        patch(clip.id, { start, duration: round1(orig.duration - (start - orig.start)) })
      } else {
        const end = Math.max(orig.start + 0.3, snapTime(orig.start + orig.duration + d, clip.id))
        patch(clip.id, { duration: round1(end - orig.start) })
      }
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const scrub = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLDivElement
    const seek = (clientX: number) => {
      const rect = el.getBoundingClientRect()
      setPlayhead(round1(clamp((clientX - rect.left) / zoom, 0, total)))
    }
    seek(e.clientX)
    const move = (ev: PointerEvent) => seek(ev.clientX)
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const split = () => {
    if (!selected) return
    const c = selected
    if (playhead <= c.start + 0.15 || playhead >= c.start + c.duration - 0.15) {
      setMsg('播放头不在选中片段内，无法分割'); return
    }
    const left = { ...c, duration: round1(playhead - c.start) }
    const right = { ...c, id: uid(), start: round1(playhead), duration: round1(c.start + c.duration - playhead), transition: '硬切' }
    setClips(clips.flatMap(x => x.id === c.id ? [left, right] : [x]))
    setSel(right.id); setMsg(`已在 ${tc(playhead)} 处分割「${c.title}」`)
  }
  const duplicate = () => {
    if (!selected) return
    const c = { ...selected, id: uid(), start: round1(selected.start + selected.duration), title: selected.title + ' 副本' }
    setClips([...clips, c]); setSel(c.id); setMsg('已复制片段')
  }
  const remove = () => {
    if (!selected) return
    setClips(clips.filter(c => c.id !== selected.id)); setSel(''); setMsg('已删除片段')
  }

  const addClip = (track: Track) => {
    const end = Math.max(0, ...clips.filter(c => c.track === track).map(c => c.start + c.duration))
    const meta: Record<Track, Partial<Clip>> = {
      video: { title: '新镜头', duration: 4, hue: 215 },
      voice: { title: '新配音', duration: 3, hue: 160, text: '' },
      music: { title: '背景音乐', duration: Math.max(6, contentEnd || 9), hue: 295, volume: 35 },
      subtitle: { title: '字幕', duration: 2.5, hue: 42, text: '输入字幕文字' },
    }
    const c: Clip = {
      id: uid(), track, title: '片段', start: round1(track === 'subtitle' ? playhead : end), duration: 3,
      nodeId: '', volume: 100, fadeIn: track === 'music' || track === 'voice' ? 0.4 : 0,
      fadeOut: track === 'music' || track === 'voice' ? 0.4 : 0,
      transition: '硬切', text: '', hue: 215, ...meta[track],
    }
    setClips([...clips, c]); setSel(c.id)
  }

  /** 台词 → 字幕：按句切分，时长按字数比例分配到配音片段区间。 */
  const subtitlesFromLines = () => {
    const sources = clips.filter(c => c.track === 'voice' && c.text.trim())
    const fallback = sources.length ? [] : project.nodes
      .filter(n => n.type === 'audio' && n.prompt.trim())
      .map(n => ({ start: 0, duration: n.duration, text: n.prompt, nodeId: n.id }))
    const all = [...sources.map(c => ({ start: c.start, duration: c.duration, text: c.text, nodeId: c.nodeId })), ...fallback]
    if (!all.length) { setMsg('没有台词：先在配音片段或分镜卡片里填写台词'); return }
    const existingSubs = clips.filter(c => c.track === 'subtitle').length
    if (existingSubs && !window.confirm(`已有 ${existingSubs} 条字幕，重新生成将删除并替换全部现有字幕，继续？`)) {
      setMsg('已取消重新生成字幕，现有字幕保留'); return
    }
    const subs: Clip[] = []
    for (const src of all) {
      const sentences = src.text.split(/(?<=[。！？!?…])\s*/).map(s => s.trim()).filter(Boolean)
      const list = sentences.length ? sentences : [src.text.trim()]
      const weights = list.map(s => Math.max(2, s.length))
      const sum = weights.reduce((a, b) => a + b, 0)
      let cursor = src.start
      list.forEach((text, i) => {
        const dur = i === list.length - 1 ? round1(src.start + src.duration - cursor) : round1(src.duration * weights[i] / sum)
        subs.push({
          id: uid(), track: 'subtitle', title: '字幕', start: round1(cursor), duration: Math.max(0.4, dur),
          nodeId: src.nodeId, volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切', text, hue: 42,
        })
        cursor += dur
      })
    }
    setClips([...clips.filter(c => c.track !== 'subtitle'), ...subs])
    setMsg(`已从台词生成 ${subs.length} 条字幕（逐句上轨，点字幕片段可编辑）`)
  }

  /* ---------- export ---------- */
  const download = (blob: Blob, name: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }

  const exportDraft = () => {
    const draft = {
      draft_name: project.name,
      format: 'custom-json（借用剪映草稿字段命名，非官方结构，剪映可能无法直接导入）',
      duration_us: Math.round(contentEnd * 1e6),
      canvas: { width: 1920, height: 1080, ratio: '16:9' },
      tracks: TRACKS.map(t => ({
        type: t.id === 'video' ? 'video' : t.id === 'subtitle' ? 'text' : 'audio',
        track_name: t.label,
        muted_or_hidden: !!off[t.id],
        segments: clips.filter(c => c.track === t.id).sort((a, b) => a.start - b.start).map(c => ({
          title: c.title, node_id: c.nodeId,
          target_timerange: { start_us: Math.round(c.start * 1e6), duration_us: Math.round(c.duration * 1e6) },
          volume: c.volume / 100, fade_in_s: c.fadeIn, fade_out_s: c.fadeOut,
          transition: c.transition, text: c.text,
        })),
      })),
    }
    download(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }), `${project.name}-轨道JSON-非官方结构.json`)
    setMsg('轨道 JSON 已下载：借用剪映草稿字段命名的自定义结构，非官方格式，剪映可能无法直接导入，需自行转换或据此重建轨道')
  }

  const exportWebm = async () => {
    if (exporting >= 0) return
    if (contentEnd <= 0) { setMsg('时间线是空的，先添加片段'); return }
    const W = 1280, H = 720
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H
    const ctx = canvas.getContext('2d')!
    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
      .find(m => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m))
    if (!mime) { setMsg('当前浏览器不支持 MediaRecorder WebM 录制'); return }
    const rec = new MediaRecorder(canvas.captureStream(30), { mimeType: mime, videoBitsPerSecond: 6_000_000 })
    const chunks: Blob[] = []
    rec.ondataavailable = e => e.data.size && chunks.push(e.data)
    const done = new Promise<void>(r => { rec.onstop = () => r() })
    const draw = (t: number) => {
      const v = clips.filter(c => c.track === 'video' && t >= c.start && t < c.start + c.duration)
        .sort((a, b) => b.start - a.start)[0]
      const sub = off.subtitle ? undefined : clips.find(c => c.track === 'subtitle' && t >= c.start && t < c.start + c.duration)
      const p = v ? (t - v.start) / Math.max(0.1, v.duration) : 0
      const g = ctx.createLinearGradient(0, 0, W, H)
      if (v) {
        g.addColorStop(0, `hsl(${v.hue} 45% ${26 + p * 6}%)`)
        g.addColorStop(1, `hsl(${(v.hue + 55) % 360} 50% 12%)`)
      } else { g.addColorStop(0, '#1a1a1e'); g.addColorStop(1, '#0e0e10') }
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
      // 转场近似：片段开头 0.4s 淡入
      if (v && v.transition !== '硬切' && t - v.start < 0.4) {
        ctx.fillStyle = v.transition === '闪白'
          ? `rgba(255,255,255,${1 - (t - v.start) / 0.4})`
          : `rgba(0,0,0,${1 - (t - v.start) / 0.4})`
        ctx.fillRect(0, 0, W, H)
      }
      ctx.textAlign = 'center'
      ctx.fillStyle = 'rgba(255,255,255,.92)'
      ctx.font = '600 54px "PingFang SC","Microsoft YaHei",sans-serif'
      ctx.fillText(v ? v.title : '（无画面）', W / 2, H / 2 - 8)
      ctx.font = '26px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.55)'
      ctx.fillText('占位画面 · 接入真实生成后替换为成片素材', W / 2, H / 2 + 44)
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(0, H - 6, W * (t / contentEnd), 6)
      if (sub?.text) {
        ctx.font = '600 38px "PingFang SC","Microsoft YaHei",sans-serif'
        const w = Math.min(W - 160, ctx.measureText(sub.text).width + 48)
        ctx.fillStyle = 'rgba(0,0,0,.55)'
        ctx.beginPath(); ctx.roundRect((W - w) / 2, H - 108, w, 58, 10); ctx.fill()
        ctx.fillStyle = '#fff'; ctx.fillText(sub.text, W / 2, H - 68, W - 200)
      }
    }
    setExporting(0); draw(0); rec.start(200)
    const t0 = performance.now()
    await new Promise<void>(resolve => {
      const frame = () => {
        const t = (performance.now() - t0) / 1000
        draw(Math.min(t, contentEnd))
        setExporting(Math.min(100, Math.round(t / contentEnd * 100)))
        if (t < contentEnd) requestAnimationFrame(frame); else resolve()
      }
      frame()
    })
    rec.stop(); await done
    const blob = new Blob(chunks, { type: 'video/webm' })
    download(blob, `${project.name}.webm`)
    setExporting(-1)
    setMsg(`WebM 已导出：${W}×${H} · 30fps · ${contentEnd.toFixed(1)}s · ${(blob.size / 1024).toFixed(0)} KB（占位画面、无声，未包含配音/音乐轨；浏览器端实时合成，MP4 需服务端转码）`)
  }

  const userZoomRef = useRef(false)
  const fitZoom = () => {
    const w = scrollRef.current?.clientWidth ?? 900
    setZoom(clamp(Math.floor(w / total), 14, 360))
  }
  /* 默认适配内容宽度；用户手动缩放后不再自动覆盖，窗口尺寸变化时未手动缩放则重新适配 */
  useEffect(() => { if (!userZoomRef.current) fitZoom() }, [total]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onResize = () => { if (!userZoomRef.current) fitZoom() }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [total]) // eslint-disable-line react-hooks/exhaustive-deps

  const ticks = useMemo(() => {
    const step = zoom >= 64 ? 1 : zoom >= 34 ? 2 : 5
    return Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step)
  }, [total, zoom])

  const videoClips = clips.filter(c => c.track === 'video').sort((a, b) => a.start - b.start)
  const nextVideo = videoClips.find(c => c.start > playhead)
  const focusClip = selected ?? curVideo

  return (
    <section className="tlx-root" tabIndex={0}
      onKeyDown={e => {
        if ((e.target as HTMLElement).matches('input,textarea,select')) return
        if (e.code === 'Space') { e.preventDefault(); setPlaying(p => !p) }
        if ((e.key === 'Delete' || e.key === 'Backspace') && selected) remove()
        if (e.key.toLowerCase() === 's' && selected) split()
      }}>
      {/* ===== 预览播放器：约 1/3 高，16:9 画面居中，左右信息栏利用空间 ===== */}
      <div className="tlx-stage" ref={stageRef}>
        <div className="tlx-preview-row">
          <aside className="tlx-side">
            <div className="tlx-side-head">镜头列表<span className="tlx-mono">{videoClips.length} 镜 · {contentEnd.toFixed(1)}s</span></div>
            <div className="tlx-shotlist">
              {videoClips.length ? videoClips.map((c, i) => (
                <button key={c.id}
                  className={'tlx-shot' + (curVideo?.id === c.id ? ' active' : '')}
                  onClick={() => { setPlayhead(round1(c.start)); setSel(c.id) }}
                  title={`${c.title} · ${tc(c.start)} 起`}>
                  <span className="tlx-shot-idx tlx-mono">{String(i + 1).padStart(2, '0')}</span>
                  <span className="tlx-shot-thumb" style={{ background: `linear-gradient(135deg, hsl(${c.hue} 45% 34%), hsl(${(c.hue + 55) % 360} 48% 16%))` }} />
                  <span className="tlx-shot-meta">
                    <span className="tlx-shot-title">{c.title}</span>
                    <span className="tlx-shot-sub tlx-mono">{tc(c.start)} · {c.duration.toFixed(1)}s{c.transition !== '硬切' ? ` · ${c.transition}` : ''}</span>
                  </span>
                </button>
              )) : <div className="tlx-side-empty">暂无镜头<br />在视频轨点「＋ 镜头」添加</div>}
            </div>
            <div className="tlx-side-foot">
              {TRACKS.map(t => {
                const n = clips.filter(c => c.track === t.id).length
                return (
                  <span key={t.id} className="tlx-track-stat">
                    {t.icon} {t.label.replace('轨', '')} <b className="tlx-mono">{n}</b>
                  </span>
                )
              })}
            </div>
          </aside>

          <div className="tlx-screen" style={{
          background: curVideo
            ? `radial-gradient(120% 150% at ${30 + progress * 40}% 10%, hsl(${curVideo.hue} 52% 38%) 0%, hsl(${(curVideo.hue + 50) % 360} 48% 17%) 58%, hsl(${(curVideo.hue + 85) % 360} 45% 9%) 100%)`
            : 'linear-gradient(160deg,#1d1d22,#101013)',
        }}>
          <div className="tlx-safe" aria-hidden />
          <div className="tlx-screen-center">
            {curVideo ? (
              <>
                <div className="tlx-screen-title">{curVideo.title}</div>
                <div className="tlx-screen-note">
                  {curNode?.prompt || '占位预览 · 接入真实生成后显示成片'}
                </div>
                {curVideo.transition !== '硬切' && (
                  <span className="tlx-trans-badge">转场 · {curVideo.transition}</span>
                )}
              </>
            ) : (
              <>
                <div className="tlx-screen-empty-icon" aria-hidden>▦</div>
                <div className="tlx-screen-empty-title">播放头不在视频片段上</div>
                <div className="tlx-screen-note">
                  {nextVideo ? `下一镜「${nextVideo.title}」在 ${tc(nextVideo.start)}` : '视频轨暂无可预览的镜头'}
                </div>
                {nextVideo && (
                  <button className="tlx-screen-jump" onClick={() => setPlayhead(round1(nextVideo.start))}>
                    跳到下一镜 ⏭
                  </button>
                )}
              </>
            )}
          </div>
          {(curVoice || curMusic) && (
            <div className="tlx-audio-badges">
              {curVoice && <span>🎙 {curVoice.title} {curVoice.volume}%</span>}
              {curMusic && <span>♪ {curMusic.title} {curMusic.volume}%</span>}
            </div>
          )}
          {curSub?.text && <div className="tlx-subtitle">{curSub.text}</div>}
          <div className="tlx-screen-tc tlx-mono">{tc(playhead)}</div>
          </div>

          <aside className="tlx-side">
            <div className="tlx-side-head">{selected ? '选中片段' : '当前片段'}
              <span className="tlx-mono">{focusClip ? TRACKS.find(t => t.id === focusClip.track)?.label : '—'}</span>
            </div>
            {focusClip ? (
              <div className="tlx-side-body">
                <div className="tlx-side-title">{focusClip.track === 'subtitle' ? (focusClip.text || focusClip.title) : focusClip.title}</div>
                <dl className="tlx-kv">
                  <div><dt>开始</dt><dd className="tlx-mono">{tc(focusClip.start)}</dd></div>
                  <div><dt>时长</dt><dd className="tlx-mono">{focusClip.duration.toFixed(1)}s</dd></div>
                  <div><dt>结束</dt><dd className="tlx-mono">{tc(focusClip.start + focusClip.duration)}</dd></div>
                  {focusClip.track === 'video' && <div><dt>转场</dt><dd>{focusClip.transition}</dd></div>}
                  {(focusClip.track === 'voice' || focusClip.track === 'music') &&
                    <div><dt>音量</dt><dd className="tlx-mono">{focusClip.volume}% · 淡 {focusClip.fadeIn}/{focusClip.fadeOut}</dd></div>}
                </dl>
                {focusClip.nodeId && (
                  <button className="tlx-side-btn" onClick={() => onSelectNode(focusClip.nodeId)}>定位画布节点 →</button>
                )}
                <div className="tlx-side-note">点选轨道片段可在下方编辑条改时长 / 音量 / 转场 / 字幕</div>
                <div className="tlx-side-foot tlx-side-foot-col">
                  <span>导出 WebM 为占位画面（无声）· 轨道 JSON 非官方结构 · 真 MP4 需服务端转码</span>
                </div>
              </div>
            ) : (
              <div className="tlx-side-body">
                <dl className="tlx-kv">
                  <div><dt>总时长</dt><dd className="tlx-mono">{contentEnd.toFixed(1)}s</dd></div>
                  <div><dt>片段</dt><dd className="tlx-mono">{clips.length} 个 · 四轨</dd></div>
                  {TRACKS.map(t => (
                    <div key={t.id}><dt>{t.label}</dt><dd className="tlx-mono">{clips.filter(c => c.track === t.id).length} 个</dd></div>
                  ))}
                </dl>
                <div className="tlx-side-note">拖拽移动（可跨轨），拖边缘裁剪，标尺拖动播放头</div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* ===== 播放 + 编辑合并紧凑一行，导出完整可见 ===== */}
      <div className="tlx-bar">
        <button title="回到开头" onClick={() => setPlayhead(0)}>⏮</button>
        <button className="tlx-play" title="播放 / 暂停（空格）"
          onClick={() => { if (!playing && playhead >= contentEnd - 0.05) setPlayhead(0); setPlaying(p => !p) }}>
          {playing ? '❚❚ 暂停' : '▶ 播放'}
        </button>
        <button title="跳到结尾" onClick={() => setPlayhead(round1(contentEnd))}>⏭</button>
        <span className="tlx-tc tlx-mono">{tc(playhead)} <em>/ {tc(contentEnd)}</em></span>
        <button className={loop ? 'on' : ''} title="循环播放" onClick={() => setLoop(v => !v)}>⟳ 循环</button>
        <button title="预览全屏" onClick={() => stageRef.current?.requestFullscreen?.().catch(() => setMsg('全屏被浏览器拒绝'))}>⛶ 全屏</button>
        <span className="tlx-sep" />
        <button disabled={!selected} onClick={split} title="在播放头处分割选中片段（S）">✂ 分割</button>
        <button disabled={!selected} onClick={duplicate}>⧉ 复制</button>
        <button disabled={!selected} className="danger" onClick={remove} title="删除选中片段（Delete）">删除</button>
        <button onClick={subtitlesFromLines}>台词生成字幕</button>
        <button className={snap ? 'on' : ''} onClick={() => setSnap(v => !v)} title="拖拽时吸附片段边缘与播放头">🧲 吸附</button>
        <span className="tlx-sep" />
        <label className="tlx-zoom">缩放
          <input type="range" min={14} max={360} value={zoom}
            onChange={e => { userZoomRef.current = true; setZoom(+e.target.value) }} />
        </label>
        <button onClick={() => { userZoomRef.current = false; fitZoom() }} title="缩放适配内容宽度">适应宽度</button>
        <span className="tlx-spacer" />
        {msg && <span className="tlx-msg" title={msg}>{msg}</span>}
        <button className="tlx-export" onClick={exportDraft} title="下载自定义轨道 JSON：借用剪映草稿字段命名，非官方结构，剪映可能无法直接导入">导出 JSON（非官方）</button>
        <button className="primary tlx-export" disabled={exporting >= 0} onClick={exportWebm}
          title="导出 WebM 占位画面（无声，不含配音/音乐轨）· 1280×720；canvas captureStream + MediaRecorder 浏览器端实时合成">
          {exporting >= 0 ? `合成 WebM ${exporting}%…` : '导出 WebM（无声占位）'}
        </button>
      </div>

      {/* ===== 选中片段编辑条（仅选中时出现） ===== */}
      {selected && (
      <div className="tlx-editor">
        {(
          <>
            <span className="tlx-ed-track">{TRACKS.find(t => t.id === selected.track)?.label}</span>
            <input className="tlx-ed-title" value={selected.title} aria-label="片段标题"
              onChange={e => patch(selected.id, { title: e.target.value })} />
            <label>开始 <input type="number" step="0.1" min="0" value={selected.start}
              onChange={e => patch(selected.id, { start: Math.max(0, round1(+e.target.value || 0)) })} /></label>
            <label>时长 <input type="number" step="0.1" min="0.3" value={selected.duration}
              onChange={e => patch(selected.id, { duration: Math.max(0.3, round1(+e.target.value || 0.3)) })} /></label>
            {(selected.track === 'voice' || selected.track === 'music') && (
              <>
                <label>音量 {selected.volume}%
                  <input type="range" min="0" max="100" value={selected.volume}
                    onChange={e => patch(selected.id, { volume: +e.target.value })} /></label>
                <label>淡入 <input type="number" step="0.1" min="0" value={selected.fadeIn}
                  onChange={e => patch(selected.id, { fadeIn: clamp(+e.target.value || 0, 0, selected.duration) })} /></label>
                <label>淡出 <input type="number" step="0.1" min="0" value={selected.fadeOut}
                  onChange={e => patch(selected.id, { fadeOut: clamp(+e.target.value || 0, 0, selected.duration) })} /></label>
              </>
            )}
            {selected.track === 'video' && (
              <label>转场
                <select value={selected.transition} onChange={e => patch(selected.id, { transition: e.target.value })}>
                  {TRANSITIONS.map(t => <option key={t}>{t}</option>)}
                  {!TRANSITIONS.includes(selected.transition) && <option>{selected.transition}</option>}
                </select></label>
            )}
            {(selected.track === 'subtitle' || selected.track === 'voice') && (
              <label className="tlx-ed-grow">{selected.track === 'subtitle' ? '字幕' : '台词'}
                <input value={selected.text} placeholder={selected.track === 'subtitle' ? '逐句编辑字幕…' : '配音台词（可生成字幕）…'}
                  onChange={e => patch(selected.id, { text: e.target.value })} /></label>
            )}
            {selected.nodeId && <button onClick={() => onSelectNode(selected.nodeId)}>定位画布节点</button>}
          </>
        )}
      </div>
      )}

      {/* ===== 四轨 ===== */}
      <div className="tlx-body">
        <div className="tlx-headers">
          <div className="tlx-ruler-head tlx-mono">四轨 · {clips.length} 片段</div>
          {TRACKS.map(t => {
            const count = clips.filter(c => c.track === t.id).length
            const isOff = !!off[t.id]
            return (
              <div key={t.id} className={'tlx-head' + (isOff ? ' off' : '')} style={{ flexGrow: ROW_WEIGHT[t.id] }}>
                <div className="tlx-head-row">
                  <span className="tlx-head-label">{t.icon} {t.label}</span>
                  <span className="tlx-count tlx-mono">{count}</span>
                </div>
                <div className="tlx-head-row">
                  <button className={isOff ? 'on' : ''} onClick={() => setOff(o => ({ ...o, [t.id]: !o[t.id] }))}>
                    {isOff ? (t.toggle === '静音' ? '已静音' : '已隐藏') : t.toggle}
                  </button>
                  <button onClick={() => addClip(t.id)}>{t.add}</button>
                </div>
              </div>
            )
          })}
        </div>

        <div className="tlx-scroll" ref={scrollRef}>
          <div className="tlx-canvas" style={{ width: total * zoom }}>
            <div className="tlx-ruler" onPointerDown={scrub} title="拖动播放头">
              {ticks.map(s => (
                <span key={s} className="tlx-tick tlx-mono" style={{ left: s * zoom }}>
                  <i />{s}s
                </span>
              ))}
              <div className="tlx-playhead-handle" style={{ left: playhead * zoom }} />
            </div>
            <div className="tlx-tracks" ref={tracksRef}>
              {TRACKS.map(t => (
                <div key={t.id} className={'tlx-row' + (off[t.id] ? ' off' : '')}
                  style={{ flexGrow: ROW_WEIGHT[t.id], backgroundSize: `${zoom}px 100%` }}
                  onPointerDown={e => { if (e.target === e.currentTarget) setSel('') }}>
                  {clips.filter(c => c.track === t.id).map(c => {
                    const isSel = c.id === sel
                    const isAudio = c.track === 'voice' || c.track === 'music'
                    return (
                      <div key={c.id}
                        className={'tlx-clip' + (isSel ? ' selected' : '') + (off[t.id] ? ' dim' : '')}
                        style={{
                          left: c.start * zoom, width: Math.max(30, c.duration * zoom),
                          background: `linear-gradient(180deg, hsl(${c.hue} 38% ${isSel ? 36 : 29}%), hsl(${c.hue} 42% ${isSel ? 27 : 21}%))`,
                          borderColor: isSel ? '#f06ba8' : `hsl(${c.hue} 45% 45%)`,
                        }}
                        onPointerDown={e => dragClip(e, c, 'move')}
                        onDoubleClick={() => c.nodeId && onSelectNode(c.nodeId)}
                        title={`${c.title} · ${c.start.toFixed(1)}s 起 · ${c.duration.toFixed(1)}s（双击定位节点）`}>
                        <span className="tlx-trim left" onPointerDown={e => dragClip(e, c, 'left')} />
                        {c.track === 'video' && c.transition !== '硬切' && (
                          <span className="tlx-clip-trans">{c.transition}</span>
                        )}
                        <div className="tlx-clip-title">
                          {c.track === 'subtitle' ? (c.text || '（空字幕）') : c.title}
                        </div>
                        <div className="tlx-clip-sub tlx-mono">
                          {c.duration.toFixed(1)}s{isAudio ? ` · ${c.volume}%` : ''}
                          {isAudio && (c.fadeIn > 0 || c.fadeOut > 0) ? ` · 淡 ${c.fadeIn}/${c.fadeOut}` : ''}
                        </div>
                        {c.track === 'video' && <div className="tlx-filmstrip" aria-hidden />}
                        {isAudio && (
                          <div className="tlx-wave" aria-hidden>
                            {waveBars(c.id, Math.max(10, Math.floor(c.duration * zoom / 5))).map((h, i) => (
                              <i key={i} style={{ height: `${h * (c.volume / 100)}%` }} />
                            ))}
                            {c.fadeIn > 0 && <span className="tlx-fade in" style={{ width: c.fadeIn * zoom }} />}
                            {c.fadeOut > 0 && <span className="tlx-fade out" style={{ width: c.fadeOut * zoom }} />}
                          </div>
                        )}
                        <span className="tlx-trim right" onPointerDown={e => dragClip(e, c, 'right')} />
                      </div>
                    )
                  })}
                  {!clips.some(c => c.track === t.id) && (
                    <button className="tlx-empty" onClick={() => addClip(t.id)}
                      title={`添加${t.label.replace('轨', '')}片段`}>
                      <span className="tlx-empty-plus">＋</span> 暂无{t.label.replace('轨', '')} · 点击添加
                    </button>
                  )}
                </div>
              ))}
              <div className="tlx-playhead" style={{ left: playhead * zoom }} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
