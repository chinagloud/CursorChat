import type { AppLocale } from '../types'

const en = {
  appTitle: 'Cursor Conversation Inspector',
  pickProjectsTitle: 'Choose Cursor projects folder (usually .cursor/projects)',

  llmInvalidRequest: 'Invalid LLM request payload',
  llmMissingMessages: 'LLM request is missing `messages`',
  llmKeyEmpty:
    'API key is empty: open LLM settings, paste a key, and save; if it still fails, you may have closed the dialog without saving.',
  llmBaseEmpty: 'Base URL is empty. Check it in LLM settings.',
  llmNoModel: 'No model selected. Pick a model in LLM settings and save.',
  llmOpenRouterKeyMismatch:
    'The base URL points to OpenRouter, but the key looks like an OpenAI key (e.g. sk-proj-… or sk-…). Create a dedicated key at https://openrouter.ai/keys (often sk-or-…), paste it in LLM settings, and save. OpenAI and OpenRouter keys are not interchangeable.',
  llmHttp401or:
    'Hint: use an OpenRouter key from https://openrouter.ai/keys (often sk-or-…); do not use OpenAI sk-proj- / sk- on an OpenRouter URL. If the key is correct and you still get Missing Authentication, open LLM settings, confirm you clicked Save, trim spaces/quotes from the key, and check the custom endpoint is not the wrong host.',
  llmHttp401generic:
    'Hint: make sure the API key matches the service base URL, and save it in LLM settings.',
  llmContextTooLong:
    'Hint: the request exceeded this model’s context (input + reserved output tokens). This app uses a conservative max_tokens and, for project runs, may truncate from newer messages. If it still fails, use a larger-context model or run per agent and merge.',
  llmNotJson: 'LLM response is not valid JSON: ',
  llmBadResponse: 'Unexpected LLM response: missing choices[0].message.content',
  copyDeniedNotUnderCursor: 'Refused to copy (source must be under user .cursor): ',
  exportParentProbeFail: (paths: [string, string, string]) =>
    `Could not create a test folder in any of these parent directories (permissions or antivirus may block them):\n1) ${paths[0]}\n2) ${paths[1]}\n3) ${paths[2]}\nPlease allow this app, or check write permissions to your Downloads folder.`,
  exportMkdirFail: (parent: string, rootName: string, msg: string) =>
    `Could not create export folder under the parent path.\nParent:\n${parent}\n\nFolder name:\n${rootName}\n\nOriginal error:\n${msg}`,
  exportRootMissingAfterWrite: 'Write seemed to succeed, but the export path could not be verified: ',
  exportMissingProject: 'exportRequirementsToDownloads: missing projectId',
  exportMissingAgents: 'exportRequirementsToDownloads: missing agents array',

  downloadsOk: 'Using the system Downloads folder.',
  docsFallback: 'Could not write to Downloads (permission or security software). Saving under Documents → Cursor requirements export instead.',
  userDataFallback: 'Could not write to Downloads or Documents. Saving to this app’s data directory (path below).',

  docsFolderSegment: 'Cursor requirements export',
  exportReadmeIntro: 'Exported by Cursor Conversation Inspector.',
  exportReadmeTimeLabel: 'Created at (this machine, local time)',
  exportReadmeProjectLabel: 'Project ID',
  exportReadmeLocation: 'Location',
  exportReadmeDownloadsRef: 'System Downloads (reference only; may differ from the parent used this time):',
  exportReadmeParent: 'Parent folder used (this export was created under it):',
  exportReadmeFullPath: 'Full path to this export:',
  exportReadmeSubfolders: 'Each subfolder is one Agent, with a requirements summary or user-messages file and an images folder.',
  exportReadmeSearchHint: 'The root folder name starts with CursorReq-; in File Explorer you can sort or search for CursorReq.',
  lastPointerHint: 'If you still cannot find the export, copy the path in this file into Explorer’s address bar to open the folder.',
  sessionTitleLlm: `You name chat sessions. From the user's first messages in this Agent, output one short title. Rules: output only the title line; 8–26 Chinese characters or a shorter English equivalent; no quotes or guillemets; no full stop or enumeration comma at the end; do not use vague words like "chat", "summary", "user request", or "Agent"; be specific and distinguishable.`,
  sessionUserPrefix: (n: string) => `The following are the first user messages in time order (up to three):\n\n${n}`,
  sessionFallback: (id: string) => `Session · ${id}…`,

  fileSummary: 'requirements-summary.md',
  fileUserCorpus: 'user-messages.md',
  fileReadme: 'export-readme.txt',
  userCorpusMdEmpty: '# User messages\n\n(empty)',
  userCorpusNoMessages: '# User messages\n\n(No user messages available)',
}

