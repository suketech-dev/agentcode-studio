import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from google import genai
from google.genai import types

from app.agent.tools import GEMINI_TOOLS, dispatch_tool
from app.db.database import get_db

DEFAULT_MAX_TURNS = 8
DEFAULT_SYSTEM_PROMPT = (
    "You are a careful coding agent inside a local workspace. "
    "Inspect files with list_files and read_file before suggesting changes. "
    "Always use propose_edit when modifying or creating code so the user can review the diff first. "
    "When verification is helpful, call run_command with an allowlisted key so the user can approve it. "
    "Reply concisely in the user's language."
)


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _save_message(
    session_id: str,
    role: str,
    content: str,
    tool_calls_json: str | None = None,
    input_tokens: int = 0,
    output_tokens: int = 0,
) -> str:
    msg_id = uuid.uuid4().hex[:12]
    now = _now_iso()
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO messages (id, session_id, role, content, tool_calls_json, input_tokens, output_tokens, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (msg_id, session_id, role, content, tool_calls_json, input_tokens, output_tokens, now),
        )
        conn.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
    return msg_id


def _load_history(session_id: str, limit: int = 20) -> list[types.Content]:
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT role, content FROM messages
            WHERE session_id = ? AND role IN ('user', 'model') AND content != ''
            ORDER BY created_at DESC LIMIT ?
            """,
            (session_id, limit),
        ).fetchall()
    contents: list[types.Content] = []
    for row in reversed(rows):
        contents.append(
            types.Content(role=row["role"], parts=[types.Part.from_text(text=row["content"])])
        )
    return contents


def run_agent_stream(
    project_root: Path,
    session_id: str,
    user_prompt: str,
    model_name: str = "gemini-2.5-flash",
    system_prompt: str = "",
    context_files: list[str] | None = None,
    max_turns: int = DEFAULT_MAX_TURNS,
) -> Iterator[str]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        yield _sse("error", {"message": "GEMINI_API_KEY is not set in the server environment."})
        return

    context_blocks: list[str] = []
    for rel_file in context_files or []:
        res = dispatch_tool("read_file", {"file_path": rel_file}, project_root, session_id)
        if "content" in res:
            context_blocks.append(f"### File: {res['file_path']}\n```\n{res['content']}\n```")
        else:
            yield _sse("status", {"message": f"Skipped context file {rel_file}: {res.get('error')}"})

    full_prompt = user_prompt
    if context_blocks:
        full_prompt = (
            "Attached project context files:\n\n"
            + "\n\n".join(context_blocks)
            + f"\n\n---\nUser request:\n{user_prompt}"
        )

    history = _load_history(session_id)
    history.append(types.Content(role="user", parts=[types.Part.from_text(text=full_prompt)]))
    _save_message(session_id, "user", user_prompt)

    client = genai.Client(api_key=api_key)
    config = types.GenerateContentConfig(
        system_instruction=system_prompt.strip() or DEFAULT_SYSTEM_PROMPT,
        tools=GEMINI_TOOLS,
        temperature=0.2,
    )

    total_in = 0
    total_out = 0
    tool_log: list[dict[str, Any]] = []
    final_text_parts: list[str] = []

    try:
        for turn in range(1, max_turns + 1):
            yield _sse("status", {"message": f"Thinking (turn {turn}/{max_turns})..."})
            response = client.models.generate_content(
                model=model_name,
                contents=history,
                config=config,
            )

            usage = getattr(response, "usage_metadata", None)
            if usage:
                total_in += int(getattr(usage, "prompt_token_count", 0) or 0)
                total_out += int(getattr(usage, "candidates_token_count", 0) or 0)

            candidate = response.candidates[0] if response.candidates else None
            if not candidate or not candidate.content:
                yield _sse("error", {"message": "Empty response from Gemini."})
                return

            history.append(candidate.content)

            fn_calls = response.function_calls or []
            if not fn_calls:
                text = response.text or ""
                if text:
                    final_text_parts.append(text)
                    yield _sse("text", {"delta": text})
                break

            fn_response_parts: list[types.Part] = []
            for call in fn_calls:
                call_args = dict(call.args or {})
                yield _sse("tool_call", {"name": call.name, "args": call_args})

                result = dispatch_tool(
                    call.name,
                    call_args,
                    project_root,
                    session_id,
                )
                tool_log.append({"name": call.name, "args": call_args, "has_error": "error" in result})

                if call.name == "propose_edit" and "proposal_id" in result:
                    yield _sse("proposal", result)
                elif call.name == "run_command" and "command_id" in result:
                    yield _sse("command_request", result)

                fn_response_parts.append(
                    types.Part.from_function_response(name=call.name, response=result)
                )

            history.append(types.Content(role="tool", parts=fn_response_parts))
        else:
            yield _sse("status", {"message": f"Reached max_turns limit ({max_turns})."})

        final_text = "\n".join(final_text_parts)
        msg_id = _save_message(
            session_id=session_id,
            role="model",
            content=final_text,
            tool_calls_json=json.dumps(tool_log, ensure_ascii=False) if tool_log else None,
            input_tokens=total_in,
            output_tokens=total_out,
        )
        yield _sse("done", {
            "message_id": msg_id,
            "input_tokens": total_in,
            "output_tokens": total_out,
            "tool_calls": len(tool_log),
        })
    except Exception as exc:
        yield _sse("error", {"message": str(exc)})
