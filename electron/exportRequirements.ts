import { access, constants, copyFile, mkdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { app, shell } from 'electron'
import type { AgentRequirementsExportPayload, ExportRequirementsToDownloadsResult } from '../src/types'

function sanitizeSegment(s: string, max = 140): string {
  const t = s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim()
  return (t || 'unnamed').slice(0, max)
}

function isUnderCursor(abs: string): boolean {
  const root = path.resolve(path.join(app.getPath('home'), '.cursor'))
  const f = path.resolve(abs)
  const sep = path.sep
  return f === root || f.startsWith(root + sep)
}

async function safeCopyImage(srcAbs: string, destAbs: string): Promise<void> {
  const src = path.resolve(srcAbs)
  if (!isUnderCursor(src)) {
    throw new Error(`拒绝复制（源文件须位于用户目录 .cursor 下）：${src}`)
  }
  await mkdir(path.dirname(destAbs), { recursive: true })
  await copyFile(src, destAbs)
}

export async function exportRequirementsToDownloads(
  projectId: string,
  agents: AgentRequirementsExportPayload[],
): Promise<ExportRequirementsToDownloadsResult> {
  const downloads = app.getPath('downloads')
  const d = new Date()
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`
  const rootName = sanitizeSegment(`Cursor需求总结-${projectId}-${stamp}`, 200)
  const root = path.join(downloads, rootName)
  try {
    await mkdir(root, { recursive: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new Error(
      `无法在「下载」目录创建文件夹。\n系统给出的下载目录为：\n${downloads}\n\n子文件夹名：${rootName}\n\n原始错误：${msg}\n\n若本机「下载」被移动到 OneDrive 等位置，请以资源管理器中实际「下载」路径为准。`,
    )
  }

  for (const ag of agents) {
    const agentDir = path.join(root, sanitizeSegment(ag.agentId, 100))
    await mkdir(agentDir, { recursive: true })

    const summary = ag.summaryMarkdown?.trim()
    if (summary) {
      await writeFile(path.join(agentDir, '需求总结.md'), summary, 'utf8')
      continue
    }

    const imgDir = path.join(agentDir, 'images')
    await mkdir(imgDir, { recursive: true })
    for (const im of ag.images) {
      const base = path.basename(im.destFileName).replace(/[^a-zA-Z0-9._-]/g, '_') || 'image.png'
      const destAbs = path.join(imgDir, base)
      try {
        await safeCopyImage(im.sourcePath, destAbs)
      } catch {
        // 单张失败时跳过，仍写出 Markdown
      }
    }
    await writeFile(path.join(agentDir, '用户原话.md'), ag.userCorpusMarkdown || '# 用户原话\n\n（空）', 'utf8')
  }

  let resolvedRoot = path.normalize(root)
  try {
    resolvedRoot = await realpath(root)
  } catch {
    // 极少数环境下 realpath 失败时仍使用 normalize 路径
  }

  const readme = [
    '本目录由「Cursor 对话记录检视」导出。',
    `生成时间（本机）：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
    `项目 ID：${projectId}`,
    '',
    '「下载」根目录（Electron app.getPath("downloads")）：',
    downloads,
    '',
    '本次导出完整路径（可复制到资源管理器地址栏）：',
    resolvedRoot,
    '',
    '每个子文件夹对应一个 Agent；含「需求总结.md」或「用户原话.md」与 images。',
  ].join('\n')
  await writeFile(path.join(root, '导出说明.txt'), readme, 'utf8')

  try {
    await access(resolvedRoot, constants.F_OK)
  } catch {
    throw new Error(
      `写入已完成，但无法在磁盘上确认导出目录。\n请尝试在资源管理器中打开「下载」并查找以「Cursor需求总结-」开头的文件夹。\n路径：${resolvedRoot}`,
    )
  }

  void shell.openPath(resolvedRoot)
  return { rootPath: resolvedRoot, downloadsRoot: downloads }
}
