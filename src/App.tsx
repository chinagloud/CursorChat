import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from './i18n/config'
import { resolveLocaleFromTag } from './locale/resolve'
import type { AppLocale } from './types'
import type { AgentRequirementsExportPayload, LlmSettings, ParsedMessage, TranscriptRef } from './types'
import { extractRepeatedUserPhrases } from './lib/repeat'
import { humanizeProjectSlug } from './lib/projectDisplay'
import { groupIntoTurns, turnAiExpandedKey, type ConversationTurn } from './lib/turns'
import {
  agentFullRequirementsPrompt,
  projectFullRequirementsPrompt,
  projectMdcRulesPrompt,
  summarizeSelectedUserRequirementsPrompt,
} from './prompts'
import { OPENROUTER_API_BASE } from './constants/openrouter'
import { LlmConfigModal } from './components/LlmConfigModal'
import { UserEmbeddedImages } from './components/UserEmbeddedImages'
import { buildAgentLlmUserCorpus, buildAgentUserMarkdownExport } from './lib/buildAgentUserExport'
import { formatUserExportText } from './lib/userExport'

const LS_KEY = 'cursor-inspector.llm'

/** 控制项目级汇总发往模型的字符量，避免与供应商默认的大 max_tokens 叠加后触顶（如 26 万窗口） */
const MAX_PROJECT_CORPUS_CHARS = 380_000

function corpusFromChunksWithinBudget(chunks: string[]): string {
  if (!chunks.length) return ''
  const sep = '\n\n'
  let total = 0
  const kept: string[] = []
  for (let i = chunks.length - 1; i >= 0; i -= 1) {
    const c = chunks[i]
    const add = kept.length ? c.length + sep.length : c.length
    if (total + add > MAX_PROJECT_CORPUS_CHARS) break
    kept.push(c)
    total += add
  }
  kept.reverse()
  if (kept.length === chunks.length) return chunks.join(sep)
  if (kept.length === 0) {
    const last = chunks[chunks.length - 1]
    const budget = Math.max(1, MAX_PROJECT_CORPUS_CHARS - 120)
    const tail = last.length > budget ? last.slice(last.length - budget) : last
    return `${i18n.t('corpus.tailOnly', { n: budget.toLocaleString() })}\n\n${tail}`
  }
  return `${i18n.t('corpus.budget', { n: MAX_PROJECT_CORPUS_CHARS.toLocaleString() })}\n\n${kept.join(sep)}`
}

function loadLlm(): LlmSettings {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) {
      return {
        baseUrl: OPENROUTER_API_BASE,
        apiKey: '',
        model: 'openai/gpt-4o-mini',
      }
    }
    const v = JSON.parse(raw) as Partial<LlmSettings>
    return {
      baseUrl: typeof v.baseUrl === 'string' && v.baseUrl ? v.baseUrl : OPENROUTER_API_BASE,
      apiKey: typeof v.apiKey === 'string' ? v.apiKey : '',
      model: typeof v.model === 'string' && v.model ? v.model : 'openai/gpt-4o-mini',
    }
  } catch {
    return { baseUrl: OPENROUTER_API_BASE, apiKey: '', model: 'openai/gpt-4o-mini' }
  }
}

function saveLlm(s: LlmSettings) {
  localStorage.setItem(LS_KEY, JSON.stringify(s))
}

function groupByProject(refs: TranscriptRef[]): Map<string, TranscriptRef[]> {
  const m = new Map<string, TranscriptRef[]>()
  for (const r of refs) {
    const arr = m.get(r.projectId) ?? []
    arr.push(r)
    m.set(r.projectId, arr)
  }
  for (const [, arr] of m) {
    arr.sort((a, b) => a.mtimeMs - b.mtimeMs || a.agentId.localeCompare(b.agentId))
  }
  return m
}

function shortAgentId(agentId: string): string {
  if (agentId.length <= 16) return agentId
  return `${agentId.slice(0, 6)}…${agentId.slice(-4)}`
}

