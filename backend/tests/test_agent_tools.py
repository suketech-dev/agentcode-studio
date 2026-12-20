import uuid
from datetime import datetime, timezone
from pathlib import Path

from app.agent.tools import dispatch_tool
from app.config import DB_PATH
from app.db.database import get_db, init_db


def test_propose_edit_creates_pending_without_modifying_file(tmp_path: Path, monkeypatch):
    monkeypatch.setattr("app.db.database.DB_PATH", tmp_path / "test.db")
    init_db()

    sample = tmp_path / "hello.py"
    sample.write_text("print('old')\n", encoding="utf-8")

    now = datetime.now(timezone.utc).isoformat()
    project_id = uuid.uuid4().hex[:8]
    session_id = uuid.uuid4().hex[:8]

    with get_db() as conn:
        conn.execute(
            "INSERT INTO projects (id, name, root_path, created_at) VALUES (?, ?, ?, ?)",
            (project_id, "Demo", str(tmp_path), now),
        )
        conn.execute(
            "INSERT INTO sessions (id, project_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (session_id, project_id, "Test Session", now, now),
        )

    res = dispatch_tool(
        name="propose_edit",
        args={
            "file_path": "hello.py",
            "new_content": "print('new')\n",
            "reason": "Update greeting message",
        },
        project_root=tmp_path,
        session_id=session_id,
    )

    assert res["status"] == "pending"
    assert "-print('old')" in res["diff_text"]
    assert "+print('new')" in res["diff_text"]
    # ไฟล์จริงต้องยังไม่เปลี่ยน
    assert sample.read_text(encoding="utf-8") == "print('old')\n"


def test_dispatch_blocks_secret_file(tmp_path: Path):
    res = dispatch_tool(
        name="read_file",
        args={"file_path": ".env"},
        project_root=tmp_path,
        session_id="dummy",
    )
    assert "error" in res
    assert "Forbidden" in res["error"]
