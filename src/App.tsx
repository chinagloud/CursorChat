import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  }, [expandedProjectIds, grouped, llm.apiKey, llm.baseUrl, llm.model])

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
        setErr('请先在「大模型配置」中填写 API Key，或使用「复制已选用户发言」粘贴到外部大模型。')
        return
      }
      setBusy('llm')
      setOut(`（${label}生成中…）`)
      try {
        const text = await window.api.llm({
          settings: llm,
          messages: messagesForModel,
          temperature: 0.2,
        })
        setOut(text)
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
        setOut('')
      } finally {
        setBusy(null)
      }
    },
    [llm],
  )

  const summarizeSelection = useCallback(async () => {
    const chosen = messages
      .filter((m) => m.role === 'user' && selectedUserIdx.has(m.index))
      .sort((a, b) => a.index - b.index)
    if (!chosen.length) {
      setErr('请勾选至少一条用户发言。')
      return
    }
    if (!llm.apiKey.trim()) {
      setErr('未配置 API Key：请打开「大模型配置」，或使用「复制已选用户发言」粘贴到外部大模型总结。')
      return
    }
    const block = chosen
      .map((m, i) => `### 片段 ${i + 1}（#${m.index}）\n${formatUserExportText(m)}`)
      .join('\n\n')
    const { system, user } = summarizeSelectedUserRequirementsPrompt(block)
    await runLlm('总结选中需求', [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ])
  }, [messages, runLlm, selectedUserIdx, llm.apiKey])

  const copySelectedUserTexts = useCallback(async () => {
    const chosen = messages
      .filter((m) => m.role === 'user' && selectedUserIdx.has(m.index))
      .sort((a, b) => a.index - b.index)
    if (!chosen.length) {
      setErr('没有已选中的用户发言可复制。')
      return
    }
    const sep = '\n\n---\n\n'
    const header = active
      ? `# 来源项目: ${humanizeProjectSlug(active.ref.projectId)}\n# Agent ID: ${active.ref.agentId}\n\n`
      : ''
    const text = header + chosen.map((m) => formatUserExportText(m).trim()).join(sep)
    try {
      await navigator.clipboard.writeText(text)
      setErr(null)
      if (copyUserHintTimerRef.current) clearTimeout(copyUserHintTimerRef.current)
      setCopyUserHint(`已复制 ${chosen.length} 条到剪贴板`)
      copyUserHintTimerRef.current = setTimeout(() => {
        setCopyUserHint(null)
        copyUserHintTimerRef.current = null
      }, 2800)
    } catch {
      setCopyUserHint(null)
      setErr('复制失败：请检查系统剪贴板权限。')
    }
  }, [messages, selectedUserIdx, active])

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
          chunks.push(`### [${projectId} / ${r.agentId}] 用户 #${seq}（文件内序号 ${m.index}）\n${text}`)
        }
      }
      return { corpus: chunks.join('\n\n'), userTexts }
    },
    [grouped],
  )

  const genMdc = useCallback(
    async (projectId: string) => {
      setErr(null)
      if (!llm.apiKey.trim()) {
        setErr('请先在「大模型配置」中填写 API Key。')
        return
      }
      setBusy('llm')
      setOut('（正在汇总项目用户原话…）')
      try {
        const { corpus, userTexts } = await buildProjectCorpus(projectId)
        const repeated = extractRepeatedUserPhrases(userTexts, { minLen: 10, minCount: 2, maxItems: 30 })
        const { system, user } = projectMdcRulesPrompt({ repeatedPhrases: repeated, userCorpusChronological: corpus })
        setOut('（正在生成 `.mdc` 规则草案…）')
        const text = await window.api.llm({
          settings: llm,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          temperature: 0.2,
        })
        setOut(text)
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
        setOut('')
      } finally {
        setBusy(null)
      }
    },
    [buildProjectCorpus, llm],
  )

  const genSpec = useCallback(
    async (projectId: string) => {
      setErr(null)
      if (!llm.apiKey.trim()) {
        setErr('请先在「大模型配置」中填写 API Key。')
        return
      }
      setBusy('llm')
      setOut('（正在汇总项目用户原话…）')
      try {
        const { corpus } = await buildProjectCorpus(projectId)
        const { system, user } = projectFullRequirementsPrompt(corpus)
        setOut('（正在生成详细需求文档…）')
        const text = await window.api.llm({
          settings: llm,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          temperature: 0.2,
        })
        setOut(text)
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
        setOut('')
      } finally {
        setBusy(null)
      }
    },
    [buildProjectCorpus, llm],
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
          setOut(`（导出中 ${i}/${items.length}：${shortAgentId(r.agentId)}）`)
          const msgs = await window.api.readTranscript(r.transcriptPath)
          const corpus = buildAgentLlmUserCorpus(msgs)
          const { markdown, images } = buildAgentUserMarkdownExport(msgs)

          if (!corpus.trim() && !images.length) continue

          let summaryMarkdown: string | null = null
          if (useAi && corpus.trim()) {
            try {
              const { system, user } = agentFullRequirementsPrompt(r.agentId, corpus)
              const text = await window.api.llm({
                settings: llm,
                messages: [
                  { role: 'system', content: system },
                  { role: 'user', content: user },
                ],
                temperature: 0.2,
              })
              const t = text.trim()
              summaryMarkdown = t.length ? t : null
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
          setErr('该项目下没有可导出的用户消息。')
          setOut('')
          return
        }

        const { rootPath, downloadsRoot } = await window.api.exportRequirementsToDownloads({
          projectId,
          agents: payloads,
        })
        setErr(null)
        setOut(
          [
            '导出完成。请在资源管理器的「下载」中查找以「Cursor需求总结-」开头的文件夹（根目录内应有「导出说明.txt」）。',
            '',
            '系统返回的「下载」根目录（若使用 OneDrive 等，可能不在 C 盘 Users 下的默认 Downloads）：',
            downloadsRoot,
            '',
            '本次导出完整路径（可复制整行到资源管理器地址栏）：',
            rootPath,
          ].join('\n'),
        )
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e))
        setOut('')
      } finally {
        setBusy(null)
      }
    },
    [grouped, llm],
  )

  const copyOut = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(out)
    } catch {
      setErr('复制失败：浏览器剪贴板权限受限。')
    }
  }, [out])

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
              {busy === 'scan'
                ? '正在扫描本机 Cursor 对话记录…'
                : '未发现记录：请确认本机已使用 Cursor 产生对话，且各项目目录下存在 agent-transcripts。'}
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
                    <span className="project-meta">{items.length} 个</span>
                  </button>
                  {open ? (
                    <div className="project-body">
                      <div className="project-actions">
                        <button type="button" onClick={() => void genMdc(projectId)} disabled={busy !== null}>
                          项目：生成 .mdc 规则
                        </button>
                        <button type="button" onClick={() => void genSpec(projectId)} disabled={busy !== null}>
                          项目：详细需求文档
                        </button>
                        <button
                          type="button"
                          onClick={() => void summarizeAllAgentsToDownloads(projectId)}
                          disabled={busy !== null}
                          title={
                            hasApiKey
                              ? '每个 Agent 调用 AI 生成需求总结；失败则写入用户原话与图片'
                              : '未配置大模型 Key：将导出各 Agent 用户原话与粘贴图片到「下载」'
                          }
                        >
                          总结所有需求 → 下载
                        </button>
                      </div>
                      <ul className="agent-list">
                        {items.map((r) => {
                          const title = agentTitleByPath[r.transcriptPath]?.trim()
                          const primary = title || `会话 · ${shortAgentId(r.agentId)}`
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
            {expandAllAi ? '收起全部 AI' : '展开全部 AI'}
          </button>
          <button type="button" onClick={selectAllUsersInTurns} disabled={!turns.length || busy !== null}>
            全选用户
          </button>
          <button type="button" onClick={clearSelection} disabled={!messages.length || busy !== null}>
            清空勾选
          </button>
          <button
            type="button"
            onClick={() => void copySelectedUserTexts()}
            disabled={!selectedCount || busy !== null}
          >
            复制已选用户发言{selectedCount ? `（${selectedCount}）` : ''}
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
            title={!hasApiKey ? '请先点击「大模型配置」填写 API Key' : undefined}
          >
            AI 总结已选需求
          </button>
          <button type="button" onClick={() => setLlmModalOpen(true)}>
            大模型配置{hasApiKey ? '（已填 Key）' : ''}
          </button>

          {active ? (
            <span className="hint toolbar-hint">
              当前：<span className="mono-inline">{active.ref.agentId}</span>
            </span>
          ) : (
            <span className="hint toolbar-hint">展开左侧项目并选择一个 Agent</span>
          )}
        </div>

        <div className="messages">
          {busy === 'load' ? <div className="hint pad-msg">加载中…</div> : null}
          {!messages.length && busy !== 'load' ? (
            <div className="hint pad-msg">
              {active ? '该记录暂无解析到的消息。' : '请从左侧展开项目并选择一个 Agent。'}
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
                    <span className="hint">对话开头（无前置用户） · {n} 条</span>
                    {n > 0 ? (
                      <button type="button" className="linkish" onClick={() => toggleAiExpanded(turn)}>
                        {expanded ? '收起' : '展开'}
                      </button>
                    ) : null}
                  </div>
                  {expanded
                    ? turn.assistants.map((m) => (
                        <pre key={m.index} className="pre turn-ai-inner">
                          {m.displayText || '（空）'}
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
                    <span className="badge badge-user">用户</span>
                    <span className="hint"># {user.index}</span>
                    <label className="pick-label">
                      <input type="checkbox" checked={checked} onChange={() => toggleSelectUser(user.index)} />
                      选中
                    </label>
                  </div>
                  {user.userImagePaths?.length ? (
                    <UserEmbeddedImages key={user.index} paths={user.userImagePaths} />
                  ) : null}
                  {user.displayText.trim() ? (
                    <pre className="pre">{user.displayText}</pre>
                  ) : user.userImagePaths?.length ? null : (
                    <pre className="pre">（空）</pre>
                  )}
                </div>

                {hasAi ? (
                  <div className="turn-ai-toolbar">
                    <button type="button" className="linkish" onClick={() => toggleAiExpanded(turn)}>
                      {expanded ? '▼ 收起 AI 回复' : `▶ 查看 AI 回复（${assistants.length} 段）`}
                    </button>
                  </div>
                ) : (
                  <div className="turn-ai-toolbar muted">（本条之后暂无 AI 回复）</div>
                )}

                {hasAi && expanded ? (
                  <div className="turn-ai-block">
                    {assistants.map((m) => (
                      <div key={m.index} className="turn-ai-chunk">
                        <div className="turn-ai-chunk-head">
                          <span className="badge badge-ai">AI</span>
                          <span className="hint"># {m.index}</span>
                        </div>
                        <pre className="pre">{m.displayText || '（空）'}</pre>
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
            <strong>输出</strong>
            <div className="panel-header-actions">
              <button
                type="button"
                className="primary"
                onClick={() => void summarizeSelection()}
                disabled={busy !== null || !selectedCount || !hasApiKey}
                title={!hasApiKey ? '请先打开「大模型配置」填写 API Key' : undefined}
              >
                总结已选
              </button>
              <button type="button" onClick={() => void copyOut()} disabled={!out}>
                复制
              </button>
            </div>
          </div>
          {err ? <div className="error">{err}</div> : null}
          <textarea className="outbox" value={out} readOnly placeholder="内置 AI 总结或项目级生成的结果会显示在这里…" />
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
