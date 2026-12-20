# AI 画布视频创作平台

无限画布编排文本 / 分镜 / 图片 / 视频 / 音频节点，多供应商模型渠道与四类默认渠道，底部时间线预览。

打开即全屏工作台：在一张无限画布上把剧本、分镜、关键帧、视频片段和配音连成管线，
每个节点可单独选择模型渠道生成，底部时间线按分镜顺序预览成片节奏。

> 截图：待补充（画布工作台、供应商设置、时间线预览）。

## 功能

- **无限画布**：平移、缩放、小地图、撤销/重做、自动整理、适配视图、多选与框选
- **五类节点**：文本、分镜（镜头描述，生成结果流式回写自身）、图片、视频、音频，另有便签与组
- **连线管线**：上游文本/参考图自动进入下游节点的生成上下文，参考图按连接顺序编号
- **多供应商模型渠道**：供应商按名称列，17 家预置 + 自定义（见下）
- **四类默认渠道**：文本 / 图片 / 视频 / 音频各自配置默认供应商与模型，新节点自动套用，节点级可覆盖
- **底部时间线**：视频/音频节点与分镜派生为片段卡，点击定位节点，有真实媒体的片段可单个播放预览
- **Agent 助手与 MCP**：内置助手与外部 Agent 通过同一套画布工具层操作画布
- **素材与提示词库**：项目素材、提示词模板的保存与复用
- **电影级暗色视觉**：深黑蓝底、三层光晕、玻璃拟态面板、品牌渐变，默认暗色

## 技术栈

- React + TypeScript + Vite + Tailwind CSS + Zustand（pnpm monorepo）
- `packages/workbench`：工作台与画布 UI
- `packages/shared`：画布 schema、工具定义等跨端契约
- `packages/model-runtime`：模型调用脚本与执行层
- `packages/server` / `apps/cli` / `apps/desktop`：本地服务、CLI 与桌面壳
- `apps/web`：纯 Web 入口（静态部署）

## 快速开始

环境：Node 24，pnpm 12.6.0（仓库 `packageManager` 已锁定）。

```bash
pnpm install
pnpm dev:web     # 开发模式，http://localhost:3000
pnpm build:web   # 构建 Web 版，产物 apps/web/dist
```

没有 pnpm 时可用 `npx -y pnpm@12.6.0 <命令>` 代替。

## 供应商配置

进入设置 → 渠道，按**供应商名称**添加渠道，不按模态分组：有的供应商同时支持文本/图片/视频，
有的只有文本，都在同一目录里。预置 17 家，一键填入名称与服务地址：

OpenAI、Anthropic Claude、Google Gemini、DeepSeek、通义千问、Kimi、豆包/火山引擎、
即梦 Seedance、可灵 Kling、MiniMax、Runway、Pika、Luma、fal.ai、Replicate、ComfyUI、ElevenLabs。

也可以自定义渠道（名称、服务地址、API Key、模型列表）。个别预置服务地址（如 Pika、本地 ComfyUI）
需按官方文档或本地部署核对，字段可改。

在设置 → 偏好里为**文本 / 图片 / 视频 / 音频**四类分别选择默认模型渠道；
新建节点自动套用对应类型的默认模型，单个节点可在生成面板里覆盖。

密钥只存本地：纯 Web 模式存浏览器本地并由浏览器直连模型服务，本地模式存本地私有配置。
仓库内不包含任何真实密钥，请勿把密钥提交到代码库。

## 部署（Cloudflare Pages）

| 项 | 值 |
| --- | --- |
| 构建命令 | `pnpm install --frozen-lockfile && pnpm build:web` |
| 输出目录 | `apps/web/dist` |
| Node 版本 | 24（`NODE_VERSION=24`） |
| SPA 回退 | 输出目录需 `_redirects`：`/* /index.html 200`，否则子路由刷新 404 |

纯 Web 模式不需要在 Cloudflare 配置任何密钥环境变量，供应商密钥由用户在浏览器本地填写。

## 来源与许可

本项目 fork 自开源项目 [basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas)
（MIT License，基线 v1.1.0），在此基础上做品牌、预置供应商目录、分镜节点、时间线与视觉改造。
原项目版权归 basketikun 所有，许可全文见根目录 `LICENSE`，原样保留。

## 路线图

以下为未完成项，如实标注，不代表当前可用：

- [ ] 真实供应商生成全链路验收（文本/图片/视频/音频逐家实测）
- [ ] 时间线拖拽重排、裁剪与拼接导出
- [ ] 账号体系与服务端任务队列（多用户）
- [ ] 密钥服务端加密存储
- [ ] 裁剪上游无关目录（文档站/桌面壳等）

## 说明

项目处于开发与测试阶段，功能与界面仍在迭代。欢迎提 Issue 反馈问题。
