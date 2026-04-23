/// <reference types="vite/client" />

import type { LlmRequest, ParsedMessage, TranscriptRef } from './types'

declare global {
  interface Window {
    api: {
      defaultProjectsRoot: () => Promise<string>
      discover: (projectsRoot: string) => Promise<TranscriptRef[]>
      readTranscript: (transcriptPath: string) => Promise<ParsedMessage[]>
      pickProjectsRoot: () => Promise<string | null>
      llm: (req: LlmRequest) => Promise<string>
    }
  }
}

export {}
