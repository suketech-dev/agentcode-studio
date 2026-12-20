# Agentcode Studio

**v2.0.0** · [Latest Release](https://github.com/suketech-dev/agentcode-studio/releases/tag/v2.0.0) · [GitHub](https://github.com/suketech-dev/agentcode-studio)

A lightweight, local-first AI coding workspace built with **FastAPI + SQLite (WAL) + `google-genai`** on the backend and **React 19 + TypeScript + Vite 8 + Tailwind CSS v4** on the frontend.

Designed for fast editing, safe diff reviews, and live preview without heavy IDE overhead (no Monaco/CodeMirror bloat).

## Features

### Code Preview & Live Sandbox
- **Zero-Dependency Syntax Highlighting:** Supports `TS/TSX` (including primitive types), `JS/JSX`, `PY`, `JSON`, `CSS/SCSS`, `HTML/XML/SVG`, `MD`, `SH/ZSH`, `SQL`, and config files (`.env*`, `YAML`, `TOML`, `INI`).
- **AI Studio-Style Live Preview:** Toggle **`Code` | `Split` | `Preview`** for `.html`/`.htm`, `.svg`, and `.md`/`.mdx` files.
  - Sandboxed `iframe` (`allow-scripts allow-forms allow-modals`, no `allow-same-origin`)
  - Responsive viewport switcher (`Desktop`, `Tablet 768px`, `Mobile 390px`), reload, and open-in-new-tab
  - SVG dark/light backdrop toggle
  - Safe zero-XSS Markdown renderer with highlighted code blocks, tables, blockquotes, and links
- **Editor Ergonomics:** Language badge, Copy Code button, Word Wrap toggle, in-file Find (`⌘F` / `Ctrl+F`), line-number gutter divider, and `Tab` 2-space indent in edit mode.

### Multi-File Workspace & Diff Review
- **Multi-File Tabs:** Open multiple files side by side with per-tab unsaved draft preservation, dirty dot indicators, close (`×`), and close-all.
- **Unified & Side-by-Side Split Diff:** Toggle **`Unified` | `Split`** on every AI-proposed patch with SHA-256 optimistic conflict detection and safe **Apply**, **Reject**, and **Revert**.
- **Color-Coded File Tree:** Semantic icons by file extension and folder, quick filter (`⌘K`), explicit context checkboxes, and create/delete file actions.

### Search, Git & AI Productivity
- **Project-Wide Search (`⌘⇧F`):** Debounced full-text search across the project (`GET /api/projects/{id}/search`) with case-sensitivity toggle, highlighted snippets, and click-to-jump to the exact line. Secrets, binaries, ignored directories, and symlinks outside the project root are automatically skipped.
- **Git Status Badges:** Displays `M`, `U`, `A`, `D`, and `R` badges directly in the File Tree (`GET /api/projects/{id}/git-status`), refreshing automatically after saves.
- **One-Click "Fix with AI":** Failed command runs (`exit_code !== 0`) in the **Commands** tab surface a **Fix with AI** button that sends truncated `stderr`/`stdout` straight into Chat for diagnosis and patch proposals.
- **Command Palette (`⌘⇧P`):** Keyboard-driven launcher for search, file creation, theme switching, sidebar/tab toggles, and verification commands.
- **Streaming Agent Loop:** Incremental SSE token streaming with transient 429/503 retries and a live **Stop** (`AbortController`) button.

### Security & Optional Remote Access
- **Hardened Local Guards:** `path_guard` (traversal + symlink escape prevention), `secret_guard` (blocks `.env*`, private keys, credentials, `node_modules`, `.git`), `command_guard` (allowlisted keys only, `shell=False`, 30s timeout, manual approval), Origin CSRF guard, and security headers (`nosniff`, `SAMEORIGIN`).
- **Env-Gated Authentication (Optional):** Supports constant-time **HTTP Basic Auth** (browser & SSE compatible) and **Bearer tokens**. Disabled by default for frictionless local development; enable by setting `APP_ACCESS_TOKEN` in `.env`.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘K` / `Ctrl+K` | Filter files in sidebar |
| `⌘F` / `Ctrl+F` | Find in active file |
| `⌘⇧F` / `Ctrl+Shift+F` | Project-wide search |
| `⌘⇧P` / `Ctrl+Shift+P` | Open Command Palette |
| `⌘B` / `Ctrl+B` | Toggle file sidebar |
| `⌘J` / `Ctrl+J` | Switch agent panel tab |
| `⌘S` / `Ctrl+S` | Save edits in active file |
| `Tab` | Insert 2 spaces while editing |

## Quick Start

### 1. Configure Environment

Copy `.env.example` to `.env` in the project root (or `backend/.env`) and add your Gemini API key:

```bash
cp .env.example .env
```

### 2. Run in Production Mode (Single Port)

```bash
chmod +x start.sh
./start.sh --prod
```

- **App & API:** http://127.0.0.1:8000
- **Health:** http://127.0.0.1:8000/health
- **API Docs:** http://127.0.0.1:8000/docs

### 3. Run in Development Mode (Hot Reload)

```bash
./start.sh --dev
```

- **Frontend:** http://localhost:5173
- **Backend:** http://127.0.0.1:8000

## Configuration (`.env`)

| Variable | Default | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | — | Required Gemini API key |
| `DEFAULT_MODEL` | `gemini-3.5-flash-lite` | Default model for new projects |
| `LOG_LEVEL` | `INFO` | Backend logging level |
| `WORKSPACE_DB_PATH` | `./backend/workspace.db` | SQLite database file path |
| `APP_ACCESS_TOKEN` | `""` (disabled) | Set a random token to enable Basic/Bearer auth |
| `APP_AUTH_USERNAME` | `admin` | Username used with HTTP Basic Auth |
| `ALLOWED_ORIGINS` | localhost `5173`/`8000` | Comma-separated allowed CORS/CSRF origins |

## Key API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Readiness check (`status`, `db`, `api_key_configured`, `auth_enabled`, `version`) |
| `GET` | `/api/projects/{id}/tree` | Filtered project file tree |
| `GET` | `/api/projects/{id}/file?path=...` | Read file content, metadata, and SHA-256 |
| `PUT` / `DELETE` | `/api/projects/{id}/file` | Create, save (with optimistic locking), or delete file |
| `GET` | `/api/projects/{id}/search?q=...` | Project-wide text search (`case_sensitive`, `limit`) |
| `GET` | `/api/projects/{id}/git-status` | Read-only Git status badges (`M`/`U`/`A`/`D`/`R`) |
| `POST` | `/api/proposals/{id}/{apply\|reject\|revert}` | HITL diff proposal lifecycle |
| `POST` | `/api/sessions/{id}/commands` | Queue allowlisted command (`git_status`, `git_diff`, `pytest`, `npm_test`, `npm_build`, `npm_lint`) |

## Verification & Quality Checks

```bash
cd backend && .venv/bin/python -m pytest -v
cd frontend && npm run lint && npm run build
```

Verified `v2.0.0` baseline:
- **Backend `pytest`:** 43 passed, 1 warning (`anyio/pytest_plugin.py`)
- **Frontend `oxlint`:** 0 warnings, 0 errors (24 files, 116 rules)
- **Frontend `tsc -b && vite build`:** PASS (`index.js` 342.86 kB / gzip 98.16 kB)
