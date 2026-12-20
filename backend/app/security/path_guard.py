from pathlib import Path


class PathTraversalError(PermissionError):
    """Thrown when a requested path escapes the registered project root."""


def resolve_safe_path(project_root: str | Path, relative_path: str) -> Path:
    root = Path(project_root).resolve(strict=False)
    if "\x00" in relative_path:
        raise PathTraversalError("Invalid path containing null byte.")
    cleaned = relative_path.strip()
    if cleaned in ("", "."):
        return root
    candidate = Path(cleaned)
    if candidate.is_absolute():
        raise PathTraversalError("Absolute paths are not allowed.")
    resolved = (root / candidate).resolve(strict=False)
    if not resolved.is_relative_to(root):
        raise PathTraversalError(f"Path '{relative_path}' escapes the project root.")
    return resolved
