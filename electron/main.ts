import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { resolveLocaleFromTag } from '../src/locale/resolve'
import { coreMessages } from '../src/messages/electronCore'
import type { AppLocale } from '../src/types'
import { callOpenAICompatibleChat } from './llm'
import { parseTranscriptJsonl } from './parseTranscript'
import { resolveAgentDisplayNames } from './composerNames'
import { fetchOpenRouterModels } from './openrouter'
import { discoverTranscripts } from './scan'
import { exportRequirementsToDownloads } from './exportRequirements'
import type { AgentRequirementsExportPayload } from '../src/types'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const IMAGE_EXT_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
}

const MAX_IMAGE_BYTES = 18 * 1024 * 1024

function isPathUnderDir(filePath: string, dir: string): boolean {
  const f = path.resolve(filePath)
  const d = path.resolve(dir)
  if (f === d) return true
  const sep = path.sep
  return f.startsWith(d.endsWith(sep) ? d : d + sep)
}

async function readImageDataUrlIfAllowed(absPath: string): Promise<string | null> {
  if (typeof absPath !== 'string' || !absPath.trim()) return null
  const resolved = path.resolve(absPath.trim())
  const underCursor = isPathUnderDir(resolved, path.join(app.getPath('home'), '.cursor'))
  if (!underCursor) return null
  const st = await stat(resolved).catch(() => null)
  if (!st?.isFile() || st.size > MAX_IMAGE_BYTES) return null
  const ext = path.extname(resolved).toLowerCase()
  const mime = IMAGE_EXT_MIME[ext]
  if (!mime) return null
  const buf = await readFile(resolved)
  return `data:${mime};base64,${buf.toString('base64')}`
}

let mainWindow: BrowserWindow | null = null

function createWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.focus()
    return
  }

  const t = coreMessages(resolveLocaleFromTag(app.getLocale()))
  const win = new BrowserWindow({
    title: t.appTitle,
    width: 1320,
    height: 860,
    backgroundColor: '#f4f6f9',
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  mainWindow = win
  win.on('closed', () => {
    mainWindow = null
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

const IPC_CHANNELS = [
  'defaultProjectsRoot',
  'discover',
  'readTranscript',
  'readImageDataUrl',
  'resolveAgentDisplayNames',
  'pickProjectsRoot',
  'llm',
  'fetchOpenRouterModels',
  'exportRequirementsToDownloads',
  'getSystemLocale',
] as const

function registerIpcHandlers(): void {
  for (const ch of IPC_CHANNELS) {
    ipcMain.removeHandler(ch)
  }

  ipcMain.handle('defaultProjectsRoot', async () => {
    return path.join(app.getPath('home'), '.cursor', 'projects')
  })

  ipcMain.handle('discover', async (_e, projectsRoot: string) => {
    if (typeof projectsRoot !== 'string' || !projectsRoot.trim()) return []
    return discoverTranscripts(projectsRoot.trim())
  })

  ipcMain.handle('readTranscript', async (_e, transcriptPath: string) => {
    if (typeof transcriptPath !== 'string' || !transcriptPath.trim()) return []
    const raw = await readFile(transcriptPath, 'utf8')
    return parseTranscriptJsonl(raw)
  })

  ipcMain.handle('readImageDataUrl', async (_e, imagePath: string) => {
    return readImageDataUrlIfAllowed(imagePath)
  })

  ipcMain.handle('resolveAgentDisplayNames', async (_e, payload: unknown) => {
    const p = payload as { transcriptPaths?: unknown; llm?: unknown; locale?: unknown }
    const paths = Array.isArray(p.transcriptPaths)
      ? p.transcriptPaths.filter((x): x is string => typeof x === 'string' && !!x.trim())
      : []
    const llm = p.llm as import('../src/types').LlmSettings | undefined
    const loc: AppLocale = p.locale === 'zh' || p.locale === 'en' ? p.locale : resolveLocaleFromTag(app.getLocale())
    return resolveAgentDisplayNames(paths, llm, loc)
  })

  ipcMain.handle('getSystemLocale', () => app.getLocale())

  ipcMain.handle('pickProjectsRoot', async () => {
    const dlgT = coreMessages(resolveLocaleFromTag(app.getLocale()))
    const r = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: dlgT.pickProjectsTitle,
    })
    if (r.canceled || !r.filePaths[0]) return null
    return r.filePaths[0]
  })

  ipcMain.handle('llm', async (_e, req: unknown) => {
    return callOpenAICompatibleChat(req)
  })

  ipcMain.handle('fetchOpenRouterModels', async () => {
    return fetchOpenRouterModels()
  })

  ipcMain.handle('exportRequirementsToDownloads', async (_e, payload: unknown) => {
    const p = payload as { projectId?: unknown; agents?: unknown; locale?: unknown }
    const loc: AppLocale = p.locale === 'zh' || p.locale === 'en' ? p.locale : resolveLocaleFromTag(app.getLocale())
    const m = coreMessages(loc)
    if (typeof p.projectId !== 'string' || !p.projectId.trim()) {
      throw new Error(m.exportMissingProject)
    }
    if (!Array.isArray(p.agents)) {
      throw new Error(m.exportMissingAgents)
    }
    return exportRequirementsToDownloads(
      p.projectId.trim(),
      p.agents as AgentRequirementsExportPayload[],
      loc,
    )
  })
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0]
    if (w) {
      if (w.isMinimized()) w.restore()
      w.focus()
    }
  })

  app.whenReady().then(() => {
    registerIpcHandlers()
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
