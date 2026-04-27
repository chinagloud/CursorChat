export type ChatBlockKind = 'text' | 'tool_use' | 'other'

export interface ChatBlock {
  kind: ChatBlockKind
  text?: string
  toolName?: string
  toolInput?: unknown
}

export interface ParsedMessage {
  index: number
  role: 'user' | 'assistant' | 'unknown'
  blocks: ChatBlock[]
  /** 用于展示与复制；用户消息会尽量去掉 `<user_query>` 包裹 */
  displayText: string
  /** Cursor 将粘贴图保存到工作区后，在 `<image_files>` 中列出的绝对路径（仅用户消息） */
  userImagePaths?: string[]
}

export interface TranscriptRef {
  projectId: string
  agentId: string
  transcriptPath: string
  /** 用于跨 Agent 排序：较新的文件在需求冲突时优先 */
  mtimeMs: number
}

export interface LlmSettings {
  baseUrl: string
  apiKey: string
  model: string
}

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** 与主进程/导出使用的 UI 语言一致，用于系统提示、错误等字符串 */
export type AppLocale = 'en' | 'zh'

export interface LlmRequest {
  settings: LlmSettings
  messages: LlmChatMessage[]
  temperature?: number
  /** 传给 API 的 `max_tokens`；省略时由主进程使用保守默认，避免供应商默认预留过大输出占用上下文 */
  maxTokens?: number
  /** 界面语言，用于主进程内错误、验证提示等（与 i18n 选中的语言一致） */
  uiLocale?: AppLocale
}

/** 导出到「下载」时每个 Agent 子目录的内容 */
export interface RequirementsImageCopy {
  sourcePath: string
  destFileName: string
}

export interface AgentRequirementsExportPayload {
  agentId: string
  /** 有内容则只写 需求总结.md（不写用户原话与图片） */
  summaryMarkdown: string | null
  /** 无 AI 总结或回退时写入 用户原话.md */
  userCorpusMarkdown: string
  images: RequirementsImageCopy[]
}

export interface ExportRequirementsToDownloadsPayload {
  projectId: string
  agents: AgentRequirementsExportPayload[]
  /** 导出说明、部分文件名、路径提示的语言 */
  locale?: AppLocale
}

/** `exportRequirementsToDownloads` 返回值 */
export interface ExportRequirementsToDownloadsResult {
  /** 经 realpath 解析后的导出根目录（可能与「下载」下显示名一致） */
  rootPath: string
  /** 系统登记的「下载」目录（app.getPath("downloads")），供对照 */
  downloadsRoot: string
  /** 实际在其下创建根文件夹的父目录（若下载不可写则为「文档」或应用数据） */
  exportParentResolved: string
  /** 为何未使用下载等说明 */
  exportLocationNote: string
  /** 每次导出后写入的路径记录文件，便于在资源管理器中打开应用数据目录查找 */
  lastExportPointerFile: string
}
