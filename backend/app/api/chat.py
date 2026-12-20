import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agent.runner import DEFAULT_MAX_TURNS, run_agent_stream
from app.db.database import get_db

router = APIRouter(prefix="/api", tags=["chat"])


class SessionCreateRequest(BaseModel):
    project_id: str
    title: str = Field(default="New Session", min_length=1, max_length=120)


class ChatStreamRequest(BaseModel):
    session_id: str
    prompt: str = Field(..., min_length=1)
    context_files: list[str] = Field(default_factory=list)
    model: str | None = None
    max_turns: int = Field(default=DEFAULT_MAX_TURNS, ge=1, le=12)


@router.post("/sessions", status_code=201)
def create_session(payload: SessionCreateRequest) -> dict[str, Any]:
    with get_db() as conn:
        project = conn.execute(
            "SELECT id FROM projects WHERE id = ?", (payload.project_id,)
        ).fetchone()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found.")

        session_id = uuid.uuid4().hex[:12]
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            INSERT INTO sessions (id, project_id, title, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (session_id, payload.project_id, payload.title, now, now),
        )
    return {
        "id": session_id,
        "project_id": payload.project_id,
        "title": payload.title,
        "created_at": now,
    }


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
        model_name=payload.model or row["default_model"] or "gemini-2.5-flash",
        system_prompt=row["system_prompt"] or "",
        context_files=payload.context_files,
        max_turns=payload.max_turns,
    )
    return StreamingResponse(
        stream,
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