const zh = {
  appTitle: 'Cursor 对话记录检视',
  pickProjectsTitle: '选择 Cursor projects 目录（通常为 .cursor/projects）',

  llmInvalidRequest: 'LLM 请求格式无效',
  llmMissingMessages: 'LLM 请求缺少 messages',
  llmKeyEmpty: 'API Key 为空：请打开「大模型配置」填写 Key 并点击保存；若已填写仍失败，请确认未只点了关闭而未保存。',
  llmBaseEmpty: 'API 服务地址为空，请在「大模型配置」中检查。',
  llmNoModel: '未选择模型，请在「大模型配置」中选择 Model 并保存。',
  llmOpenRouterKeyMismatch:
    '当前服务地址指向 OpenRouter，但 API Key 格式像是 OpenAI 官方 Key（如 sk-proj-… 或 sk-…）。请到 https://openrouter.ai/keys 创建专用 Key（一般以 sk-or- 开头），在「大模型配置」中粘贴后务必点击「保存」。OpenAI 与 OpenRouter 的 Key 不能混用。',
  llmHttp401or:
    '提示：须使用在 https://openrouter.ai/keys 创建的 OpenRouter Key（一般以 sk-or- 开头）；勿将 OpenAI 的 sk-proj- / sk- 填在 OpenRouter 地址上。若 Key 无误仍报 Missing Authentication，请打开「大模型配置」确认已点「保存」、Key 无首尾空格/引号，且「自定义接口」未误指向其它域名。',
  llmHttp401generic: '提示：请核对 API Key 是否与所选服务地址匹配，并在「大模型配置」中保存。',
  llmContextTooLong:
    '提示：当前请求总量超过了该模型的上下文上限（输入 + 为输出预留的 token）。本应用已为单次回复设置较小的 max_tokens，并在项目级生成时对过长原话从较新记录起截断后再发送。若仍失败，请换更大上下文的模型，或分 Agent 生成后再合并。',
  llmNotJson: 'LLM 返回非 JSON：',
  llmBadResponse: 'LLM 返回格式异常：缺少 choices[0].message.content',
  copyDeniedNotUnderCursor: '拒绝复制（源文件须位于用户目录 .cursor 下）：',
  exportParentProbeFail: (paths: [string, string, string]) =>
    `无法在以下任一父目录中创建测试文件夹（可能被权限或杀毒拦截）：\n1) ${paths[0]}\n2) ${paths[1]}\n3) ${paths[2]}\n请为本应用放行，或以管理员身份排查「下载」文件夹权限。`,
  exportMkdirFail: (parent: string, rootName: string, msg: string) =>
    `无法在目标父目录中创建导出文件夹。\n父目录：\n${parent}\n\n子文件夹名：\n${rootName}\n\n原始错误：\n${msg}`,
  exportRootMissingAfterWrite: '写入已完成，但无法在磁盘上确认导出目录：',
  exportMissingProject: 'exportRequirementsToDownloads：缺少 projectId',
  exportMissingAgents: 'exportRequirementsToDownloads：缺少 agents 数组',

  downloadsOk: '已使用系统「下载」目录。',
  docsFallback: '「下载」目录无法写入（权限或杀毒软件可能拦截），已改存到「文档」下的「Cursor对话需求导出」。',
  userDataFallback: '「下载」与「文档」下均无法写入，已改存到本应用数据目录（见下方完整路径）。',

  docsFolderSegment: 'Cursor对话需求导出',
  exportReadmeIntro: '本目录由「Cursor 对话记录检视」导出。',
  exportReadmeTimeLabel: '生成时间（本机）',
  exportReadmeProjectLabel: '项目 ID',
  exportReadmeLocation: '位置说明',
  exportReadmeDownloadsRef: '系统「下载」目录（供对照，未必等于本次导出父目录）',
  exportReadmeParent: '本次导出父目录（实际在其下创建了本文件夹）',
  exportReadmeFullPath: '本次导出完整路径',
  exportReadmeSubfolders: '每个子文件夹对应一个 Agent；含需求总结或用户原话类 Markdown 与 images 文件夹。',
  exportReadmeSearchHint: '根文件夹名以 CursorReq- 开头，在资源管理器中可按名称排序或搜索 CursorReq 查找。',
  lastPointerHint: '若仍找不到导出文件夹，请把本文件路径复制到资源管理器地址栏打开所在目录。',
  sessionTitleLlm:
    '你是会话命名助手。根据用户在该 Agent 中最早的几条发言，生成一条简短标题。要求：只输出一行标题本身；8-26 个汉字或更短的等价英文；不要用引号、书名号；不要用句号、顿号结尾；不要包含「对话」「总结」「用户需求」「Agent」等空泛词；尽量具体可区分。',
  sessionUserPrefix: (n: string) => `以下为按时间顺序最早的三条用户发言（可能不足三条）：\n\n${n}`,
  sessionFallback: (id: string) => `会话 · ${id}…`,

  fileSummary: '需求总结.md',
  fileUserCorpus: '用户原话.md',
  fileReadme: '导出说明.txt',
  userCorpusMdEmpty: '# 用户原话\n\n（空）',
  userCorpusNoMessages: '# 用户原话\n\n（无可用用户消息）',
}

