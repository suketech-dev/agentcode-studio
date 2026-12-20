import json
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient
from google.genai import types

from app.agent.runner import _generate_with_retry, run_agent_stream
from app.db.database import get_db, init_db
from app.main import app


def _setup(tmp_path: Path, monkeypatch):
    db_file = tmp_path / "runner.db"
    monkeypatch.setattr("app.db.database.DB_PATH", db_file)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    init_db()
    proj = tmp_path / "proj"
    proj.mkdir()
    (proj / "main.py").write_text("print('hi')\n", encoding="utf-8")
    client = TestClient(app)
    pid = client.post("/api/projects", json={"name": "P", "root_path": str(proj)}).json()["id"]
    sid = client.post("/api/sessions", json={"project_id": pid, "title": "S"}).json()["id"]
    return proj, sid


def _parse_sse(events: list[str]) -> list[tuple[str, dict]]:
    parsed: list[tuple[str, dict]] = []
    for raw in events:
        event_name = "message"
        data_line = ""
        for line in raw.splitlines():
            if line.startswith("event:"):
                event_name = line[6:].strip()
            elif line.startswith("data:"):
                data_line += line[5:].strip()
        if data_line:
            parsed.append((event_name, json.loads(data_line)))
    return parsed


def test_max_turns_tool_calls_saves_non_empty_fallback(tmp_path: Path, monkeypatch):
    proj, sid = _setup(tmp_path, monkeypatch)
    call_count = 0

    def fake_gen(client, model_name, history, config):
        nonlocal call_count
        call_count += 1
        fn = SimpleNamespace(name="list_files", args={"path": f"dir{call_count}"})
        content = types.Content(role="model", parts=[types.Part.from_text(text="")])
        return [], [fn], content, 100, 20

    monkeypatch.setattr("app.agent.runner._generate_with_retry", fake_gen)
    monkeypatch.setattr("app.agent.runner.genai.Client", lambda api_key: object())

    events = _parse_sse(list(run_agent_stream(proj, sid, "build app", max_turns=3)))
    text_events = [data["delta"] for name, data in events if name == "text"]
    assert text_events
    assert "max_turns limit (3)" in "".join(text_events)

    with get_db() as conn:
        row = conn.execute(
            "SELECT content, tool_calls_json FROM messages WHERE session_id = ? AND role = 'model'",
            (sid,),
        ).fetchone()
    assert row is not None
    assert "max_turns limit (3)" in row["content"]
    assert len(json.loads(row["tool_calls_json"])) == 3


def test_repeated_tool_calls_stops_early(tmp_path: Path, monkeypatch):
    proj, sid = _setup(tmp_path, monkeypatch)
    turns = 0

    def fake_gen(client, model_name, history, config):
        nonlocal turns
        turns += 1
        fn = SimpleNamespace(name="list_files", args={"path": "."})
        content = types.Content(role="model", parts=[types.Part.from_text(text="")])
        return [], [fn], content, 100, 20

    monkeypatch.setattr("app.agent.runner._generate_with_retry", fake_gen)
    monkeypatch.setattr("app.agent.runner.genai.Client", lambda api_key: object())

    events = _parse_sse(list(run_agent_stream(proj, sid, "show app", max_turns=8)))
    assert turns == 2
    text_events = "".join(data["delta"] for name, data in events if name == "text")
    assert "repeated identical tool calls" in text_events


def test_generate_with_retry_skips_thought_parts():
    thought_part = SimpleNamespace(text="internal reasoning", thought=True)
    answer_part = SimpleNamespace(text="Hello!", thought=False)
    fake_chunk = SimpleNamespace(
        usage_metadata=SimpleNamespace(prompt_token_count=10, candidates_token_count=5),
        candidates=[SimpleNamespace(content=SimpleNamespace(parts=[thought_part, answer_part]))],
        function_calls=[],
    )

    class FakeModels:
        def generate_content_stream(self, model, contents, config):
            yield fake_chunk

    fake_client = SimpleNamespace(models=FakeModels())
    chunks, fn_calls, _, in_tok, out_tok = _generate_with_retry(
        fake_client, "gemini-3.5-flash-lite", [], types.GenerateContentConfig()
    )
    assert chunks == ["Hello!"]
    assert fn_calls == []
    assert (in_tok, out_tok) == (10, 5)
