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

export interface LlmRequest {
  settings: LlmSettings
  messages: LlmChatMessage[]
  temperature?: number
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
}

/** `exportRequirementsToDownloads` 返回值 */
export interface ExportRequirementsToDownloadsResult {
  /** 经 realpath 解析后的导出根目录（可能与「下载」下显示名一致） */
  rootPath: string
  /** 系统「下载」根目录，可能与 C:\\Users\\…\\Downloads 不同（如 OneDrive 重定向） */
  downloadsRoot: string
}
