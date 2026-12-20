#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

if [ ! -x "$BACKEND_DIR/.venv/bin/python" ]; then
  echo "Error: Backend venv not found at $BACKEND_DIR/.venv/bin/python"
  exit 1
fi

if [ ! -d "$FRONTEND_DIR/node_modules" ]; then
  echo "Error: Frontend node_modules not found. Run npm install in $FRONTEND_DIR first."
  exit 1
fi

cleanup() {
  echo ""
  echo "Stopping Backend and Frontend..."
  for pid in "${BACKEND_PID:-}" "${FRONTEND_PID:-}"; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      pkill -TERM -P "$pid" 2>/dev/null || true
      kill -TERM "$pid" 2>/dev/null || true
    fi
  done
  wait 2>/dev/null || true
  echo "Stopped."
}

trap cleanup EXIT INT TERM

echo "Starting FastAPI Backend on http://127.0.0.1:8000 ..."
(
  cd "$BACKEND_DIR"
  exec .venv/bin/python -m uvicorn app.main:app --reload --port 8000
) &
BACKEND_PID=$!

echo "Starting Vite Frontend on http://localhost:5173 ..."
(
  cd "$FRONTEND_DIR"
  exec npm run dev
) &
FRONTEND_PID=$!

echo "Both servers are running. Press Ctrl+C to stop."
wait