export function App() {
  const { t, i18n: i18nApi } = useTranslation()
  const appLocale: AppLocale = (i18nApi.resolvedLanguage ?? i18nApi.language)?.startsWith('zh') ? 'zh' : 'en'

  useLayoutEffect(() => {
    void window.api.getSystemLocale().then((tag) => {
      const next = resolveLocaleFromTag(tag)
      const cur = (i18nApi.resolvedLanguage ?? i18nApi.language)?.startsWith('zh') ? 'zh' : 'en'
      if (next !== cur) void i18nApi.changeLanguage(next)
    })
  }, [i18nApi])

  useEffect(() => {
    document.title = t('app.documentTitle')
  }, [t, i18nApi.language])

  const [refs, setRefs] = useState<TranscriptRef[]>([])
  const [busy, setBusy] = useState<'scan' | 'load' | 'llm' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  /** 「复制已选用户发言」成功后的短暂提示 */
  const [copyUserHint, setCopyUserHint] = useState<string | null>(null)
  const copyUserHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [active, setActive] = useState<{ ref: TranscriptRef } | null>(null)
  const [messages, setMessages] = useState<ParsedMessage[]>([])
  const [selectedUserIdx, setSelectedUserIdx] = useState<Set<number>>(() => new Set())

  const [llm, setLlm] = useState<LlmSettings>(() => loadLlm())
  const [out, setOut] = useState('')
  const [llmModalOpen, setLlmModalOpen] = useState(false)

  const [expandedProjectIds, setExpandedProjectIds] = useState<Set<string>>(() => new Set())
  const [agentTitleByPath, setAgentTitleByPath] = useState<Record<string, string>>({})

  /** 每条用户发言下 AI 区块是否展开；另有 expandAllAi 总开关 */
  const [expandedAiKeys, setExpandedAiKeys] = useState<Set<string>>(() => new Set())
  const [expandAllAi, setExpandAllAi] = useState(false)

  const turns = useMemo(() => groupIntoTurns(messages), [messages])

  useEffect(() => {
    saveLlm(llm)
  }, [llm])

  useEffect(() => {
    return () => {
      if (copyUserHintTimerRef.current) clearTimeout(copyUserHintTimerRef.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      setErr(null)
      setBusy('scan')
      try {
        const root = await window.api.defaultProjectsRoot()
        const next = await window.api.discover(root)
        if (cancelled) return
        setRefs(next)
        setActive(null)
        setMessages([])
        setSelectedUserIdx(new Set())
        setExpandedProjectIds(new Set())
        setAgentTitleByPath({})
        setExpandedAiKeys(new Set())
        setExpandAllAi(false)
        setOut('')
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setBusy(null)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const grouped = useMemo(() => groupByProject(refs), [refs])

  const sortedProjectIds = useMemo(
    () => [...grouped.keys()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
    [grouped],
  )

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const paths: string[] = []
      for (const pid of expandedProjectIds) {
        paths.push(...(grouped.get(pid) ?? []).map((r) => r.transcriptPath))
      }
      setAgentTitleByPath((prev) => {
        const missing = paths.filter((p) => !prev[p])
        if (!missing.length) return prev
        void window.api
          .resolveAgentDisplayNames({
            transcriptPaths: missing,
            llm: llm.apiKey.trim()
              ? { baseUrl: llm.baseUrl, apiKey: llm.apiKey, model: llm.model }
              : undefined,
            locale: appLocale,
          })
          .then((t) => {
            if (!cancelled) setAgentTitleByPath((cur) => ({ ...cur, ...t }))
          })
        return prev
      })
    })()
    return () => {
      cancelled = true
    }
  }, [expandedProjectIds, grouped, llm.apiKey, llm.baseUrl, llm.model, appLocale])

  const toggleProjectExpanded = useCallback((projectId: string) => {
    setExpandedProjectIds((prev) => {
      const n = new Set(prev)
      if (n.has(projectId)) n.delete(projectId)
      else n.add(projectId)
      return n
    })
  }, [])

  const openTranscript = useCallback(async (ref: TranscriptRef) => {
    setErr(null)
    if (copyUserHintTimerRef.current) {
      clearTimeout(copyUserHintTimerRef.current)
      copyUserHintTimerRef.current = null
    }
    setCopyUserHint(null)
    setBusy('load')
    setActive({ ref })
    setExpandedProjectIds((prev) => {
      const n = new Set(prev)
      n.add(ref.projectId)
      return n
    })
    setSelectedUserIdx(new Set())
    setExpandedAiKeys(new Set())
    setExpandAllAi(false)
    setOut('')
    try {
      const msgs = await window.api.readTranscript(ref.transcriptPath)
      setMessages(msgs)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
      setMessages([])
    } finally {
      setBusy(null)
    }
  }, [])

  const toggleSelectUser = useCallback((idx: number) => {
    setSelectedUserIdx((prev) => {
      const n = new Set(prev)
      if (n.has(idx)) n.delete(idx)
      else n.add(idx)
      return n
    })
  }, [])

  const selectAllUsersInTurns = useCallback(() => {
    const n = new Set<number>()
    for (const t of turns) {
      if (t.kind === 'pair') n.add(t.user.index)
    }
    setSelectedUserIdx(n)
  }, [turns])

  const clearSelection = useCallback(() => setSelectedUserIdx(new Set()), [])

  const isAiExpanded = useCallback(
    (turn: ConversationTurn) => {
      if (expandAllAi) return true
      return expandedAiKeys.has(turnAiExpandedKey(turn))
    },
    [expandAllAi, expandedAiKeys],
  )

  const toggleAiExpanded = useCallback((turn: ConversationTurn) => {
    const key = turnAiExpandedKey(turn)
    setExpandedAiKeys((prev) => {
      const n = new Set(prev)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })
  }, [])

  const runLlm = useCallback(
    async (label: string, messagesForModel: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>) => {
      setErr(null)
      if (!llm.apiKey.trim()) {
        setErr(t('app.errFillApiKeyOrCopy'))
        return
      }
      setBusy('llm')
      setOut(t('run.generating', { label }))
      try {
        const text = await window.api.llm({
          settings: llm,
          messages: messagesForModel,
          temperature: 0.2,
          uiLocale: appLocale,
        })
        setOut(text)
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
        setOut('')
      } finally {
        setBusy(null)
      }
    },
    [llm, t, appLocale],
  )

  const summarizeSelection = useCallback(async () => {
    const chosen = messages
      .filter((m) => m.role === 'user' && selectedUserIdx.has(m.index))
      .sort((a, b) => a.index - b.index)
    if (!chosen.length) {
      setErr(t('app.errSelectUser'))
      return
    }
    if (!llm.apiKey.trim()) {
      setErr(t('app.errNoApiKeyCopy'))
      return
    }
    const block = chosen
      .map((m, i) => `${t('app.summarizeChunkHead', { i: i + 1, index: m.index })}\n${formatUserExportText(m)}`)
      .join('\n\n')
    const { system, user } = summarizeSelectedUserRequirementsPrompt(block, appLocale)
    await runLlm(t('run.labelSummarize'), [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ])
  }, [messages, runLlm, selectedUserIdx, llm.apiKey, t, appLocale])

  const copySelectedUserTexts = useCallback(async () => {
    const chosen = messages
      .filter((m) => m.role === 'user' && selectedUserIdx.has(m.index))
      .sort((a, b) => a.index - b.index)
    if (!chosen.length) {
      setErr(t('app.errNothingToCopy'))
      return
    }
    const sep = '\n\n---\n\n'
    const header = active
      ? `${t('userExport.sourceProject', { name: humanizeProjectSlug(active.ref.projectId) })}\n${t('userExport.agentId', { id: active.ref.agentId })}\n\n`
      : ''
    const text = header + chosen.map((m) => formatUserExportText(m).trim()).join(sep)
    try {
      await navigator.clipboard.writeText(text)
      setErr(null)
      if (copyUserHintTimerRef.current) clearTimeout(copyUserHintTimerRef.current)
      setCopyUserHint(t('app.copyOk', { count: chosen.length }))
      copyUserHintTimerRef.current = setTimeout(() => {
        setCopyUserHint(null)
        copyUserHintTimerRef.current = null
      }, 2800)
    } catch {
      setCopyUserHint(null)
      setErr(t('app.errCopyClipboard'))
    }
  }, [messages, selectedUserIdx, active, t])

  const buildProjectCorpus = useCallback(
    async (projectId: string) => {
      const list = (grouped.get(projectId) ?? []).slice().sort((a, b) => a.mtimeMs - b.mtimeMs)
      const chunks: string[] = []
      const userTexts: string[] = []
      let seq = 0
      for (const r of list) {
        const msgs = await window.api.readTranscript(r.transcriptPath)
        for (const m of msgs) {
          if (m.role !== 'user') continue
          const text = formatUserExportText(m).trim()
          if (!text) continue
          seq += 1
          const plain = m.displayText.trim()
          if (plain) userTexts.push(plain)
          chunks.push(
            t('buildCorpus.chunk', {
              projectId,
              agentId: r.agentId,
              seq: String(seq),
              index: String(m.index),
              text,
            }),
          )
        }
      }
      return { corpus: corpusFromChunksWithinBudget(chunks), userTexts }
    },
    [grouped, t],
  )

  const genMdc = useCallback(
    async (projectId: string) => {
      setErr(null)
      if (!llm.apiKey.trim()) {
        setErr(t('app.errLlmKeyRequired'))
        return
      }
      setBusy('llm')
      setOut(t('run.aggregating'))
      try {
        const { corpus, userTexts } = await buildProjectCorpus(projectId)
        const repeated = extractRepeatedUserPhrases(userTexts, { minLen: 10, minCount: 2, maxItems: 30 })
        const { system, user } = projectMdcRulesPrompt(
          { repeatedPhrases: repeated, userCorpusChronological: corpus },
          appLocale,
        )
        setOut(t('run.mdcGen'))
        const text = await window.api.llm({
          settings: llm,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          temperature: 0.2,
          uiLocale: appLocale,
        })
        setOut(text)
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
        setOut('')
      } finally {
        setBusy(null)
      }
    },
    [buildProjectCorpus, llm, t, appLocale],
  )

  const genSpec = useCallback(
    async (projectId: string) => {
      setErr(null)
      if (!llm.apiKey.trim()) {
        setErr(t('app.errLlmKeyRequired'))
        return
      }
      setBusy('llm')
      setOut(t('run.aggregating'))
      try {
        const { corpus } = await buildProjectCorpus(projectId)
        const { system, user } = projectFullRequirementsPrompt(corpus, appLocale)
        setOut(t('run.specGen'))
        const text = await window.api.llm({
          settings: llm,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          temperature: 0.2,
          uiLocale: appLocale,
        })
        setOut(text)
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
        setOut('')
      } finally {
        setBusy(null)
      }
    },
    [buildProjectCorpus, llm, t, appLocale],
  )

  const summarizeAllAgentsToDownloads = useCallback(
    async (projectId: string) => {
      setErr(null)
      setBusy('llm')
      const useAi = !!llm.apiKey.trim()
      const items = (grouped.get(projectId) ?? [])
        .slice()
        .sort((a, b) => a.mtimeMs - b.mtimeMs || a.agentId.localeCompare(b.agentId))
      const payloads: AgentRequirementsExportPayload[] = []

      try {
        let i = 0
        for (const r of items) {
          i += 1
          setOut(t('run.exportLine', { i, n: items.length, id: shortAgentId(r.agentId) }))
          const msgs = await window.api.readTranscript(r.transcriptPath)
          const corpus = buildAgentLlmUserCorpus(msgs)
          const { markdown, images } = buildAgentUserMarkdownExport(msgs)

          if (!corpus.trim() && !images.length) continue

          let summaryMarkdown: string | null = null
          if (useAi && corpus.trim()) {
            try {
              const { system, user } = agentFullRequirementsPrompt(r.agentId, corpus, appLocale)
              const text = await window.api.llm({
                settings: llm,
                messages: [
                  { role: 'system', content: system },
                  { role: 'user', content: user },
                ],
                temperature: 0.2,
                uiLocale: appLocale,
              })
              const trimmed = text.trim()
              summaryMarkdown = trimmed.length ? trimmed : null
            } catch {
              summaryMarkdown = null
            }
          }

          payloads.push({
            agentId: r.agentId,
            summaryMarkdown: useAi ? summaryMarkdown : null,
            userCorpusMarkdown: markdown,
            images,
          })
        }

        if (!payloads.length) {
          setErr(t('app.errNoExportMessages'))
          setOut('')
          return
        }

        const result = await window.api.exportRequirementsToDownloads({
          projectId,
          agents: payloads,
          locale: appLocale,
        })
        const { rootPath, downloadsRoot, exportParentResolved, exportLocationNote, lastExportPointerFile } = result
        setErr(null)
        const lines = [
          t('export.done'),
          exportLocationNote,
          '',
          t('export.openParentHint'),
          '',
          t('export.parentLine'),
          exportParentResolved,
          '',
          t('export.downloadsLine'),
          downloadsRoot,
          '',
          t('export.fullPathLine'),
          rootPath,
          '',
          t('export.pointerLine'),
          lastExportPointerFile,
        ]
        try {
          await navigator.clipboard.writeText(rootPath)
          lines.push('', t('app.copyPathOk'))
        } catch {
          lines.push('', t('app.copyPathFail'))
        }
        setOut(lines.join('\n'))
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
        setOut('')
      } finally {
        setBusy(null)
      }
    },
    [grouped, llm, t, appLocale],
  )

  const copyOut = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(out)
    } catch {
      setErr(t('app.errCopyOut'))
    }
  }, [out, t])

  const hasApiKey = !!llm.apiKey.trim()
  const selectedCount = useMemo(
    () => messages.filter((m) => m.role === 'user' && selectedUserIdx.has(m.index)).length,
    [messages, selectedUserIdx],
  )

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="tree">
          {refs.length === 0 ? (
            <div className="tree-empty">
              {busy === 'scan' ? t('app.scanWait') : t('app.noRecords')}
            </div>
          ) : (
            sortedProjectIds.map((projectId) => {
              const items = grouped.get(projectId) ?? []
              const open = expandedProjectIds.has(projectId)
              const projectLabel = humanizeProjectSlug(projectId)
              return (
                <div key={projectId} className="project-block">
                  <button
                    type="button"
                    className={`project-row ${open ? 'open' : ''}`}
                    onClick={() => toggleProjectExpanded(projectId)}
                    aria-expanded={open}
                    title={projectId}
                  >
                    <span className="chevron" aria-hidden>
                      {open ? '▼' : '▶'}
                    </span>
                    <span className="project-name">{projectLabel}</span>
                    <span className="project-meta">{t('app.projectAgents', { count: items.length })}</span>
                  </button>
                  {open ? (
                    <div className="project-body">
                      <div className="project-actions">
                        <button type="button" onClick={() => void genMdc(projectId)} disabled={busy !== null}>
                          {t('app.projectMdc')}
                        </button>
                        <button type="button" onClick={() => void genSpec(projectId)} disabled={busy !== null}>
                          {t('app.projectSpec')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void summarizeAllAgentsToDownloads(projectId)}
                          disabled={busy !== null}
                          title={
                            hasApiKey
                              ? t('app.exportAllTitleWithKey')
                              : t('app.exportAllTitleNoKey')
                          }
                        >
                          {t('app.exportAllCta')}
                        </button>
                      </div>
                      <ul className="agent-list">
                        {items.map((r) => {
                          const title = agentTitleByPath[r.transcriptPath]?.trim()
                          const primary = title || t('app.sessionDefault', { id: shortAgentId(r.agentId) })
                          return (
                            <li key={r.transcriptPath} className="agent-item">
                              <button
                                type="button"
                                className={`agent-btn ${active?.ref.transcriptPath === r.transcriptPath ? 'active' : ''}`}
                                onClick={() => void openTranscript(r)}
                                title={`${r.agentId}\n${r.transcriptPath}`}
                              >
                                <div className="agent-title-line">{primary}</div>
                                <div className="agent-id-line">{shortAgentId(r.agentId)}</div>
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
        </div>
      </aside>

      <section className="main">
        <div className="toolbar">
          <button type="button" onClick={() => setExpandAllAi((v) => !v)} disabled={!turns.length || busy !== null}>
            {expandAllAi ? t('app.expandAllAiCollapse') : t('app.expandAllAiExpand')}
          </button>
          <button type="button" onClick={selectAllUsersInTurns} disabled={!turns.length || busy !== null}>
            {t('app.selectAllUsers')}
          </button>
          <button type="button" onClick={clearSelection} disabled={!messages.length || busy !== null}>
            {t('app.clearSelection')}
          </button>
          <button
            type="button"
            onClick={() => void copySelectedUserTexts()}
            disabled={!selectedCount || busy !== null}
          >
            {t('app.copyUserBase')}
            {selectedCount ? t('app.copyUserCount', { count: selectedCount }) : ''}
          </button>
          {copyUserHint ? (
            <span className="hint toolbar-copy-ok" role="status" aria-live="polite">
              {copyUserHint}
            </span>
          ) : null}
          <button
            type="button"
            className="primary"
            onClick={() => void summarizeSelection()}
            disabled={busy !== null || !selectedCount || !hasApiKey}
            title={!hasApiKey ? t('llm.titleSetKey') : undefined}
          >
            {t('app.summarizeSelected')}
          </button>
          <button type="button" onClick={() => setLlmModalOpen(true)}>
            {t('app.llmConfig')}
            {hasApiKey ? t('app.llmConfigKeyOk') : ''}
          </button>

          {active ? (
            <span className="hint toolbar-hint">
              {t('app.currentAgentLabel')}{' '}
              <span className="mono-inline">{active.ref.agentId}</span>
            </span>
          ) : (
            <span className="hint toolbar-hint">{t('app.pickAgentHint')}</span>
          )}
        </div>

        <div className="messages">
          {busy === 'load' ? <div className="hint pad-msg">{t('app.loading')}</div> : null}
          {!messages.length && busy !== 'load' ? (
            <div className="hint pad-msg">
              {active ? t('app.noMessages') : t('app.pickFromSidebar')}
            </div>
          ) : null}
          {turns.map((turn) => {
            if (turn.kind === 'orphan-assistant') {
              const expanded = isAiExpanded(turn)
              const n = turn.assistants.length
              return (
                <div key={turnAiExpandedKey(turn)} className="turn-wrap orphan">
                  <div className="turn-orphan-head">
                    <span className="badge badge-ai">AI</span>
                    <span className="hint">{t('app.orphanHead', { count: n })}</span>
                    {n > 0 ? (
                      <button type="button" className="linkish" onClick={() => toggleAiExpanded(turn)}>
                        {expanded ? t('app.collapse') : t('app.expand')}
                      </button>
                    ) : null}
                  </div>
                  {expanded
                    ? turn.assistants.map((m) => (
                        <pre key={m.index} className="pre turn-ai-inner">
                          {m.displayText || t('app.empty')}
                        </pre>
                      ))
                    : null}
                </div>
              )
            }

            const { user, assistants } = turn
            const expanded = isAiExpanded(turn)
            const hasAi = assistants.length > 0
            const checked = selectedUserIdx.has(user.index)

            return (
              <div key={user.index} className="turn-wrap">
                <div className="turn-user">
                  <div className="turn-user-head">
                    <span className="badge badge-user">{t('app.user')}</span>
                    <span className="hint"># {user.index}</span>
                    <label className="pick-label">
                      <input type="checkbox" checked={checked} onChange={() => toggleSelectUser(user.index)} />
                      {t('app.select')}
                    </label>
                  </div>
                  {user.userImagePaths?.length ? (
                    <UserEmbeddedImages key={user.index} paths={user.userImagePaths} />
                  ) : null}
                  {user.displayText.trim() ? (
                    <pre className="pre">{user.displayText}</pre>
                  ) : user.userImagePaths?.length ? null : (
                    <pre className="pre">{t('app.empty')}</pre>
                  )}
                </div>

                {hasAi ? (
                  <div className="turn-ai-toolbar">
                    <button type="button" className="linkish" onClick={() => toggleAiExpanded(turn)}>
                      {expanded
                        ? t('app.collapseAi')
                        : t('app.viewAi', { count: assistants.length })}
                    </button>
                  </div>
                ) : (
                  <div className="turn-ai-toolbar muted">{t('app.noAiAfter')}</div>
                )}

                {hasAi && expanded ? (
                  <div className="turn-ai-block">
                    {assistants.map((m) => (
                      <div key={m.index} className="turn-ai-chunk">
                        <div className="turn-ai-chunk-head">
                          <span className="badge badge-ai">AI</span>
                          <span className="hint"># {m.index}</span>
                        </div>
                        <pre className="pre">{m.displayText || t('app.empty')}</pre>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>

        <div className="panel">
          <div className="panel-header">
            <strong>{t('app.output')}</strong>
            <div className="panel-header-actions">
              <button
                type="button"
                className="primary"
                onClick={() => void summarizeSelection()}
                disabled={busy !== null || !selectedCount || !hasApiKey}
                title={!hasApiKey ? t('llm.titleSetKey') : undefined}
              >
                {t('app.summarizeSelectedShort')}
              </button>
              <button type="button" onClick={() => void copyOut()} disabled={!out}>
                {t('app.copy')}
              </button>
            </div>
          </div>
          {err ? <div className="error">{err}</div> : null}
          <textarea className="outbox" value={out} readOnly placeholder={t('app.outPlaceholder')} />
        </div>

        <LlmConfigModal
          open={llmModalOpen}
          onClose={() => setLlmModalOpen(false)}
          llm={llm}
          onSave={(next) => setLlm(next)}
        />
      </section>
    </div>
  )
}
