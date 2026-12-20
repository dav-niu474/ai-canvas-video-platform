export type CanvasColorTheme = "light" | "dark";
export type CanvasBackgroundMode = "dots" | "lines" | "blank";

export const canvasThemes = {
    light: {
        canvas: {
            background: "var(--canvas-canvas-background, #f4f2ed)",
            dot: "var(--canvas-canvas-dot, rgba(68,64,60,.28))",
            line: "var(--canvas-canvas-line, rgba(68,64,60,.12))",
            selectionStroke: "var(--canvas-canvas-selectionStroke, #1c1917)",
            selectionFill: "var(--canvas-canvas-selectionFill, rgba(28,25,23,.06))",
        },
        node: {
            label: "var(--canvas-node-label, #57534e)",
            fill: "var(--canvas-node-fill, #e7e5df)",
            panel: "var(--canvas-node-panel, #fbfaf7)",
            stroke: "var(--canvas-node-stroke, #d6d3ca)",
            activeStroke: "var(--canvas-node-activeStroke, #1c1917)",
            placeholder: "var(--canvas-node-placeholder, #8a8479)",
            text: "var(--canvas-node-text, #292524)",
            muted: "var(--canvas-node-muted, #78716c)",
            faint: "var(--canvas-node-faint, #a8a29e)",
        },
        toolbar: {
            panel: "var(--canvas-toolbar-panel, rgba(251,250,247,.96))",
            border: "var(--canvas-toolbar-border, #d6d3ca)",
            item: "var(--canvas-toolbar-item, #57534e)",
            itemHover: "var(--canvas-toolbar-itemHover, #e7e5df)",
            activeBg: "var(--canvas-toolbar-activeBg, #e7e5df)",
            activeText: "var(--canvas-toolbar-activeText, #292524)",
        },
    },
    // 暗色为电影级视觉：深邃黑蓝底（半透明，让 globals.css 的径向光晕透出）、
    // 玻璃拟态面板、冰蓝→紫→品红品牌渐变选中态。主题插件仍可通过 --canvas-* 变量覆盖。
    dark: {
        canvas: {
            background: "var(--canvas-canvas-background, rgba(5,8,17,.30))",
            dot: "var(--canvas-canvas-dot, rgba(125,211,252,.26))",
            line: "var(--canvas-canvas-line, rgba(148,163,255,.10))",
            selectionStroke: "var(--canvas-canvas-selectionStroke, #38bdf8)",
            selectionFill: "var(--canvas-canvas-selectionFill, rgba(56,189,248,.12))",
        },
        node: {
            label: "var(--canvas-node-label, #a9bce0)",
            fill: "var(--canvas-node-fill, rgba(15,21,38,.82))",
            panel: "var(--canvas-node-panel, rgba(13,19,36,.80))",
            stroke: "var(--canvas-node-stroke, rgba(165,180,252,.28))",
            activeStroke: "var(--canvas-node-activeStroke, #a78bfa)",
            placeholder: "var(--canvas-node-placeholder, #93a5c9)",
            text: "var(--canvas-node-text, #f1f5ff)",
            muted: "var(--canvas-node-muted, #b6c2de)",
            faint: "var(--canvas-node-faint, #8494b8)",
        },
        toolbar: {
            panel: "var(--canvas-toolbar-panel, linear-gradient(160deg, rgba(30,41,72,.72), rgba(10,14,28,.68)))",
            border: "var(--canvas-toolbar-border, rgba(165,180,252,.22))",
            item: "var(--canvas-toolbar-item, #c3cfe8)",
            itemHover: "var(--canvas-toolbar-itemHover, rgba(139,92,246,.16))",
            activeBg: "var(--canvas-toolbar-activeBg, linear-gradient(120deg, rgba(56,189,248,.30), rgba(139,92,246,.34), rgba(232,121,249,.30)))",
            activeText: "var(--canvas-toolbar-activeText, #ffffff)",
        },
    },
} as const;

export type CanvasTheme = (typeof canvasThemes)[CanvasColorTheme];
