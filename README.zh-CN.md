# Cursor 对话记录检视（Cursor Conversation Inspector）

**在本地浏览、总结并导出 [Cursor](https://cursor.com) Agent（Composer）对话记录的一款桌面应用。**

[English README](README.md) · 应用界面支持 **英文 / 中文** · 当前 **打包目标为 Windows**（开发与安装包；其他平台需自行扩展 electron-builder 配置）

---

## 目录

- [它能做什么](#它能做什么)
- [功能概览](#功能概览)
- [环境要求](#环境要求)
- [快速开始（开发）](#快速开始开发)
- [使用说明](#使用说明)
- [打包 Windows 安装包](#打包-windows-安装包)
- [数据从哪里读](#数据从哪里读)
- [大模型配置（OpenRouter 等）](#大模型配置openrouter-等)
- [需求导出说明](#需求导出说明)
- [界面语言（国际化）](#界面语言国际化)
- [隐私与安全说明](#隐私与安全说明)
- [npm 脚本说明](#npm-脚本说明)
- [项目结构（简）](#项目结构简)
- [常见问题](#常见问题)

---

## 它能做什么

Cursor 会在用户目录下保存 Agent 会话数据，其中包含 `agent-transcripts` 的 JSONL 等文件。本应用可以：

1. 在默认的 `.cursor\projects` 路径下扫描并发现项目与 Agent 会话；  
2. 在侧栏以树形展示项目 → 各 Agent；  
3. 打开某条 transcript，查看用户/助手轮次、勾选用户发言，并在**可选**的情况下调用大模型，进行**需求总结**、**项目级需求文档 / `.mdc` 规则**生成，或**按 Agent 批量导出** Markdown 与图片。  

整体在 **Electron** 窗口中**本地**运行。只有你在设置中配置 API Key 后，才会向外部大模型服务发起请求。

---

## 功能概览

| 方面 | 说明 |
|------|------|
| **浏览** | 在配置的 projects 根目录下发现 `agent-transcripts`；按项目展开；展示可读标题（来自 Cursor 本地数据库，或在有 Key 时用 LLM 辅助命名）。 |
| **阅读** | 按轮次展示用户/助手、展开或收起 AI 区；支持嵌入显示图片（路径须在本机 `.cursor` 下且通过安全检查）。 |
| **选择与复制** | 勾选用户轮次，将已选内容复制到剪贴板。 |
| **大模型（可选）** | 使用 OpenRouter 模型列表，或自定义 OpenAI 兼容接口；可总结已选、项目级文档 / `.mdc`、为每个 Agent 生成要求说明（有 Key 时）等。 |
| **导出** | 按项目批量导出到本地文件夹（默认在「下载」；若无法写入会回退到「文档」或应用数据目录，并在说明中写明原因）。 |
| **语言** | 随系统/浏览器首选项切换界面语言：**英文**与**简体中文**（非中文系统默认回退为英文，详见下文）。 |

---

## 环境要求

- **Node.js** 建议 18+（LTS 更佳）  
- **npm**（随 Node 安装）  
- **操作系统**：当前 `package.json` 中 `electron-builder` 仅配置 **Windows（NSIS）**；主代码为 TypeScript + Electron，理论上可扩展到 macOS / Linux。  

---

## 快速开始（开发）

```bash
git clone https://github.com/chinagloud/cursor-conversation-inspector.git
cd cursor-conversation-inspector
npm install
npm run dev
```

- 使用 Vite 与 `vite-plugin-electron` 同时编译主进程与预加载脚本，并**自动打开 Electron 窗口**。  
- `npm run typecheck` — 仅做 TypeScript 检查。  
- `npm run build` — 生产构建，输出到 `dist/` 与 `dist-electron/`。  

本应用依赖 Electron 的 `preload` 暴露的 `window.api`；**不能**像普通静态站一样只跑 `npm run preview` 就完整使用全部功能（除非自行 mock API）。

---

## 使用说明

### 1）首次启动

首次会**扫描**默认路径（Windows 上大致为）：

`%USERPROFILE%\.cursor\projects`  
即 `C:\Users\你的用户名\.cursor\projects\…`

在各级项目下查找 `agent-transcripts`。**若侧栏一直为空**，请见下方 [常见问题](#常见问题)。

### 2）主界面

- **左侧（侧栏）**：按项目 → Agent 列出会话；展开项目后会出现项目级操作（详细需求、`.mdc` 规则、「总结所有需求 → 下载」等）。  
- **中间**：当前选中 Agent 的消息列表、勾选用户、展开/收起 AI 回复。  
- **下方「输出」区**：大模型结果；若有错误，会在输出框**上方**以红字显示。  

### 3）未配置 API Key 时

你仍可以**复制**已选用户发言。与 LLM 相关的「总结已选需求」、项目级生成等会**不可用**；「总结所有需求 → 下载」在无 Key 时仍可**导出**各 Agent 的**用户原文与图片**到本地（不调用 AI 总结）。

### 4）已配置 API Key 时

- **「AI 总结已选需求」**：将勾选的多段用户发言，配合内置系统提示，生成偏需求/实现说明的文本。  
- **「项目：生成 .mdc 规则」/「项目：详细需求文档」**：跨 Agent 汇聚用户原话（有长度预算），再调用大模型。  
- **「总结所有需求 → 下载」**：对每个有内容的 Agent 尽量生成**需求总结**；若某次调用失败，会回退为仅写入用户原话与图片。  

### 5）大模型设置（LLM settings）

- **默认**：通过 **OpenRouter** 选择**模型提供商**与**模型**；列表来自 OpenRouter 公开 API。  
- **OpenRouter Key**：在 [openrouter.ai/keys](https://openrouter.ai/keys) 创建。若服务地址是 OpenRouter，**不能**与 OpenAI 控制台的 `sk-…` 等混用；应用会检测明显不匹配并提示。  
- **自定义接口**：勾选「自定义 OpenAI 兼容接口」后，填写 `base`（如 `https://api.xxx.com/v1`）与**模型 ID**。  
- **存储位置**：Key 保存在本应用 Web 分区的 **localStorage** 中，仅本机。只有在执行 LLM 相关功能时，才会发向你配置的供应商地址。  

### 6）自定义「projects」根目录（高级）

当前界面**固定**使用默认的 `.cursor\projects` 根路径进行扫描。主进程虽然已实现 `pickProjectsRoot` 的目录选择对话框，但**默认 UI 未绑定**该入口。若你必须使用其它盘符或目录，可自己在代码里在调用 `discover` 前用 `window.api.pickProjectsRoot()` 或手填路径，或让 Cursor 使用其默认数据布局。  

---

## 打包 Windows 安装包

```bash
npm run dist:win
```

- 先执行生产构建，再由 **electron-builder** 打 **NSIS** 安装包。  
- 输出目录在 `package.json` 的 `build.directories.output`（默认可为 `release/`）。  
- 具体安装包名与 `productName`、版本等相关。  

请在本机为 **Windows** 环境执行，或按 electron-builder 文档配置跨平台构建。

---

## 数据从哪里读

- **发现**：在指定的 projects 根目录下遍历，查找 `agent-transcripts` 与对应引用。  
- **会话展示名**：优先从 Cursor 的 `state.vscdb`、`cursorDiskKV` 等（经 **sql.js** 读本地 SQLite）与 workspace 数据合并；若仍无名称且已配好 LLM，可根据最早几条用户发言**生成短标题**（会调用大模型一次）。  
- **图片**：仅当路径落在你**用户主目录下 `.cursor` 树**内，才允许在界面中读取或随导出复制，避免任意路径外泄。  

更细的实现见 `electron/` 下 `scan.ts`、`parseTranscript.ts`、`composerNames.ts` 等。

---

## 大模型配置（OpenRouter 等）

- **模型列表**：通过 IPC 在渲染进程拉取并展示；提供商顺序做了常用厂商优先。  
- **请求格式**：主进程以 OpenAI 兼容的 `POST {baseUrl}/chat/completions` 发送，并带保守的 `max_tokens`，减少「上下文被默认预留输出」挤爆窗口的情况。  
- **提示语语言**：总结、导出等系统提示会随**界面语言**在中文/英文两套文案之间切换（在代码中维护）。  
- **常见错误**：如 **401**（Key 与 host 不符）、**400** 上下文过长等，会在界面上以当前语言结合服务商返回信息尽量说明原因。  

---

## 需求导出说明

- **「总结所有需求 → 下载」** 会创建形如 `CursorReq-项目ID-时间戳` 的**根文件夹**。  
- **父目录**优先为系统**「下载」**；若不可写，会尝试**「文档」**下专用子目录或**本应用数据目录**，并在**导出说明**文件中写明。  
- **子文件夹**与每个 **Agent** 对应；视 AI 是否成功、是否有原文，会包含**需求总结**类文件、**用户原话**类 Markdown 以及 `images` 等。  
- 应用数据区可能有一个**小日志文件**记录**最近一次**导出根路径，便于在资源管理器中定位。  

导出内文件名、说明文在中英界面下会采用对应语言（如英文为 `export-readme.txt`、中文可能为 `导出说明.txt` 等），与当前 `electronCore` 配置一致。

---

## 界面语言（国际化）

- 渲染层使用 **i18next**；优先根据**浏览器/系统**语言，并与 Electron 的 `app.getLocale()` 做对齐。  
- **仅维护 `en` 与 `zh`** 两套资源；其它语言会**回退到英文**（`resolveLocaleFromTag` 逻辑）。  
- 主进程内错误、部分导出字串、导出文件名等也会使用同一套 **AppLocale**（`en` / `zh`）选择。  

---

## 隐私与安全说明

- 应用**壳**本身不依赖自架服务器；扫描、读盘均在**本机**完成。  
- **大模型**仅向你在设置里填写的 **base URL** 发送请求。  
- **API Key** 以 **localStorage** 形式存于本应用配置中，请与操作系统账户、磁盘加密等常规措施一起考虑风险。  
- 导出时**不会**从 `.cursor` 根目录**以外**复制用户粘贴图路径，避免误拷敏感路径。  

---

## npm 脚本说明

| 命令 | 作用 |
|------|------|
| `npm run dev` | 开发：Vite + Electron。 |
| `npm run build` | 生产构建前端与主进程/预加载。 |
| `npm run dist:win` | 构建后打 **Windows NSIS** 包。 |
| `npm run preview` | 仅 Vite 预览已构建的 `dist`（不含完整 Electron 能力时用途有限）。 |
| `npm run typecheck` | 运行 `tsc -b --noEmit`。 |

---

## 项目结构（简）

```
cursor-conversation-inspector/
├── electron/          # 主进程：IPC、扫描、解析、OpenRouter、LLM HTTP、导出
├── src/               # React 界面、i18n、提示词、工具函数
│   ├── i18n/          # 中/英文案
│   └── App.tsx
├── dist/              # Vite 输出（.gitignore）
├── dist-electron/     # 打包后的主进程与预加载（.gitignore）
└── release/           # electron-builder 产物（.gitignore）
```

---

## 常见问题

| 现象 | 可尝试的排查 |
|------|----------------|
| **侧栏无记录** | 确认本机用 Cursor 产生过对话；在资源管理器检查 `用户\.cursor\projects\…\agent-transcripts` 是否存在；可查看开发时控制台/日志中扫描是否报错。 |
| **OpenRouter 报 401** | 在「大模型」里确认 base 为 OpenRouter 时，使用 [openrouter.ai/keys](https://openrouter.ai/keys) 的 Key；并点击**保存**；不要混用 OpenAI 官方面板的 Key。 |
| **提示上下文 / token 超限** | 换更大上下文的模型，或缩小汇总范围、分 Agent 操作；应用已对项目级长文本做截断策略。 |
| **未出现在「下载」里** | 阅读成功导出后**输出区**的说明，或检查「文档」/ 应用数据目录中说明文件所述路径。 |
| **图片不显示** | 仅支持落在用户目录 `.cursor` 下、且通过大小与格式检查的路径。 |

---

## 参与贡献

欢迎 Issue 与 Pull Request。提交前请尽量运行 `npm run typecheck` 并保证能正常 `npm run build`。

## 许可证

若对外发布或分发安装包，建议在仓库中补充一份 **LICENSE** 并写明条款；在添加之前请与项目所有者确认授权方式。

---

*英文版说明见 [README.md](README.md)。*
