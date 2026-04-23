export type ViewMode = 'user' | 'assistant' | 'all'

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
