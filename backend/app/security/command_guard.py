from pathlib import Path

COMMAND_ALLOWLIST: dict[str, list[str]] = {
    "git_status": ["git", "status", "--short"],
    "git_diff": ["git", "diff"],
    "pytest": ["python3", "-m", "pytest", "-v"],
    "npm_install": ["npm", "install"],
    "npm_test": ["npm", "test"],
    "npm_build": ["npm", "run", "build"],
    "npm_lint": ["npm", "run", "lint"],
}

MAX_OUTPUT_CHARS = 16000


class CommandNotAllowedError(PermissionError):
    """Thrown when a command key is not in the allowlist."""


def resolve_command(command_key: str, project_root: Path) -> list[str]:
    if command_key not in COMMAND_ALLOWLIST:
        allowed = ", ".join(sorted(COMMAND_ALLOWLIST.keys()))
        raise CommandNotAllowedError(
            f"Command '{command_key}' is not allowed. Allowed keys: {allowed}."
        )
    cmd = list(COMMAND_ALLOWLIST[command_key])
    if command_key == "pytest":
        for candidate in (
            project_root / ".venv" / "bin" / "python",
            project_root / "backend" / ".venv" / "bin" / "python",
        ):
            if candidate.exists():
                cmd[0] = str(candidate)
                break
    return cmd


def truncate_output(text: str) -> str:
    if len(text) <= MAX_OUTPUT_CHARS:
        return text
    return text[:MAX_OUTPUT_CHARS] + "\n... (truncated)"
