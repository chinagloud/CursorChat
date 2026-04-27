import type { ParsedMessage } from '../types'
import i18n from '../i18n/config'
import { formatUserExportText } from './userExport'

function pathBasename(p: string): string {
  const n = p.replace(/\\/g, '/')
  const i = n.lastIndexOf('/')
  return i >= 0 ? n.slice(i + 1) : p
}

function safeImageFileName(base: string): string {
  const b = pathBasename(base)
  const s = b.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^\.+/, '')
  return (s || 'image.png').slice(0, 120)
}

/**
 * Generates user-message Markdown (with relative `images/…` references) and the list of image files to copy.
 */
export function buildAgentUserMarkdownExport(msgs: ParsedMessage[]): {
  markdown: string
  images: { sourcePath: string; destFileName: string }[]
} {
  const users = msgs.filter((m) => m.role === 'user').sort((a, b) => a.index - b.index)
  const lines: string[] = [i18n.t('exportUser.mdTitle'), '']
  const images: { sourcePath: string; destFileName: string }[] = []
  const used = new Set<string>()

  for (const m of users) {
    const body = m.displayText.trim()
    const paths = m.userImagePaths ?? []
    if (!body && !paths.length) continue

    lines.push(i18n.t('exportUser.msgHeading', { n: m.index }), '')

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
      const alt = i18n.t('exportUser.imageAlt')
      lines.push(`![${alt}](./images/${name})`, '')
      seq += 1
    }
    if (body) {
      lines.push(body, '')
    }
  }

  const markdown = lines.join('\n').trim()
  return {
    markdown: markdown.length > 0 ? markdown : i18n.t('exportUser.emptyExport'),
    images,
  }
}

/** User-message corpus for the model (includes image path notes). */
export function buildAgentLlmUserCorpus(msgs: ParsedMessage[]): string {
  const users = msgs.filter((m) => m.role === 'user').sort((a, b) => a.index - b.index)
  const chunks: string[] = []
  for (const m of users) {
    const t = formatUserExportText(m).trim()
    if (!t) continue
    chunks.push(i18n.t('exportUser.corpusMsg', { n: m.index }), '', t, '')
  }
  return chunks.join('\n').trim()
}
