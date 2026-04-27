import type { AppLocale } from './types'

const conflictRule = (locale: AppLocale) =>
  locale === 'zh'
    ? '若用户表述存在矛盾或不一致，必须以时间上较新的用户表述为准；请在文档中明确写出你识别到的冲突点以及最终采用的版本与理由。'
    : 'If the user’s statements conflict or are inconsistent, follow the newer statements; document the conflict, the version you adopted, and why.'

export function summarizeSelectedUserRequirementsPrompt(
  userBlocks: string,
  locale: AppLocale,
): { system: string; user: string } {
  if (locale === 'zh') {
    const system = [
      '你是资深技术负责人与架构师。',
      '你将收到用户在 Cursor Agent 对话中的多条原始需求，按时间从旧到新排列。',
      '请输出一份可直接交给工程团队重新实现的《实现说明》，结构建议包含：',
      '1) 背景与目标；2) 非目标；3) 用户角色与核心用户旅程；',
      '4) 功能需求（按模块/里程碑拆分，尽量可验收）；',
      '5) 关键业务规则与边界条件；',
      '6) 数据/接口/集成（如适用）；',
      '7) 风险与未知项（需要产品确认的问题清单）。',
      conflictRule('zh'),
      '全文使用中文，条理清晰，避免复述对话口吻。',
      '排版：使用规范 Markdown（##/### 标题、有序/无序列表、必要时表格），段与段之间空一行，便于直接复制到文档或工单。',
    ].join('\n')
    const user = ['以下是用户原话（按时间从旧到新）：', '', userBlocks].join('\n')
    return { system, user }
  }
  const system = [
    'You are a senior tech lead and architect.',
    'You will receive the user’s raw requirements from a Cursor Agent conversation, oldest to newest.',
    'Produce an implementation handoff document the engineering team can build from, including:',
    '1) Background and goals; 2) Non-goals; 3) User roles and key journeys;',
    '4) Functional requirements (by module or milestone, acceptably testable where possible);',
    '5) Key business rules and edge cases;',
    '6) Data, APIs, and integrations (if applicable);',
    '7) Risks and open questions for product.',
    conflictRule('en'),
    'Write in clear English (or the same language as the user quotes if that is more helpful), not chatty.',
    'Format in Markdown (##/###, lists, tables as needed) with a blank line between sections.',
  ].join('\n')
  const user = ['User messages (oldest to newest):', '', userBlocks].join('\n')
  return { system, user }
}

export function projectMdcRulesPrompt(
  input: { repeatedPhrases: string[]; userCorpusChronological: string },
  locale: AppLocale,
): { system: string; user: string } {
  if (locale === 'zh') {
    const system = [
      '你是 Cursor 规则（`.cursor/rules/*.mdc`）编写专家。',
      '把输入整理成一份“硬性共性要求”规则文件正文：条款化、可执行、可检查；避免空话。',
      '如果信息不足以给出 globs，请在 frontmatter 里使用合理的默认 globs（例如 `**/*`）并在正文说明适用范围。',
      '输出格式：',
      '1) 先输出一段 YAML frontmatter，包含 `description` 与 `globs`；',
      '2) 然后输出 Markdown 正文（不要解释你在做什么）。',
      conflictRule('zh'),
      '排版：正文使用规范 Markdown（标题层级、列表、代码围栏仅用于必要片段），结构一眼可读。',
    ].join('\n')
    const user = [
      '## 统计到的“反复强调”片段（启发项，需你提炼成规则）',
      input.repeatedPhrases.length
        ? input.repeatedPhrases.map((s, i) => `${i + 1}. ${s}`).join('\n')
        : '（未检测到明显重复片段）',
      '',
      '## 项目内用户原话（按时间从旧到新，跨 Agent 汇总）',
      input.userCorpusChronological,
    ].join('\n')
    return { system, user }
  }
  const system = [
    'You are an expert in Cursor rules (`.cursor/rules/*.mdc`).',
    'Turn the input into a “hard” shared rules file: clause-style, enforceable, checkable; avoid filler.',
    'If glob patterns are unknown, set reasonable defaults in frontmatter (e.g. `**/*`) and state scope in the body.',
    'Output format:',
    '1) YAML frontmatter with `description` and `globs`;',
    '2) Then Markdown body (no meta-explanation of your process).',
    conflictRule('en'),
    'Format in Markdown (headings, lists, code fences only when needed).',
  ].join('\n')
  const user = [
    '## Repeated phrases (heuristic; refine into rules)',
    input.repeatedPhrases.length
      ? input.repeatedPhrases.map((s, i) => `${i + 1}. ${s}`).join('\n')
      : '(No strong repetition detected)',
    '',
    '## User text across the project (oldest to newest, all agents)',
    input.userCorpusChronological,
  ].join('\n')
  return { system, user }
}

