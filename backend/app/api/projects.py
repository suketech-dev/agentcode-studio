import hashlib
import mimetypes
import sqlite3
import subprocess
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.config import DEFAULT_MODEL, MAX_FILE_SIZE_BYTES, MAX_PREVIEW_FILE_SIZE_BYTES
from app.db.database import get_db
from app.security.secret_guard import is_secret_path
from app.services.file_service import build_tree, detect_file_kind, safe_content_disposition, search_project_files
from app.utils import new_id, now_iso, resolve_project_target

router = APIRouter(prefix="/api/projects", tags=["projects"])


class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    root_path: str = Field(..., min_length=1)
    system_prompt: str = ""
    default_model: str = DEFAULT_MODEL


class ProjectUpdatePayload(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    system_prompt: str | None = None
    default_model: str | None = None


class FileWritePayload(BaseModel):
    path: str = Field(..., min_length=1)
    content: str
    expected_sha256: str | None = None
    create_only: bool = False


def _get_project_or_404(project_id: str) -> sqlite3.Row:
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found.")
    return row


@router.post("/pick-folder")
def pick_folder() -> dict[str, Any]:
    """Open native macOS folder picker dialog using osascript."""
    script = (
        'tell application "System Events" to activate\n'
        'POSIX path of (choose folder with prompt "Select project folder")'
    )
    try:
        proc = subprocess.run(
            ["osascript", "-e", script],
            capture_output=True,
            text=True,
            timeout=120,
            shell=False,
        )
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=408, detail="Folder picker timed out.")
    except FileNotFoundError:
        raise HTTPException(
            status_code=501,
            detail="Native folder picker (osascript) is only available on macOS.",
        )

    if proc.returncode != 0:
        err = (proc.stderr or "").strip()
        if "-128" in err or "User canceled" in err:
            return {"canceled": True, "path": None}
        raise HTTPException(status_code=500, detail=err or "Failed to open folder picker.")

    selected = (proc.stdout or "").strip().rstrip("/")
    if not selected:
        return {"canceled": True, "path": None}
    return {"canceled": False, "path": selected}


@router.post("", status_code=201)
def create_project(payload: ProjectCreateRequest) -> dict[str, Any]:
    root = Path(payload.root_path).expanduser().resolve(strict=False)
    if not root.exists() or not root.is_dir():
        raise HTTPException(status_code=400, detail="root_path must be an existing directory.")
    if root == Path(root.anchor):
        raise HTTPException(status_code=400, detail="Cannot register filesystem root as a project.")
    project_id = new_id()
    now = now_iso()
    name = payload.name.strip() or root.name or "Project"
    default_model = payload.default_model.strip() or DEFAULT_MODEL
    try:
        with get_db() as conn:
            conn.execute(
                """
                INSERT INTO projects (id, name, root_path, system_prompt, default_model, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (project_id, name, str(root), payload.system_prompt, default_model, now),
            )
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="A project with this root_path is already registered.")
    return {
        "id": project_id,
        "name": name,
        "root_path": str(root),
        "system_prompt": payload.system_prompt,
        "default_model": default_model,
        "created_at": now,
    }


@router.get("")
def list_projects() -> list[dict[str, Any]]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT id, name, root_path, system_prompt, default_model, created_at
            FROM projects
            ORDER BY created_at DESC
            """
        ).fetchall()
    return [dict(r) for r in rows]


@router.patch("/{project_id}")
def update_project(project_id: str, payload: ProjectUpdatePayload) -> dict[str, Any]:
    with get_db() as conn:
        proj = conn.execute(
            "SELECT id, name, root_path, system_prompt, default_model, created_at FROM projects WHERE id = ?",
            (project_id,),
        ).fetchone()
        if not proj:
            raise HTTPException(status_code=404, detail="Project not found.")

        new_name = (payload.name.strip() if payload.name is not None else proj["name"]) or proj["name"]
        new_system_prompt = (
            payload.system_prompt
            if payload.system_prompt is not None
            else (proj["system_prompt"] or "")
        )
        new_model = (
            payload.default_model.strip() if payload.default_model is not None else proj["default_model"]
        ) or DEFAULT_MODEL

        conn.execute(
            "UPDATE projects SET name = ?, system_prompt = ?, default_model = ? WHERE id = ?",
            (new_name, new_system_prompt, new_model, project_id),
        )
        updated = conn.execute(
            "SELECT id, name, root_path, system_prompt, default_model, created_at FROM projects WHERE id = ?",
            (project_id,),
        ).fetchone()
    return dict(updated)


@router.delete("/{project_id}")
def delete_project(project_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, name FROM projects WHERE id = ?", (project_id,)
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Project not found.")
        conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
    return {"id": project_id, "name": row["name"], "deleted": True}


@router.get("/{project_id}/tree")
def get_project_tree(project_id: str) -> dict[str, Any]:
    project = _get_project_or_404(project_id)
    root = Path(project["root_path"]).resolve(strict=False)
    if not root.exists():
        raise HTTPException(status_code=404, detail="Project directory no longer exists on disk.")
    return {
        "project_id": project_id,
        "root_path": str(root),
        "tree": build_tree(root, root),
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
    target, rel_path = resolve_project_target(project["root_path"], path)
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="File not found.")

    size = target.stat().st_size
    if size > MAX_PREVIEW_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File size ({size} bytes) exceeds preview limit ({MAX_PREVIEW_FILE_SIZE_BYTES} bytes).",
        )

    raw_bytes = target.read_bytes()
    file_hash = hashlib.sha256(raw_bytes).hexdigest()
    kind, mime_type = detect_file_kind(target, raw_bytes)

    if kind in ("image", "pdf", "binary"):
        return {
            "path": rel_path.as_posix(),
            "size": size,
            "sha256": file_hash,
            "total_lines": 0,
            "kind": kind,
            "mime_type": mime_type,
            "content": "",
        }

    if size > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File size ({size} bytes) exceeds limit ({MAX_FILE_SIZE_BYTES} bytes).",
        )

    try:
        content = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        content = raw_bytes.decode("utf-8", errors="replace")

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
        "kind": "text",
        "mime_type": mime_type,
        "content": content,
    }


