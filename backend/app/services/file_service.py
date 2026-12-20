import mimetypes
import re
from pathlib import Path
from typing import Any
from urllib.parse import quote

from app.security.secret_guard import is_ignored_part, is_secret_path

IMAGE_EXTS = frozenset({".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico", ".bmp"})
MAX_TREE_DEPTH = 10


def detect_file_kind(target: Path, raw_bytes: bytes) -> tuple[str, str]:
    mime_type, _ = mimetypes.guess_type(target.name)
    mime_type = mime_type or "application/octet-stream"
    ext = target.suffix.lower()
    if ext in IMAGE_EXTS or mime_type.startswith("image/"):
        return "image", mime_type
    if ext == ".pdf" or mime_type == "application/pdf":
        return "pdf", mime_type
    if b"\x00" in raw_bytes[:8192]:
        return "binary", mime_type
    return "text", mime_type


def safe_content_disposition(filename: str) -> str:
    cleaned = re.sub(r'[\r\n"\\;/]', "_", filename).strip() or "download"
    ascii_fallback = cleaned.encode("ascii", errors="ignore").decode("ascii") or "download"
    encoded = quote(cleaned, safe="")
    return f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{encoded}'


def _is_safe_entry(root: Path, entry: Path) -> bool:
    if entry.is_symlink():
        return False
    try:
        return entry.resolve(strict=False).is_relative_to(root)
    except OSError:
        return False


def build_tree(root: Path, current: Path, depth: int = 0) -> list[dict[str, Any]]:
    if depth > MAX_TREE_DEPTH:
        return []
    nodes: list[dict[str, Any]] = []
    try:
        entries = sorted(current.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
    except OSError:
        return []
    for entry in entries:
        if not _is_safe_entry(root, entry):
            continue
        if entry.is_dir():
            if is_ignored_part(entry.name):
                continue
            nodes.append({
                "name": entry.name,
                "path": entry.relative_to(root).as_posix(),
                "type": "dir",
                "children": build_tree(root, entry, depth + 1),
            })
        else:
            if entry.name.lower() == ".ds_store" or is_secret_path(entry):
                continue
            try:
                size = entry.stat().st_size
            except OSError:
                continue
            nodes.append({
                "name": entry.name,
                "path": entry.relative_to(root).as_posix(),
                "type": "file",
                "size": size,
            })
    return nodes
