import { contextBridge, ipcRenderer } from 'electron'
import type {
  ExportRequirementsToDownloadsPayload,
  ExportRequirementsToDownloadsResult,
  LlmRequest,
  ParsedMessage,
  TranscriptRef,
} from '../src/types'

export const api = {
  defaultProjectsRoot: () =>
    ipcRenderer.invoke('defaultProjectsRoot') as Promise<string>,
  discover: (projectsRoot: string) =>
    ipcRenderer.invoke('discover', projectsRoot) as Promise<TranscriptRef[]>,
  readTranscript: (transcriptPath: string) =>
    ipcRenderer.invoke('readTranscript', transcriptPath) as Promise<ParsedMessage[]>,
  readImageDataUrl: (imagePath: string) =>
    ipcRenderer.invoke('readImageDataUrl', imagePath) as Promise<string | null>,
  resolveAgentDisplayNames: (payload: {
    transcriptPaths: string[]
    llm?: import('../src/types').LlmSettings
    locale?: import('../src/types').AppLocale
  }) => ipcRenderer.invoke('resolveAgentDisplayNames', payload) as Promise<Record<string, string>>,
  pickProjectsRoot: () => ipcRenderer.invoke('pickProjectsRoot') as Promise<string | null>,
  llm: (req: LlmRequest) => ipcRenderer.invoke('llm', req) as Promise<string>,
  fetchOpenRouterModels: () =>
    ipcRenderer.invoke('fetchOpenRouterModels') as Promise<
      Array<{ id: string; name: string; created: number; provider: string }>
    >,
  exportRequirementsToDownloads: (payload: ExportRequirementsToDownloadsPayload) =>
    ipcRenderer.invoke('exportRequirementsToDownloads', payload) as Promise<ExportRequirementsToDownloadsResult>,
  getSystemLocale: () => ipcRenderer.invoke('getSystemLocale') as Promise<string>,
}

contextBridge.exposeInMainWorld('api', api)

export type ExposedApi = typeof api
