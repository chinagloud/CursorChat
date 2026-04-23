import { useCallback, useEffect, useMemo, useState } from 'react'
import type { LlmSettings, ParsedMessage, TranscriptRef, ViewMode } from './types'
import { extractRepeatedUserPhrases } from './lib/repeat'
import {
  projectFullRequirementsPrompt,
  projectMdcRulesPrompt,
  summarizeSelectedUserRequirementsPrompt,
} from './prompts'

const LS_KEY = 'cursor-inspector.llm'

function loadLlm(): LlmSettings {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) {
      return {
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-4o-mini',
      }
    }
    const v = JSON.parse(raw) as Partial<LlmSettings>
    return {
      baseUrl: typeof v.baseUrl === 'string' && v.baseUrl ? v.baseUrl : 'https://api.openai.com/v1',
      apiKey: typeof v.apiKey === 'string' ? v.apiKey : '',
      model: typeof v.model === 'string' && v.model ? v.model : 'gpt-4o-mini',
    }
  } catch {
    return { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' }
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

function visibleMessages(mode: ViewMode, msgs: ParsedMessage[]): ParsedMessage[] {
  if (mode === 'all') return msgs
  return msgs.filter((m) => (mode === 'user' ? m.role === 'user' : m.role === 'assistant'))
}

export function App() {
  const [projectsRoot, setProjectsRoot] = useState('')
  const [refs, setRefs] = useState<TranscriptRef[]>([])
  const [busy, setBusy] = useState<'scan' | 'load' | 'llm' | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const [active, setActive] = useState<{ ref: TranscriptRef } | null>(null)
  const [messages, setMessages] = useState<ParsedMessage[]>([])
  const [viewMode, setViewMode] = useState<ViewMode>('user')
  const [selectedUserIdx, setSelectedUserIdx] = useState<Set<number>>(() => new Set())

  const [llm, setLlm] = useState<LlmSettings>(() => loadLlm())
  const [out, setOut] = useState('')

  useEffect(() => {
    saveLlm(llm)
  }, [llm])

  useEffect(() => {
    void (async () => {
      try {
        const p = await window.api.defaultProjectsRoot()
        setProjectsRoot(p)
      } catch {
        // ignore
      }
    })()
  }, [])

  const grouped = useMemo(() => groupByProject(refs), [refs])

  const scan = useCallback(async () => {
    setErr(null)
    setBusy('scan')
    try {
      const next = await window.api.discover(projectsRoot)
      setRefs(next)
      setActive(null)
      setMessages([])
      setSelectedUserIdx(new Set())
      setOut('')
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }, [projectsRoot])

  const openTranscript = useCallback(async (ref: TranscriptRef) => {
    setErr(null)
    setBusy('load')
    setActive({ ref })
    setSelectedUserIdx(new Set())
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

  const selectAllVisibleUser = useCallback(() => {
    const vis = visibleMessages(viewMode, messages)
    const n = new Set<number>()
    for (const m of vis) {
      if (m.role === 'user') n.add(m.index)
    }
    setSelectedUserIdx(n)
  }, [messages, viewMode])

  const clearSelection = useCallback(() => setSelectedUserIdx(new Set()), [])

  const runLlm = useCallback(
    async (label: string, messagesForModel: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>) => {
      setErr(null)
      if (!llm.apiKey.trim()) {
        setErr('请先在底部填写 API Key（仅用于本机调用 OpenAI 兼容接口，不会上传到你的对话记录服务器）。')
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
      setErr('请先在当前 Agent 记录中勾选至少一条“用户”消息。')
      return
    }
    const block = chosen.map((m, i) => `### 片段 ${i + 1}（#${m.index}）\n${m.displayText}`).join('\n\n')
    const { system, user } = summarizeSelectedUserRequirementsPrompt(block)
    await runLlm('总结选中需求', [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ])
  }, [messages, runLlm, selectedUserIdx])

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
          const text = m.displayText.trim()
          if (!text) continue
          seq += 1
          userTexts.push(text)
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
        setErr('请先在底部填写 API Key。')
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
        setErr('请先在底部填写 API Key。')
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

  const pickRoot = useCallback(async () => {
    const p = await window.api.pickProjectsRoot()
    if (p) setProjectsRoot(p)
  }, [])

  const copyOut = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(out)
    } catch {
      setErr('复制失败：浏览器剪贴板权限受限。')
    }
  }, [out])

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="path-row">
            <input
              value={projectsRoot}
              onChange={(e) => setProjectsRoot(e.target.value)}
              placeholder="Cursor projects 根目录，例如 C:\Users\你\.cursor\projects"
            />
          </div>
          <div className="path-row">
            <button type="button" className="primary" onClick={() => void scan()} disabled={busy !== null}>
              {busy === 'scan' ? '扫描中…' : '扫描对话'}
            </button>
            <button type="button" onClick={() => void pickRoot()} disabled={busy !== null}>
              选择目录…
            </button>
            <button
              type="button"
              onClick={() => void window.api.defaultProjectsRoot().then(setProjectsRoot)}
              disabled={busy !== null}
            >
              填入默认路径
            </button>
          </div>
          <div className="hint">说明：本工具读取本机 `agent-transcripts` 下的 `.jsonl` 文件；不会访问网络获取对话（除你主动触发的 AI 总结）。</div>
        </div>

        <div className="tree">
          {refs.length === 0 ? (
            <div className="hint" style={{ padding: 10 }}>
              未发现记录：请确认目录指向 `...\.cursor\projects`，且各项目下存在 `agent-transcripts`。
            </div>
          ) : (
            [...grouped.entries()].map(([projectId, items]) => (
              <div key={projectId} className="project">
                <div className="project-title">项目：{projectId}</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '0 8px 8px' }}>
                  <button type="button" onClick={() => void genMdc(projectId)} disabled={busy !== null}>
                    生成共性规则（.mdc）
                  </button>
                  <button type="button" onClick={() => void genSpec(projectId)} disabled={busy !== null}>
                    生成详细需求文档
                  </button>
                </div>
                {items.map((r) => (
                  <button
                    key={r.transcriptPath}
                    type="button"
                    className={`agent-btn ${active?.ref.transcriptPath === r.transcriptPath ? 'active' : ''}`}
                    onClick={() => void openTranscript(r)}
                    title={r.transcriptPath}
                  >
                    Agent：{r.agentId}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      </aside>

      <section className="main">
        <div className="toolbar">
          <div className="segmented">
            <button type="button" className={viewMode === 'user' ? 'active' : ''} onClick={() => setViewMode('user')}>
              只看用户
            </button>
            <button
              type="button"
              className={viewMode === 'assistant' ? 'active' : ''}
              onClick={() => setViewMode('assistant')}
            >
              只看 AI
            </button>
            <button type="button" className={viewMode === 'all' ? 'active' : ''} onClick={() => setViewMode('all')}>
              全部
            </button>
          </div>

          <button type="button" onClick={selectAllVisibleUser} disabled={!messages.length || busy !== null}>
            全选可见用户
          </button>
          <button type="button" onClick={clearSelection} disabled={!messages.length || busy !== null}>
            清空选择
          </button>
          <button type="button" className="primary" onClick={() => void summarizeSelection()} disabled={busy !== null}>
            总结选中需求（当前 Agent）
          </button>

          {active ? (
            <span className="hint" style={{ paddingLeft: 6 }}>
              当前：{active.ref.projectId} / {active.ref.agentId}
            </span>
          ) : (
            <span className="hint" style={{ paddingLeft: 6 }}>
              请选择左侧某个 Agent
            </span>
          )}
        </div>

        <div className="messages">
          {busy === 'load' ? <div className="hint">加载中…</div> : null}
          {!messages.length && busy !== 'load' ? <div className="hint">暂无消息</div> : null}
          {visibleMessages(viewMode, messages).map((m) => {
            const selectable = m.role === 'user'
            const checked = selectable && selectedUserIdx.has(m.index)
            return (
              <div key={m.index} className={`msg ${m.role === 'assistant' ? 'assistant' : 'user'}`}>
                <div className="msg-head">
                  <span className="badge">{m.role === 'user' ? '用户' : m.role === 'assistant' ? 'AI' : '其他'}</span>
                  <span className="hint"># {m.index}</span>
                  {selectable ? (
                    <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', color: 'var(--text)' }}>
                      <input type="checkbox" checked={checked} onChange={() => toggleSelectUser(m.index)} />
                      加入总结
                    </label>
                  ) : null}
                </div>
                <pre className="pre">{m.displayText || '（空）'}</pre>
              </div>
            )
          })}
        </div>

        <div className="panel">
          <div className="panel-header">
            <strong>输出</strong>
            <button type="button" onClick={() => void copyOut()} disabled={!out}>
              复制
            </button>
          </div>
          {err ? <div className="error">{err}</div> : null}
          <textarea className="outbox" value={out} readOnly placeholder="AI 输出会显示在这里…" />
        </div>

        <div className="settings">
          <label>
            Base URL（OpenAI 兼容）
            <input value={llm.baseUrl} onChange={(e) => setLlm((s) => ({ ...s, baseUrl: e.target.value }))} />
          </label>
          <label>
            Model
            <input value={llm.model} onChange={(e) => setLlm((s) => ({ ...s, model: e.target.value }))} />
          </label>
          <label style={{ gridColumn: '1 / -1' }}>
            API Key（保存在本机 localStorage）
            <input value={llm.apiKey} onChange={(e) => setLlm((s) => ({ ...s, apiKey: e.target.value }))} />
          </label>
        </div>
      </section>
    </div>
  )
}
