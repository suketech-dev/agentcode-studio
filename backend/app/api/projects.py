import hashlib
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.config import MAX_FILE_SIZE_BYTES
from app.db.database import get_db
from app.security.path_guard import PathTraversalError, resolve_safe_path
from app.security.secret_guard import SecretAccessError, assert_not_secret, is_ignored_part, is_secret_path

router = APIRouter(prefix="/api/projects", tags=["projects"])

MAX_TREE_DEPTH = 10


class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    root_path: str = Field(..., min_length=1)
    system_prompt: str = ""
    default_model: str = "gemini-2.5-flash"


def _get_project_or_404(project_id: str) -> sqlite3.Row:
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found.")
    return row


def _is_safe_entry(root: Path, entry: Path) -> bool:
    if entry.is_symlink():
        return False
    try:
        return entry.resolve(strict=False).is_relative_to(root)
    except OSError:
        return False


def _build_tree(root: Path, current: Path, depth: int = 0) -> list[dict[str, Any]]:
    if depth > MAX_TREE_DEPTH:
        return []
    nodes: list[dict[str, Any]] = []
    for entry in sorted(current.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
        if not _is_safe_entry(root, entry):
            continue
        if entry.is_dir():
            if is_ignored_part(entry.name):
                continue
            nodes.append({
                "name": entry.name,
                "path": entry.relative_to(root).as_posix(),
                "type": "dir",
                "children": _build_tree(root, entry, depth + 1),
            })
        else:
            if is_secret_path(entry):
                continue
            nodes.append({
                "name": entry.name,
                "path": entry.relative_to(root).as_posix(),
                "type": "file",
                "size": entry.stat().st_size,
            })
    return nodes


@router.post("", status_code=201)
def create_project(payload: ProjectCreateRequest) -> dict[str, Any]:
    root = Path(payload.root_path).resolve(strict=False)
    if not root.exists() or not root.is_dir():
        raise HTTPException(status_code=400, detail="root_path must be an existing directory.")
    project_id = uuid.uuid4().hex[:12]
    now = datetime.now(timezone.utc).isoformat()
    try:
        with get_db() as conn:
            conn.execute(
                """
                INSERT INTO projects (id, name, root_path, system_prompt, default_model, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (project_id, payload.name, str(root), payload.system_prompt, payload.default_model, now),
            )
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="A project with this root_path is already registered.")
    return {
        "id": project_id,
        "name": payload.name,
        "root_path": str(root),
        "default_model": payload.default_model,
        "created_at": now,
    }


@router.get("")
def list_projects() -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, name, root_path, default_model, created_at FROM projects ORDER BY created_at DESC"
        ).fetchall()
    return [dict(r) for r in rows]


@router.get("/{project_id}/tree")
def get_project_tree(project_id: str) -> dict[str, Any]:
    project = _get_project_or_404(project_id)
    root = Path(project["root_path"]).resolve(strict=False)
    if not root.exists():
        raise HTTPException(status_code=404, detail="Project directory no longer exists on disk.")
    return {
        "project_id": project_id,
        "root_path": str(root),
        "tree": _build_tree(root, root),
    }


@router.get("/{project_id}/file")
def read_project_file(
    project_id: str,
    path: str = Query(..., description="Relative path inside the project"),
    start_line: int | None = Query(default=None, ge=1),
    end_line: int | None = Query(default=None, ge=1),
) -> dict[str, Any]:
    if start_line is not None and end_line is not None and start_line > end_line:
        raise HTTPException(status_code=400, detail="start_line must be less than or equal to end_line.")
    project = _get_project_or_404(project_id)
    root = Path(project["root_path"]).resolve(strict=False)
    try:
        target = resolve_safe_path(root, path)
        rel_path = target.relative_to(root)
        assert_not_secret(rel_path)
    except (PathTraversalError, SecretAccessError) as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="File not found.")
    size = target.stat().st_size
    if size > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File size ({size} bytes) exceeds limit ({MAX_FILE_SIZE_BYTES} bytes).",
        )
    raw_bytes = target.read_bytes()
    file_hash = hashlib.sha256(raw_bytes).hexdigest()
    try:
        content = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=415, detail="Binary files are not supported.")
    lines = content.splitlines()
    total_lines = len(lines)
    if start_line is not None or end_line is not None:
        s = (start_line or 1) - 1
        e = end_line if end_line is not None else total_lines
        content = "\n".join(lines[s:e])
    return {
        "path": rel_path.as_posix(),
        "size": size,
        "sha256": file_hash,
        "total_lines": total_lines,
        "content": content,
    }
