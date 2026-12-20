import json
import logging
import os
import time
from pathlib import Path
from typing import Any, Iterator

from google import genai
from google.genai import types

from app.agent.tools import GEMINI_TOOLS, dispatch_tool
from app.config import DEFAULT_MODEL
from app.db.database import get_db
from app.utils import new_id, now_iso

logger = logging.getLogger("gemini_workspace.runner")

DEFAULT_MAX_TURNS = 12
MAX_TRANSIENT_RETRIES = 2
TRANSIENT_MARKERS = ("429", "503", "RESOURCE_EXHAUSTED", "UNAVAILABLE", "temporarily unavailable")

DEFAULT_SYSTEM_PROMPT = (
    "You are a careful coding agent inside a local workspace. "
    "Inspect files with list_files, search_files, and read_file before suggesting changes. "
    "Batch independent read-only tool calls in the same turn instead of inspecting one file per turn. "
    "Always use propose_edit when modifying or creating code so the user can review the diff first. "
    "When verification is helpful, call run_command with an allowlisted key so the user can approve it. "
    "Once you have enough context, answer directly and concisely in the user's language."
)

WRAP_UP_PROMPT = (
    "You reached the tool-call limit. Do not call any more tools. "
    "Using only the tool results already gathered in this conversation, answer the user's request "
    "clearly and concisely in the user's language. Summarize what you found, any key issues, "
    "and the concrete next steps."
)


