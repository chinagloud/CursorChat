import type { ChatBlock, ParsedMessage } from '../src/types'

interface RawContentPart {
  type?: string
  text?: string
  name?: string
  input?: unknown
}

interface RawMessage {
  content?: RawContentPart[]
}

interface RawLine {
  role?: string
  message?: RawMessage
}

function stripUserQueryTags(text: string): string {
  const m = text.match(/<user_query>\s*([\s\S]*?)\s*<\/user_query>/i)
  if (m) return m[1].trim()
  return text.trim()
}

/** Cursor 用户消息里 `<image_files>` 下列出的 `1. C:\\...png` 路径 */
export function extractUserImagePathsFromCursorContent(text: string): string[] {
  const m = text.match(/<image_files>\s*([\s\S]*?)\s*<\/image_files>/i)
  if (!m) return []
  const paths: string[] = []
  for (const line of m[1].split(/\r?\n/)) {
    const trimmed = line.trim()
    const num = trimmed.match(/^\d+\.\s+(.+)$/)
    if (num) paths.push(num[1].trim())
  }
  return [...new Set(paths)]
}

function parseContentParts(parts: RawContentPart[] | undefined): ChatBlock[] {
  if (!parts || !Array.isArray(parts)) return []
  const blocks: ChatBlock[] = []
  for (const p of parts) {
    if (p.type === 'text' && typeof p.text === 'string') {
      blocks.push({ kind: 'text', text: p.text })
    } else if (p.type === 'tool_use' && typeof p.name === 'string') {
      blocks.push({ kind: 'tool_use', toolName: p.name, toolInput: p.input })
    } else {
      blocks.push({ kind: 'other' })
    }
  }
  return blocks
}

function blocksToDisplayText(role: string, blocks: ChatBlock[]): string {
  const chunks: string[] = []
  for (const b of blocks) {
    if (b.kind === 'text' && b.text) chunks.push(b.text)
    if (b.kind === 'tool_use' && b.toolName) {
      const input =
        b.toolInput === undefined
          ? ''
          : typeof b.toolInput === 'string'
            ? b.toolInput
            : JSON.stringify(b.toolInput, null, 2)
      chunks.push(`[工具] ${b.toolName}\n${input}`)
    }
  }
  let t = chunks.join('\n\n').trim()
  if (role === 'user') t = stripUserQueryTags(t)
  return t
}

function blocksToUserDisplayAndImages(role: string, blocks: ChatBlock[]): {
  displayText: string
  userImagePaths?: string[]
} {
  if (role !== 'user') {
    return { displayText: blocksToDisplayText(role, blocks) }
  }
  const chunks: string[] = []
  for (const b of blocks) {
    if (b.kind === 'text' && b.text) chunks.push(b.text)
    if (b.kind === 'tool_use' && b.toolName) {
      const input =
        b.toolInput === undefined
          ? ''
          : typeof b.toolInput === 'string'
            ? b.toolInput
            : JSON.stringify(b.toolInput, null, 2)
      chunks.push(`[工具] ${b.toolName}\n${input}`)
    }
  }
  const raw = chunks.join('\n\n').trim()
  const userImagePaths = extractUserImagePathsFromCursorContent(raw)
  const displayText = stripUserQueryTags(raw)
  return {
    displayText,
    userImagePaths: userImagePaths.length ? userImagePaths : undefined,
  }
}

/** 解析单行 JSONL；失败返回 null */
export function parseJsonlLine(trimmed: string, index: number): ParsedMessage | null {
  if (!trimmed) return null
  let obj: RawLine
  try {
    obj = JSON.parse(trimmed) as RawLine
  } catch {
    return null
  }
  const roleRaw = typeof obj.role === 'string' ? obj.role.toLowerCase() : ''
  const role =
    roleRaw === 'user' ? 'user' : roleRaw === 'assistant' ? 'assistant' : 'unknown'
  const blocks = parseContentParts(obj.message?.content)
  const { displayText, userImagePaths } =
    roleRaw === 'user' ? blocksToUserDisplayAndImages(roleRaw, blocks) : { displayText: blocksToDisplayText(roleRaw, blocks) }
  return { index, role, blocks, displayText, userImagePaths }
}

export function parseTranscriptJsonl(raw: string): ParsedMessage[] {
  const lines = raw.split(/\r?\n/)
  const out: ParsedMessage[] = []
  let index = 0
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const pm = parseJsonlLine(trimmed, index)
    if (pm) {
      out.push(pm)
      index++
    }
  }
  return out
}
