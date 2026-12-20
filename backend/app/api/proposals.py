import hashlib
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException

from app.db.database import get_db
from app.security.path_guard import PathTraversalError, resolve_safe_path
from app.security.secret_guard import SecretAccessError, assert_not_secret

router = APIRouter(prefix="/api/proposals", tags=["proposals"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _get_proposal_with_project(conn: sqlite3.Connection, proposal_id: str) -> sqlite3.Row:
    row = conn.execute(
        """
        SELECT ep.*, p.root_path
        FROM edit_proposals ep
        JOIN sessions s ON s.id = ep.session_id
        JOIN projects p ON p.id = s.project_id
        WHERE ep.id = ?
        """,
        (proposal_id,),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Proposal not found.")
    return row


def _safe_target(root_path: str, file_path: str) -> Path:
    root = Path(root_path).resolve(strict=False)
    try:
        target = resolve_safe_path(root, file_path)
        rel_path = target.relative_to(root)
        assert_not_secret(rel_path)
    except (PathTraversalError, SecretAccessError) as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    return target


@router.get("/{proposal_id}")
def get_proposal(proposal_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            """
            SELECT id, session_id, message_id, file_path, original_hash,
                   proposed_content, diff_text, reason, status, created_at
            FROM edit_proposals
            WHERE id = ?
            """,
            (proposal_id,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Proposal not found.")
    return dict(row)


@router.post("/{proposal_id}/apply")
def apply_proposal(proposal_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = _get_proposal_with_project(conn, proposal_id)
        if row["status"] != "pending":
            raise HTTPException(
                status_code=409,
                detail=f"Cannot apply proposal with status '{row['status']}'.",
            )

        target = _safe_target(row["root_path"], row["file_path"])
        original_hash: str | None = row["original_hash"]

        content_before: str | None = None
        if target.exists():
            if not target.is_file():
                raise HTTPException(status_code=400, detail="Target path is not a file.")
            raw_bytes = target.read_bytes()
            current_hash = hashlib.sha256(raw_bytes).hexdigest()
            if original_hash is None:
                raise HTTPException(
                    status_code=409,
                    detail="Conflict: file already exists on disk, but proposal expected a new file.",
                )
            if current_hash != original_hash:
                raise HTTPException(
                    status_code=409,
                    detail="Conflict: file was modified externally after this proposal was created.",
                )
            try:
                content_before = raw_bytes.decode("utf-8")
            except UnicodeDecodeError:
                raise HTTPException(status_code=415, detail="Binary files are not supported.")
        elif original_hash is not None:
            raise HTTPException(
                status_code=409,
                detail="Conflict: original file no longer exists on disk.",
            )

        proposed_bytes = row["proposed_content"].encode("utf-8")
        applied_hash = hashlib.sha256(proposed_bytes).hexdigest()
        snapshot_id = uuid.uuid4().hex[:12]
        now = _now_iso()

        conn.execute(
            """
            INSERT INTO file_snapshots (id, proposal_id, file_path, content_before, applied_hash, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (snapshot_id, proposal_id, row["file_path"], content_before, applied_hash, now),
        )
        conn.execute(
            "UPDATE edit_proposals SET status = 'applied' WHERE id = ?",
            (proposal_id,),
        )

        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(proposed_bytes)

    return {
        "proposal_id": proposal_id,
        "snapshot_id": snapshot_id,
        "file_path": row["file_path"],
        "status": "applied",
        "applied_hash": applied_hash,
    }


@router.post("/{proposal_id}/reject")
def reject_proposal(proposal_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, file_path, status FROM edit_proposals WHERE id = ?",
            (proposal_id,),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Proposal not found.")
        if row["status"] != "pending":
            raise HTTPException(
                status_code=409,
                detail=f"Cannot reject proposal with status '{row['status']}'.",
            )
        conn.execute(
            "UPDATE edit_proposals SET status = 'rejected' WHERE id = ?",
            (proposal_id,),
        )

    return {
        "proposal_id": proposal_id,
        "file_path": row["file_path"],
        "status": "rejected",
    }


@router.post("/{proposal_id}/revert")
def revert_proposal(proposal_id: str) -> dict[str, Any]:
    with get_db() as conn:
        row = _get_proposal_with_project(conn, proposal_id)
        if row["status"] != "applied":
            raise HTTPException(
                status_code=409,
                detail=f"Cannot revert proposal with status '{row['status']}'.",
            )

        snapshot = conn.execute(
            """
            SELECT id, content_before, applied_hash FROM file_snapshots
            WHERE proposal_id = ?
            ORDER BY created_at DESC LIMIT 1
            """,
            (proposal_id,),
        ).fetchone()
        if not snapshot:
            raise HTTPException(status_code=404, detail="Snapshot not found for this proposal.")

        target = _safe_target(row["root_path"], row["file_path"])
        applied_hash: str | None = snapshot["applied_hash"]

        if applied_hash is not None:
            if not target.exists():
                raise HTTPException(
                    status_code=409,
                    detail="Conflict: file was deleted externally after this proposal was applied.",
                )
            current_hash = hashlib.sha256(target.read_bytes()).hexdigest()
            if current_hash != applied_hash:
                raise HTTPException(
                    status_code=409,
                    detail="Conflict: file was modified externally after this proposal was applied.",
                )

        content_before: str | None = snapshot["content_before"]
        conn.execute(
            "UPDATE edit_proposals SET status = 'reverted' WHERE id = ?",
            (proposal_id,),
        )

        if content_before is None:
            if target.exists():
                target.unlink()
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content_before, encoding="utf-8")

    return {
        "proposal_id": proposal_id,
        "snapshot_id": snapshot["id"],
        "file_path": row["file_path"],
        "status": "reverted",
    }