@router.get("/{project_id}/raw")
def read_project_file_raw(project_id: str, path: str, download: bool = False):
    project = _get_project_or_404(project_id)
    target, _ = resolve_project_target(project["root_path"], path, allow_root=True)
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="File not found.")

    size = target.stat().st_size
    if size > MAX_PREVIEW_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File size ({size} bytes) exceeds download limit ({MAX_PREVIEW_FILE_SIZE_BYTES} bytes).",
        )

    mime_type, _ = mimetypes.guess_type(target.name)
    mime_type = mime_type or "application/octet-stream"
    headers: dict[str, str] = {"X-Content-Type-Options": "nosniff"}
    if download:
        headers["Content-Disposition"] = safe_content_disposition(target.name)
    elif mime_type == "image/svg+xml" or target.suffix.lower() == ".svg":
        headers["Content-Security-Policy"] = (
            "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'"
        )
    return FileResponse(path=str(target), media_type=mime_type, headers=headers)


@router.put("/{project_id}/file")
def save_project_file(project_id: str, payload: FileWritePayload) -> dict[str, Any]:
    project = _get_project_or_404(project_id)
    target, rel = resolve_project_target(project["root_path"], payload.path)

    raw_new = payload.content.encode("utf-8")
    if len(raw_new) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds max size limit ({MAX_FILE_SIZE_BYTES} bytes).",
        )

    if target.exists():
        if payload.create_only:
            raise HTTPException(status_code=409, detail=f"File '{rel.as_posix()}' already exists.")
        if not target.is_file():
            raise HTTPException(status_code=400, detail="Target path is not a file.")
        current_hash = hashlib.sha256(target.read_bytes()).hexdigest()
        if payload.expected_sha256 and current_hash != payload.expected_sha256:
            raise HTTPException(
                status_code=409,
                detail="File was modified externally. Reload the file before saving.",
            )

    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(raw_new)
    new_hash = hashlib.sha256(raw_new).hexdigest()
    mime_type, _ = mimetypes.guess_type(target.name)
    return {
        "path": rel.as_posix(),
        "size": len(raw_new),
        "sha256": new_hash,
        "total_lines": len(payload.content.splitlines()),
        "kind": "text",
        "mime_type": mime_type or "text/plain",
        "content": payload.content,
    }


@router.delete("/{project_id}/file")
def delete_project_file(
    project_id: str,
    path: str = Query(..., description="Relative file path inside the project"),
) -> dict[str, Any]:
    project = _get_project_or_404(project_id)
    target, rel = resolve_project_target(project["root_path"], path)

    if not target.exists():
        raise HTTPException(status_code=404, detail="File not found.")
    if not target.is_file():
        raise HTTPException(status_code=400, detail="Only regular files can be deleted.")

    target.unlink()
    return {"path": rel.as_posix(), "deleted": True}


@router.get("/{project_id}/search")
def search_project(
    project_id: str,
    q: str = Query(..., min_length=1, max_length=120),
    case_sensitive: bool = Query(default=False),
    limit: int = Query(default=80, ge=1, le=200),
) -> dict[str, Any]:
    row = _get_project_or_404(project_id)
    root = Path(row["root_path"]).expanduser().resolve(strict=False)
    if not root.exists() or not root.is_dir():
        raise HTTPException(status_code=404, detail="Project directory not found on disk.")
    trimmed = q.strip()
    if not trimmed:
        return {"project_id": project_id, "query": q, "matches": [], "total": 0, "truncated": False}
    matches, truncated = search_project_files(
        root,
        trimmed,
        case_sensitive=case_sensitive,
        max_results=limit,
        max_file_size=MAX_FILE_SIZE_BYTES,
    )
    return {
        "project_id": project_id,
        "query": trimmed,
        "matches": matches,
        "total": len(matches),
        "truncated": truncated,
    }


@router.get("/{project_id}/git-status")
def get_project_git_status(project_id: str) -> dict[str, Any]:
    row = _get_project_or_404(project_id)
    root = Path(row["root_path"]).expanduser().resolve(strict=False)
    if not root.exists() or not root.is_dir():
        raise HTTPException(status_code=404, detail="Project directory not found on disk.")
    try:
        proc = subprocess.run(
            ["git", "status", "--porcelain=v1"],
            cwd=str(root),
            capture_output=True,
            text=True,
            timeout=5,
            shell=False,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return {"is_git_repo": False, "files": {}}

    if proc.returncode != 0:
        return {"is_git_repo": False, "files": {}}

    files: dict[str, str] = {}
    for line in (proc.stdout or "").splitlines():
        if len(line) < 4:
            continue
        code = line[:2]
        raw_path = line[3:].strip()
        if " -> " in raw_path:
            raw_path = raw_path.split(" -> ", 1)[1].strip()
        rel = raw_path.strip('"')
        if not rel or is_secret_path(root / rel):
            continue
        if code == "??":
            files[rel] = "U"
        elif "D" in code:
            files[rel] = "D"
        elif "A" in code:
            files[rel] = "A"
        elif "R" in code:
            files[rel] = "R"
        else:
            files[rel] = "M"
    return {"is_git_repo": True, "files": files}
