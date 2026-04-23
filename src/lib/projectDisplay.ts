/** 将 Cursor projects 下的目录 slug 尽量还原成 Windows 路径样式，便于阅读 */
export function humanizeProjectSlug(projectId: string): string {
  const m = projectId.match(/^([a-zA-Z])-(.+)$/)
  if (!m) return projectId
  const drive = m[1].toUpperCase()
  const tail = m[2].replace(/-/g, '\\')
  return `${drive}:\\${tail}`
}
