import type { ParsedMessage } from '../types'

/** 复制或发给大模型 / 导出时附带粘贴图片的本地路径（正文仍为 user_query 内文字） */
export function formatUserExportText(m: ParsedMessage): string {
  const body = m.displayText.trim()
  if (!m.userImagePaths?.length) return body
  const paths = m.userImagePaths.join('\n')
  if (!body) return `（本条仅含粘贴图片，路径如下）\n${paths}`
  return `${body}\n\n（粘贴图片路径）\n${paths}`
}
