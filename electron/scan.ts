import { readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import type { TranscriptRef } from '../src/types'

export async function discoverTranscripts(projectsRoot: string): Promise<TranscriptRef[]> {
  const out: TranscriptRef[] = []
  let projectEntries: import('node:fs').Dirent[]
  try {
    projectEntries = await readdir(projectsRoot, { withFileTypes: true })
  } catch {
    return out
  }

  for (const d of projectEntries) {
    if (!d.isDirectory()) continue
    const projectId = d.name
    const at = path.join(projectsRoot, projectId, 'agent-transcripts')
    let agentDirs: import('node:fs').Dirent[]
    try {
      agentDirs = await readdir(at, { withFileTypes: true })
    } catch {
      continue
    }
    for (const a of agentDirs) {
      if (!a.isDirectory()) continue
      const agentId = a.name
      const agentDir = path.join(at, agentId)
      let files: string[]
      try {
        files = await readdir(agentDir)
      } catch {
        continue
      }
      const jsonl = files.find((f) => f.endsWith('.jsonl'))
      if (!jsonl) continue
      const transcriptPath = path.join(agentDir, jsonl)
      const st = await stat(transcriptPath).catch(() => null)
      out.push({
        projectId,
        agentId,
        transcriptPath,
        mtimeMs: st?.mtimeMs ?? 0,
      })
    }
  }
  return out
}
