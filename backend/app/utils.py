import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import HTTPException

from app.security.path_guard import PathTraversalError, resolve_safe_path
from app.security.secret_guard import SecretAccessError, assert_not_secret


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id(length: int = 12) -> str:
    return uuid.uuid4().hex[:length]


def resolve_project_target(
    root_path: str | Path,
    relative_path: str,
    *,
    allow_root: bool = False,
) -> tuple[Path, Path]:
    """Resolve a project-relative path with traversal and secret guards, raising HTTP 403/400."""
    root = Path(root_path).resolve(strict=False)
    try:
        target = resolve_safe_path(root, relative_path)
        rel = target.relative_to(root)
        if str(rel) == ".":
            if not allow_root:
                raise HTTPException(status_code=400, detail="path must point to a file.")
        else:
            assert_not_secret(rel)
    except (PathTraversalError, SecretAccessError) as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    return target, rel
