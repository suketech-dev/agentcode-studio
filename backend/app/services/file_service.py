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


def search_project_files(
    root: Path,
    query: str,
    *,
    case_sensitive: bool = False,
    max_results: int = 80,
    max_file_size: int = 200 * 1024,
) -> tuple[list[dict[str, Any]], bool]:
    needle = query if case_sensitive else query.lower()
    if not needle:
        return [], False

    matches: list[dict[str, Any]] = []
    truncated = False

    def _walk(current: Path, depth: int) -> None:
        nonlocal truncated
        if truncated or depth > MAX_TREE_DEPTH:
            return
        try:
            entries = sorted(current.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower()))
        except OSError:
            return

        for entry in entries:
            if truncated:
                return
            if not _is_safe_entry(root, entry):
                continue
            if entry.is_dir():
                if is_ignored_part(entry.name):
                    continue
                _walk(entry, depth + 1)
                continue

            if entry.name.lower() == ".ds_store" or is_secret_path(entry):
                continue
            ext = entry.suffix.lower()
            if ext in IMAGE_EXTS or ext == ".pdf":
                continue
            try:
                if entry.stat().st_size > max_file_size:
                    continue
                raw = entry.read_bytes()
            except OSError:
                continue
            if b"\x00" in raw[:8192]:
                continue
            try:
                text = raw.decode("utf-8")
            except UnicodeDecodeError:
                continue

            rel_path = entry.relative_to(root).as_posix()
            for line_num, line_text in enumerate(text.splitlines(), start=1):
                hay = line_text if case_sensitive else line_text.lower()
                col = hay.find(needle)
                if col == -1:
                    continue
                snippet = line_text.strip()
                if len(snippet) > 220:
                    start = max(0, col - 80)
                    snippet = line_text[start : start + 220].strip()
                matches.append({
                    "path": rel_path,
                    "line": line_num,
                    "column": col + 1,
                    "snippet": snippet,
                })
                if len(matches) >= max_results:
                    truncated = True
                    return

    _walk(root.resolve(strict=False), 0)
    return matches, truncated
