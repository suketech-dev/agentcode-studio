from pathlib import Path

from fastapi.testclient import TestClient

from app.agent.tools import dispatch_tool
from app.db.database import init_db
from app.main import app


def _setup(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "cmd_test.db"
    monkeypatch.setattr("app.db.database.DB_PATH", db_file)
    init_db()

    proj = tmp_path / "proj"
    proj.mkdir()
    (proj / "test_ok.py").write_text("def test_pass(): assert 1 + 1 == 2\n", encoding="utf-8")

    client = TestClient(app)
    pid = client.post("/api/projects", json={"name": "P", "root_path": str(proj)}).json()["id"]
    sid = client.post("/api/sessions", json={"project_id": pid, "title": "S"}).json()["id"]
    return client, proj, sid


def test_run_command_blocks_disallowed_key(tmp_path: Path, monkeypatch):
    _, proj, sid = _setup(tmp_path, monkeypatch)
    res = dispatch_tool(
        name="run_command",
        args={"command_key": "rm_rf", "reason": "bad"},
        project_root=proj,
        session_id=sid,
    )
    assert "error" in res
    assert "Forbidden" in res["error"]


def test_run_command_approve_and_reject(tmp_path: Path, monkeypatch):
    client, proj, sid = _setup(tmp_path, monkeypatch)

    req = dispatch_tool(
        name="run_command",
        args={"command_key": "pytest", "reason": "verify tests"},
        project_root=proj,
        session_id=sid,
    )
    assert req["status"] == "pending"
    cid = req["command_id"]

    listed = client.get(f"/api/sessions/{sid}/commands")
    assert listed.status_code == 200
    assert listed.json()[0]["id"] == cid

    approved = client.post(f"/api/commands/{cid}/approve")
    assert approved.status_code == 200
    body = approved.json()
    assert body["status"] == "executed"
    assert body["exit_code"] == 0
    assert "1 passed" in body["stdout"]

    assert client.post(f"/api/commands/{cid}/approve").status_code == 409

    req2 = dispatch_tool(
        name="run_command",
        args={"command_key": "git_status", "reason": "check status"},
        project_root=proj,
        session_id=sid,
    )
    cid2 = req2["command_id"]
    rejected = client.post(f"/api/commands/{cid2}/reject")
    assert rejected.status_code == 200
    assert rejected.json()["status"] == "rejected"
    assert client.post(f"/api/commands/{cid2}/approve").status_code == 409
