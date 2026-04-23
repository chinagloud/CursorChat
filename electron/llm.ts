import http from 'node:http'
import https from 'node:https'
import { URL } from 'node:url'
import type { LlmChatMessage, LlmRequest, LlmSettings } from '../src/types'

function normalizeApiKey(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  let s = raw.replace(/^\uFEFF/, '')
  s = s.replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
  s = s.trim().replace(/[\r\n]+/g, '')
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim()
  }
  return s
}

function normalizeBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw.trim().replace(/\/+$/, '')
}

function isOpenRouterBase(base: string): boolean {
  return base.toLowerCase().includes('openrouter')
}

function looksLikeOpenAiKeyOnOpenRouter(apiKey: string): boolean {
  const k = apiKey.toLowerCase()
  if (k.startsWith('sk-or')) return false
  if (k.startsWith('sk-proj-')) return true
  if (k.startsWith('sk-')) return true
  return false
}

/** 将 IPC / 前端传入的 payload 规整为可请求的 settings */
export function coerceLlmSettings(input: unknown): LlmSettings {
  if (!input || typeof input !== 'object') {
    return { baseUrl: '', apiKey: '', model: '' }
  }
  const s = input as Record<string, unknown>
  return {
    baseUrl: normalizeBaseUrl(s.baseUrl),
    apiKey: normalizeApiKey(s.apiKey),
    model: typeof s.model === 'string' ? s.model.trim() : '',
  }
}

/** 使用 Node 原生 HTTP(S) 发送 JSON POST，避免部分环境下 fetch 对请求头处理异常导致 401 Missing Authentication */
async function postJson(
  urlStr: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ status: number; text: string }> {
  const u = new URL(urlStr)
  const bodyStr = JSON.stringify(body)
  const merged: Record<string, string> = {
    ...headers,
    'Content-Length': String(Buffer.byteLength(bodyStr, 'utf8')),
  }
  const lib = u.protocol === 'https:' ? https : http
  const defaultPort = u.protocol === 'https:' ? 443 : 80

  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port ? Number(u.port) : defaultPort,
        path: `${u.pathname}${u.search}`,
        method: 'POST',
        headers: merged,
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') })
        })
      },
    )
    req.on('error', reject)
    req.write(bodyStr, 'utf8')
    req.end()
  })
}

function parseLlmRequest(req: unknown): LlmRequest {
  if (!req || typeof req !== 'object') {
    throw new Error('LLM 请求格式无效')
  }
  const r = req as Record<string, unknown>
  const messages = r.messages
  if (!Array.isArray(messages)) {
    throw new Error('LLM 请求缺少 messages')
  }
  const coerced = coerceLlmSettings(r.settings)
  const mergedKey = coerced.apiKey || normalizeApiKey(r.apiKey)
  return {
    settings: { ...coerced, apiKey: mergedKey },
    messages: messages as LlmChatMessage[],
    temperature: typeof r.temperature === 'number' ? r.temperature : 0.2,
  }
}

export async function callOpenAICompatibleChat(req: unknown): Promise<string> {
  const { settings, messages, temperature } = parseLlmRequest(req)
  const apiKey = normalizeApiKey(settings.apiKey)
  if (!apiKey) {
    throw new Error(
      'API Key 为空：请打开「大模型配置」填写 Key 并点击保存；若已填写仍失败，请确认未只点了关闭而未保存。',
    )
  }

  const base = normalizeBaseUrl(settings.baseUrl)
  if (!base) {
    throw new Error('API 服务地址为空，请在「大模型配置」中检查。')
  }

  const model = (settings.model ?? '').trim()
  if (!model) {
    throw new Error('未选择模型，请在「大模型配置」中选择 Model 并保存。')
  }

  if (isOpenRouterBase(base) && looksLikeOpenAiKeyOnOpenRouter(apiKey)) {
    throw new Error(
      '当前服务地址指向 OpenRouter，但 API Key 格式像是 OpenAI 官方 Key（如 sk-proj-… 或 sk-…）。请到 https://openrouter.ai/keys 创建专用 Key（一般以 sk-or- 开头），在「大模型配置」中粘贴后务必点击「保存」。OpenAI 与 OpenRouter 的 Key 不能混用。',
    )
  }

  const url = `${base}/chat/completions`
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    Authorization: `Bearer ${apiKey}`,
  }

  if (isOpenRouterBase(base)) {
    headers['HTTP-Referer'] = 'https://openrouter.ai/'
    headers['X-OpenRouter-Title'] = 'CursorConversationInspector'
  }

  const payload = {
    model,
    messages,
    temperature: temperature ?? 0.2,
  }

  const { status, text } = await postJson(url, headers, payload)

  if (status < 200 || status >= 300) {
    let hint = ''
    if (status === 401) {
      if (isOpenRouterBase(base)) {
        hint =
          '提示：须使用在 https://openrouter.ai/keys 创建的 OpenRouter Key（一般以 sk-or- 开头）；勿将 OpenAI 的 sk-proj- / sk- 填在 OpenRouter 地址上。若 Key 无误仍报 Missing Authentication，请打开「大模型配置」确认已点「保存」、Key 无首尾空格/引号，且「自定义接口」未误指向其它域名。'
      } else {
        hint = '提示：请核对 API Key 是否与所选服务地址匹配，并在「大模型配置」中保存。'
      }
    }
    const head = `LLM HTTP ${status}: ${text.slice(0, 800)}`
    throw new Error(hint ? `${head}\n\n${hint}` : head)
  }

  let data: { choices?: Array<{ message?: { content?: string } }> }
  try {
    data = JSON.parse(text) as { choices?: Array<{ message?: { content?: string } }> }
  } catch {
    throw new Error(`LLM 返回非 JSON：${text.slice(0, 400)}`)
  }

  const out = data.choices?.[0]?.message?.content
  if (typeof out !== 'string' || !out.trim()) {
    throw new Error('LLM 返回格式异常：缺少 choices[0].message.content')
  }
  return out.trim()
}
