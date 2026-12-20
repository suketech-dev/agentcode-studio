import difflib
import hashlib
import os
import re
from pathlib import Path
from typing import Any

from google.genai import types

from app.config import MAX_FILE_SIZE_BYTES
from app.db.database import get_db
from app.security.command_guard import COMMAND_ALLOWLIST, CommandNotAllowedError
from app.security.path_guard import PathTraversalError, resolve_safe_path
from app.security.secret_guard import (
    SecretAccessError,
    assert_not_secret,
    is_ignored_part,
    is_secret_path,
)
from app.utils import new_id, now_iso

MAX_SEARCH_RESULTS = 100
MAX_SEARCH_LINE_CHARS = 300

TOOL_DECLARATIONS = [
    types.FunctionDeclaration(
        name="list_files",
        description="List files and directories inside a relative directory of the project.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "dir_path": types.Schema(
                    type=types.Type.STRING,
                    description="Relative directory path (use '.' for project root).",
                ),
            },
        ),
    ),
    types.FunctionDeclaration(
        name="search_files",
        description=(
            "Search for text or a regular expression across non-secret project files. "
            "Use this to quickly locate symbols, functions, routes, or error messages."
        ),
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "query": types.Schema(
                    type=types.Type.STRING,
                    description="Text or regex pattern to search for.",
                ),
                "dir_path": types.Schema(
                    type=types.Type.STRING,
                    description="Optional relative directory path to scope search (default '.').",
                ),
                "is_regex": types.Schema(
                    type=types.Type.BOOLEAN,
                    description="Set true to interpret query as a Python regular expression.",
                ),
                "case_sensitive": types.Schema(
                    type=types.Type.BOOLEAN,
                    description="Set true for case-sensitive matching (default false).",
                ),
                "max_results": types.Schema(
                    type=types.Type.INTEGER,
                    description="Maximum number of matching lines to return (default 50, max 100).",
                ),
            },
            required=["query"],
        ),
    ),
    types.FunctionDeclaration(
        name="read_file",
        description="Read UTF-8 text content of a project file, optionally limited by line range.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "file_path": types.Schema(
                    type=types.Type.STRING,
                    description="Relative file path inside the project.",
                ),
                "start_line": types.Schema(
                    type=types.Type.INTEGER,
                    description="Optional 1-based start line number.",
                ),
                "end_line": types.Schema(
                    type=types.Type.INTEGER,
                    description="Optional 1-based end line number (inclusive).",
                ),
            },
            required=["file_path"],
        ),
    ),
    types.FunctionDeclaration(
        name="propose_edit",
        description=(
            "Propose creating or editing a file. Does NOT modify the file on disk immediately; "
            "records a unified diff proposal for human approval."
        ),
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "file_path": types.Schema(
                    type=types.Type.STRING,
                    description="Relative file path to edit or create.",
                ),
                "new_content": types.Schema(
                    type=types.Type.STRING,
                    description="Full proposed UTF-8 content for the file.",
                ),
                "reason": types.Schema(
                    type=types.Type.STRING,
                    description="Short explanation of why this change is proposed.",
                ),
            },
            required=["file_path", "new_content", "reason"],
        ),
    ),
    types.FunctionDeclaration(
        name="run_command",
        description=(
            "Request running an allowlisted verification command (git_status, git_diff, "
            "pytest, npm_test, npm_build, npm_lint). Does NOT execute immediately; creates a pending "
            "command request for human approval in the UI."
        ),
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "command_key": types.Schema(
                    type=types.Type.STRING,
                    description="One of: git_status, git_diff, pytest, npm_test, npm_build, npm_lint",
                ),
                "reason": types.Schema(
                    type=types.Type.STRING,
                    description="Short reason why this command should be run.",
                ),
            },
            required=["command_key", "reason"],
        ),
    ),
]

GEMINI_TOOLS = [types.Tool(function_declarations=TOOL_DECLARATIONS)]


def _safe_target(project_root: Path, rel_str: str) -> tuple[Path, Path]:
    root = project_root.resolve(strict=False)
    target = resolve_safe_path(root, rel_str)
    rel = target.relative_to(root)
    if str(rel) != ".":
        assert_not_secret(rel)
    return target, rel


