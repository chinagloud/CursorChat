import { useCallback, useEffect, useMemo, useState } from 'react'
import type { LlmSettings } from '../types'
import { OPENROUTER_API_BASE } from '../constants/openrouter'
import { labelForProvider, sortProviderSlugs } from '../lib/providerLabels'

export interface OpenRouterModelRow {
  id: string
  name: string
  created: number
  provider: string
}

function normBaseUrl(u: string): string {
  return u.trim().replace(/\/+$/, '').toLowerCase()
}

type Props = {
  open: boolean
  onClose: () => void
  llm: LlmSettings
  onSave: (next: LlmSettings) => void
}

export function LlmConfigModal({ open, onClose, llm, onSave }: Props) {
  const [catalog, setCatalog] = useState<OpenRouterModelRow[]>([])
  const [catalogErr, setCatalogErr] = useState<string | null>(null)
  const [catalogLoading, setCatalogLoading] = useState(false)

  const [useCustomEndpoint, setUseCustomEndpoint] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [provider, setProvider] = useState('')
  const [modelId, setModelId] = useState('')
  const [customBase, setCustomBase] = useState('https://api.openai.com/v1')
  const [customModel, setCustomModel] = useState('gpt-4o-mini')

  const providers = useMemo(() => {
    const s = new Set(catalog.map((m) => m.provider))
    return sortProviderSlugs([...s])
  }, [catalog])

  const showOpenRouterKeyReminder = !useCustomEndpoint || normBaseUrl(customBase).includes('openrouter')

  const modelsForProvider = useMemo(() => {
    if (!provider) return []
    return catalog
      .filter((m) => m.provider === provider)
      .sort((a, b) => b.created - a.created || a.id.localeCompare(b.id))
  }, [catalog, provider])

  useEffect(() => {
    if (!open) return
    setApiKey(llm.apiKey)
    const isOr = normBaseUrl(llm.baseUrl) === normBaseUrl(OPENROUTER_API_BASE)
    setUseCustomEndpoint(!isOr)
    if (!isOr) {
      setCustomBase(llm.baseUrl.trim() || 'https://api.openai.com/v1')
      setCustomModel(llm.model.trim() || 'gpt-4o-mini')
      setProvider('')
      setModelId('')
      return
    }
    setCustomBase('https://api.openai.com/v1')
    setCustomModel('gpt-4o-mini')
    const mid = llm.model.trim()
    if (mid.includes('/')) {
      const p = mid.slice(0, mid.indexOf('/'))
      setProvider(p)
      setModelId(mid)
    } else {
      setProvider('openai')
      setModelId('openai/gpt-4o-mini')
    }
  }, [open, llm])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setCatalogLoading(true)
    setCatalogErr(null)
    void window.api
      .fetchOpenRouterModels()
      .then((rows) => {
        if (!cancelled) setCatalog(rows as OpenRouterModelRow[])
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setCatalogErr(e instanceof Error ? e.message : String(e))
          setCatalog([])
        }
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open || useCustomEndpoint || !catalog.length) return
    if (provider && !providers.includes(provider)) {
      setProvider(providers[0] ?? '')
    }
  }, [open, useCustomEndpoint, catalog.length, provider, providers])

  useEffect(() => {
    if (!open || useCustomEndpoint || !provider || !catalog.length) return
    const list = catalog.filter((m) => m.provider === provider).sort((a, b) => b.created - a.created)
    if (!list.length) return
    if (!modelId || !list.some((m) => m.id === modelId)) {
      setModelId(list[0].id)
    }
  }, [open, useCustomEndpoint, provider, catalog, modelId])

  const handleSave = useCallback(() => {
    const key = apiKey.replace(/^\uFEFF/, '').trim()
    if (useCustomEndpoint) {
      const base = customBase.trim().replace(/\/+$/, '') || 'https://api.openai.com/v1'
      onSave({
        baseUrl: base,
        apiKey: key,
        model: customModel.trim() || 'gpt-4o-mini',
      })
    } else {
      onSave({
        baseUrl: OPENROUTER_API_BASE,
        apiKey: key,
        model: modelId.trim() || 'openai/gpt-4o-mini',
      })
    }
    onClose()
  }, [useCustomEndpoint, customBase, customModel, apiKey, modelId, onSave, onClose])

  if (!open) return null

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" role="dialog" aria-labelledby="llm-modal-title" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="llm-modal-title">大模型配置</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <div className="modal-body">
          <p className="modal-intro">
            默认通过{' '}
            <a href="https://openrouter.ai" target="_blank" rel="noreferrer">
              OpenRouter
            </a>{' '}
            选择<strong>提供商</strong>与<strong>模型</strong>；列表数据来自 OpenRouter 公开接口。也可展开「自定义接口」直连其它 OpenAI 兼容服务。
          </p>

          <label className="modal-field">
            <span className="modal-label">API Key</span>
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="OpenRouter Key 或自定义接口的 Key"
            />
            <span className="modal-field-hint">
              使用 OpenRouter 时请到{' '}
              <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">
                openrouter.ai/keys
              </a>{' '}
              创建；仅保存在本机。
            </span>
            {showOpenRouterKeyReminder ? (
              <p className="modal-key-reminder">
                <strong>OpenRouter 与 OpenAI Key 不通用：</strong>只要服务地址指向 OpenRouter，就必须使用在{' '}
                <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer">
                  openrouter.ai/keys
                </a>{' '}
                创建的 Key（一般以 <code>sk-or-</code> 开头）；勿将 OpenAI 的 <code>sk-proj-</code> / <code>sk-</code>{' '}
                混用，否则会报 401（Missing Authentication）。
              </p>
            ) : null}
          </label>

          <label className="modal-check">
            <input
              type="checkbox"
              checked={useCustomEndpoint}
              onChange={(e) => setUseCustomEndpoint(e.target.checked)}
            />
            使用自定义 OpenAI 兼容接口（自行填写服务地址与模型 ID）
          </label>

          {useCustomEndpoint ? (
            <>
              <label className="modal-field">
                <span className="modal-label">服务地址</span>
                <input value={customBase} onChange={(e) => setCustomBase(e.target.value)} placeholder="https://api.example.com/v1" />
              </label>
              <label className="modal-field">
                <span className="modal-label">模型 ID</span>
                <input value={customModel} onChange={(e) => setCustomModel(e.target.value)} placeholder="gpt-4o-mini" />
              </label>
            </>
          ) : (
            <>
              {catalogLoading ? <div className="modal-status">正在从 OpenRouter 拉取模型列表…</div> : null}
              {catalogErr ? <div className="modal-warn">{catalogErr}</div> : null}

              <label className="modal-field">
                <span className="modal-label">Model Provider</span>
                <select
                  value={provider}
                  onChange={(e) => {
                    setProvider(e.target.value)
                    setModelId('')
                  }}
                  disabled={!providers.length}
                >
                  {!providers.length ? <option value="">（无数据）</option> : null}
                  {providers.map((p) => (
                    <option key={p} value={p}>
                      {labelForProvider(p)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="modal-field">
                <span className="modal-label">Model</span>
                <select value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={!modelsForProvider.length}>
                  {!modelsForProvider.length ? <option value="">（请先选择提供商）</option> : null}
                  {modelsForProvider.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <span className="modal-field-hint">同一提供商下按 OpenRouter 提供的创建时间从新到旧排序。</span>
              </label>
            </>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="button" className="primary" onClick={handleSave}>
            保存
          </button>
        </div>
      </div>
    </div>
  )
}
