import {
  CNode, CEdge, Clip, Project, NodeType, Defaults, uid, nodeKind, channelFor,
} from './types'

/* ================= 模板库 ================= */
export const TEMPLATE_CATS = ['全部', '短剧', '广告', 'MV', '动画', '纪录片', '带货', '知识讲解', '我的模板'] as const
export type TemplateCat = typeof TEMPLATE_CATS[number]

export interface Template {
  id: string; name: string; cat: string; desc: string; hue: number
  aspect: string; difficulty: '入门' | '进阶' | '专业'; mine?: boolean
  nodes: CNode[]; edges: CEdge[]; clips: Clip[]
}

type NSpec = [NodeType, string, number, number, string, Partial<CNode>?]
function buildNodes(specs: NSpec[], aspect: string): CNode[] {
  return specs.map(([type, title, x, y, prompt, extra], i) => ({
    id: 'n' + i, type, title, x, y, prompt,
    content: type === 'text' || type === 'sticky' ? prompt : '',
    aspect, duration: type === 'audio' ? 6 : 5, providerId: 'muse-validation',
    model: 'muse-verify-' + nodeKind(type), order: i, shot: '中景',
    takes: [], starTakeId: '', annotations: [], versions: [], status: 'idle' as const, ...extra,
  }))
}
function buildClips(nodes: CNode[], hue: number): Clip[] {
  const clips: Clip[] = []; let t = 0
  for (const n of nodes) {
    if (n.type === 'storyboard' || n.type === 'video') {
      clips.push({ id: 'c' + clips.length, track: 'video', title: n.title, start: t, duration: n.duration, nodeId: n.id, volume: 100, fadeIn: 0, fadeOut: 0, transition: t === 0 ? '硬切' : '叠化', text: '', hue })
      t += n.duration
    }
  }
  const voice = nodes.find(n => /旁白|口播|配音|解说/.test(n.title))
  if (voice) {
    clips.push({ id: 'c' + clips.length, track: 'voice', title: voice.title, start: 0, duration: Math.min(voice.duration, t || voice.duration), nodeId: voice.id, volume: 100, fadeIn: 0.2, fadeOut: 0.2, transition: '硬切', text: voice.prompt, hue: 160 })
    clips.push({ id: 'c' + clips.length, track: 'subtitle', title: '字幕', start: 0, duration: Math.min(voice.duration, t || voice.duration), nodeId: voice.id, volume: 100, fadeIn: 0, fadeOut: 0, transition: '硬切', text: voice.prompt, hue: 45 })
  }
  const music = nodes.find(n => /配乐|音乐|BGM/.test(n.title))
  if (music) clips.push({ id: 'c' + clips.length, track: 'music', title: music.title, start: 0, duration: t || music.duration, nodeId: music.id, volume: 32, fadeIn: 0.5, fadeOut: 1, transition: '淡入淡出', text: '', hue: 280 })
  return clips
}
function tpl(id: string, name: string, cat: string, desc: string, hue: number, aspect: string,
  difficulty: Template['difficulty'], specs: NSpec[], pairs: [number, number][]): Template {
  const nodes = buildNodes(specs, aspect)
  return {
    id, name, cat, desc, hue, aspect, difficulty, nodes,
    edges: pairs.map(([a, b], i) => ({ id: 'e' + i, from: 'n' + a, to: 'n' + b })),
    clips: buildClips(nodes, hue),
  }
}
// 管线布局: 文本→分镜→关键帧→视频 主链, 便签/音频在下排
const L = { t: [40, 280], s: [460, 240], i: [880, 240], v: [1300, 240], k: [460, 620], a: [880, 620], m: [1300, 620] } as const
const P = (k: keyof typeof L): [number, number] => [L[k][0], L[k][1]]

