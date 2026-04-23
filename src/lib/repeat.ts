const SPLIT_RE = /[。！？\n;；]+/

function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

export function extractRepeatedUserPhrases(
  userTexts: string[],
  opts?: { minLen?: number; minCount?: number; maxItems?: number },
): string[] {
  const minLen = opts?.minLen ?? 12
  const minCount = opts?.minCount ?? 2
  const maxItems = opts?.maxItems ?? 24

  const freq = new Map<string, number>()
  for (const raw of userTexts) {
    const parts = raw.split(SPLIT_RE).map(normalize).filter((p) => p.length >= minLen)
    const seen = new Set<string>()
    for (const p of parts) {
      if (seen.has(p)) continue
      seen.add(p)
      freq.set(p, (freq.get(p) ?? 0) + 1)
    }
  }

  const ranked = [...freq.entries()]
    .filter(([, c]) => c >= minCount)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([s]) => s)

  return ranked.slice(0, maxItems)
}
