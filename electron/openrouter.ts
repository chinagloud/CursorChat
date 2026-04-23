export interface OpenRouterModelRow {
  id: string
  name: string
  created: number
  provider: string
}

const OPENROUTER_MODELS = 'https://openrouter.ai/api/v1/models'

/** 从 OpenRouter 拉取公开模型目录（无需 Key） */
export async function fetchOpenRouterModels(): Promise<OpenRouterModelRow[]> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 45000)
  try {
    const res = await fetch(OPENROUTER_MODELS, {
      signal: ctrl.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CursorConversationInspector/1.0',
      },
    })
    if (!res.ok) {
      const t = await res.text().catch(() => '')
      throw new Error(`OpenRouter 模型列表 HTTP ${res.status}: ${t.slice(0, 400)}`)
    }
    const body = (await res.json()) as {
      data?: Array<{ id?: string; name?: string; created?: number }>
    }
    const out: OpenRouterModelRow[] = []
    for (const m of body.data ?? []) {
      const id = typeof m.id === 'string' ? m.id.trim() : ''
      const slash = id.indexOf('/')
      if (slash <= 0) continue
      const provider = id.slice(0, slash)
      const name =
        typeof m.name === 'string' && m.name.trim() ? m.name.trim() : id.slice(slash + 1) || id
      const created = typeof m.created === 'number' && Number.isFinite(m.created) ? m.created : 0
      out.push({ id, name, created, provider })
    }
    return out
  } finally {
    clearTimeout(timer)
  }
}
