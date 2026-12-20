// 预置供应商目录：按供应商名称列，不按文本/图片/视频/音频模态分组。
// 一个供应商可以同时支持多种模态，也可以只支持文本；模型在渠道分组内逐个添加并标注用途，
// 四类默认模型渠道在设置「偏好」中分别指定（textModel / imageModel / videoModel / audioModel）。
// baseUrl 为各供应商公开 API 入口，个别供应商（如 Pika、ComfyUI 本地服务）需按其官方文档或本地部署核对后修改。
export type ChannelSponsor = {
    id: string;
    name: string;
    description: string;
    baseUrl: string;
    website: string;
    logo: string;
};

export const channelSponsors: ChannelSponsor[] = [
    { id: "openai", name: "OpenAI", description: "文本、图片、音频等多模态 API", baseUrl: "https://api.openai.com", website: "https://platform.openai.com", logo: "" },
    { id: "anthropic", name: "Anthropic Claude", description: "Claude 文本与多模态 API", baseUrl: "https://api.anthropic.com", website: "https://console.anthropic.com", logo: "" },
    { id: "gemini", name: "Google Gemini", description: "Gemini 文本、图片、视频 API", baseUrl: "https://generativelanguage.googleapis.com", website: "https://aistudio.google.com", logo: "" },
    { id: "deepseek", name: "DeepSeek", description: "DeepSeek 文本 API", baseUrl: "https://api.deepseek.com", website: "https://platform.deepseek.com", logo: "" },
    { id: "qwen", name: "通义千问", description: "通义千问文本与万相图片、视频 API", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode", website: "https://bailian.console.aliyun.com", logo: "" },
    { id: "kimi", name: "Kimi", description: "Kimi 文本与多模态 API", baseUrl: "https://api.moonshot.cn", website: "https://platform.moonshot.cn", logo: "" },
    { id: "doubao", name: "豆包/火山引擎", description: "豆包文本、图片、视频 API（火山方舟）", baseUrl: "https://ark.cn-beijing.volces.com", website: "https://console.volcengine.com/ark", logo: "" },
    { id: "seedance", name: "即梦 Seedance", description: "即梦 Seedance 视频生成 API（火山方舟）", baseUrl: "https://ark.cn-beijing.volces.com", website: "https://console.volcengine.com/ark", logo: "" },
    { id: "kling", name: "可灵 Kling", description: "可灵视频生成 API，需已签发的 JWT", baseUrl: "https://api.klingai.com", website: "https://klingai.com", logo: "" },
    { id: "minimax", name: "MiniMax", description: "海螺视频、语音与文本 API", baseUrl: "https://api.minimaxi.com", website: "https://platform.minimaxi.com", logo: "" },
    { id: "runway", name: "Runway", description: "Runway 视频生成 API", baseUrl: "https://api.dev.runwayml.com", website: "https://dev.runwayml.com", logo: "" },
    { id: "pika", name: "Pika", description: "Pika 视频生成 API，地址以官方文档为准", baseUrl: "https://api.pika.art", website: "https://pika.art", logo: "" },
    { id: "luma", name: "Luma", description: "Luma Dream Machine 视频 API", baseUrl: "https://api.lumalabs.ai", website: "https://lumalabs.ai", logo: "" },
    { id: "fal", name: "fal.ai", description: "图片、视频等多模型聚合 API", baseUrl: "https://fal.run", website: "https://fal.ai", logo: "" },
    { id: "replicate", name: "Replicate", description: "开源模型聚合 API", baseUrl: "https://api.replicate.com", website: "https://replicate.com", logo: "" },
    { id: "comfyui", name: "ComfyUI", description: "本地 ComfyUI 服务，默认 127.0.0.1:8188", baseUrl: "http://127.0.0.1:8188", website: "https://github.com/comfyanonymous/ComfyUI", logo: "" },
    { id: "elevenlabs", name: "ElevenLabs", description: "语音合成与音频 API", baseUrl: "https://api.elevenlabs.io", website: "https://elevenlabs.io", logo: "" },
];
