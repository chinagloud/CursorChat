import type { ParsedMessage } from '../types'
import { formatUserExportText } from './userExport'

function pathBasename(p: string): string {
  const n = p.replace(/\\/g, '/')
  const i = n.lastIndexOf('/')
  return i >= 0 ? n.slice(i + 1) : n
}

function safeImageFileName(base: string): string {
  const b = pathBasename(base)
  const s = b.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^\.+/, '')
  return (s || 'image.png').slice(0, 120)
}

/**
 * 生成「用户原话」Markdown（相对路径引用 images/…）及待复制图片列表。
 */
export function buildAgentUserMarkdownExport(msgs: ParsedMessage[]): {
  markdown: string
  images: { sourcePath: string; destFileName: string }[]
} {
  const users = msgs.filter((m) => m.role === 'user').sort((a, b) => a.index - b.index)
  const lines: string[] = ['# 用户原话', '']
  const images: { sourcePath: string; destFileName: string }[] = []
  const used = new Set<string>()

  for (const m of users) {
    const body = m.displayText.trim()
    const paths = m.userImagePaths ?? []
    if (!body && !paths.length) continue

    lines.push(`## 消息 #${m.index}`, '')

    let seq = 0
    for (const src of paths) {
      const base = safeImageFileName(src)
      let name = `u${m.index}-${seq}-${base}`
      while (used.has(name)) {
        seq += 1
        name = `u${m.index}-${seq}-${base}`
      }
      used.add(name)
      images.push({ sourcePath: src, destFileName: name })
      lines.push(`![图片](./images/${name})`, '')
      seq += 1
    }
    if (body) {
      lines.push(body, '')
    }
  }

  const markdown = lines.join('\n').trim()
  return {
    markdown: markdown.length > 0 ? markdown : '# 用户原话\n\n（无可用用户消息）',
    images,
  }
}

/** 供大模型总结用的纯文本语料（含图片路径说明） */
export function buildAgentLlmUserCorpus(msgs: ParsedMessage[]): string {
  const users = msgs.filter((m) => m.role === 'user').sort((a, b) => a.index - b.index)
  const chunks: string[] = []
  for (const m of users) {
    const t = formatUserExportText(m).trim()
    if (!t) continue
    chunks.push(`### 消息 #${m.index}`, '', t, '')
  }
  return chunks.join('\n').trim()
}
