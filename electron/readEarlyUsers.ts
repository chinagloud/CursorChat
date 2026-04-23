import { open } from 'node:fs/promises'
import { parseJsonlLine } from './parseTranscript'

const CHUNK = 900 * 1024

/** 读取 transcript 文件前段，收集按出现顺序最早的前 n 条用户发言正文 */
export async function readFirstNUserDisplayTexts(
  transcriptPath: string,
  n: number,
): Promise<string[]> {
  const fh = await open(transcriptPath, 'r')
  const out: string[] = []
  try {
    const buf = Buffer.alloc(CHUNK)
    const { bytesRead } = await fh.read(buf, 0, CHUNK, 0)
    const chunk = buf.subarray(0, bytesRead).toString('utf8')
    for (const line of chunk.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed) continue
      const pm = parseJsonlLine(trimmed, 0)
      if (!pm || pm.role !== 'user') continue
      const d = pm.displayText.trim()
      if (!d) continue
      out.push(d)
      if (out.length >= n) break
    }
  } finally {
    await fh.close().catch(() => {})
  }
  return out
}
