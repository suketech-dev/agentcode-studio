# Gemini Agent Workspace

A local-first, full-stack AI coding workspace inspired by Google AI Studio, built with **FastAPI + SQLite + `google-genai`** on the backend and **React + TypeScript + Vite + Tailwind CSS** on the frontend.

## Features

- **3-Column Workspace UI:** Collapsible File Tree (with explicit context checkboxes), Code & Unified Diff Viewer, and tabbed Agent Panel (`Chat` | `Changes` | `Commands`).
- **Human-in-the-loop (HITL) File Edits:** The agent never overwrites files directly. Every change is saved as a unified diff proposal (`pending`) with SHA-256 conflict detection and snapshots for safe **Apply**, **Reject**, and **Revert**.
- **Allowlisted Command Execution:** The `run_command` tool only accepts allowlisted keys (`git_status`, `git_diff`, `pytest`, `npm_test`, `npm_build`), runs with `shell=False` and a 30s timeout, and requires manual approval in the UI.
- **Security Guards:** `path_guard` blocks path traversal and symlink escapes; `secret_guard` blocks `.env*`, private keys, credentials, `node_modules`, and `.git`.
- **SQLite WAL Mode:** Concurrent-safe local persistence for projects, sessions, messages, proposals, file snapshots, and command requests.
- **One-Command Startup:** `start.sh` launches both backend and frontend and cleans up child processes on `Ctrl + C`.

## Quick Start

### 1. Prerequisites

- Python 3.12+ with backend venv at `backend/.venv`
- Node.js 22+ with `frontend/node_modules` installed
- `GEMINI_API_KEY` set in your environment

```bash
export GEMINI_API_KEY="your-api-key"
```

### 2. Run the Workspace

```bash
~/Projects/gemini-workspace/start.sh
```

- **Frontend:** http://localhost:5173
- **Backend API Docs (Swagger):** http://127.0.0.1:8000/docs

### 3. Run Tests & Build

```bash
cd ~/Projects/gemini-workspace/backend
.venv/bin/python -m pytest -v

cd ~/Projects/gemini-workspace/frontend
npm run build
```

## Project Structure

```text
gemini-workspace/
├── start.sh
├── .gitignore
├── README.md
├── backend/
│   ├── app/
│   │   ├── agent/          # Gemini tool-calling loop & tool declarations
│   │   ├── api/            # FastAPI routers (projects, chat, proposals, commands)
│   │   ├── db/             # SQLite WAL schema & migrations
│   │   └── security/       # path_guard, secret_guard, command_guard
│   └── tests/              # pytest suite
└── frontend/
    └── src/
        ├── api/            # Typed API client
        ├── components/     # FileTree, DiffViewer, ChatPanel
        ├── types/          # Shared TypeScript interfaces
        └── App.tsx         # Workspace layout, modals & SSE stream handler
```
