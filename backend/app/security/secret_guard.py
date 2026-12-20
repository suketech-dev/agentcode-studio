from pathlib import Path
from app.config import IGNORED_DIRS, SECRET_EXTENSIONS, SECRET_FILENAMES, SECRET_PREFIXES

IGNORED_DIRS_LOWER = frozenset(d.lower() for d in IGNORED_DIRS)
EXTRA_SECRET_FILENAMES = frozenset({".npmrc", ".pypirc", ".netrc"})
EXTRA_SECRET_EXTENSIONS = frozenset({".tfstate", ".env"})


class SecretAccessError(PermissionError):
    """Thrown when code tries to access a secret or ignored file."""


def is_ignored_part(name: str) -> bool:
    return name.lower() in IGNORED_DIRS_LOWER


def is_secret_path(path: Path) -> bool:
    name_lower = path.name.lower()
    if name_lower in SECRET_FILENAMES or name_lower in EXTRA_SECRET_FILENAMES:
        return True
    if any(name_lower.startswith(prefix) for prefix in SECRET_PREFIXES):
        return True
    suffix_lower = path.suffix.lower()
    if suffix_lower in SECRET_EXTENSIONS or suffix_lower in EXTRA_SECRET_EXTENSIONS:
        return True
    return False


def assert_not_secret(path: Path) -> None:
    for part in path.parts:
        if is_ignored_part(part):
            raise SecretAccessError(f"Access to ignored directory '{part}' is forbidden.")
    if is_secret_path(path):
        raise SecretAccessError(f"Access to secret file '{path.name}' is forbidden.")
