from pathlib import Path

from fastapi.testclient import TestClient

from app.agent.tools import dispatch_tool
from app.db.database import init_db
from app.main import app


def _setup_workspace(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "test_workspace.db"
    monkeypatch.setattr("app.db.database.DB_PATH", db_file)
    init_db()

    proj_dir = tmp_path / "sample_proj"
    proj_dir.mkdir()
    sample_file = proj_dir / "app.py"
    sample_file.write_text("print('v1')\n", encoding="utf-8")

    client = TestClient(app)
    proj_res = client.post(
        "/api/projects",
        json={"name": "Sample", "root_path": str(proj_dir)},
    )
    assert proj_res.status_code == 201
    project_id = proj_res.json()["id"]

    sess_res = client.post(
        "/api/sessions",
        json={"project_id": project_id, "title": "Proposal Test"},
    )
    assert sess_res.status_code == 201
    session_id = sess_res.json()["id"]

    return client, proj_dir, sample_file, session_id


def test_apply_and_revert_existing_file(tmp_path: Path, monkeypatch):
    client, proj_dir, sample_file, session_id = _setup_workspace(tmp_path, monkeypatch)

    prop = dispatch_tool(
        name="propose_edit",
        args={"file_path": "app.py", "new_content": "print('v2')\n", "reason": "bump version"},
        project_root=proj_dir,
        session_id=session_id,
    )
    pid = prop["proposal_id"]
    assert sample_file.read_text(encoding="utf-8") == "print('v1')\n"

    apply_res = client.post(f"/api/proposals/{pid}/apply")
    assert apply_res.status_code == 200
    assert apply_res.json()["status"] == "applied"
    assert sample_file.read_text(encoding="utf-8") == "print('v2')\n"

    revert_res = client.post(f"/api/proposals/{pid}/revert")
    assert revert_res.status_code == 200
    assert revert_res.json()["status"] == "reverted"
    assert sample_file.read_text(encoding="utf-8") == "print('v1')\n"


def test_apply_conflict_when_file_changed_externally(tmp_path: Path, monkeypatch):
    client, proj_dir, sample_file, session_id = _setup_workspace(tmp_path, monkeypatch)

    prop = dispatch_tool(
        name="propose_edit",
        args={"file_path": "app.py", "new_content": "print('v2')\n", "reason": "update"},
        project_root=proj_dir,
        session_id=session_id,
    )
    pid = prop["proposal_id"]

    # จำลองว่ามีคนไปแก้ไฟล์ข้างนอกก่อนกด Apply
    sample_file.write_text("print('external edit')\n", encoding="utf-8")

    res = client.post(f"/api/proposals/{pid}/apply")
    assert res.status_code == 409
    assert "modified externally" in res.json()["detail"]


def test_reject_proposal(tmp_path: Path, monkeypatch):
    client, proj_dir, sample_file, session_id = _setup_workspace(tmp_path, monkeypatch)

    prop = dispatch_tool(
        name="propose_edit",
        args={"file_path": "app.py", "new_content": "print('nope')\n", "reason": "reject me"},
        project_root=proj_dir,
        session_id=session_id,
    )
    pid = prop["proposal_id"]

    rej = client.post(f"/api/proposals/{pid}/reject")
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"
    assert sample_file.read_text(encoding="utf-8") == "print('v1')\n"

    # กด apply ซ้ำหลัง reject ต้องไม่ได้
    assert client.post(f"/api/proposals/{pid}/apply").status_code == 409


def test_apply_and_revert_new_file(tmp_path: Path, monkeypatch):
    client, proj_dir, _, session_id = _setup_workspace(tmp_path, monkeypatch)

    prop = dispatch_tool(
        name="propose_edit",
        args={"file_path": "utils/helper.py", "new_content": "def ok(): return True\n", "reason": "add helper"},
        project_root=proj_dir,
        session_id=session_id,
    )
    pid = prop["proposal_id"]
    new_file = proj_dir / "utils" / "helper.py"
    assert not new_file.exists()

    assert client.post(f"/api/proposals/{pid}/apply").status_code == 200
    assert new_file.exists()

    assert client.post(f"/api/proposals/{pid}/revert").status_code == 200
    assert not new_file.exists()
