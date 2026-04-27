# CursorChat

**A desktop app to browse, summarize, and export [Cursor](https://cursor.com) agent conversation transcripts on your machine.**

[简体中文说明](README.zh-CN.md) · Bilingual app UI (English / 中文) · **Windows** (dev & packaged; other platforms are not in the current build config)

---

## Table of contents

- [What it does](#what-it-does)
- [Features](#features)
- [Requirements](#requirements)
- [Quick start (development)](#quick-start-development)
- [User guide](#user-guide)
- [Building a Windows installer](#building-a-windows-installer)
- [How it finds your data](#how-it-finds-your-data)
- [LLM configuration (OpenRouter & more)](#llm-configuration-openrouter--more)
- [Exporting requirements](#exporting-requirements)
- [Internationalization](#internationalization)
- [Privacy & security notes](#privacy--security-notes)
- [Scripts reference](#scripts-reference)
- [Project structure](#project-structure)
- [Troubleshooting](#troubleshooting)

---

## What it does

Cursor stores agent (Composer) session data under your user profile, including `agent-transcripts` JSONL files. This app:

1. Scans a default “projects” path under your `.cursor` directory.  
2. Lists projects and per-agent sessions in a tree.  
3. Lets you open a transcript, view user vs assistant turns, select user messages, and (optionally) call an LLM to **summarize requirements**, **generate a detailed spec** or **`.mdc` rules** at the project level, or **export per-agent** Markdown and images.  

Everything runs locally in an **Electron** window. Calling an external LLM is **optional** and only happens if you add an API key in settings.

---

## Features

| Area | Capabilities |
|------|----------------|
| **Browse** | Discover transcripts under the configured projects root; expand by project; show a readable title (from Cursor DB or optional LLM naming). |
| **View** | User/assistant layout, expand/collapse AI blocks, embedded images (when paths are under `.cursor` and pass safety checks). |
| **Select & copy** | Select user turns, copy selected text to the clipboard. |
| **LLM (optional)** | OpenRouter model catalog, or a custom OpenAI-compatible base URL. Summarize selection; project-level requirements doc; `.mdc` rules draft; per-agent requirements export with AI when a key is set. |
| **Export** | Batch export per project to a folder (under Downloads by default, with fallbacks if permissions block it); includes images and localized readme text. |
| **i18n** | UI and many system prompts follow the OS / browser language: **English** and **Simplified Chinese**. |

---

## Requirements

- **Node.js** 18+ (recommended: current LTS)  
- **npm** (comes with Node)  
- **OS**: **Windows** is what `electron-builder` is configured for (`dist:win`). The codebase is TypeScript + Electron and may be extended to macOS/Linux later.  

---

## Quick start (development)

```bash
git clone https://github.com/chinagloud/CursorChat.git
cd CursorChat
npm install
npm run dev
```

- The Vite dev server runs with `vite-plugin-electron`, which builds the main/preload process and **opens the Electron app window**.  
- `npm run typecheck` — TypeScript project references, no emit.  
- `npm run build` — Production bundle to `dist/` and `dist-electron/`.  

There is no hosted web-only mode; the UI expects the Electron `preload` API (`window.api`).

---

## User guide

### 1) First launch

On first start, the app **scans** the default path:

`%USERPROFILE%\.cursor\projects`

(roughly: `C:\Users\<You>\.cursor\projects` on Windows).

It looks for `agent-transcripts` under project folders. If nothing appears, see [Troubleshooting](#troubleshooting).

### 2) Main layout

- **Left (sidebar)**: projects → agents (sessions). You can use project actions (requirements doc, `.mdc` rules, “summarize all → export”) when a project is expanded.  
- **Center**: messages for the active agent, checkboxes to select user messages, and controls to expand/collapse AI replies.  
- **Right / bottom panel**: “Output” area for LLM results; errors appear above the text area.  

### 3) LLM features without a key

You can still **copy** selected user messages. Project-level and selection-level **AI** actions stay disabled until you configure a key, except **export without summary**, which can write user text and images to disk.

### 4) LLM features with a key

- **“AI summarize selection”** — Sends checked user segments to the model with a requirements-oriented system prompt.  
- **“Project: … .mdc rules” / “Project: requirements document”** — Aggregates user text across agents (with a size budget) and calls the model.  
- **“Summarize all → download”** — For each agent with content, may generate a per-agent requirements file; on failure, falls back to user Markdown + images.  

### 5) “LLM settings” (API key & model)

- **Default path**: [OpenRouter](https://openrouter.ai) — pick a provider and model from the in-app list (fetched from OpenRouter’s public models API).  
- **OpenRouter key**: Create a key at [openrouter.ai/keys](https://openrouter.ai/keys). It is **not** the same as an OpenAI `sk-…` key used on `api.openai.com`. The app will warn you if the base URL is OpenRouter but the key looks like a plain OpenAI key.  
- **Custom base URL** — For any OpenAI-compatible `…/v1` endpoint, set the base URL and model id.  
- Keys are stored in **localStorage** in the renderer (browser partition for this app). They are **not** sent anywhere except the provider you configure when you run LLM actions.

### 6) Custom “projects” root (advanced)

The current UI always scans the **default** path: your user’s `.cursor projects` root (`defaultProjectsRoot` in code). The Electron main process also implements a **`pickProjectsRoot`** directory dialog, but the stock UI does not wire a button to it. If you need a different location, you can call `window.api.discover` with a path of your own (e.g. after `pickProjectsRoot` or a text field) in a small fork of the app, or set Cursor to use the standard data layout.

---

## Building a Windows installer

```bash
npm run dist:win
```

- Runs a production Vite build, then **electron-builder** with the **NSIS** target.  
- Output: typically under the `release/` directory (see `package.json` → `build.directories.output`).  
- The artifact name follows `productName` / `appId` in `package.json`.  

You need Windows (or a Windows cross-build setup) matching what electron-builder expects for `win.nsis`.

---

## How it finds your data

- **Discovery**: File-system walk under the chosen `projects` root to find `agent-transcripts` and transcript references.  
- **Display names**: Session titles may be read from Cursor’s `state.vscdb` / `cursorDiskKV` (via `sql.js`) and merged from workspace data when present. If a name is still missing and an LLM key is set, a short **title** can be generated from the first few user lines.  
- **Images**: Only paths that resolve under your user `.cursor` tree are eligible to be read into the UI or copied on export, for safety.  

Paths and behavior are defined in the `electron/` sources (`scan`, `parseTranscript`, `composerNames`, `cursorPaths`, etc.).

---

## LLM configuration (OpenRouter & more)

- **Model list**: Fetched in the app via IPC (`fetchOpenRouterModels`); the renderer shows providers sorted with sensible defaults.  
- **Requests**: The main process sends `POST` requests to `{{baseUrl}}/chat/completions` (OpenAI-style JSON). It sets conservative `max_tokens` to reduce accidental context overruns.  
- **Language of prompts**: System prompts for summarization and export follow the app UI language (EN/ZH) where implemented.  
- **Errors**: HTTP 401 (wrong key for endpoint), 400 (context too long, etc.) surface with hints in the app language when possible.  

---

## Exporting requirements

- **“Summarize all → download”** creates a root folder named like `CursorReq-<projectId>-<timestamp>`.  
- **Default parent**: your system **Downloads** folder; if that is not writable, the app falls back to **Documents** (localized folder name) or the app **user data** area, and explains the choice in a readme file.  
- **Per-agent subfolders** may contain, depending on success of AI and content: a requirements/summary file, a user-message Markdown file, and an `images/` subfolder.  
- A small **pointer log file** in user data can help you find the last export path if you lose the folder.  

File names and readme text follow the app language (e.g. `export-readme.txt` / `user-messages.md` in English vs localized names in Chinese mode).

---

## Internationalization

- The renderer uses **i18next**; language is detected from the system/browser, then aligned with `app.getLocale()` from Electron when available.  
- **Supported UI languages**: **en**, **zh** (others fall back to **en**).  
- Main-process strings (errors, some export text, file names for exports) are kept consistent with the same locale selection.  

---

## Privacy & security notes

- **No backend server** is required for the app shell; scanning and file reads are local.  
- **LLM calls** go only to the **API base URL** you set (e.g. OpenRouter or your own server).  
- **API keys** are stored in **local** storage in the app profile; protect your Windows user account and disk encryption like any other secrets on disk.  
- The app **refuses** to copy images for export from outside the `.cursor` user tree to avoid exfiltrating random paths.  

---

## Scripts reference

| Command | Description |
|--------|-------------|
| `npm run dev` | Vite + Electron in development. |
| `npm run build` | Build renderer + main/preload for production. |
| `npm run dist:win` | `npm run build` + Windows NSIS via electron-builder. |
| `npm run preview` | Vite preview of the built `dist` (not full Electron in typical use). |
| `npm run typecheck` | `tsc -b --noEmit`. |

---

## Project structure (concise)

```
CursorChat/
├── electron/          # Main process: IPC, scan, parse, OpenRouter, LLM HTTP, export
├── src/               # React UI, i18n, prompts, helpers
│   ├── i18n/          # en / zh copy
│   └── App.tsx
├── dist/              # Vite build output (gitignored)
├── dist-electron/     # Bundled main & preload (gitignored)
└── release/           # Packaged app (gitignored)
```

---

## Troubleshooting

| Symptom | Suggestions |
|--------|-------------|
| **No transcripts listed** | Confirm you have used Cursor agents on this machine. Check that `agent-transcripts` exists under `.cursor\projects\…`. Run dev build and check the console for scan errors. |
| **OpenRouter 401** | Use a key from [openrouter.ai/keys](https://openrouter.ai/keys) when the base URL is OpenRouter; do not paste an OpenAI console key that is not valid for that host. Re-save from **LLM settings**. |
| **Context / token limit errors** | Use a model with a larger context window, or work per agent / shrink selection, as the app already truncates large project rollups. |
| **Export not under Downloads** | The app will say if it had to use Documents or the app data directory. Read the generated readme next to the export. |
| **Images not shown** | Paths must be under your user `.cursor` directory and pass size/type limits. |

---

## Contributing

Pull requests and issues are welcome. Please run `npm run typecheck` before submitting changes.

## License

This project is licensed under the [MIT License](LICENSE).

---

*This README is maintained for GitHub. For the Chinese version, see [README.zh-CN.md](README.zh-CN.md).*
