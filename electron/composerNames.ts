import { createRequire } from 'node:module'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Database, SqlJsStatic } from 'sql.js'
import type { AppLocale, LlmSettings } from '../src/types'
import { coreMessages } from '../src/messages/electronCore'
import { getCursorGlobalVscdbPath, getCursorWorkspaceStorageRoot } from './cursorPaths'
import { callOpenAICompatibleChat } from './llm'
import { readFirstNUserDisplayTexts } from './readEarlyUsers'

const require = createRequire(import.meta.url)

let sqlJsPromise: Promise<SqlJsStatic> | null = null

async function loadSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    sqlJsPromise = (async () => {
      const initSqlJs = (await import('sql.js')).default
      try {
        return await initSqlJs()
      } catch {
        const pkgRoot = path.dirname(require.resolve('sql.js/package.json'))
        const wasmBinary = await readFile(path.join(pkgRoot, 'dist', 'sql-wasm.wasm'))
        return await initSqlJs({ wasmBinary })
      }
    })()
  }
  return sqlJsPromise
}

function decodeCell(v: unknown): string | null {
  if (v == null) return null
  if (typeof v === 'string') return v
  if (v instanceof Uint8Array) return new TextDecoder('utf-8', { fatal: false }).decode(v)
  if (Buffer.isBuffer(v)) return v.toString('utf8')
  return String(v)
}

function nameFromComposerDataJson(jsonText: string): string | null {
  try {
    const j = JSON.parse(jsonText) as { name?: unknown }
    const n = typeof j.name === 'string' ? j.name.trim() : ''
    return n || null
  } catch {
    return null
  }
}

function deriveReadableTitle(displayText: string, maxLen = 56): string {
  const oneLine = displayText.replace(/\s+/g, ' ').trim()
  if (!oneLine) return ''
  if (oneLine.length <= maxLen) return oneLine
  return `${oneLine.slice(0, maxLen - 1)}…`
}

export function composerIdFromTranscriptPath(transcriptPath: string): string {
  return path.basename(transcriptPath, '.jsonl')
}

function mergeComposerHeadersJson(text: string, into: Map<string, string>) {
  try {
    const j = JSON.parse(text) as {
      allComposers?: Array<{ composerId?: string; name?: string }>
    }
    for (const c of j.allComposers ?? []) {
      const id = typeof c.composerId === 'string' ? c.composerId : ''
      const name = typeof c.name === 'string' ? c.name.trim() : ''
      if (id && name && !into.has(id)) into.set(id, name)
    }
  } catch {
    // ignore
  }
}

function mergeWorkspaceComposerDataJson(text: string, into: Map<string, string>) {
  try {
    const j = JSON.parse(text) as {
      allComposers?: Array<{ composerId?: string; name?: string }>
    }
    for (const c of j.allComposers ?? []) {
      const id = typeof c.composerId === 'string' ? c.composerId : ''
      const name = typeof c.name === 'string' ? c.name.trim() : ''
      if (id && name && !into.has(id)) into.set(id, name)
    }
  } catch {
    // ignore
  }
}

async function openDbFromPath(dbPath: string): Promise<Database | null> {
  try {
    const buf = await readFile(dbPath)
    const SQL = await loadSqlJs()
    return new SQL.Database(buf)
  } catch {
    return null
  }
}

/** 从全局 state.vscdb 解析 Cursor 官方会话名（composerData / composerHeaders） */
async function loadNamesFromGlobalDb(composerIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  const dbPath = getCursorGlobalVscdbPath()
  const db = await openDbFromPath(dbPath)
  if (!db) return map

  try {
    const stmt = db.prepare('SELECT value FROM cursorDiskKV WHERE key = ?')
    for (const id of composerIds) {
      try {
        stmt.bind([`composerData:${id}`])
        if (stmt.step()) {
          const raw = decodeCell(stmt.get()[0])
          if (raw) {
            const n = nameFromComposerDataJson(raw)
            if (n) map.set(id, n)
          }
        }
      } catch {
        // ignore per id
      } finally {
        try {
          stmt.reset()
        } catch {
          // ignore
        }
      }
    }
    stmt.free()

    try {
      const st2 = db.prepare("SELECT value FROM ItemTable WHERE key = 'composer.composerHeaders'")
      if (st2.step()) {
        const raw = decodeCell(st2.get()[0])
        if (raw) mergeComposerHeadersJson(raw, map)
      }
      st2.free()
    } catch {
      // ignore
    }
  } finally {
    db.close()
  }
  return map
}

