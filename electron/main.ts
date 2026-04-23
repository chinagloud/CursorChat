import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { callOpenAICompatibleChat } from './llm'
import { parseTranscriptJsonl } from './parseTranscript'
import { discoverTranscripts } from './scan'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function createWindow() {
  const win = new BrowserWindow({
    title: 'Cursor 对话记录检视',
    width: 1320,
    height: 860,
    webPreferences: {
      preload: path.join(__dirname, 'preload.mjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

app.whenReady().then(() => {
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

  ipcMain.handle('pickProjectsRoot', async () => {
    const r = await dialog.showOpenDialog({
      properties: ['openDirectory'],
      title: '选择 Cursor projects 目录（通常为 .cursor/projects）',
    })
    if (r.canceled || !r.filePaths[0]) return null
    return r.filePaths[0]
  })

  ipcMain.handle('llm', async (_e, req: unknown) => {
    return callOpenAICompatibleChat(req as import('../src/types').LlmRequest)
  })

  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
