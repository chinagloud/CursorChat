import { access, constants, copyFile, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { app, shell } from 'electron'
import type { AgentRequirementsExportPayload, AppLocale, ExportRequirementsToDownloadsResult } from '../src/types'
import { buildExportReadme, buildLastExportPointerContent, coreMessages } from '../src/messages/electronCore'

function sanitizeSegment(s: string, max = 140): string {
  const t = s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim()
  return (t || 'unnamed').slice(0, max)
}

/** 根文件夹名仅用 ASCII，避免在「下载」中不易辨认或检索异常 */
function exportRootFolderName(projectId: string, stamp: string): string {
  const slug = projectId
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
  const safe = (slug || 'project').slice(0, 56)
  return `CursorReq-${safe}-${stamp}`.slice(0, 180)
}

function isUnderCursor(abs: string): boolean {
  const root = path.resolve(path.join(app.getPath('home'), '.cursor'))
  const f = path.resolve(abs)
  const sep = path.sep
  return f === root || f.startsWith(root + sep)
}

async function safeCopyImage(srcAbs: string, destAbs: string, m: ReturnType<typeof coreMessages>): Promise<void> {
  const src = path.resolve(srcAbs)
  if (!isUnderCursor(src)) {
    throw new Error(`${m.copyDeniedNotUnderCursor}${src}`)
  }
  await mkdir(path.dirname(destAbs), { recursive: true })
  await copyFile(src, destAbs)
}

/** 在 parent 下创建临时子目录并写入再删除，用于判断该父目录是否可写 */
async function probeWritableParent(parent: string): Promise<boolean> {
  const probe = path.join(parent, `._cursor-inspector-probe-${Date.now()}`)
  try {
    await mkdir(probe, { recursive: true })
    await writeFile(path.join(probe, 'ok.txt'), 'ok', 'utf8')
    await rm(probe, { recursive: true, force: true })
    return true
  } catch {
    try {
      await rm(probe, { recursive: true, force: true })
    } catch {
      /* ignore */
    }
    return false
  }
}

async function resolveExportParentDirectory(
  downloadsPath: string,
  locale: AppLocale,
): Promise<{
  parent: string
  note: string
}> {
  const m = coreMessages(locale)
  const docsExport = path.join(app.getPath('documents'), m.docsFolderSegment)
  const userDataExport = path.join(app.getPath('userData'), 'exports')

  if (await probeWritableParent(downloadsPath)) {
    return { parent: downloadsPath, note: m.downloadsOk }
  }
  await mkdir(docsExport, { recursive: true }).catch(() => {})
  if (await probeWritableParent(docsExport)) {
    return {
      parent: docsExport,
      note: m.docsFallback,
    }
  }
  await mkdir(userDataExport, { recursive: true }).catch(() => {})
  if (await probeWritableParent(userDataExport)) {
    return {
      parent: userDataExport,
      note: m.userDataFallback,
    }
  }
  throw new Error(m.exportParentProbeFail([downloadsPath, docsExport, userDataExport]))
}

export async function exportRequirementsToDownloads(
  projectId: string,
  agents: AgentRequirementsExportPayload[],
  locale: AppLocale = 'en',
): Promise<ExportRequirementsToDownloadsResult> {
  const m = coreMessages(locale)
  const downloadsPath = app.getPath('downloads')
  let downloadsResolved = downloadsPath
  try {
    downloadsResolved = await realpath(downloadsPath)
  } catch {
    /* keep downloadsPath */
  }

  const { parent, note } = await resolveExportParentDirectory(downloadsResolved, locale)

  const d = new Date()
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`
  const rootName = exportRootFolderName(projectId, stamp)
  const root = path.join(parent, rootName)

  try {
    await mkdir(root, { recursive: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new Error(m.exportMkdirFail(parent, rootName, msg))
  }

  for (const ag of agents) {
    const agentDir = path.join(root, sanitizeSegment(ag.agentId, 100))
    await mkdir(agentDir, { recursive: true })

    const summary = ag.summaryMarkdown?.trim()
    if (summary) {
      await writeFile(path.join(agentDir, m.fileSummary), summary, 'utf8')
      continue
    }

    const imgDir = path.join(agentDir, 'images')
    await mkdir(imgDir, { recursive: true })
    for (const im of ag.images) {
      const base = path.basename(im.destFileName).replace(/[^a-zA-Z0-9._-]/g, '_') || 'image.png'
      const destAbs = path.join(imgDir, base)
      try {
        await safeCopyImage(im.sourcePath, destAbs, m)
      } catch {
        // 单张失败时跳过，仍写出 Markdown
      }
    }
    await writeFile(path.join(agentDir, m.fileUserCorpus), ag.userCorpusMarkdown || m.userCorpusMdEmpty, 'utf8')
  }

  let resolvedRoot = path.normalize(root)
  try {
    resolvedRoot = await realpath(root)
  } catch {
    /* keep normalized */
  }

  const readme = buildExportReadme(locale, {
    projectId,
    note,
    downloadsResolved,
    parent,
    resolvedRoot,
  })
  await writeFile(path.join(root, m.fileReadme), readme, 'utf8')

  try {
    await access(resolvedRoot, constants.F_OK)
  } catch {
    throw new Error(`${m.exportRootMissingAfterWrite}${resolvedRoot}`)
  }

  const lastExportPointerFile = path.join(app.getPath('userData'), 'last-export-locations.txt')
  await writeFile(
    lastExportPointerFile,
    buildLastExportPointerContent(locale, {
      note,
      resolvedRoot,
      parent,
      downloads: downloadsResolved,
    }),
    'utf8',
  )

  void shell.openPath(resolvedRoot)
  return {
    rootPath: resolvedRoot,
    downloadsRoot: downloadsResolved,
    exportParentResolved: parent,
    exportLocationNote: note,
    lastExportPointerFile,
  }
}
