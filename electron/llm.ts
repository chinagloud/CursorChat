import http from 'node:http'
import https from 'node:https'
import { URL } from 'node:url'
import { coreMessages } from '../src/messages/electronCore'
import type { AppLocale, LlmChatMessage, LlmRequest, LlmSettings } from '../src/types'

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
    throw new Error(coreMessages('en').llmInvalidRequest)
  }
  const r = req as Record<string, unknown>
  const rawLoc = r.uiLocale
  const uiLocale: AppLocale = rawLoc === 'zh' || rawLoc === 'en' ? rawLoc : 'en'
  const m = coreMessages(uiLocale)
  const messages = r.messages
  if (!Array.isArray(messages)) {
    throw new Error(m.llmMissingMessages)
  }
  const coerced = coerceLlmSettings(r.settings)
  const mergedKey = coerced.apiKey || normalizeApiKey(r.apiKey)
  let maxTokens: number | undefined
  const mt = r.maxTokens
  if (typeof mt === 'number' && Number.isFinite(mt) && mt > 0) {
    maxTokens = Math.min(Math.floor(mt), 131_072)
  }
  return {
    settings: { ...coerced, apiKey: mergedKey },
    messages: messages as LlmChatMessage[],
    temperature: typeof r.temperature === 'number' ? r.temperature : 0.2,
    maxTokens,
    uiLocale,
  }
}

/** 与 OpenRouter 上常见大上下文模型配合：避免未传 max_tokens 时供应商默认预留数万输出槽位，挤爆「输入+预留输出」上限 */
const DEFAULT_MAX_TOKENS = 8192

export async function callOpenAICompatibleChat(req: unknown): Promise<string> {
  const { settings, messages, temperature, maxTokens, uiLocale: loc } = parseLlmRequest(req)
  const uiLocale: AppLocale = loc ?? 'en'
  const m = coreMessages(uiLocale)

  const apiKey = normalizeApiKey(settings.apiKey)
  if (!apiKey) {
    throw new Error(m.llmKeyEmpty)
  }

  const base = normalizeBaseUrl(settings.baseUrl)
  if (!base) {
    throw new Error(m.llmBaseEmpty)
  }

  const model = (settings.model ?? '').trim()
  if (!model) {
    throw new Error(m.llmNoModel)
  }

  if (isOpenRouterBase(base) && looksLikeOpenAiKeyOnOpenRouter(apiKey)) {
    throw new Error(m.llmOpenRouterKeyMismatch)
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
    max_tokens: maxTokens ?? DEFAULT_MAX_TOKENS,
  }

  const { status, text } = await postJson(url, headers, payload)

  if (status < 200 || status >= 300) {
    let hint = ''
    if (status === 401) {
      if (isOpenRouterBase(base)) {
        hint = m.llmHttp401or
      } else {
        hint = m.llmHttp401generic
      }
    } else if (status === 400) {
      const low = text.toLowerCase()
      if (
        low.includes('maximum context') ||
        low.includes('context length') ||
        low.includes('input_tokens') ||
        low.includes('too many tokens')
      ) {
        hint = m.llmContextTooLong
      }
    }
    const head = `LLM HTTP ${status}: ${text.slice(0, 800)}`
    throw new Error(hint ? `${head}\n\n${hint}` : head)
  }

  let data: { choices?: Array<{ message?: { content?: string } }> }
  try {
    data = JSON.parse(text) as { choices?: Array<{ message?: { content?: string } }> }
  } catch {
    throw new Error(`${m.llmNotJson}${text.slice(0, 400)}`)
  }

  const out = data.choices?.[0]?.message?.content
  if (typeof out !== 'string' || !out.trim()) {
    throw new Error(m.llmBadResponse)
  }
  return out.trim()
}
