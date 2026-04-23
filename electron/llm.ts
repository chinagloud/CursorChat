import type { LlmRequest } from '../src/types'

export async function callOpenAICompatibleChat(req: LlmRequest): Promise<string> {
  const url = `${req.settings.baseUrl.replace(/\/$/, '')}/chat/completions`
  const body = {
    model: req.settings.model,
    messages: req.messages,
    temperature: req.temperature ?? 0.2,
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${req.settings.apiKey}`,
    },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const t = await res.text().catch(() => '')
    throw new Error(`LLM HTTP ${res.status}: ${t.slice(0, 800)}`)
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const text = data.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('LLM 返回格式异常：缺少 choices[0].message.content')
  }
  return text.trim()
}
