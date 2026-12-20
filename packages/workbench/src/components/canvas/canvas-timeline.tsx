import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ChevronDown, ChevronUp, Clapperboard, Music2, Play, Video, X } from "lucide-react";

import { CanvasNodeType, type CanvasConnection, type CanvasNodeData } from "@infinite-canvas/shared/canvas/schema/canvas";
import { MediaPlayer } from "@workbench/components/media-player";
import { network } from "@workbench/services/network/runtime";
import { getImagePreviewRevision, loadImagePreview, previewUrlFor, subscribeImagePreviews } from "@workbench/services/image-storage";

/**
 * 时间线条：从画布节点派生片段，不单独存数据。
 *
 * 片段来源：video / audio 节点为主；没有连到下游媒体节点的 storyboard 节点
 * 作为「分镜占位」片段展示（已连到媒体的分镜不重复出现，只提供排序锚点）。
 *
 * 排序规则（可解释、与画布排布一致）：按锚点在画布中的左右顺序（x，其次 y）排列。
 * 有上游分镜的媒体片段以其上游分镜（沿连线向上追溯、取最靠左者）的位置为锚，
 * 没有上游分镜的片段以自身位置为锚；锚点相同再按连线深度、自身位置、名称排序。
 * 也就是说：把分镜/节点在画布上从左到右排好，时间线顺序随之确定。
 */

type ClipKind = "video" | "audio" | "storyboard";

type TimelineClip = {
    node: CanvasNodeData;
    kind: ClipKind;
    /** 排序锚点：上游分镜的位置，或片段自身位置。 */
    anchorX: number;
    anchorY: number;
    /** 沿连线向上的最长链长，仅作同锚点时的次序依据。 */
    depth: number;
    durationMs?: number;
    /** 累计起始时间；前面有未知时长片段时为 null。 */
    startMs: number | null;
    storageKey?: string;
    url?: string;
    playable: boolean;
    status?: string;
};

const KIND_META: Record<ClipKind, { label: string; color: string }> = {
    // 与内置节点 minimapColor 保持一致。
    video: { label: "视频", color: "#f97316" },
    audio: { label: "音频", color: "#a855f7" },
    storyboard: { label: "分镜", color: "#38bdf8" },
};

