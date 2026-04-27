/// <reference types="vite/client" />

import type {
  ExportRequirementsToDownloadsPayload,
  ExportRequirementsToDownloadsResult,
  LlmRequest,
  ParsedMessage,
  TranscriptRef,
} from './types'

declare global {
  interface Window {
    api: {
      defaultProjectsRoot: () => Promise<string>
      discover: (projectsRoot: string) => Promise<TranscriptRef[]>
      readTranscript: (transcriptPath: string) => Promise<ParsedMessage[]>
      /** 仅允许读取用户主目录 `.cursor` 下的图片文件，返回 data URL */
      readImageDataUrl: (imagePath: string) => Promise<string | null>
      resolveAgentDisplayNames: (payload: {
        transcriptPaths: string[]
        llm?: import('./types').LlmSettings
        locale?: import('./types').AppLocale
      }) => Promise<Record<string, string>>
      pickProjectsRoot: () => Promise<string | null>
      llm: (req: LlmRequest) => Promise<string>
      fetchOpenRouterModels: () => Promise<
        Array<{ id: string; name: string; created: number; provider: string }>
      >
      exportRequirementsToDownloads: (
        payload: ExportRequirementsToDownloadsPayload,
      ) => Promise<ExportRequirementsToDownloadsResult>
      getSystemLocale: () => Promise<string>
    }
  }
}

export {}
