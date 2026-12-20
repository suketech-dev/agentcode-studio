import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.agent.tools import dispatch_tool, exec_list_files
from app.db.database import init_db
from app.main import app
from app.security.secret_guard import SecretAccessError, assert_not_secret


def _setup(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "review.db"
    monkeypatch.setattr("app.db.database.DB_PATH", db_file)
    init_db()
    proj = tmp_path / "proj"
    proj.mkdir()
    (proj / "main.py").write_text("x = 1\n", encoding="utf-8")
    client = TestClient(app)
    pid = client.post("/api/projects", json={"name": "P", "root_path": str(proj)}).json()["id"]
    sid = client.post("/api/sessions", json={"project_id": pid, "title": "S"}).json()["id"]
    return client, db_file, proj, pid, sid


def test_symlink_dir_hidden_in_tree_and_list_files(tmp_path: Path, monkeypatch):
    client, _, proj, pid, _ = _setup(tmp_path, monkeypatch)
    outside = tmp_path / "outside_dir"
    outside.mkdir()
    (outside / "secret.txt").write_text("top-secret", encoding="utf-8")
    (proj / "link_out").symlink_to(outside)

    tree_res = client.get(f"/api/projects/{pid}/tree")
    assert tree_res.status_code == 200
    names = [n["name"] for n in tree_res.json()["tree"]]
    assert "main.py" in names
    assert "link_out" not in names

    listed = exec_list_files(proj, ".")
    item_names = [i["name"] for i in listed["items"]]
    assert "main.py" in item_names
    assert "link_out" not in item_names


@pytest.mark.parametrize("bad_rel", [
    ".GIT/config",
    "Node_Modules/pkg/index.js",
    ".npmrc",
    "infra/terraform.tfstate",
])
def test_case_insensitive_and_extra_secrets_blocked(bad_rel: str):
    with pytest.raises(SecretAccessError):
        assert_not_secret(Path(bad_rel))


def test_sqlite_wal_enabled(tmp_path: Path, monkeypatch):
    _, db_file, _, _, _ = _setup(tmp_path, monkeypatch)
    with sqlite3.connect(db_file) as conn:
        mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
    assert mode.lower() == "wal"


def test_revert_blocks_when_file_modified_after_apply(tmp_path: Path, monkeypatch):
    client, _, proj, _, sid = _setup(tmp_path, monkeypatch)
    f = proj / "main.py"

    prop = dispatch_tool(
        name="propose_edit",
        args={"file_path": "main.py", "new_content": "x = 2\n", "reason": "update"},
        project_root=proj,
        session_id=sid,
    )
    prop_id = prop["proposal_id"]

    apply_res = client.post(f"/api/proposals/{prop_id}/apply")
    assert apply_res.status_code == 200
    assert "applied_hash" in apply_res.json()

    f.write_text("x = 999\n", encoding="utf-8")

    rev_res = client.post(f"/api/proposals/{prop_id}/revert")
    assert rev_res.status_code == 409
    assert "modified externally" in rev_res.json()["detail"]
    assert f.read_text(encoding="utf-8") == "x = 999\n"


def test_read_file_rejects_invalid_line_range(tmp_path: Path, monkeypatch):
    client, _, _, pid, _ = _setup(tmp_path, monkeypatch)
    res = client.get(f"/api/projects/{pid}/file", params={"path": "main.py", "start_line": 5, "end_line": 2})
    assert res.status_code == 400
