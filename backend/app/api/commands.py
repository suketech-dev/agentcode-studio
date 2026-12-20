import subprocess
import threading
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.db.database import get_db
from app.security.command_guard import (
    COMMAND_ALLOWLIST,
    CommandNotAllowedError,
    resolve_command,
    truncate_output,
)
from app.utils import new_id, now_iso

router = APIRouter(prefix="/api", tags=["commands"])

COMMAND_TIMEOUT_SEC = 30
COMMAND_TIMEOUTS: dict[str, int] = {
    "git_status": 30,
    "git_diff": 30,
    "pytest": 120,
    "npm_test": 120,
    "npm_lint": 120,
    "npm_build": 240,
    "npm_install": 240,
}

_COMMAND_LOCKS_GUARD = threading.Lock()
_RUNNING_COMMANDS: set[str] = set()


class CreateCommandPayload(BaseModel):
    command_key: str
    reason: str = "Post-apply verification"


@router.get("/sessions/{session_id}/commands")
def list_session_commands(session_id: str) -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, session_id, command_key, reason, status,
                   exit_code, stdout, stderr, created_at, executed_at
            FROM command_requests
            WHERE session_id = ?
            ORDER BY created_at DESC
            """,
            (session_id,),
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/commands/{command_id}/approve")
def approve_command(command_id: str) -> dict[str, Any]:
    with _COMMAND_LOCKS_GUARD:
        if command_id in _RUNNING_COMMANDS:
            raise HTTPException(status_code=409, detail="Command is already running.")
        _RUNNING_COMMANDS.add(command_id)
    try:
        return _execute_approved_command(command_id)
    finally:
        with _COMMAND_LOCKS_GUARD:
            _RUNNING_COMMANDS.discard(command_id)


def _execute_approved_command(command_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT cr.*, p.root_path
            FROM command_requests cr
            JOIN sessions s ON s.id = cr.session_id
            JOIN projects p ON p.id = s.project_id
            WHERE cr.id = ?
            """,
            (command_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Command request not found.")
        if row["status"] != "pending":
            raise HTTPException(
                status_code=409,
                detail=f"Cannot approve command with status '{row['status']}'.",
            )
        command_key = row["command_key"]
        root_path_str = row["root_path"]

    project_root = Path(root_path_str).resolve(strict=False)
    if not project_root.exists() or not project_root.is_dir():
        raise HTTPException(status_code=404, detail="Project directory not found on disk.")

    try:
        argv = resolve_command(command_key, project_root)
    except CommandNotAllowedError as exc:
        raise HTTPException(status_code=403, detail=str(exc))

    timeout_sec = COMMAND_TIMEOUTS.get(row["command_key"], COMMAND_TIMEOUT_SEC)
    try:
        proc = subprocess.run(
            argv,
            cwd=str(project_root),
            capture_output=True,
            text=True,
            timeout=timeout_sec,
            shell=False,
        )
        exit_code = proc.returncode
        stdout = truncate_output(proc.stdout or "")
        stderr = truncate_output(proc.stderr or "")
    except subprocess.TimeoutExpired:
        exit_code = -1
        stdout = ""
        stderr = f"Command timed out after {timeout_sec} seconds."
    except FileNotFoundError as exc:
        exit_code = -1
        stdout = ""
        stderr = f"Executable not found: {exc}"

    executed_at = now_iso()
    with get_db() as conn:
        conn.execute(
            """
            UPDATE command_requests
            SET status = 'executed', exit_code = ?, stdout = ?, stderr = ?, executed_at = ?
            WHERE id = ?
            """,
            (exit_code, stdout, stderr, executed_at, command_id),
        )

    return {
        "id": command_id,
        "command_key": command_key,
        "status": "executed",
        "exit_code": exit_code,
        "stdout": stdout,
        "stderr": stderr,
        "executed_at": executed_at,
    }


@router.post("/commands/{command_id}/reject")
def reject_command(command_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, command_key, status FROM command_requests WHERE id = ?",
            (command_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Command request not found.")
        if row["status"] != "pending":
            raise HTTPException(
                status_code=409,
                detail=f"Cannot reject command with status '{row['status']}'.",
            )
        conn.execute(
            "UPDATE command_requests SET status = 'rejected' WHERE id = ?",
            (command_id,),
        )

    return {
        "id": command_id,
        "command_key": row["command_key"],
        "status": "rejected",
    }


@router.get("/commands/allowlist")
def get_allowlist() -> dict[str, list[str]]:
    return COMMAND_ALLOWLIST


@router.post("/sessions/{session_id}/commands", status_code=201)
def create_session_command(session_id: str, payload: CreateCommandPayload) -> dict[str, Any]:
    if payload.command_key not in COMMAND_ALLOWLIST:
        allowed = ", ".join(sorted(COMMAND_ALLOWLIST.keys()))
        raise HTTPException(
            status_code=403,
            detail=f"Command '{payload.command_key}' is not allowed. Allowed keys: {allowed}.",
        )
    command_id = new_id()
    created_at = now_iso()
    with get_db() as conn:
        sess = conn.execute("SELECT id FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if not sess:
            raise HTTPException(status_code=404, detail="Session not found.")
        conn.execute(
            """
            INSERT INTO command_requests (id, session_id, command_key, reason, status, created_at)
            VALUES (?, ?, ?, ?, 'pending', ?)
            """,
            (command_id, session_id, payload.command_key, payload.reason, created_at),
        )
    return {
        "id": command_id,
        "session_id": session_id,
        "command_key": payload.command_key,
        "reason": payload.reason,
        "status": "pending",
        "exit_code": None,
        "stdout": "",
        "stderr": "",
        "created_at": created_at,
        "executed_at": None,
    }