def exec_list_files(project_root: Path, dir_path: str = ".") -> dict[str, Any]:
    root = project_root.resolve(strict=False)
    target, rel = _safe_target(root, dir_path or ".")
    if not target.exists() or not target.is_dir():
        return {"error": f"Directory not found: {dir_path}"}

    items: list[dict[str, Any]] = []
    for entry in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name.lower())):
        if entry.is_symlink():
            continue
        if not entry.resolve(strict=False).is_relative_to(root):
            continue
        if entry.is_dir():
            if is_ignored_part(entry.name):
                continue
            items.append({
                "name": entry.name,
                "path": entry.relative_to(root).as_posix(),
                "type": "dir",
            })
        else:
            if is_secret_path(entry):
                continue
            items.append({
                "name": entry.name,
                "path": entry.relative_to(root).as_posix(),
                "type": "file",
                "size": entry.stat().st_size,
            })

    return {"dir_path": rel.as_posix(), "items": items}


def exec_search_files(
    project_root: Path,
    query: str,
    dir_path: str = ".",
    is_regex: bool = False,
    case_sensitive: bool = False,
    max_results: int = 50,
) -> dict[str, Any]:
    cleaned_query = (query or "").strip()
    if not cleaned_query:
        return {"error": "Search query cannot be empty."}

    root = project_root.resolve(strict=False)
    target, rel = _safe_target(root, dir_path or ".")
    if not target.exists() or not target.is_dir():
        return {"error": f"Directory not found: {dir_path}"}

    limit = max(1, min(int(max_results or 50), MAX_SEARCH_RESULTS))
    flags = 0 if case_sensitive else re.IGNORECASE
    try:
        pattern = re.compile(cleaned_query if is_regex else re.escape(cleaned_query), flags)
    except re.error as exc:
        return {"error": f"Invalid regular expression: {exc}"}

    matches: list[dict[str, Any]] = []
    truncated = False

    for current_dir, dirnames, filenames in os.walk(target, followlinks=False):
        current_path = Path(current_dir)
        dirnames[:] = sorted(
            d
            for d in dirnames
            if not is_ignored_part(d)
            and not (current_path / d).is_symlink()
            and (current_path / d).resolve(strict=False).is_relative_to(root)
        )
        for fname in sorted(filenames):
            fpath = current_path / fname
            if fpath.is_symlink() or is_secret_path(fpath) or fname.lower() == ".ds_store":
                continue
            try:
                if not fpath.resolve(strict=False).is_relative_to(root):
                    continue
                if fpath.stat().st_size > MAX_FILE_SIZE_BYTES:
                    continue
                raw = fpath.read_bytes()
            except OSError:
                continue
            if b"\x00" in raw[:4096]:
                continue
            try:
                text = raw.decode("utf-8")
            except UnicodeDecodeError:
                text = raw.decode("utf-8", errors="replace")

            rel_file = fpath.relative_to(root).as_posix()
            for line_no, line in enumerate(text.splitlines(), start=1):
                if pattern.search(line):
                    snippet = line.strip()
                    if len(snippet) > MAX_SEARCH_LINE_CHARS:
                        snippet = snippet[:MAX_SEARCH_LINE_CHARS] + "..."
                    matches.append({
                        "file_path": rel_file,
                        "line": line_no,
                        "text": snippet,
                    })
                    if len(matches) >= limit:
                        truncated = True
                        break
            if truncated:
                break
        if truncated:
            break

    return {
        "query": cleaned_query,
        "dir_path": rel.as_posix(),
        "total_matches": len(matches),
        "truncated": truncated,
        "matches": matches,
    }


def exec_read_file(
    project_root: Path,
    file_path: str,
    start_line: int | None = None,
    end_line: int | None = None,
) -> dict[str, Any]:
    target, rel = _safe_target(project_root, file_path)
    if not target.exists() or not target.is_file():
        return {"error": f"File not found: {file_path}"}

    size = target.stat().st_size
    if size > MAX_FILE_SIZE_BYTES:
        return {"error": f"File exceeds max size limit ({MAX_FILE_SIZE_BYTES} bytes)."}

    raw_bytes = target.read_bytes()
    if b"\x00" in raw_bytes[:8192]:
        return {
            "file_path": rel.as_posix(),
            "kind": "binary",
            "size": len(raw_bytes),
            "sha256": hashlib.sha256(raw_bytes).hexdigest(),
            "note": "Binary file metadata returned (content omitted).",
        }
    try:
        content = raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        content = raw_bytes.decode("utf-8", errors="replace")

    lines = content.splitlines()
    total_lines = len(lines)
    if start_line is not None or end_line is not None:
        if start_line is not None and end_line is not None and start_line > end_line:
            return {"error": "start_line must be less than or equal to end_line."}
        s = max((start_line or 1) - 1, 0)
        e = end_line if end_line is not None else total_lines
        selected = "\n".join(lines[s:e])
    else:
        selected = content

    return {
        "file_path": rel.as_posix(),
        "total_lines": total_lines,
        "content": selected,
    }


