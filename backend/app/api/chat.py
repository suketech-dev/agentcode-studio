from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agent.runner import DEFAULT_MAX_TURNS, run_agent_stream
from app.config import AVAILABLE_MODELS, DEFAULT_MODEL
from app.db.database import get_db
from app.utils import new_id, now_iso

router = APIRouter(prefix="/api", tags=["chat"])


class SessionCreateRequest(BaseModel):
    project_id: str
    title: str = Field(default="New Session", min_length=1, max_length=120)


class SessionUpdateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


class ChatStreamRequest(BaseModel):
    session_id: str
    prompt: str = Field(..., min_length=1)
    context_files: list[str] = Field(default_factory=list)
    model: str | None = None
    max_turns: int = Field(default=DEFAULT_MAX_TURNS, ge=1, le=12)


@router.get("/models")
def list_models() -> dict[str, Any]:
    return {"default": DEFAULT_MODEL, "models": list(AVAILABLE_MODELS)}


@router.post("/sessions", status_code=201)
def create_session(payload: SessionCreateRequest) -> dict[str, Any]:
    title = payload.title.strip() or "New Session"
    with get_db() as conn:
        project = conn.execute(
            "SELECT id FROM projects WHERE id = ?", (payload.project_id,)
        ).fetchone()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found.")

        session_id = new_id()
        now = now_iso()
        conn.execute(
            """
            INSERT INTO sessions (id, project_id, title, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (session_id, payload.project_id, title, now, now),
        )
    return {
        "id": session_id,
        "project_id": payload.project_id,
        "title": title,
        "created_at": now,
        "updated_at": now,
    }


@router.patch("/sessions/{session_id}")
def update_session(session_id: str, payload: SessionUpdateRequest) -> dict[str, Any]:
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Session title cannot be empty.")
    now = now_iso()
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM sessions WHERE id = ?", (session_id,)
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Session not found.")
        conn.execute(
            "UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?",
            (title, now, session_id),
        )
        updated = conn.execute(
            "SELECT id, project_id, title, created_at, updated_at FROM sessions WHERE id = ?",
            (session_id,),
        ).fetchone()
    return dict(updated)


@router.delete("/sessions/{session_id}")
def delete_session(session_id: str) -> dict[str, Any]:
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id, title FROM sessions WHERE id = ?", (session_id,)
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Session not found.")
        conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
    return {"id": session_id, "title": existing["title"], "deleted": True}


@router.get("/projects/{project_id}/sessions")
def list_sessions(project_id: str) -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, project_id, title, created_at, updated_at
            FROM sessions WHERE project_id = ?
            ORDER BY updated_at DESC
            """,
            (project_id,),
        ).fetchall()
    return [dict(r) for r in rows]


@router.get("/sessions/{session_id}/messages")
def get_session_messages(session_id: str) -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, role, content, tool_calls_json, input_tokens, output_tokens, created_at
            FROM messages WHERE session_id = ?
            ORDER BY created_at ASC
            """,
            (session_id,),
        ).fetchall()
    return [dict(r) for r in rows]


@router.get("/sessions/{session_id}/proposals")
def get_session_proposals(session_id: str) -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, file_path, original_hash, diff_text, reason, status, created_at
            FROM edit_proposals WHERE session_id = ?
            ORDER BY created_at DESC
            """,
            (session_id,),
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/chat/stream")
def chat_stream(payload: ChatStreamRequest) -> StreamingResponse:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT s.id AS session_id, p.root_path, p.system_prompt, p.default_model
            FROM sessions s
            JOIN projects p ON p.id = s.project_id
            WHERE s.id = ?
            """,
            (payload.session_id,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Session not found.")

    stream = run_agent_stream(
        project_root=Path(row["root_path"]),
        session_id=row["session_id"],
        user_prompt=payload.prompt,
        model_name=payload.model or row["default_model"] or DEFAULT_MODEL,
        system_prompt=row["system_prompt"] or "",
        context_files=payload.context_files,
        max_turns=payload.max_turns,
    )
    return StreamingResponse(
        stream,
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
