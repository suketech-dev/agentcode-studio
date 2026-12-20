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


def test_max_turns_triggers_no_tools_wrap_up_summary(tmp_path: Path, monkeypatch):
    proj, sid = _setup(tmp_path, monkeypatch)
    call_count = 0
    wrap_up_called_without_tools = False

    def fake_gen(client, model_name, history, config):
        nonlocal call_count, wrap_up_called_without_tools
        if not getattr(config, "tools", None):
            wrap_up_called_without_tools = True
            return ["Summary of inspected files."], [], None, 200, 30
        call_count += 1
        fn = SimpleNamespace(name="list_files", args={"path": f"dir{call_count}"})
        content = types.Content(role="model", parts=[types.Part.from_text(text="")])
        return [], [fn], content, 100, 20

    monkeypatch.setattr("app.agent.runner._generate_with_retry", fake_gen)
    monkeypatch.setattr("app.agent.runner.genai.Client", lambda api_key: object())

    events = _parse_sse(list(run_agent_stream(proj, sid, "build app", max_turns=3)))
    assert wrap_up_called_without_tools is True
    text_events = "".join(data["delta"] for name, data in events if name == "text")
    assert text_events == "Summary of inspected files."

    with get_db() as conn:
        row = conn.execute(
            "SELECT content, input_tokens, output_tokens, tool_calls_json FROM messages WHERE session_id = ? AND role = 'model'",
            (sid,),
        ).fetchone()
    assert row is not None
    assert row["content"] == "Summary of inspected files."
    assert row["input_tokens"] == 500
    assert row["output_tokens"] == 90
    assert len(json.loads(row["tool_calls_json"])) == 3


def test_max_turns_fallback_when_wrap_up_empty(tmp_path: Path, monkeypatch):
    proj, sid = _setup(tmp_path, monkeypatch)
    call_count = 0

    def fake_gen(client, model_name, history, config):
        nonlocal call_count
        if not getattr(config, "tools", None):
            return [], [], None, 50, 0
        call_count += 1
        fn = SimpleNamespace(name="list_files", args={"path": f"dir{call_count}"})
        content = types.Content(role="model", parts=[types.Part.from_text(text="")])
        return [], [fn], content, 100, 20

    monkeypatch.setattr("app.agent.runner._generate_with_retry", fake_gen)
    monkeypatch.setattr("app.agent.runner.genai.Client", lambda api_key: object())

    events = _parse_sse(list(run_agent_stream(proj, sid, "build app", max_turns=3)))
    text_events = "".join(data["delta"] for name, data in events if name == "text")
    assert "max_turns limit (3)" in text_events


def test_repeated_tool_calls_stops_early_and_wraps_up(tmp_path: Path, monkeypatch):
    proj, sid = _setup(tmp_path, monkeypatch)
    tool_turns = 0

    def fake_gen(client, model_name, history, config):
        nonlocal tool_turns
        if not getattr(config, "tools", None):
            return ["Stopped loop and summarized."], [], None, 80, 15
        tool_turns += 1
        fn = SimpleNamespace(name="list_files", args={"path": "."})
        content = types.Content(role="model", parts=[types.Part.from_text(text="")])
        return [], [fn], content, 100, 20

    monkeypatch.setattr("app.agent.runner._generate_with_retry", fake_gen)
    monkeypatch.setattr("app.agent.runner.genai.Client", lambda api_key: object())

    events = _parse_sse(list(run_agent_stream(proj, sid, "show app", max_turns=8)))
    assert tool_turns == 2
    text_events = "".join(data["delta"] for name, data in events if name == "text")
    assert text_events == "Stopped loop and summarized."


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