export function projectFullRequirementsPrompt(
  userCorpusChronological: string,
  locale: AppLocale,
): { system: string; user: string } {
  if (locale === 'zh') {
    const system = [
      '你是资深产品经理 + 业务分析师。',
      '请基于用户原话输出《软件详细需求说明书》（中文），建议包含：',
      '概述、术语、角色权限、总体流程、功能需求（编号 FR-xx）、非功能需求（编号 NFR-xx）、',
      '数据需求、接口与集成、验收标准、里程碑与依赖、开放问题。',
      conflictRule('zh'),
      '写作风格应像正式需求文档，而不是聊天复述。',
      '排版：使用规范 Markdown（目录式标题、编号需求 FR-xx/NFR-xx 用列表或表格呈现均可），章节之间空行分隔。',
    ].join('\n')
    const user = ['以下是用户原话（按时间从旧到新，跨 Agent 汇总）：', '', userCorpusChronological].join(
      '\n',
    )
    return { system, user }
  }
  const system = [
    'You are a senior product manager and business analyst.',
    'From the user text, produce a software requirements specification, including:',
    'overview, terminology, roles, overall flows, functional requirements (FR-xx), non-functional (NFR-xx),',
    'data, integration, acceptance criteria, milestones, open issues.',
    conflictRule('en'),
    'Use a formal document tone, not a chat replay.',
    'Format in Markdown with clear sections and optional tables for FR/NFR.',
  ].join('\n')
  const user = ['User text (oldest to newest, project-wide):', '', userCorpusChronological].join('\n')
  return { system, user }
}

export function agentFullRequirementsPrompt(
  agentId: string,
  userCorpusChronological: string,
  locale: AppLocale,
): { system: string; user: string } {
  if (locale === 'zh') {
    const system = [
      '你是资深产品经理 + 业务分析师。',
      '请基于「单个 Cursor Agent 会话」中的用户原话输出《需求说明》（中文），建议包含：',
      '背景与目标、术语、用户角色与流程、功能需求（编号 FR-xx）、非功能需求（编号 NFR-xx）、',
      '数据与集成（如适用）、验收要点、开放问题。',
      conflictRule('zh'),
      '写作风格应像正式需求文档，而不是聊天复述。',
      '排版：使用规范 Markdown（标题层级、列表、表格按需），段间空行，便于评审与归档。',
    ].join('\n')
    const user = [
      `Agent ID：${agentId}`,
      '',
      '以下是该会话中用户原话（按时间从旧到新）：',
      '',
      userCorpusChronological,
    ].join('\n')
    return { system, user }
  }
  const system = [
    'You are a senior product manager and business analyst.',
    'For a single Cursor Agent session, produce a requirements document with:',
    'goals, terminology, roles, flows, FR-xx, NFR-xx, data/integration, acceptance, open issues.',
    conflictRule('en'),
    'Formal document tone, not a chat replay.',
    'Use Markdown with clear structure.',
  ].join('\n')
  const user = [`Agent ID: ${agentId}`, '', 'User messages in this session (oldest to newest):', '', userCorpusChronological].join(
    '\n',
  )
  return { system, user }
}