function formatDuration(durationMs?: number): string {
    if (durationMs === undefined || !Number.isFinite(durationMs) || durationMs < 0) return "时长未知";
    const totalSeconds = Math.round(durationMs / 1000);
    const seconds = totalSeconds % 60;
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const hours = Math.floor(totalSeconds / 3600);
    const pad = (value: number) => String(value).padStart(2, "0");
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

function deriveClips(nodes: readonly CanvasNodeData[], connections: readonly CanvasConnection[]): TimelineClip[] {
    const nodeById = new Map(nodes.map((node) => [node.id, node]));
    const upstream = new Map<string, string[]>();
    for (const connection of connections) {
        const list = upstream.get(connection.toNodeId) ?? [];
        list.push(connection.fromNodeId);
        upstream.set(connection.toNodeId, list);
    }

    // 沿连线向上追溯全部祖先（分镜可能隔着图片等中间节点连到视频）。
    const ancestorsOf = (nodeId: string): CanvasNodeData[] => {
        const seen = new Set<string>([nodeId]);
        const queue = [...(upstream.get(nodeId) ?? [])];
        const result: CanvasNodeData[] = [];
        while (queue.length) {
            const id = queue.shift()!;
            if (seen.has(id)) continue;
            seen.add(id);
            const node = nodeById.get(id);
            if (!node) continue;
            result.push(node);
            queue.push(...(upstream.get(id) ?? []));
        }
        return result;
    };

    const depthCache = new Map<string, number>();
    const depthOf = (nodeId: string, visiting = new Set<string>()): number => {
        const cached = depthCache.get(nodeId);
        if (cached !== undefined) return cached;
        if (visiting.has(nodeId)) return 0;
        visiting.add(nodeId);
        const parents = (upstream.get(nodeId) ?? []).filter((id) => nodeById.has(id));
        const depth = parents.length ? 1 + Math.max(...parents.map((id) => depthOf(id, visiting))) : 0;
        visiting.delete(nodeId);
        depthCache.set(nodeId, depth);
        return depth;
    };

    const anchoredStoryboardIds = new Set<string>();
    const clips: TimelineClip[] = [];
    for (const node of nodes) {
        if (node.type !== CanvasNodeType.Video && node.type !== CanvasNodeType.Audio) continue;
        const storyboards = ancestorsOf(node.id)
            .filter((ancestor) => ancestor.type === CanvasNodeType.Storyboard)
            .sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y || a.id.localeCompare(b.id));
        storyboards.forEach((storyboard) => anchoredStoryboardIds.add(storyboard.id));
        const anchor = storyboards[0] ?? node;
        const storageKey = node.metadata?.storageKey;
        const url = node.metadata?.content;
        clips.push({
            node,
            kind: node.type === CanvasNodeType.Video ? "video" : "audio",
            anchorX: anchor.position.x,
            anchorY: anchor.position.y,
            depth: depthOf(node.id),
            durationMs: node.metadata?.durationMs,
            startMs: null,
            storageKey,
            url,
            playable: Boolean(storageKey || url) && node.metadata?.status !== "loading",
            status: node.metadata?.status,
        });
    }
    for (const node of nodes) {
        if (node.type !== CanvasNodeType.Storyboard || anchoredStoryboardIds.has(node.id)) continue;
        clips.push({
            node,
            kind: "storyboard",
            anchorX: node.position.x,
            anchorY: node.position.y,
            depth: depthOf(node.id),
            durationMs: node.metadata?.durationMs,
            startMs: null,
            playable: false,
            status: node.metadata?.status,
        });
    }

    clips.sort((a, b) =>
        a.anchorX - b.anchorX ||
        a.anchorY - b.anchorY ||
        a.depth - b.depth ||
        a.node.position.x - b.node.position.x ||
        a.node.position.y - b.node.position.y ||
        (a.node.title || "").localeCompare(b.node.title || "") ||
        a.node.id.localeCompare(b.node.id),
    );

    let cursorMs: number | null = 0;
    for (const clip of clips) {
        clip.startMs = cursorMs;
        cursorMs = cursorMs !== null && clip.durationMs !== undefined && Number.isFinite(clip.durationMs) ? cursorMs + clip.durationMs : null;
    }
    return clips;
}

function ClipThumbnail({ clip }: { clip: TimelineClip }) {
    useSyncExternalStore(subscribeImagePreviews, getImagePreviewRevision);
    const poster = clip.kind === "video" ? previewUrlFor(clip.storageKey) : undefined;
    useEffect(() => {
        if (clip.kind === "video") void loadImagePreview(clip.storageKey);
    }, [clip.kind, clip.storageKey]);

    if (poster) return <img src={poster} alt="" className="size-full object-cover" draggable={false} />;
    // 外链视频没有本地封面时，让视频元素加载开头画面作缩略图（与 MediaPlayer 的做法一致）。
    if (clip.kind === "video" && !clip.storageKey && clip.url) {
        return (
            <video
                src={network.url(clip.url)}
                muted
                playsInline
                preload="metadata"
                onLoadedMetadata={(event) => { event.currentTarget.currentTime = Math.min(0.1, event.currentTarget.duration / 2); }}
                className="pointer-events-none size-full object-cover"
            />
        );
    }
    if (clip.kind === "storyboard") {
        const text = clip.node.metadata?.content || clip.node.metadata?.prompt;
        return (
            <div className="flex size-full flex-col gap-1 bg-sky-400/10 p-2 text-left">
                <Clapperboard className="size-4 shrink-0 text-sky-300/80" />
                <p className="line-clamp-3 text-[11px] leading-5 text-slate-200/90">{text || "分镜占位，尚未生成媒体"}</p>
            </div>
        );
    }
    if (clip.kind === "audio") {
        // 无波形数据，用节点 id 派生的静态条形作占位，不冒充真实波形。
        const bars = Array.from({ length: 18 }, (_, index) => 6 + ((clip.node.id.charCodeAt(index % clip.node.id.length) * (index + 3)) % 22));
        return (
            <div className="flex size-full items-center justify-center gap-[3px] bg-violet-400/10 px-3">
                {bars.map((height, index) => (
                    <span key={index} className="w-[3px] shrink-0 rounded-full bg-violet-300/60" style={{ height }} />
                ))}
            </div>
        );
    }
    return (
        <div className="flex size-full flex-col items-center justify-center gap-1 bg-white/[0.04] text-slate-400">
            <Video className="size-5 opacity-60" />
            <span className="text-[11px]">{clip.status === "loading" ? "生成中" : clip.status === "error" ? "生成失败" : "暂无媒体"}</span>
        </div>
    );
}

