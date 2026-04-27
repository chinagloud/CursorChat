import { useCallback, useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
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
  const { t } = useTranslation()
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
          <h2 id="llm-modal-title">{t('llmModal.title')}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label={t('llmModal.close')}>
            ×
          </button>
        </div>

        <div className="modal-body">
          <p className="modal-intro">
            <Trans
              i18nKey="llmModal.intro"
              components={[
                <a key="or" href="https://openrouter.ai" target="_blank" rel="noreferrer" />,
                <strong key="s" />,
              ]}
            />
          </p>

          <label className="modal-field">
            <span className="modal-label">{t('llmModal.labelApiKey')}</span>
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={t('llmModal.phApiKey')}
            />
            <span className="modal-field-hint">
              <Trans
                i18nKey="llmModal.keyHint"
                components={[
                  <a key="keys" href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" />,
                ]}
              />
            </span>
            {showOpenRouterKeyReminder ? (
              <p className="modal-key-reminder">
                <strong>{t('llmModal.keyRemindTitle')}</strong>{' '}
                <Trans
                  i18nKey="llmModal.keyRemindBody"
                  components={[
                    <a key="keys" href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" />,
                  ]}
                />
              </p>
            ) : null}
          </label>

          <label className="modal-check">
            <input
              type="checkbox"
              checked={useCustomEndpoint}
              onChange={(e) => setUseCustomEndpoint(e.target.checked)}
            />
            {t('llmModal.useCustom')}
          </label>

          {useCustomEndpoint ? (
            <>
              <label className="modal-field">
                <span className="modal-label">{t('llmModal.labelBase')}</span>
                <input value={customBase} onChange={(e) => setCustomBase(e.target.value)} placeholder="https://api.example.com/v1" />
              </label>
              <label className="modal-field">
                <span className="modal-label">{t('llmModal.labelModelId')}</span>
                <input value={customModel} onChange={(e) => setCustomModel(e.target.value)} placeholder="gpt-4o-mini" />
              </label>
            </>
          ) : (
            <>
              {catalogLoading ? <div className="modal-status">{t('llmModal.loadingModels')}</div> : null}
              {catalogErr ? <div className="modal-warn">{catalogErr}</div> : null}

              <label className="modal-field">
                <span className="modal-label">{t('llmModal.labelProvider')}</span>
                <select
                  value={provider}
                  onChange={(e) => {
                    setProvider(e.target.value)
                    setModelId('')
                  }}
                  disabled={!providers.length}
                >
                  {!providers.length ? <option value="">{t('llmModal.noData')}</option> : null}
                  {providers.map((p) => (
                    <option key={p} value={p}>
                      {labelForProvider(p)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="modal-field">
                <span className="modal-label">{t('llmModal.labelModel')}</span>
                <select value={modelId} onChange={(e) => setModelId(e.target.value)} disabled={!modelsForProvider.length}>
                  {!modelsForProvider.length ? <option value="">{t('llmModal.pickProviderFirst')}</option> : null}
                  {modelsForProvider.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <span className="modal-field-hint">{t('llmModal.modelSortHint')}</span>
              </label>
            </>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" onClick={onClose}>
            {t('llmModal.cancel')}
          </button>
          <button type="button" className="primary" onClick={handleSave}>
            {t('llmModal.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
