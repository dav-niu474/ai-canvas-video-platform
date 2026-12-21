<div align="center">

# AI 画布视频创作平台

**一句话，生成一部片。**

无限画布编排生成 · 分镜板组织叙事 · 四轨时间线完成交付 · Copilot 导演助手全程协作

[![在线体验](https://img.shields.io/badge/在线体验-ai--canvas--video--platform.pages.dev-111111?style=for-the-badge)](https://ai-canvas-video-platform.pages.dev)
[![GitHub](https://img.shields.io/badge/GitHub-dav--niu474%2Fai--canvas--video--platform-111111?style=for-the-badge&logo=github)](https://github.com/dav-niu474/ai-canvas-video-platform)
[![License: MIT](https://img.shields.io/badge/License-MIT-111111?style=for-the-badge)](LICENSE)

[![React 19](https://img.shields.io/badge/React-19-20232a?style=flat-square&logo=react&logoColor=61dafb)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-20232a?style=flat-square&logo=typescript&logoColor=3178c6)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-6-20232a?style=flat-square&logo=vite&logoColor=646cff)](https://vite.dev)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare-Pages-20232a?style=flat-square&logo=cloudflare&logoColor=f38020)](https://pages.cloudflare.com)

![AI 画布视频创作平台主视觉：无限画布节点连线，一句话生成一部片](docs/assets/hero.png)

[在线体验](https://ai-canvas-video-platform.pages.dev) · [观看宣传视频](docs/assets/promo.mp4) · [Agent 功能规划](docs/Agent功能规划.md)

</div>

---

## 宣传视频

<div align="center">

[![观看宣传视频：AI 画布视频创作平台（52 秒）](docs/assets/hero.png)](docs/assets/promo.mp4)

**▶ [观看宣传视频（52 秒）](docs/assets/promo.mp4)**

</div>

---

## 产品定位

同一份项目数据，三个工作阶段，三个视图。镜头在三处是同一个对象：画布上的节点、分镜板上的卡片、时间线上的片段，改动彼此同步。

| 视图 | 职责 | 做什么 |
| --- | --- | --- |
| **画布** | 管生成 | 自由编排文本 / 分镜 / 图片 / 视频 / 音频节点，连线表达依赖，多 Take 对比选定 |
| **分镜板** | 管叙事 | 场记板卡片调序、时长与节奏、查漏补缺，顺序与时长同步时间线 |
| **时间线** | 管交付 | 视频 / 配音 / 音乐 / 字幕四轨剪辑，整片预览，导出成片 |

工作流单向收敛：画布候选 → 星选入分镜板 → 排序定时入时间线。时间线发现问题，跳回画布节点重新生成，新 Take 回流替换。

![无限画布工作台：文本、分镜、图片、视频、音频节点连线编排](docs/assets/canvas.png)

---

## 核心功能

### 无限画布

- 平移、滚轮以光标为中心缩放、双指捏合、缩放胶囊与滑杆、适配视图
- 小地图定位、撤销 / 重做、自动整理、框选多选、吸附对齐、双击快速添加
- 底部居中图标 Dock：手型、撤销重做、定位、上传、五类节点、组、便签、整理、删除、素材
- 节点类型：文本 / 分镜 / 图片 / 视频 / 音频 + 便签 / 组；9px 精细端点拖线连接，28px 点击热区
- 上下游高亮、参考图按连线顺序编号 `@图1`、`@图2`，一键插入提示词
- 导演备注便签连入下游后，内容实时注入实际生效提示词
- 每次运行产出多个 Take，横向对比、星选采用为节点输出，保留版本历史

### 节点面板

全站只有一个节点属性面板，贴画布底部居中，不与右侧栏重复。

- 参考图条：上游图片缩略图、供给下游计数、增删与排序
- 无边框提示词编辑区，可展开；提示词库按「风格 / 镜头语言」胶囊一键追加
- 模型选择浮层：搜索、按渠道分组、当前默认标识
- 参数浮层按节点类型完整呈现，点选即写回节点与胶囊摘要：
  - 图片：质量、分辨率、宽高比磁贴、生成张数、透明背景
  - 视频：分辨率、宽高比、时长
  - 音频：音色、语速、时长
  - 分镜：景别、宽高比、时长；文本：推理强度、份数
- 高级展开区：标题、模型渠道、参考图 `@图` 编排、实际生效提示词、画面标注、首尾帧（视频）、Take 对比、转参考图、复制 / 删除
- 浮动工具条：局部编辑、转参考图、复制提示词、信息、删除；按钮激活态高亮

### 供应商与四类默认渠道

供应商**按名称**组织，不按模态分组。一家供应商可以同时提供文本、图片、视频、音频，也可以只提供其中一种。

- 17 家预置：OpenAI、Anthropic Claude、Google Gemini、DeepSeek、通义千问、Kimi、豆包 / 火山引擎、即梦 Seedance、可灵 Kling、MiniMax、Runway、Pika、Luma、fal.ai、Replicate、ComfyUI、ElevenLabs
- 支持自定义供应商：名称、服务地址、接口类型、模型列表均可增删改
- 每个模型标注能力类型（文本 / 图片 / 视频 / 音频），节点只看到匹配类型的模型
- 独立配置**四类默认渠道**：文本、图片、视频、音频各自指定默认供应商与模型，新节点自动套用，节点级选择可覆盖
- API Key 只存本地浏览器、掩码显示、不回显、不进入代码仓库

<details>
<summary><strong>供应商配置说明</strong></summary>

1. 打开顶栏「供应商」，在左侧选择预置供应商一键添加，或点「自定义渠道」新建。
2. 填写服务地址与 API Key，在该供应商下添加模型并标注能力类型。
3. 在右侧顶部四张默认渠道卡中，分别为文本 / 图片 / 视频 / 音频选定默认供应商与模型。
4. 新建节点自动使用对应类型的默认渠道；单个节点可在面板模型浮层中临时切换。
5. OpenAI 兼容接口可直接作为自定义供应商接入；Agent 大脑使用文本默认渠道。

> 当前版本真实生成尚未接入（见「当前状态」）：配置渠道后，Agent 文本调用可真实发起；图片 / 视频 / 音频生成仍走验证通道并明确标注。

</details>

### 模板与素材库

- 模板按短剧、广告、MV、动画、纪录片、带货、知识讲解等分类，预置完整管线，一键实例化为项目
- 当前画布可保存为「我的模板」，支持重命名、删除、导入 / 导出 JSON
- 素材库含风格与镜头语言条目，点击插入便签或参考；支持上传本地图片、创建提示词素材
- 模板与自有素材保存在本地浏览器

### 分镜板

- 场记板卡片：镜号、景别、画幅、时长、状态、封面、提示词
- 箭头或拖拽调序、时长步进，顺序与时长实时同步时间线视频轨
- 点击卡片定位回画布节点；缺镜一键补位，批量生成未完成镜头

### 时间线

- 四条独立轨道：**视频 / 配音 / 音乐 / 字幕**，轨道头与行高逐行对齐、紧凑不空荡
- 片段拖拽重排、裁剪头尾、播放头分割、复制、删除、吸附对齐、缩放滑杆
- 整片预览播放器：连续播放、播放头拖动、时间码、当前镜头、全屏
- 播放头高亮对应画布节点；双击片段跳回画布重新生成
- 配音 / 音乐波形、音量、淡入淡出、轨道静音；字幕由台词一键上轨，逐行改时间与文案
- 转场：硬切、淡入淡出、叠化
- 导出浏览器端 WebM 与剪映草稿 JSON（限制见「当前状态」）

![分镜板与四轨时间线：场记板卡片调序，视频、配音、音乐、字幕四轨剪辑](docs/assets/storyboard-timeline.png)

### Copilot 导演助手（Agent）

一个导演助手，三种模式，与三视图对应：画布是**生成助手**、分镜板是**导演助手**、时间线是**剪辑助手**。

呈现方式为**底部居中浮动 Copilot 条**：平时一条输入条浮在 Dock 上方，不挤压画布；点开向上展开为对话卡，节点面板打开时自动避让。

- **对话式交互**：消息流、思考中状态、流式回复、错误重试；快捷指令胶囊——拆分镜 / 优化提示词 / 补镜头 / 批量生成 / 检查一致性
- **上下文自动带入**：选中节点与上下游以 chips 呈现，可逐个移除，不必重复交代背景
- **提案制**：Agent 先给 diff 提案卡，逐项勾选、部分应用、应用后可撤销；确认前不改动项目
- **大脑真实调用**：接文本默认渠道（OpenAI 兼容 chat completions），无配置或调用失败时本地规则兜底并明确标注来源
- **成本先行**：批量生成前出成本确认卡；单价未知时标注未知，不编造价格
- **验收回执**：每次应用与批量生成都留回执——做了什么、用的模型、失败项、时间
- 批量生成编排：勾选节点排队生成、进度条、失败单独重试

设计全文见 [docs/Agent功能规划.md](docs/Agent功能规划.md)。

![底部 Copilot 导演助手：三模式提案卡，确认后才应用](docs/assets/copilot.png)

### 其他

- 主页创作台：时间问候、创作框、四种创作模式（Agent / 图片 / 视频 / 音频）、项目卡片与生成进度
- ⌘K 命令面板：搜索项目、节点与动作
- 项目数据、供应商配置、模板素材均持久化于本地浏览器；画布可导入 / 导出 JSON

---

## 快速开始

环境要求：Node 24。

```bash
git clone https://github.com/dav-niu474/ai-canvas-video-platform.git
cd ai-canvas-video-platform
npm install
npm run dev       # 本地开发，默认 http://localhost:5173
npm run build     # 类型检查 + 构建到 dist/
npm run preview   # 本地预览构建产物
```

部署到 Cloudflare Pages：构建命令 `npm install && npm run build`，输出目录 `dist`。线上版本即由此部署：<https://ai-canvas-video-platform.pages.dev>

---

## 目录结构

```
src/
  main.tsx              入口
  app/App.tsx           应用壳：模式切换、生成队列、全局状态装配
  components/           通用组件（命令面板）
  features/
    home/               主页创作台
    canvas/             无限画布 + 节点属性面板
    storyboard/         分镜板
    timeline/           四轨时间线
    providers/          供应商配置与四类默认渠道
    agent/              Copilot 导演助手（brain.ts 为大脑调用）
    library/            模板 / 素材库（data.ts 为预置数据）
  lib/store.ts          本地存储：项目 / 供应商 / 默认渠道的加载与归一化
  types/index.ts        领域类型、预置供应商、种子项目
  styles/global.css     全局样式与设计令牌（各 feature 自带同名 CSS）
docs/
  Agent功能规划.md      Agent 三模式、提案制、成本与回执的设计全文
  assets/               README 官方产品图与宣传视频
```

每个 feature 的组件与样式同目录同名；跨 feature 只经 `types/` 与 props 通信。验收截图只存本地 `screenshots/`，已 gitignore，不入仓。

---

## 分支规范

分支名必须标明类型：

| 前缀 | 用途 |
| --- | --- |
| `feature/<name>` | 新功能 |
| `fix/<name>` | 修 bug |
| `docs/<name>` | 文档 |
| `chore/<name>` | 杂务与构建 |
| `refactor/<name>` | 重构（不改变功能与视觉） |

提交信息同样以类型开头，例如 `fix: 参数浮层完整显示不裁切`、`feature: Agent 改底部居中浮动 Copilot 条`。

---

## 当前状态（未完成项如实标注）

| 能力 | 状态 |
| --- | --- |
| 画布 / 分镜板 / 时间线 / 供应商配置 / 模板素材 | 已上线可用 |
| Copilot 对话、提案、批量编排、回执 | 已上线；大脑接文本默认渠道真实调用，无配置时本地规则兜底并标注 |
| 图片 / 视频 / 音频真实生成 | **未接入**：生成走验证 / 模拟通道并明确标注，Take 为验证样例，不真正向供应商发请求 |
| 成片导出 | 浏览器端合成 WebM（无声占位）；真 MP4 需服务端转码，**未实现**；剪映草稿为结构化 JSON，不保证官方格式可导入 |
| 密钥存储 | 仅本地浏览器 localStorage；多用户上线需服务端加密存储 |
| 账号与计费 | 未实现；当前为单机本地版 |

---

## 路线图

1. **真实生成接入**：先文本 + 图片（OpenAI 兼容渠道），再视频（可灵 / 即梦）与音频；服务端任务队列、成本回执、失败重试
2. **Agent 深化**：Take 评审、角色一致性检查、剪辑助手自动对齐配音与字幕
3. **交付补全**：服务端转码真 MP4、真实媒体预览与音频混音、剪映草稿官方格式验证
4. **资产与生态**：跨项目资产库与角色一致性、模板市场、外部 MCP 开放，让其他 Agent 也能操作画布
5. **多用户**：账号、服务端加密密钥存储、用量与计费

---

## 贡献

欢迎 issue 与 PR。提交前请注意：

- 分支名与提交信息遵循上文规范
- 视觉与交互改动附截图，并说明与现版的差异
- 不提交任何真实 API Key、token 或 `.env` 文件；密钥只经界面掩码字段进入本地浏览器
- 不把模拟 / 占位功能写成已完成；未完成项在 PR 描述中如实标注

---

## 来源与致谢

本项目为自有代码实现。设计上参考了开源项目 [basketikun/infinite-canvas](https://github.com/basketikun/infinite-canvas)（MIT）的画布形态与组件能力，以及 Jellyfish（提案制）、dramaclaw（双模式资产库）、opentv（MCP 开放）、posewear（导演备注注入）、gpt_image_playground（批量队列）等项目的设计思想；未复制其源码，Elastic-2.0 项目仅借鉴设计、未引入代码。感谢这些开源作者。

---

## 许可证

[MIT](LICENSE) © dav-niu474

<div align="center">

**画布管生成 · 分镜管叙事 · 时间线管交付**

[在线体验](https://ai-canvas-video-platform.pages.dev) · [宣传视频](docs/assets/promo.mp4) · [Agent 功能规划](docs/Agent功能规划.md)

</div>
