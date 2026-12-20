# Agentcode Studio

A local-first, production-ready AI coding workspace built with **FastAPI + SQLite (WAL) + `google-genai`** on the backend and **React 19 + TypeScript + Vite + Tailwind CSS** on the frontend.

## Features

- **3-Column Workspace UI:** Collapsible File Tree (filterable with `⌘K`, explicit context checkboxes, create/delete files), Code / Image / PDF / Binary & Unified Diff Viewer (inline editor with `⌘S` & SHA-256 optimistic locking), and tabbed Agent Panel (`Chat` | `Changes` | `Commands`).
- **Human-in-the-loop (HITL) File Edits:** Every AI edit is saved as a unified diff proposal (`pending`) with SHA-256 conflict detection and snapshots for safe **Apply**, **Reject**, and **Revert**.
- **Agent Tools:** `list_files`, `search_files` (text/regex grep across non-secret files), `read_file`, `propose_edit`, and `run_command`.
- **Streaming & Cancellation:** Incremental SSE token streaming with transient 429/503 retries and a live **Stop** (`AbortController`) button.
- **Allowlisted Command Execution:** `run_command` accepts only allowlisted keys (`git_status`, `git_diff`, `pytest`, `npm_test`, `npm_build`, `npm_lint`), runs with `shell=False` and a 30s timeout, and requires manual approval.
- **Security Hardening:** `path_guard` (traversal + symlink escape protection), `secret_guard` (blocks `.env*`, private keys, credentials, `node_modules`, `.git`), localhost Origin CSRF guard, security headers (`nosniff`, `SAMEORIGIN`), and sandboxed CSP for inline SVG previews.
- **Production Single-Port Mode:** FastAPI automatically serves `frontend/dist` when built, with `.env` auto-loading and a `/health` readiness endpoint.

## Quick Start

### 1. Configure Environment

Copy `.env.example` to `.env` in the project root (or `backend/.env`) and set your key:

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

### 4. Run Tests, Typecheck, Lint & Build

```bash
cd backend && .venv/bin/python -m pytest -v
cd frontend && npm run lint && npm run build
```
