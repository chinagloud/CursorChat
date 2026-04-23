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

export function parseTranscriptJsonl(raw: string): ParsedMessage[] {
  const lines = raw.split(/\r?\n/)
  const out: ParsedMessage[] = []
  let index = 0
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    let obj: RawLine
    try {
      obj = JSON.parse(trimmed) as RawLine
    } catch {
      continue
    }
    const roleRaw = typeof obj.role === 'string' ? obj.role.toLowerCase() : ''
    const role =
      roleRaw === 'user' ? 'user' : roleRaw === 'assistant' ? 'assistant' : 'unknown'
    const blocks = parseContentParts(obj.message?.content)
    const displayText = blocksToDisplayText(roleRaw, blocks)
    out.push({ index: index++, role, blocks, displayText })
  }
  return out
}