def _sse(event: str, data: dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _is_transient_error(exc: Exception) -> bool:
    msg = str(exc)
    return any(marker in msg for marker in TRANSIENT_MARKERS)


def _save_message(
    session_id: str,
    role: str,
    content: str,
    tool_calls_json: str | None = None,
    input_tokens: int = 0,
    output_tokens: int = 0,
) -> str:
    msg_id = new_id()
    now = now_iso()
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


def _generate_with_retry(
    client: Any,
    model_name: str,
    history: list[types.Content],
    config: types.GenerateContentConfig,
) -> tuple[list[str], list[Any], types.Content | None, int, int]:
    """Call Gemini with retry on transient errors, streaming text deltas when available."""
    for attempt in range(MAX_TRANSIENT_RETRIES + 1):
        try:
            text_chunks: list[str] = []
            fn_calls: list[Any] = []
            collected_parts: list[types.Part] = []
            in_tokens = 0
            out_tokens = 0

            if hasattr(client.models, "generate_content_stream"):
                for chunk in client.models.generate_content_stream(
                    model=model_name,
                    contents=history,
                    config=config,
                ):
                    usage = getattr(chunk, "usage_metadata", None)
                    if usage:
                        in_tokens = int(getattr(usage, "prompt_token_count", 0) or in_tokens)
                        out_tokens = int(getattr(usage, "candidates_token_count", 0) or out_tokens)
                    cand = chunk.candidates[0] if getattr(chunk, "candidates", None) else None
                    if cand and cand.content and cand.content.parts:
                        for part in cand.content.parts:
                            collected_parts.append(part)
                            if getattr(part, "text", None) and not getattr(part, "thought", False):
                                text_chunks.append(part.text)
                    chunk_calls = getattr(chunk, "function_calls", None) or []
                    if chunk_calls:
                        fn_calls.extend(chunk_calls)
                content = types.Content(role="model", parts=collected_parts) if collected_parts else None
                return text_chunks, fn_calls, content, in_tokens, out_tokens

            response = client.models.generate_content(
                model=model_name,
                contents=history,
                config=config,
            )
            usage = getattr(response, "usage_metadata", None)
            if usage:
                in_tokens = int(getattr(usage, "prompt_token_count", 0) or 0)
                out_tokens = int(getattr(usage, "candidates_token_count", 0) or 0)
            candidate = response.candidates[0] if response.candidates else None
            content = candidate.content if candidate else None
            fn_calls = list(response.function_calls or [])
            if not fn_calls and getattr(response, "text", None):
                text_chunks.append(response.text)
            return text_chunks, fn_calls, content, in_tokens, out_tokens
        except Exception as exc:
            if attempt < MAX_TRANSIENT_RETRIES and _is_transient_error(exc):
                delay = 1.0 * (2**attempt)
                logger.warning("Transient Gemini error (attempt %d): %s; retrying in %.1fs", attempt + 1, exc, delay)
                time.sleep(delay)
                continue
            raise
    return [], [], None, 0, 0


def run_agent_stream(
    project_root: Path,
    session_id: str,
    user_prompt: str,
    model_name: str = DEFAULT_MODEL,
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
    last_text_chunks: list[str] = []
    prev_call_sig: tuple[tuple[str, str], ...] | None = None
    stopped_reason: str | None = None

    try:
        for turn in range(1, max_turns + 1):
            yield _sse("status", {"message": f"Thinking (turn {turn}/{max_turns})..."})
            text_chunks, fn_calls, model_content, turn_in, turn_out = _generate_with_retry(
                client, model_name, history, config
            )
            total_in += turn_in
            total_out += turn_out

            if not model_content:
                yield _sse("error", {"message": "Empty response from Gemini."})
                return

            history.append(model_content)
            if text_chunks:
                last_text_chunks = [c for c in text_chunks if c]

            if not fn_calls:
                for delta in text_chunks:
                    if delta:
                        final_text_parts.append(delta)
                        yield _sse("text", {"delta": delta})
                break

            call_sig = tuple(
                (call.name, json.dumps(dict(call.args or {}), sort_keys=True, ensure_ascii=False))
                for call in fn_calls
            )
            if prev_call_sig is not None and call_sig == prev_call_sig:
                stopped_reason = "repeated_tool_calls"
                yield _sse(
                    "status",
                    {"message": "Detected repeated tool calls; summarizing results..."},
                )
                break
            prev_call_sig = call_sig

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

            history.append(types.Content(role="user", parts=fn_response_parts))
        else:
            stopped_reason = "max_turns"
            yield _sse("status", {"message": f"Reached max_turns limit ({max_turns})."})

        if not "".join(final_text_parts).strip() and stopped_reason in ("max_turns", "repeated_tool_calls"):
            yield _sse("status", {"message": "Summarizing findings..."})
            try:
                wrap_history = history + [
                    types.Content(role="user", parts=[types.Part.from_text(text=WRAP_UP_PROMPT)])
                ]
                wrap_config = types.GenerateContentConfig(
                    system_instruction=system_prompt.strip() or DEFAULT_SYSTEM_PROMPT,
                    temperature=0.2,
                )
                wrap_chunks, _, _, wrap_in, wrap_out = _generate_with_retry(
                    client, model_name, wrap_history, wrap_config
                )
                total_in += wrap_in
                total_out += wrap_out
                for delta in wrap_chunks:
                    if delta:
                        final_text_parts.append(delta)
                        yield _sse("text", {"delta": delta})
            except Exception as wrap_exc:
                logger.warning("Wrap-up summary call failed for session %s: %s", session_id, wrap_exc)

        if not "".join(final_text_parts).strip() and last_text_chunks:
            for delta in last_text_chunks:
                final_text_parts.append(delta)
                yield _sse("text", {"delta": delta})

        if not "".join(final_text_parts).strip():
            if stopped_reason == "max_turns":
                fallback = (
                    f"Reached the max_turns limit ({max_turns}) after {len(tool_log)} tool call(s) "
                    "without a final text reply. Try a more specific prompt or switch to a stronger model."
                )
            elif stopped_reason == "repeated_tool_calls":
                fallback = (
                    f"Stopped early after repeated identical tool calls ({len(tool_log)} total) "
                    "without a final text reply. Try specifying the target file or switching models."
                )
            elif tool_log:
                fallback = (
                    f"Completed {len(tool_log)} tool call(s), but the model did not return a text summary."
                )
            else:
                fallback = "Gemini returned an empty response with no text output."
            final_text_parts.append(fallback)
            yield _sse("text", {"delta": fallback})

        final_text = "".join(final_text_parts)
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
    except GeneratorExit:
        logger.info("Client disconnected during SSE stream for session %s", session_id)
    except Exception as exc:
        logger.exception("Agent stream failed for session %s", session_id)
        yield _sse("error", {"message": str(exc)})
