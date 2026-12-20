import { useId, type MouseEvent as ReactMouseEvent } from "react";

import { canvasThemes } from "@workbench/lib/canvas-theme";
import { useThemeStore } from "@workbench/stores/use-theme-store";
import type { CanvasConnection, CanvasNodeData, Position } from "@infinite-canvas/shared/canvas/schema/canvas";
import type { ConnectionHandle } from "@workbench/types/canvas";

// 暗色电影级连线：冰蓝→紫→品红品牌渐变；浅色沿用主题色。
function BrandGradient({ id, x1, x2 }: { id: string; x1: number; x2: number }) {
    return (
        <defs>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x1} y1="0" x2={x2} y2="0">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="52%" stopColor="#8b5cf6" />
                <stop offset="100%" stopColor="#e879f9" />
            </linearGradient>
        </defs>
    );
}

export function ConnectionPath({
    connection,
    from,
    to,
    active,
    onSelect,
    onContextMenu,
}: {
    connection: CanvasConnection;
    from: CanvasNodeData;
    to: CanvasNodeData;
    active: boolean;
    onSelect: () => void;
    onContextMenu?: (event: ReactMouseEvent<SVGPathElement>) => void;
}) {
    const colorTheme = useThemeStore((state) => state.theme);
    const theme = canvasThemes[colorTheme];
    const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
    const startX = from.position.x + from.width;
    const startY = from.position.y + from.height / 2;
    const endX = to.position.x;
    const endY = to.position.y + to.height / 2;
    const dx = Math.abs(endX - startX);
    const curvature = Math.max(dx * 0.5, 50);
    const pathD = `M ${startX} ${startY} C ${startX + curvature} ${startY}, ${endX - curvature} ${endY}, ${endX} ${endY}`;
    const dark = colorTheme === "dark";

    return (
        <g>
            {dark ? <BrandGradient id={gradientId} x1={startX} x2={endX} /> : null}
            <path
                data-connection-id={connection.id}
                d={pathD}
                stroke="transparent"
                strokeWidth="16"
                fill="none"
                style={{ cursor: "pointer", pointerEvents: "stroke" }}
                onClick={(event) => {
                    event.stopPropagation();
                    onSelect();
                }}
                onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onContextMenu?.(event);
                }}
            />
            {dark ? (
                <path
                    d={pathD}
                    stroke={`url(#${gradientId})`}
                    strokeWidth={active ? 10 : 7}
                    strokeOpacity={active ? 0.30 : 0.18}
                    strokeLinecap="round"
                    fill="none"
                    style={{ pointerEvents: "none" }}
                />
            ) : null}
            <path
                d={pathD}
                stroke={dark ? `url(#${gradientId})` : active ? theme.node.activeStroke : theme.node.muted}
                strokeWidth={active ? 3.5 : 2.5}
                strokeOpacity={active ? 1 : dark ? 0.85 : 0.82}
                strokeLinecap="round"
                fill="none"
                style={{
                    filter: active
                        ? dark
                            ? "drop-shadow(0 0 9px rgba(139,92,246,.9)) drop-shadow(0 0 24px rgba(56,189,248,.5))"
                            : `drop-shadow(0 0 8px color-mix(in srgb, ${theme.node.activeStroke} 40%, transparent))`
                        : dark
                          ? "drop-shadow(0 0 6px rgba(139,92,246,.55)) drop-shadow(0 0 14px rgba(56,189,248,.28))"
                          : undefined,
                    pointerEvents: "none",
                }}
            />
            {dark ? (
                <path
                    className="canvas-connection-flow"
                    d={pathD}
                    stroke={active ? "rgba(255,255,255,.95)" : "rgba(224,242,254,.75)"}
                    strokeWidth={active ? 3.6 : 2.6}
                    strokeDasharray="0.1 23.9"
                    strokeLinecap="round"
                    fill="none"
                    style={{ filter: "drop-shadow(0 0 5px rgba(125,211,252,.9))", pointerEvents: "none" }}
                />
            ) : null}
        </g>
    );
}

export function ActiveConnectionPath({ node, handle, mouseWorld, target }: { node?: CanvasNodeData; handle: ConnectionHandle; mouseWorld: Position; target?: CanvasNodeData }) {
    const colorTheme = useThemeStore((state) => state.theme);
    const theme = canvasThemes[colorTheme];
    const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
    if (!node) return null;

    const startX = handle.handleType === "source" ? node.position.x + node.width : mouseWorld.x;
    const startY = handle.handleType === "source" ? node.position.y + node.height / 2 : mouseWorld.y;
    const endX = handle.handleType === "source" ? mouseWorld.x : node.position.x;
    const endY = handle.handleType === "source" ? mouseWorld.y : node.position.y + node.height / 2;
    const snappedStartX = handle.handleType === "target" && target ? target.position.x + target.width : startX;
    const snappedStartY = handle.handleType === "target" && target ? target.position.y + target.height / 2 : startY;
    const snappedEndX = handle.handleType === "source" && target ? target.position.x : endX;
    const snappedEndY = handle.handleType === "source" && target ? target.position.y + target.height / 2 : endY;
    const distance = Math.abs(snappedEndX - snappedStartX);
    const pathD = `M ${snappedStartX} ${snappedStartY} C ${snappedStartX + distance * 0.5} ${snappedStartY}, ${snappedEndX - distance * 0.5} ${snappedEndY}, ${snappedEndX} ${snappedEndY}`;
    const dark = colorTheme === "dark";

    return (
        <g>
            {dark ? <BrandGradient id={gradientId} x1={snappedStartX} x2={snappedEndX} /> : null}
            <path
                className={dark ? "canvas-connection-flow" : undefined}
                d={pathD}
                stroke={dark ? `url(#${gradientId})` : theme.node.activeStroke}
                strokeWidth="3"
                fill="none"
                strokeDasharray="5,5"
                style={dark ? { filter: "drop-shadow(0 0 8px rgba(139,92,246,.85)) drop-shadow(0 0 18px rgba(56,189,248,.4))" } : undefined}
            />
        </g>
    );
}