export const PRESET_TEMPLATES: Template[] = [
  tpl('t-shortdrama', '短剧 · 雨夜重逢', '短剧', '竖屏连载开篇: 钩子台词、双人对峙、结尾反转留扣', 222, '9:16', '入门', [
    ['text', '剧本梗概', ...P('t'), '便利店店员收到十年前的信，雨夜赴约却发现对方是当年的自己。'],
    ['storyboard', '分镜 1 · 钩子', ...P('s'), '竖屏近景，店员拆信，手微微发抖，雨声渐强。', { duration: 4, shot: '近景' }],
    ['image', '关键帧 · 店员', ...P('i'), '电影感竖屏，暖黄灯光与冷蓝雨幕对比，女孩回头，写实。'],
    ['video', '镜头 1 视频', ...P('v'), '女孩缓慢回头看向镜头，雨丝与街道倒影，克制推镜。', { duration: 5 }],
    ['sticky', '导演备注', ...P('k'), '全片冷蓝 + 暖黄，人物不看镜头，结尾 1 秒黑场留扣。'],
    ['audio', '旁白配音', ...P('a'), '那天雨下得很大，她却记得回头。', { duration: 4 }],
    ['audio', '背景配乐', ...P('m'), '克制钢琴单音，结尾弦乐轻入，不抢旁白。', { duration: 9 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 2], [1, 5], [1, 6]]),
  tpl('t-ad', '广告 · 新品发布 30 秒', '广告', '痛点开场、产品特写、卖点字幕、品牌落版', 190, '16:9', '进阶', [
    ['text', '广告脚本', ...P('t'), '清晨通勤族被续航焦虑困扰，新品一充一周，结尾品牌口号。'],
    ['storyboard', '分镜 1 · 痛点', ...P('s'), '地铁里手机电量告警红闪，主角皱眉，节奏快切。', { duration: 5, shot: '特写' }],
    ['image', '产品关键帧', ...P('i'), '产品悬浮特写，金属质感，冰蓝轮廓光，广告级打光。'],
    ['video', '镜头 1 视频', ...P('v'), '镜头环绕产品一周，电量图标满格亮起。', { duration: 6 }],
    ['sticky', '品牌规范', ...P('k'), '品牌色冰蓝 + 白，落版 Logo 停留 2 秒，口号大字。'],
    ['audio', '旁白配音', ...P('a'), '一充一周，告别续航焦虑。', { duration: 5 }],
    ['audio', '背景配乐', ...P('m'), '轻快电子律动，落版处收束一记重音。', { duration: 12 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 2], [1, 5], [1, 6]]),
  tpl('t-mv', 'MV · 城市夜行', 'MV', '霓虹夜景、节拍切镜、歌词字幕轨', 285, '16:9', '进阶', [
    ['text', '歌词段落', ...P('t'), '主歌: 霓虹把影子拉长，我在凌晨的街口等天亮。'],
    ['storyboard', '分镜 1 · 夜行', ...P('s'), '歌手背影走过霓虹街，镜头低角度跟拍。', { duration: 6, shot: '全景' }],
    ['image', '关键帧 · 霓虹', ...P('i'), '赛博霓虹街景，粉紫与青蓝撞色，湿地面倒影。'],
    ['video', '镜头 1 视频', ...P('v'), '按鼓点切镜，人物转身，霓虹灯牌逐个亮起。', { duration: 6 }],
    ['sticky', '节奏备注', ...P('k'), '切点对齐底鼓，副歌前 0.5 秒抽帧蓄势。'],
    ['audio', '背景配乐', ...P('a'), '合成器浪潮 + 电子鼓，副歌能量抬升。', { duration: 14 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 3], [1, 5]]),
  tpl('t-anim', '动画 · 绘本小狐狸', '动画', '逐页插画、旁白讲故事、温柔转场', 130, '4:3', '入门', [
    ['text', '绘本故事', ...P('t'), '小狐狸捡到一颗星星，决定把它送回天上。'],
    ['storyboard', '分镜 1 · 捡星', ...P('s'), '森林空地，小狐狸低头看发光的星星，水彩质感。', { duration: 5, shot: '全景' }],
    ['image', '关键帧 · 小狐狸', ...P('i'), '水彩绘本风，橙色小狐狸与金色星星，柔和边缘。'],
    ['video', '镜头 1 视频', ...P('v'), '星星光晕呼吸，小狐狸耳朵轻动，画面缓推。', { duration: 5 }],
    ['sticky', '美术备注', ...P('k'), '全片水彩纸纹，色板: 森林绿 + 星星金 + 夜空蓝。'],
    ['audio', '旁白配音', ...P('a'), '那天晚上，小狐狸捡到了一颗星星。', { duration: 5 }],
    ['audio', '背景配乐', ...P('m'), '木琴与竖琴，童话感，音量克制。', { duration: 10 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 2], [1, 5], [1, 6]]),
  tpl('t-doc', '纪录片 · 山村匠人', '纪录片', '长旁白拆段、环境空镜、人物访谈位', 45, '16:9', '专业', [
    ['text', '解说词', ...P('t'), '在海拔两千米的村子，老匠人守着一门快要消失的手艺。'],
    ['storyboard', '分镜 1 · 空镜', ...P('s'), '清晨山雾，村落全景，炊烟缓升，固定机位。', { duration: 7, shot: '全景' }],
    ['image', '关键帧 · 匠人手', ...P('i'), '老人双手特写，木纹与皱纹，侧逆光，纪实摄影。'],
    ['video', '镜头 1 视频', ...P('v'), '刨花缓缓卷落，镜头极慢横移。', { duration: 7 }],
    ['sticky', '纪实备注', ...P('k'), '不摆拍，环境声保留，旁白留白给画面呼吸。'],
    ['audio', '解说配音', ...P('a'), '在海拔两千米的村子，老匠人守着一门快要消失的手艺。', { duration: 7 }],
    ['audio', '背景配乐', ...P('m'), '单把大提琴长音，几乎听不见的铺底。', { duration: 14 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 2], [1, 5], [1, 6]]),
  tpl('t-commerce', '带货 · 口播种草', '带货', '竖屏口播、卖点弹幕字幕、价格锚点', 18, '9:16', '入门', [
    ['text', '口播稿', ...P('t'), '家人们，这个收纳盒我回购三次了，桌面立刻清爽。'],
    ['storyboard', '分镜 1 · 口播', ...P('s'), '主播竖屏半身，手持产品贴近镜头展示。', { duration: 6, shot: '中景' }],
    ['image', '关键帧 · 产品', ...P('i'), '产品与整洁桌面对比图，明亮直播间光线。'],
    ['video', '镜头 1 视频', ...P('v'), '手把杂物逐件放入收纳盒，快进节奏。', { duration: 6 }],
    ['sticky', '转化备注', ...P('k'), '第 3 秒弹价格锚点，结尾引导点击小黄车。'],
    ['audio', '口播配音', ...P('a'), '家人们，这个收纳盒我回购三次了！', { duration: 6 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 2], [1, 5]]),
  tpl('t-knowledge', '知识讲解 · 三分钟讲清', '知识讲解', '问题钩子、图解关键帧、结论卡', 205, '16:9', '进阶', [
    ['text', '讲解稿', ...P('t'), '为什么天空是蓝的？三分钟，用一杯牛奶讲清散射。'],
    ['storyboard', '分镜 1 · 提问', ...P('s'), '讲者面对镜头抛出问题，背景简洁书房。', { duration: 5, shot: '中景' }],
    ['image', '关键帧 · 图解', ...P('i'), '光线散射示意图，蓝光向四周散开，扁平图解风。'],
    ['video', '镜头 1 视频', ...P('v'), '图解元素逐个浮现，箭头动画指向结论。', { duration: 6 }],
    ['sticky', '结构备注', ...P('k'), '钩子→实验→原理→结论，每段不超过 40 秒。'],
    ['audio', '解说配音', ...P('a'), '为什么天空是蓝的？答案藏在一杯牛奶里。', { duration: 6 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 2], [1, 5]]),
  tpl('t-trailer', '短剧 · 悬疑预告', '短剧', '碎切悬念、音效重音、片名落版', 262, '16:9', '专业', [
    ['text', '预告脚本', ...P('t'), '所有人都说她死了，直到监控里出现她的脸。'],
    ['storyboard', '分镜 1 · 监控', ...P('s'), '监控画面雪花噪点，女子抬头直视镜头。', { duration: 3, shot: '特写' }],
    ['image', '关键帧 · 监控脸', ...P('i'), '监控视角，绿灰色调，女子面孔半明半暗。'],
    ['video', '镜头 1 视频', ...P('v'), '画面闪断三次，最后定格在眼睛特写。', { duration: 4 }],
    ['sticky', '剪辑备注', ...P('k'), '每切一记低频重音，片名落版前全静默 0.8 秒。'],
    ['audio', '旁白配音', ...P('a'), '所有人都说她死了。', { duration: 3 }],
    ['audio', '背景配乐', ...P('m'), '低频脉冲与弦乐刮奏，紧张感递进。', { duration: 8 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 3], [1, 5], [1, 6]]),
  tpl('t-food', '广告 · 美食特写', '广告', '蒸汽与拉丝特写、食欲感打光', 28, '9:16', '入门', [
    ['text', '广告脚本', ...P('t'), '深夜放毒: 一碗手作拉面，汤头熬足八小时。'],
    ['storyboard', '分镜 1 · 拉面', ...P('s'), '筷子挑起面条，蒸汽升腾，慢动作。', { duration: 5, shot: '特写' }],
    ['image', '关键帧 · 拉面', ...P('i'), '拉面特写，溏心蛋切面，暖光，食欲感拉满。'],
    ['video', '镜头 1 视频', ...P('v'), '面条拉丝慢动作，汤面油花闪烁。', { duration: 5 }],
    ['sticky', '食欲备注', ...P('k'), '全程暖色，蒸汽必须可见，音效放大吸面声。'],
    ['audio', '旁白配音', ...P('a'), '八小时慢熬，只为这一口。', { duration: 4 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 2], [1, 5]]),
  tpl('t-travel', '纪录片 · 城市漫游', '纪录片', '航拍开场、街景跟拍、旅行旁白', 175, '16:9', '进阶', [
    ['text', '旁白稿', ...P('t'), '这座城市的清晨，从一碗热气腾腾的早餐开始。'],
    ['storyboard', '分镜 1 · 航拍', ...P('s'), '航拍老城屋顶，晨光斜照，镜头缓推。', { duration: 6, shot: '全景' }],
    ['image', '关键帧 · 街景', ...P('i'), '老街早餐摊，蒸汽与人流，纪实暖色。'],
    ['video', '镜头 1 视频', ...P('v'), '跟拍穿过人群，停在摊主笑脸。', { duration: 6 }],
    ['sticky', '漫游备注', ...P('k'), '节奏舒缓，环境声与旁白交替，不堆景点。'],
    ['audio', '解说配音', ...P('a'), '这座城市的清晨，从一碗早餐开始。', { duration: 6 }],
    ['audio', '背景配乐', ...P('m'), '原声吉他指弹，轻快不抢戏。', { duration: 12 }],
  ], [[0, 1], [1, 2], [2, 3], [4, 1], [4, 2], [1, 5], [1, 6]]),
]

export const templateDuration = (t: Template) =>
  t.clips.filter(c => c.track === 'video').reduce((m, c) => Math.max(m, c.start + c.duration), 0)

/** 实例化模板为项目数据（新 id、按默认渠道赋模型） */
export function instantiateTemplate(t: Template, defaults: Defaults): Omit<Project, 'id' | 'updatedAt'> {
  const idMap = new Map<string, string>()
  const nodes = t.nodes.map(n => {
    const id = uid(); idMap.set(n.id, id)
    const ch = channelFor(defaults, nodeKind(n.type))
    return { ...structuredClone(n), id, providerId: ch.providerId, model: ch.model, status: 'idle' as const }
  })
  const edges = t.edges.map(e => ({ id: uid(), from: idMap.get(e.from)!, to: idMap.get(e.to)! }))
    .filter(e => e.from && e.to)
  const clips = t.clips.map(c => ({ ...c, id: uid(), nodeId: idMap.get(c.nodeId) ?? '' }))
  return { name: t.name, hue: t.hue, nodes, edges, clips }
}

/** 当前项目存为我的模板（深拷贝、清生成状态） */
export function projectToTemplate(p: Project, name: string): Template {
  const nodes = structuredClone(p.nodes).map(n => ({ ...n, status: 'idle' as const }))
  const aspect = nodes.find(n => n.type === 'video' || n.type === 'image')?.aspect ?? '16:9'
  return {
    id: 'mine-' + uid(), name, cat: '我的模板', desc: `由项目「${p.name}」保存`, hue: p.hue,
    aspect, difficulty: '进阶', mine: true, nodes,
    edges: structuredClone(p.edges), clips: structuredClone(p.clips),
  }
}

/* ================= 素材库 ================= */
export const ASSET_CATS = ['全部', '角色', '场景', '道具', '风格', '提示词', '收藏', '我的素材'] as const
export interface Asset {
  id: string; name: string; cat: string; desc: string; hue: number; icon: string
  prompt: string; nodeType: NodeType; imageUrl?: string; mine?: boolean
}
const asset = (id: string, name: string, cat: string, desc: string, hue: number, icon: string, prompt: string, nodeType: NodeType = 'image'): Asset =>
  ({ id, name, cat, desc, hue, icon, prompt, nodeType })

export const PRESET_ASSETS: Asset[] = [
  asset('a-char-1', '雨夜店员', '角色', '年轻女性，奶油色针织开衫，透明雨伞', 222, '◉', '年轻东亚女性，奶油色针织开衫，撑透明雨伞，雨夜回头，半写实 3D CG，角色设定一致。'),
  asset('a-char-2', '老匠人', '角色', '银发老人，粗布围裙，手部特写友好', 45, '◉', '银发老匠人，粗布围裙，双手布满老茧，侧逆光，纪实摄影质感。'),
  asset('a-char-3', '小狐狸', '角色', '橙色幼狐，水彩绘本风', 28, '◉', '橙色小狐狸幼崽，大耳朵，水彩绘本风，柔和边缘，角色三视图一致。'),
  asset('a-char-4', '都市主播', '角色', '竖屏口播半身，亲和力笑容', 18, '◉', '都市女性主播，竖屏半身构图，明亮直播间光线，亲和力笑容。'),
  asset('a-scene-1', '雨夜便利店', '场景', '暖黄灯光 + 冷蓝雨幕，街道倒影', 215, '▦', '雨夜便利店外景，暖黄灯光溢出，冷蓝雨幕，湿街道倒影，电影感。'),
  asset('a-scene-2', '霓虹老街', '场景', '粉紫青蓝撞色，湿地面倒影', 285, '▦', '霓虹老街夜景，粉紫与青蓝撞色，湿地面倒影，赛博氛围。'),
  asset('a-scene-3', '山村清晨', '场景', '山雾、炊烟、石板路', 150, '▦', '山村清晨全景，山雾缭绕，炊烟缓升，石板路，纪实暖色。'),
  asset('a-scene-4', '极简直播间', '场景', '浅色背景，产品展示台', 190, '▦', '极简直播间，浅色背景，中央产品展示台，柔光均匀。'),
  asset('a-prop-1', '十年前的信', '道具', '泛黄信封，雨水晕开的字迹', 40, '✉', '泛黄旧信封特写，雨水晕开手写字迹，浅景深，情绪道具。'),
  asset('a-prop-2', '透明雨伞', '道具', '雨滴挂满伞面，透光', 205, '☂', '透明雨伞特写，雨滴挂满伞面，背景暖光透过伞面。'),
  asset('a-prop-3', '发光星星', '道具', '金色五角星，呼吸光晕', 50, '★', '金色发光五角星道具，光晕呼吸，绘本动画质感。'),
  asset('a-prop-4', '手作拉面', '道具', '蒸汽、溏心蛋、拉丝', 28, '♨', '手作拉面特写，蒸汽升腾，溏心蛋切面，面条拉丝，食欲感。'),
  asset('a-style-1', '电影感冷暖对比', '风格', '冷蓝环境 + 暖黄主体光', 222, '◐', '电影感，冷蓝环境光与暖黄主体光对比，浅景深，写实，克制运镜。', 'sticky'),
  asset('a-style-2', '半写实 3D CG', '风格', '细腻材质，柔和体积光', 258, '◐', '半写实 3D CG，细腻材质，柔和体积光，画面干净，高级感。', 'sticky'),
  asset('a-style-3', '水彩绘本', '风格', '纸纹、柔和边缘、低饱和', 130, '◐', '水彩绘本风，纸纹质感，柔和边缘，低饱和色板，留白呼吸。', 'sticky'),
  asset('a-style-4', '纪实摄影', '风格', '自然光、真实颗粒、不摆拍', 45, '◐', '纪实摄影，自然光，真实胶片颗粒，不摆拍，环境声保留。', 'sticky'),
  asset('a-prompt-1', '回头镜头', '提示词', '人物缓慢回头看向镜头', 265, '✎', '人物缓慢回头看向镜头，雨丝与街道倒影，克制推镜，情绪克制。', 'video'),
  asset('a-prompt-2', '产品环绕', '提示词', '镜头环绕产品一周', 190, '✎', '镜头环绕产品一周，金属质感，轮廓光扫过，广告级打光。', 'video'),
  asset('a-prompt-3', '旁白开场', '提示词', '一句钩子旁白', 160, '✎', '那天雨下得很大，她却记得回头。', 'audio'),
  asset('a-prompt-4', '配乐铺底', '提示词', '克制钢琴弦乐', 280, '✎', '克制的钢琴与弦乐铺底，情绪递进，不抢旁白，结尾收束。', 'audio'),
]

/* ================= 本地持久化 ================= */
const LIB_LS = 'ai-canvas-library-v1'
export interface LibStore { myTemplates: Template[]; myAssets: Asset[]; favTemplates: string[]; favAssets: string[] }
export function loadLib(): LibStore {
  try {
    const s = JSON.parse(localStorage.getItem(LIB_LS) ?? 'null')
    if (s && Array.isArray(s.myTemplates) && Array.isArray(s.myAssets)) {
      return {
        myTemplates: s.myTemplates, myAssets: s.myAssets,
        favTemplates: Array.isArray(s.favTemplates) ? s.favTemplates : [],
        favAssets: Array.isArray(s.favAssets) ? s.favAssets : [],
      }
    }
  } catch { /* fallthrough */ }
  return { myTemplates: [], myAssets: [], favTemplates: [], favAssets: [] }
}
export function saveLib(s: LibStore): boolean {
  try { localStorage.setItem(LIB_LS, JSON.stringify(s)); return true } catch { return false }
}