/** 扫描各 workspace 的 state.vscdb（Cursor 2.x / 迁移残留）中的 allComposers */
async function loadNamesFromWorkspaceDbs(): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  const root = getCursorWorkspaceStorageRoot()
  let entries: import('node:fs').Dirent[]
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return map
  }

  const SQL = await loadSqlJs()
  for (const e of entries) {
    if (!e.isDirectory()) continue
    const dbPath = path.join(root, e.name, 'state.vscdb')
    const buf = await readFile(dbPath).catch(() => null)
    if (!buf) continue
    let db: Database | null = null
    try {
      db = new SQL.Database(buf)
      const st = db.prepare("SELECT value FROM ItemTable WHERE key = 'composer.composerData'")
      if (st.step()) {
        const raw = decodeCell(st.get()[0])
        if (raw) mergeWorkspaceComposerDataJson(raw, map)
      }
      st.free()
    } catch {
      // skip corrupt
    } finally {
      db?.close()
    }
  }
  return map
}

async function generateTitleFromEarlyUsers(
  users: string[],
  llm: LlmSettings,
  locale: AppLocale,
): Promise<string | null> {
  if (!users.length) return null
  const m = coreMessages(locale)
  const body = users
    .map((u, i) => (locale === 'zh' ? `【${i + 1}】\n${u}` : `[${i + 1}]\n${u}`))
    .join('\n\n---\n\n')
  const text = await callOpenAICompatibleChat({
    settings: llm,
    messages: [
      {
        role: 'system',
        content: m.sessionTitleLlm,
      },
      {
        role: 'user',
        content: m.sessionUserPrefix(body),
      },
    ],
    temperature: 0.25,
    maxTokens: 256,
    uiLocale: locale,
  })
  return sanitizeTitle(text)
}

function sanitizeTitle(s: string): string | null {
  let t = s.replace(/\r/g, '').split('\n')[0].trim()
  t = t.replace(/^[\s"'「『]+|[\s"'」』]+$/g, '').trim()
  if (t.length > 64) t = `${t.slice(0, 63)}…`
  return t || null
}

/**
 * 按 transcript 路径返回展示名：优先 Cursor DB 中的官方名称；否则可选 LLM 根据最早 3 条用户发言命名；再否则首条用户摘要。
 */
export async function resolveAgentDisplayNames(
  transcriptPaths: string[],
  llm: LlmSettings | undefined,
  locale: AppLocale = 'en',
): Promise<Record<string, string>> {
  const paths = [...new Set(transcriptPaths.filter((p) => typeof p === 'string' && p.trim()))]
  const out: Record<string, string> = {}
  if (!paths.length) return out

  const ids = [...new Set(paths.map(composerIdFromTranscriptPath))]

  const fromGlobal = await loadNamesFromGlobalDb(ids)
  const fromWorkspaces = await loadNamesFromWorkspaceDbs()

  for (const tp of paths) {
    const id = composerIdFromTranscriptPath(tp)
    const n = fromGlobal.get(id) ?? fromWorkspaces.get(id)
    if (n) out[tp] = n
  }

  const missing = paths.filter((p) => !out[p])
  const m = coreMessages(locale)
  if (missing.length && llm?.apiKey?.trim()) {
    for (const tp of missing) {
      try {
        const users = await readFirstNUserDisplayTexts(tp, 3)
        if (users.length) {
          const title = await generateTitleFromEarlyUsers(users, llm, locale)
          if (title) out[tp] = title
        }
      } catch {
        // ignore per file
      }
    }
  }

  for (const tp of paths) {
    if (out[tp]) continue
    try {
      const first = await readFirstNUserDisplayTexts(tp, 1)
      if (first[0]) out[tp] = deriveReadableTitle(first[0])
      else out[tp] = m.sessionFallback(composerIdFromTranscriptPath(tp).slice(0, 8))
    } catch {
      out[tp] = m.sessionFallback(composerIdFromTranscriptPath(tp).slice(0, 8))
    }
  }

  return out
}