export function CanvasTimeline({ nodes, connections, selectedNodeIds, onFocusNode }: {
    nodes: readonly CanvasNodeData[];
    connections: readonly CanvasConnection[];
    selectedNodeIds: ReadonlySet<string>;
    onFocusNode: (nodeId: string) => void;
}) {
    const [expanded, setExpanded] = useState(true);
    const [previewNodeId, setPreviewNodeId] = useState<string | null>(null);
    const clips = useMemo(() => deriveClips(nodes, connections), [nodes, connections]);
    const previewClip = clips.find((clip) => clip.node.id === previewNodeId && clip.playable) ?? null;
    const knownDurationMs = clips.reduce((sum, clip) => sum + (clip.durationMs !== undefined && Number.isFinite(clip.durationMs) ? clip.durationMs : 0), 0);
    const unknownCount = clips.filter((clip) => clip.durationMs === undefined).length;

    return (
        <div
            data-canvas-no-zoom
            className="absolute inset-x-4 bottom-[88px] z-40 rounded-2xl border border-white/10 bg-[#050914]/80 text-slate-100 shadow-[0_18px_50px_rgba(0,0,0,0.45)] backdrop-blur-xl"
        >
            {expanded && previewClip ? (
                <div className="absolute bottom-full right-0 mb-2 w-[min(360px,90vw)] overflow-hidden rounded-2xl border border-white/10 bg-[#050914]/90 shadow-[0_18px_50px_rgba(0,0,0,0.5)] backdrop-blur-xl">
                    <div className="flex items-center gap-2 px-3 py-2">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: KIND_META[previewClip.kind].color }} />
                        <span className="min-w-0 flex-1 truncate text-xs font-medium">{previewClip.node.title || KIND_META[previewClip.kind].label}</span>
                        <span className="shrink-0 font-mono text-[11px] text-slate-400">{formatDuration(previewClip.durationMs)}</span>
                        <button type="button" aria-label="关闭预览" className="shrink-0 rounded-md p-1 text-slate-300 transition hover:bg-white/10 hover:text-white" onClick={() => setPreviewNodeId(null)}>
                            <X className="size-4" />
                        </button>
                    </div>
                    <MediaPlayer
                        key={previewClip.node.id}
                        source={{ kind: previewClip.kind === "audio" ? "audio" : "video", storageKey: previewClip.storageKey, url: previewClip.url }}
                        className={previewClip.kind === "audio" ? "w-full px-3 pb-3" : "h-[190px] w-full bg-black object-contain"}
                    />
                </div>
            ) : null}

            <div className="flex h-10 items-center gap-2.5 px-3.5">
                <span className="h-4 w-1 shrink-0 rounded-full bg-gradient-to-b from-cyan-400 via-sky-500 to-violet-500" />
                <span className="text-sm font-semibold tracking-wide">时间线</span>
                <span className="truncate text-xs text-slate-300">
                    {clips.length ? `${clips.length} 个片段 · 已知总时长 ${formatDuration(knownDurationMs)}${unknownCount ? ` · ${unknownCount} 个时长未知` : ""}` : "暂无片段"}
                </span>
                <span className="ml-auto hidden shrink-0 text-xs text-slate-400 md:block">按分镜锚点 / 节点左右顺序排列 · 点击片段定位节点</span>
                <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={expanded ? "折叠时间线" : "展开时间线"}
                    className="ml-auto shrink-0 rounded-md p-1 text-slate-300 transition hover:bg-white/10 hover:text-white md:ml-0"
                    onClick={() => { setExpanded((value) => !value); setPreviewNodeId(null); }}
                >
                    {expanded ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
                </button>
            </div>

            {expanded ? (
                clips.length ? (
                    <div className="thin-scrollbar flex max-h-[148px] items-stretch gap-2.5 overflow-x-auto overflow-y-hidden px-3.5 pb-3.5 pt-1.5">
                        {clips.map((clip, index) => {
                            const meta = KIND_META[clip.kind];
                            const selected = selectedNodeIds.has(clip.node.id);
                            // 卡宽随时长增长（封顶），未知时长用默认宽，仅作视觉提示。
                            const width = clip.durationMs !== undefined && Number.isFinite(clip.durationMs)
                                ? Math.min(260, Math.max(156, 140 + (clip.durationMs / 1000) * 4))
                                : 168;
                            return (
                                <div
                                    key={clip.node.id}
                                    className={`relative shrink-0 overflow-hidden rounded-xl border bg-white/[0.04] transition ${selected ? "border-cyan-300/80 shadow-[0_0_0_1px_rgba(103,232,249,0.5)]" : "border-white/10 hover:border-white/25"}`}
                                    style={{ width }}
                                >
                                    <button type="button" className="block w-full text-left" title="定位到画布节点" onClick={() => onFocusNode(clip.node.id)}>
                                        <div className="relative h-16 w-full overflow-hidden bg-black/40">
                                            <ClipThumbnail clip={clip} />
                                            <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 font-mono text-[11px] leading-5 text-slate-200">
                                                {clip.startMs === null ? "--:--" : formatDuration(clip.startMs)}
                                            </span>
                                            <span className="absolute bottom-1.5 right-1.5 rounded bg-black/60 px-1.5 font-mono text-[11px] leading-5 text-slate-200">
                                                {formatDuration(clip.durationMs)}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2 px-2.5 py-2">
                                            <span className="shrink-0 font-mono text-[11px] text-slate-400">{String(index + 1).padStart(2, "0")}</span>
                                            <span className="size-1.5 shrink-0 rounded-full" style={{ background: meta.color }} />
                                            <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-100">{clip.node.title || `${meta.label}片段`}</span>
                                            <span className="shrink-0 text-[11px]" style={{ color: meta.color }}>{meta.label}</span>
                                        </div>
                                    </button>
                                    {clip.playable ? (
                                        <button
                                            type="button"
                                            aria-label={`预览播放 ${clip.node.title || meta.label}`}
                                            title="预览播放"
                                            className={`absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full text-white shadow transition ${previewNodeId === clip.node.id ? "bg-gradient-to-br from-cyan-400 to-violet-500" : "bg-black/60 hover:bg-black/80"}`}
                                            onClick={() => setPreviewNodeId((current) => (current === clip.node.id ? null : clip.node.id))}
                                        >
                                            <Play className="ml-0.5 size-3.5" />
                                        </button>
                                    ) : clip.kind !== "storyboard" ? (
                                        <span className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-slate-200">
                                            {clip.kind === "audio" ? <Music2 className="size-3" /> : <Video className="size-3" />}
                                            {clip.status === "loading" ? "生成中" : clip.status === "error" ? "失败" : "待生成"}
                                        </span>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="px-3.5 pb-3.5 pt-1 text-[13px] leading-6 text-slate-400">
                        暂无视频 / 音频 / 分镜片段。在画布中添加视频、音频或分镜节点后，这里会按分镜与节点的左右顺序排成时间线；生成出媒体的片段可直接预览播放。
                    </p>
                )
            ) : null}
        </div>
    );
}
