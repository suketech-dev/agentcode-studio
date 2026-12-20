import json
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient
from google.genai import types

from app.agent.tools import dispatch_tool
from app.db.database import init_db
from app.main import app


def _setup(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "prod_test.db"
    monkeypatch.setattr("app.db.database.DB_PATH", db_file)
    init_db()

    proj = tmp_path / "demo_proj"
    proj.mkdir()
    (proj / "app.py").write_text("def greet():\n    return 'hello world'\n", encoding="utf-8")
    (proj / ".env").write_text("SECRET_TOKEN=supersecret\n", encoding="utf-8")
    (proj / "logo.png").write_bytes(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")
    (proj / "icon.svg").write_text("<svg><script>alert(1)</script></svg>", encoding="utf-8")
    (proj / "doc.pdf").write_bytes(b"%PDF-1.4\n%binary\x00data")
    (proj / "blob.bin").write_bytes(b"\x00\x01\x02\x03binary")

    client = TestClient(app)
    res = client.post(
        "/api/projects",
        json={
            "name": "Demo",
            "root_path": str(proj),
            "system_prompt": "Always use strict types.",
        },
    )
    assert res.status_code == 201
    project = res.json()
    sess = client.post(
        "/api/sessions",
        json={"project_id": project["id"], "title": "Initial"},
    ).json()
    return client, proj, project, sess


def test_health_and_models_endpoints(tmp_path: Path, monkeypatch):
    client, _, _, _ = _setup(tmp_path, monkeypatch)
    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert body["db"] == "ok"
    assert "api_key_configured" in body
    assert body["default_model"]

    models = client.get("/api/models")
    assert models.status_code == 200
    assert models.json()["default"] in models.json()["models"]


def test_origin_csrf_guard_and_security_headers(tmp_path: Path, monkeypatch):
    client, proj, _, _ = _setup(tmp_path, monkeypatch)
    blocked = client.post(
        "/api/projects",
        json={"name": "Evil", "root_path": str(proj)},
        headers={"Origin": "https://evil.example.com"},
    )
    assert blocked.status_code == 403
    assert "not allowed" in blocked.json()["detail"]

    ok = client.get("/api/projects")
    assert ok.status_code == 200
    assert ok.headers["x-content-type-options"] == "nosniff"
    assert ok.headers["x-frame-options"] == "SAMEORIGIN"


def test_project_system_prompt_persisted_and_delete(tmp_path: Path, monkeypatch):
    client, proj, project, _ = _setup(tmp_path, monkeypatch)
    assert project["system_prompt"] == "Always use strict types."

    listed = client.get("/api/projects").json()
    assert listed[0]["system_prompt"] == "Always use strict types."

    root_err = client.post("/api/projects", json={"name": "Root", "root_path": "/"})
    assert root_err.status_code == 400

    deleted = client.delete(f"/api/projects/{project['id']}")
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True
    assert client.get("/api/projects").json() == []
    assert proj.exists()


def test_file_preview_kinds_and_raw_svg_csp(tmp_path: Path, monkeypatch):
    client, _, project, _ = _setup(tmp_path, monkeypatch)
    pid = project["id"]

    img = client.get(f"/api/projects/{pid}/file", params={"path": "logo.png"})
    assert img.status_code == 200
    assert img.json()["kind"] == "image"
    assert img.json()["mime_type"] == "image/png"

    pdf = client.get(f"/api/projects/{pid}/file", params={"path": "doc.pdf"})
    assert pdf.status_code == 200
    assert pdf.json()["kind"] == "pdf"

    binary = client.get(f"/api/projects/{pid}/file", params={"path": "blob.bin"})
    assert binary.status_code == 200
    assert binary.json()["kind"] == "binary"

    raw_svg = client.get(f"/api/projects/{pid}/raw", params={"path": "icon.svg"})
    assert raw_svg.status_code == 200
    assert "sandbox" in raw_svg.headers.get("content-security-policy", "")
    assert raw_svg.headers.get("x-content-type-options") == "nosniff"

    raw_dl = client.get(f"/api/projects/{pid}/raw", params={"path": "logo.png", "download": "true"})
    assert raw_dl.status_code == 200
    assert "attachment;" in raw_dl.headers.get("content-disposition", "")


def test_file_create_only_and_delete(tmp_path: Path, monkeypatch):
    client, proj, project, _ = _setup(tmp_path, monkeypatch)
    pid = project["id"]

    created = client.put(
        f"/api/projects/{pid}/file",
        json={"path": "notes/todo.md", "content": "# Todo\n", "create_only": True},
    )
    assert created.status_code == 200
    assert (proj / "notes" / "todo.md").is_file()

    dup = client.put(
        f"/api/projects/{pid}/file",
        json={"path": "notes/todo.md", "content": "overwrite", "create_only": True},
    )
    assert dup.status_code == 409

    deleted = client.delete(f"/api/projects/{pid}/file", params={"path": "notes/todo.md"})
    assert deleted.status_code == 200
    assert not (proj / "notes" / "todo.md").exists()

    sec_del = client.delete(f"/api/projects/{pid}/file", params={"path": ".env"})
    assert sec_del.status_code == 403


def test_session_rename_and_delete(tmp_path: Path, monkeypatch):
    client, _, project, sess = _setup(tmp_path, monkeypatch)
    sid = sess["id"]

    renamed = client.patch(f"/api/sessions/{sid}", json={"title": "Renamed Session"})
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Renamed Session"

    deleted = client.delete(f"/api/sessions/{sid}")
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True
    assert client.get(f"/api/projects/{project['id']}/sessions").json() == []


def test_search_files_tool_respects_security_and_regex(tmp_path: Path, monkeypatch):
    _, proj, _, sess = _setup(tmp_path, monkeypatch)
    nm = proj / "node_modules" / "pkg"
    nm.mkdir(parents=True)
    (nm / "index.js").write_text("hello world inside node_modules\n", encoding="utf-8")

    res = dispatch_tool(
        name="search_files",
        args={"query": "hello world"},
        project_root=proj,
        session_id=sess["id"],
    )
    assert res["total_matches"] == 1
    assert res["matches"][0]["file_path"] == "app.py"
    assert res["matches"][0]["line"] == 2

    secret_res = dispatch_tool(
        name="search_files",
        args={"query": "supersecret"},
        project_root=proj,
        session_id=sess["id"],
    )
    assert secret_res["total_matches"] == 0

    regex_res = dispatch_tool(
        name="search_files",
        args={"query": r"def\s+greet\(\)", "is_regex": True},
        project_root=proj,
        session_id=sess["id"],
    )
    assert regex_res["total_matches"] == 1


def test_chat_stream_sse_with_mock_gemini(tmp_path: Path, monkeypatch):
    client, _, _, sess = _setup(tmp_path, monkeypatch)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-not-real")

    class FakeModels:
        def generate_content_stream(self, model, contents, config):
            part1 = types.Part.from_text(text="Hello ")
            part2 = types.Part.from_text(text="from mock Gemini!")
            usage = SimpleNamespace(prompt_token_count=12, candidates_token_count=6)
            yield SimpleNamespace(
                candidates=[SimpleNamespace(content=types.Content(role="model", parts=[part1]))],
                function_calls=[],
                usage_metadata=None,
            )
            yield SimpleNamespace(
                candidates=[SimpleNamespace(content=types.Content(role="model", parts=[part2]))],
                function_calls=[],
                usage_metadata=usage,
            )

    class FakeClient:
        def __init__(self, api_key):
            self.models = FakeModels()

    monkeypatch.setattr("app.agent.runner.genai.Client", FakeClient)

    res = client.post(
        "/api/chat/stream",
        json={"session_id": sess["id"], "prompt": "Say hi"},
    )
    assert res.status_code == 200
    events = []
    for block in res.text.strip().split("\n\n"):
        ev_name = None
        ev_data = None
        for line in block.splitlines():
            if line.startswith("event:"):
                ev_name = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                ev_data = json.loads(line.split(":", 1)[1].strip())
        if ev_name:
            events.append((ev_name, ev_data))

    text_deltas = "".join(d["delta"] for name, d in events if name == "text")
    assert text_deltas == "Hello from mock Gemini!"
    done_events = [d for name, d in events if name == "done"]
    assert len(done_events) == 1
    assert done_events[0]["input_tokens"] == 12
    assert done_events[0]["output_tokens"] == 6

    msgs = client.get(f"/api/sessions/{sess['id']}/messages").json()
    assert len(msgs) == 2
    assert msgs[1]["content"] == "Hello from mock Gemini!"
