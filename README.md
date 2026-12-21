# AI 画布视频创作平台

![AI 画布视频创作平台主视觉：无限画布节点连线，一句话生成一部片](docs/assets/hero.png)

## 宣传视频

[![观看宣传视频：AI 画布视频创作平台（52 秒）](docs/assets/hero.png)](docs/assets/promo.mp4)

▶ [观看宣传视频（52秒）](docs/assets/promo.mp4)

自有设计与实现版本。无限画布编排文本 / 分镜 / 图片 / 视频 / 音频节点，分镜板组织叙事，时间线完成交付。

**线上体验**：https://ai-canvas-video-platform.pages.dev

## 产品定位

同一份项目数据，三个工作阶段，三个视图：

- **画布管生成**：自由编排节点、连线表达依赖、多 Take 对比选定
- **分镜板管叙事**：场记板卡片调序、时长节奏、查漏补缺，同步时间线
- **时间线管交付**：四轨剪辑、整片预览、字幕配音对齐、导出成片

Agent 为一个导演助手三种模式（生成 / 导演 / 剪辑助手），提案制：先提案、确认后才应用，成本先行、回执验收。详见 [docs/Agent功能规划.md](docs/Agent功能规划.md)。

![无限画布工作台：文本、分镜、图片、视频、音频节点连线编排](docs/assets/canvas.png)

## 功能

- 主页简洁创作台：问候语、创作框、画布历史与列表、素材入口，项目数据 localStorage 持久化
- 画布：平移、滚轮以光标为中心缩放、双指捏合、缩放胶囊、适配视图、小地图、撤销/重做、自动整理
- 节点：文本 / 分镜 / 图片 / 视频 / 音频 + 便签 / 组，9px 小端点拖线连接
- 单节点属性面板：参考图条、无边框提示词、模型选择浮层、参数胶囊浮层、高级展开区（标题 / 渠道 / 参考图 / 画面标注 / Take 对比 / 版本历史 / 复制删除）
- 分镜板：场记板卡片（镜号 / 景别 / 时长）调序，同步时间线视频轨
- 时间线：视频 / 配音 / 音乐 / 字幕四轨，拖拽重排、裁剪头尾、播放头分割、复制删除、吸附对齐；整片预览、播放头、时间码；音频波形 / 音量 / 淡入淡出；字幕从台词上轨；转场硬切 / 淡入淡出 / 叠化；导出 WebM 与剪映草稿 JSON
- 供应商：按名称列 17 家预置 + 自定义，四类（文本 / 图片 / 视频 / 音频）默认模型渠道，密钥只存本地浏览器并掩码显示
- Agent 导演助手三模式（生成 / 导演 / 剪辑）：大脑接文本默认渠道真实调用（OpenAI 兼容 chat completions，密钥仅本机保存不回显），无配置或调用失败时本地规则兜底并明确标注；上下文自动带选中节点与上下游；提案 diff 逐项勾选部分应用 + 撤销（拆分镜 / 提示词优化 / 补镜头 / 配乐字幕）；批量生成编排带成本确认（单价未知不编造）、进度、失败重试；每次应用与批量生成都有验收回执
- ⌘K 命令面板

![分镜板与四轨时间线：场记板卡片调序，视频、配音、音乐、字幕四轨剪辑](docs/assets/storyboard-timeline.png)

![底部 Copilot 导演助手：三模式提案卡，确认后才应用](docs/assets/copilot.png)

## 如实标注的未完成项

- 真实供应商生成尚未接入：生成走 Muse 验证/模拟通道并明确标注，已配密钥也只显示将调用的供应商与模型，不真正发请求
- 导出为浏览器端合成 WebM；真 MP4 需服务端转码，未实现
- Agent 大脑已接文本默认渠道；未配置真实文本渠道时提案为本地规则兜底并标注。批量生成产出仍为验证样例 Take

## 目录结构

```
src/
  main.tsx            入口
  app/App.tsx         应用壳：模式切换、生成队列、全局状态装配
  components/         通用组件（命令面板）
  features/
    home/             主页创作台
    canvas/           无限画布 + 节点属性面板
    storyboard/       分镜板
    timeline/         四轨时间线
    providers/        供应商配置与四类默认渠道
    agent/            导演助手抽屉 + 大脑调用（brain.ts）
    library/          模板 / 素材库（data.ts 为预置数据）
  lib/store.ts        本地存储：项目 / 供应商 / 默认渠道的加载与归一化
  types/index.ts      领域类型、预置供应商、种子项目
  styles/global.css   全局样式与设计令牌（各 feature 自带同名 CSS）
docs/                 Agent 功能规划等设计文档；assets/ 为 README 官方产品图
```

每个 feature 组件与样式同目录同名；跨 feature 只经 `types/` 与 props 通信。验收截图只存本地 `screenshots/`（已 gitignore，不入仓）。

## 快速开始

```bash
npm install
npm run dev     # 本地开发
npm run build   # 构建到 dist/
```

Node 24。部署到 Cloudflare Pages：构建命令 `npm install && npm run build`，输出目录 `dist`。

## 路线图

1. 真实生成接入：先文本 + 图片（OpenAI 兼容渠道），再视频（可灵 / 即梦），服务端任务队列与成本回执
2. Agent 深化：Take 评审、角色一致性检查、外部 MCP 开放
3. 时间线服务端转码 MP4、真实媒体预览与合成
4. 资产库与角色一致性、模板市场、外部 MCP 开放

## 来源与致谢

本项目为自有代码实现，设计上参考了开源项目 [basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas)（MIT）的画布形态与组件能力，以及 Jellyfish（提案制）、dramaclaw（双模式资产库）、opentv（MCP）、posewear（导演备注）、gpt_image_playground（批量队列）等项目的设计思想；未复制其源码，Elastic-2.0 项目仅借鉴设计、未引入代码。感谢这些开源作者。

## 许可

MIT
