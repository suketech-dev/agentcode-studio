from pathlib import Path
import pytest
from app.security.path_guard import PathTraversalError, resolve_safe_path
from app.security.secret_guard import SecretAccessError, assert_not_secret


def test_valid_relative_path(tmp_path: Path):
    f = tmp_path / "src" / "main.py"
    f.parent.mkdir(parents=True)
    f.write_text("print('ok')")
    resolved = resolve_safe_path(tmp_path, "src/main.py")
    assert resolved == f.resolve()


@pytest.mark.parametrize("bad_path", [
    "../secret.txt",
    "../../etc/passwd",
    "/etc/passwd",
    "src/../../outside.txt",
    "app.py\x00.txt",
])
def test_path_traversal_blocked(tmp_path: Path, bad_path: str):
    with pytest.raises(PathTraversalError):
        resolve_safe_path(tmp_path, bad_path)


def test_symlink_escape_blocked(tmp_path: Path):
    outside = tmp_path.parent / "outside_secret.txt"
    outside.write_text("top-secret")
    link = tmp_path / "evil_link.txt"
    link.symlink_to(outside)
    try:
        with pytest.raises(PathTraversalError):
            resolve_safe_path(tmp_path, "evil_link.txt")
    finally:
        outside.unlink(missing_ok=True)


@pytest.mark.parametrize("secret_rel", [
    ".env",
    ".env.local",
    "config/.env.production",
    "keys/server.pem",
    "id_rsa",
    "node_modules/pkg/index.js",
    ".git/config",
])
def test_secret_and_ignored_blocked(secret_rel: str):
    with pytest.raises(SecretAccessError):
        assert_not_secret(Path(secret_rel))
