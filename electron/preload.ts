import { contextBridge, ipcRenderer } from 'electron'
import type { LlmRequest, ParsedMessage, TranscriptRef } from '../src/types'

export const api = {
  defaultProjectsRoot: () =>
    ipcRenderer.invoke('defaultProjectsRoot') as Promise<string>,
  discover: (projectsRoot: string) =>
    ipcRenderer.invoke('discover', projectsRoot) as Promise<TranscriptRef[]>,
  readTranscript: (transcriptPath: string) =>
    ipcRenderer.invoke('readTranscript', transcriptPath) as Promise<ParsedMessage[]>,
  pickProjectsRoot: () => ipcRenderer.invoke('pickProjectsRoot') as Promise<string | null>,
  llm: (req: LlmRequest) => ipcRenderer.invoke('llm', req) as Promise<string>,
}

contextBridge.exposeInMainWorld('api', api)

export type ExposedApi = typeof api