const tables = { en, zh } as const

export type ElectronCore = typeof en

export function coreMessages(l: AppLocale): ElectronCore {
  return l === 'zh' ? tables.zh : tables.en
}

const colon = (l: AppLocale) => (l === 'zh' ? '：' : ': ')

/** `导出说明` / `export-readme.txt` 正文 */
export function buildExportReadme(
  l: AppLocale,
  p: { projectId: string; note: string; downloadsResolved: string; parent: string; resolvedRoot: string },
): string {
  const c = coreMessages(l)
  const ts = new Date()
  const timeStr =
    l === 'zh'
      ? ts.toLocaleString('zh-CN', { hour12: false })
      : ts.toLocaleString('en-US', { hour12: false })
  const a = colon(l)
  return [
    c.exportReadmeIntro,
    `${c.exportReadmeTimeLabel}${a}${timeStr}`,
    `${c.exportReadmeProjectLabel}${a}${p.projectId}`,
    '',
    `${c.exportReadmeLocation}${a}`,
    p.note,
    '',
    c.exportReadmeDownloadsRef,
    p.downloadsResolved,
    '',
    `${c.exportReadmeParent}${a}`,
    p.parent,
    '',
    `${c.exportReadmeFullPath}${a}`,
    p.resolvedRoot,
    '',
    c.exportReadmeSubfolders,
    '',
    c.exportReadmeSearchHint,
  ].join('\n')
}

export function buildLastExportPointerContent(
  l: AppLocale,
  p: { note: string; resolvedRoot: string; parent: string; downloads: string },
): string {
  const c = coreMessages(l)
  return [
    `time_iso=${new Date().toISOString()}`,
    `export_root_path=${p.resolvedRoot}`,
    `export_parent=${p.parent}`,
    `downloads_path=${p.downloads}`,
    `location_note=${p.note.replace(/\r?\n/g, ' ')}`,
    '',
    c.lastPointerHint,
  ].join('\n')
}
