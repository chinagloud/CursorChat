import { homedir } from 'node:os'
import path from 'node:path'

/** Cursor IDE 用户数据下的 `User` 目录（含 globalStorage / workspaceStorage） */
export function getCursorUserRoot(): string {
  if (process.platform === 'win32') {
    const base = process.env.APPDATA
    if (!base) return ''
    return path.join(base, 'Cursor', 'User')
  }
  if (process.platform === 'darwin') {
    return path.join(homedir(), 'Library', 'Application Support', 'Cursor', 'User')
  }
  return path.join(homedir(), '.config', 'Cursor', 'User')
}

export function getCursorGlobalVscdbPath(): string {
  return path.join(getCursorUserRoot(), 'globalStorage', 'state.vscdb')
}

export function getCursorWorkspaceStorageRoot(): string {
  return path.join(getCursorUserRoot(), 'workspaceStorage')
}