def exec_propose_edit(
    project_root: Path,
    session_id: str,
    file_path: str,
    new_content: str,
    reason: str,
    message_id: str | None = None,
) -> dict[str, Any]:
    target, rel = _safe_target(project_root, file_path)
    if str(rel) == ".":
        return {"error": "file_path must point to a file, not the project root."}
    if len(new_content.encode("utf-8")) > MAX_FILE_SIZE_BYTES:
        return {"error": f"Proposed content exceeds max size limit ({MAX_FILE_SIZE_BYTES} bytes)."}

    if target.exists():
        if not target.is_file():
            return {"error": f"Target path is not a file: {file_path}"}
        raw_bytes = target.read_bytes()
        original_hash = hashlib.sha256(raw_bytes).hexdigest()
        try:
            old_content = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            return {"error": "Cannot propose edit for binary file."}
    else:
        original_hash = None
        old_content = ""

    diff_lines = list(
        difflib.unified_diff(
            old_content.splitlines(keepends=True),
            new_content.splitlines(keepends=True),
            fromfile=f"a/{rel.as_posix()}",
            tofile=f"b/{rel.as_posix()}",
        )
    )
    diff_text = "".join(diff_lines)
    proposal_id = new_id()
    now = now_iso()

    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO edit_proposals
                (id, session_id, message_id, file_path, original_hash, proposed_content, diff_text, reason, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
            """,
            (proposal_id, session_id, message_id, rel.as_posix(), original_hash, new_content, diff_text, reason, now),
        )

    return {
        "proposal_id": proposal_id,
        "file_path": rel.as_posix(),
        "status": "pending",
        "reason": reason,
        "diff_text": diff_text,
    }


def exec_run_command(
    session_id: str,
    command_key: str,
    reason: str,
) -> dict[str, Any]:
    if command_key not in COMMAND_ALLOWLIST:
        allowed = ", ".join(sorted(COMMAND_ALLOWLIST.keys()))
        raise CommandNotAllowedError(
            f"Command '{command_key}' is not allowed. Allowed keys: {allowed}."
        )
    command_id = new_id()
    now = now_iso()
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO command_requests (id, session_id, command_key, reason, status, created_at)
            VALUES (?, ?, ?, ?, 'pending', ?)
            """,
            (command_id, session_id, command_key, reason, now),
        )
    return {
        "command_id": command_id,
        "command_key": command_key,
        "reason": reason,
        "status": "pending",
        "created_at": now,
    }


def dispatch_tool(
    name: str,
    args: dict[str, Any],
    project_root: Path,
    session_id: str,
    message_id: str | None = None,
) -> dict[str, Any]:
    try:
        if name == "list_files":
            return exec_list_files(project_root, args.get("dir_path", "."))
        if name == "search_files":
            return exec_search_files(
                project_root,
                args["query"],
                dir_path=args.get("dir_path", "."),
                is_regex=bool(args.get("is_regex", False)),
                case_sensitive=bool(args.get("case_sensitive", False)),
                max_results=int(args.get("max_results", 50)),
            )
        if name == "read_file":
            return exec_read_file(
                project_root,
                args["file_path"],
                args.get("start_line"),
                args.get("end_line"),
            )
        if name == "propose_edit":
            return exec_propose_edit(
                project_root,
                session_id,
                args["file_path"],
                args["new_content"],
                args.get("reason", ""),
                message_id=message_id,
            )
        if name == "run_command":
            return exec_run_command(
                session_id,
                args["command_key"],
                args.get("reason", ""),
            )
        return {"error": f"Unknown tool: {name}"}
    except (PathTraversalError, SecretAccessError, CommandNotAllowedError) as exc:
        return {"error": f"Forbidden: {exc}"}
    except Exception as exc:
        return {"error": f"Tool execution error: {exc}"}
