import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FileDiff,
  Play,
  Square,
  Terminal,
  Wrench,
  X,
  Sparkles,
} from "lucide-react";
import type { CommandRequest, Message, Proposal, ToolActivity } from "../types/workspace";
import { getStatusBadgeStyle } from "../utils/statusStyles";
import { MessageContent } from "./MessageContent";

export type PanelTab = "chat" | "changes" | "commands";

interface ChatPanelProps {
  messages: Message[];
  proposals: Proposal[];
  commands: CommandRequest[];
  contextFiles: string[];
  streaming: boolean;
  busy: boolean;
  statusText: string;
  streamBuffer: string;
  toolActivities: ToolActivity[];
  model: string;
  models: string[];
  activeTab: PanelTab;
  onTabChange: (tab: PanelTab) => void;
  onModelChange: (model: string) => void;
  onSend: (prompt: string) => void;
  onStop: () => void;
  onOpenProposal: (proposal: Proposal) => void;
  onApproveCommand: (commandId: string) => void;
  onRejectCommand: (commandId: string) => void;
  onFixWithAI?: (command: CommandRequest) => void;
  onClearContext: () => void;
}

const STARTER_PROMPTS = [
  "Explain this project's architecture and key entry points",
  "Audit the codebase for bugs, edge cases, and security issues",
  "Suggest unit tests for the most critical logic",
];

interface SavedToolCall {
  name: string;
  args: Record<string, unknown>;
  has_error?: boolean;
}

function parseSavedToolCalls(raw?: string | null): SavedToolCall[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
      .map((item) => ({
        name: String(item.name || "tool"),
        args: (item.args && typeof item.args === "object" ? item.args : {}) as Record<string, unknown>,
        has_error: Boolean(item.has_error),
      }));
  } catch {
    return [];
  }
}

function SavedToolsGroup({ tools }: { tools: SavedToolCall[] }) {
  const [expanded, setExpanded] = useState(false);
  const errorCount = tools.filter((t) => t.has_error).length;

  return (
    <div className="py-0.5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
      >
        {expanded ? (
          <ChevronDown className="h-3 w-3 shrink-0" />
        ) : (
          <ChevronRight className="h-3 w-3 shrink-0" />
        )}
        <Wrench className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
        <span>
          Used {tools.length} {tools.length === 1 ? "tool" : "tools"}
        </span>
        {errorCount > 0 && (
          <span className="rounded bg-[var(--danger-bg)] px-1 font-medium text-[var(--danger-text)]">
            {errorCount} err
          </span>
        )}
      </button>
      {expanded && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {tools.map((t, idx) => {
            const summary = summarizeToolArgs(t.args);
            return (
              <span
                key={idx}
                className={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                  t.has_error
                    ? "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                }`}
              >
                <Wrench className="h-3 w-3 shrink-0" />
                <span className="shrink-0 font-medium">{t.name}</span>
                {summary && <span className="truncate opacity-80">({summary})</span>}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function summarizeToolArgs(args: Record<string, unknown>): string {
  const entries = Object.entries(args)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .slice(0, 2)
    .map(([k, v]) => {
      const str = typeof v === "string" ? v : JSON.stringify(v);
      return `${k}=${str.length > 36 ? `${str.slice(0, 36)}…` : str}`;
    });
  return entries.join(", ");
}

export function ChatPanel({
  messages,
  proposals,
  commands,
  contextFiles,
  streaming,
  busy,
  statusText,
  streamBuffer,
  toolActivities,
  model,
  models,
  activeTab,
  onTabChange,
  onModelChange,
  onSend,
  onStop,
  onOpenProposal,
  onApproveCommand,
  onRejectCommand,
  onFixWithAI,
  onClearContext,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const pendingProposals = proposals.filter((p) => p.status === "pending").length;
  const pendingCommands = commands.filter((c) => c.status === "pending").length;
  const modelOptions = models.includes(model) ? models : [model, ...models];

  useEffect(() => {
    if (activeTab === "chat") {
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeTab, messages.length, streamBuffer, toolActivities.length, streaming]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput("");
    onSend(trimmed);
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-panel)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <div role="tablist" aria-label="Agent workspace tabs" className="flex items-center gap-5 text-sm">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chat"}
            onClick={() => onTabChange("chat")}
            className={`border-b-2 py-2.5 transition-colors ${
              activeTab === "chat"
                ? "border-[var(--text-primary)] font-medium text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            Chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "changes"}
            onClick={() => onTabChange("changes")}
            className={`flex items-center gap-1.5 border-b-2 py-2.5 transition-colors ${
              activeTab === "changes"
                ? "border-[var(--text-primary)] font-medium text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            Changes
            {pendingProposals > 0 ? (
              <span
                style={getStatusBadgeStyle("pending")}
                className="rounded-full border px-1.5 text-xs font-medium tabular-nums"
              >
                {pendingProposals}
              </span>
            ) : proposals.length > 0 ? (
              <span className="rounded-full bg-[var(--bg-elevated)] px-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
                {proposals.length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "commands"}
            onClick={() => onTabChange("commands")}
            className={`flex items-center gap-1.5 border-b-2 py-2.5 transition-colors ${
              activeTab === "commands"
                ? "border-[var(--text-primary)] font-medium text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            Commands
            {pendingCommands > 0 ? (
              <span
                style={getStatusBadgeStyle("pending")}
                className="rounded-full border px-1.5 text-xs font-medium tabular-nums"
              >
                {pendingCommands}
              </span>
            ) : commands.length > 0 ? (
              <span className="rounded-full bg-[var(--bg-elevated)] px-1.5 text-xs text-[var(--text-secondary)] tabular-nums">
                {commands.length}
              </span>
            ) : null}
          </button>
        </div>

        <select
          value={model}
          aria-label="Select Gemini model"
          onChange={(e) => onModelChange(e.target.value)}
          disabled={streaming}
          className="h-7 max-w-44 rounded-md bg-transparent px-1.5 text-xs text-[var(--text-muted)] outline-none transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
        >
          {modelOptions.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      <div className="flex-1 overflow-auto px-4 py-4">
        {activeTab === "chat" && (
          <div className="space-y-5">
            {messages.length === 0 && !streaming && (
              <div className="space-y-4 py-10">
                <div className="space-y-1.5">
                  <p className="text-base font-medium text-[var(--text-primary)]">
                    How can I help with this project?
                  </p>
                  <p className="text-sm text-[var(--text-muted)]">
                    Ask a question, inspect code, or propose safe edits.
                  </p>
                </div>
                <div className="space-y-2 pt-2">
                  {STARTER_PROMPTS.map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      onClick={() => onSend(promptText)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-left text-sm text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    >
                      {promptText}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => {
              const savedTools = m.role === "model" ? parseSavedToolCalls(m.tool_calls_json) : [];
              const isEmptyModel = m.role === "model" && !m.content.trim();
              return (
                <div
                  key={m.id}
                  className={
                    m.role === "user"
                      ? "ml-auto w-fit max-w-[85%] rounded-2xl bg-[var(--bg-elevated)] px-4 py-2.5 text-sm leading-relaxed text-[var(--text-primary)]"
                      : "space-y-1.5 text-sm leading-relaxed text-[var(--text-primary)]"
                  }
                >
                  {m.role === "model" && (
                    <div className="text-xs font-medium text-[var(--text-secondary)]">Gemini</div>
                  )}
                  {savedTools.length > 0 && <SavedToolsGroup tools={savedTools} />}
                  <div className="whitespace-pre-wrap">
                    {m.role === "model" ? (
                      isEmptyModel ? (
                        <span className="italic text-[var(--text-muted)]">
                          No text response returned.
                        </span>
                      ) : (
                        <MessageContent content={m.content} />
                      )
                    ) : (
                      m.content
                    )}
                  </div>
                  {(m.input_tokens || m.output_tokens) ? (
                    <div className="pt-1 text-xs font-mono text-[var(--text-muted)] tabular-nums">
                      {m.input_tokens ?? 0} in · {m.output_tokens ?? 0} out
                    </div>
                  ) : null}
                </div>
              );
            })}

            {streaming && (
              <div role="status" aria-live="polite" className="space-y-2.5 text-sm">
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--text-primary)] animate-pulse" />
                  {statusText || "Working..."}
                </div>
                {toolActivities.length > 0 && (
                  <div className="space-y-1.5">
                    {toolActivities.map((t, i) => {
                      const summary = summarizeToolArgs(t.args);
                      return (
                        <div
                          key={i}
                          className="flex items-center gap-2 rounded-lg bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
                        >
                          <Wrench className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                          <span className="font-mono font-medium text-[var(--text-primary)] shrink-0">
                            {t.name}
                          </span>
                          {summary && (
                            <span className="truncate font-mono text-[var(--text-muted)]">
                              ({summary})
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {streamBuffer && (
                  <div className="leading-relaxed text-[var(--text-primary)]">
                    <MessageContent content={streamBuffer} />
                  </div>
                )}
              </div>
            )}
            <div ref={chatBottomRef} />
          </div>
        )}

        {activeTab === "changes" && (
          <div className="space-y-2.5">
            {proposals.length === 0 ? (
              <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                No diff proposals in this session yet.
              </div>
            ) : (
              proposals.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onOpenProposal(p)}
                  className="flex w-full items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileDiff className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                      <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {p.file_path}
                      </span>
                    </div>
                    {p.reason && (
                      <p className="mt-1.5 text-xs text-[var(--text-secondary)] line-clamp-2">
                        {p.reason}
                      </p>
                    )}
                  </div>
                  <span
                    style={getStatusBadgeStyle(p.status)}
                    className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium capitalize"
                  >
                    {p.status}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {activeTab === "commands" && (
          <div className="space-y-2.5">
            {commands.length === 0 ? (
              <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                No command requests in this session yet.
              </div>
            ) : (
              commands.map((c) => {
                const isFailed =
                  c.status === "executed" &&
                  c.exit_code !== null &&
                  c.exit_code !== undefined &&
                  c.exit_code !== 0;
                const badgeStatus = isFailed ? "failed" : c.status;
                const badgeLabel = isFailed ? "failed" : c.status;
                return (
                <div
                  key={c.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Terminal className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
                      <span className="font-mono text-sm font-medium text-[var(--text-primary)] truncate">
                        {c.command_key}
                      </span>
                    </div>
                    <span
                      style={getStatusBadgeStyle(badgeStatus)}
                      className="shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium capitalize"
                    >
                      {badgeLabel}
                      {c.status === "executed" && c.exit_code !== null && c.exit_code !== undefined
                        ? ` (${c.exit_code})`
                        : ""}
                    </span>
                  </div>
                  {c.reason && (
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{c.reason}</p>
                  )}
                  {c.status === "pending" && (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        disabled={busy}
                        onClick={() => onApproveCommand(c.id)}
                        className="flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" /> Run
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => onRejectCommand(c.id)}
                        className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                  {c.status === "executed" && (c.stdout || c.stderr) && (
                    <div className="mt-3 space-y-2">
                      {c.stdout && (
                        <pre className="max-h-52 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code)] p-3 font-mono text-xs leading-5 text-[var(--text-primary)] whitespace-pre-wrap">
                          {c.stdout}
                        </pre>
                      )}
                      {c.stderr && (
                        <pre
                          style={{
                            backgroundColor: "var(--danger-bg)",
                            borderColor: "var(--danger-border)",
                            color: "var(--danger-text)",
                          }}
                          className="max-h-44 overflow-auto rounded-lg border p-3 font-mono text-xs leading-5 whitespace-pre-wrap"
                        >
                          {c.stderr}
                        </pre>
                      )}
                      {onFixWithAI &&
                        c.exit_code !== null &&
                        c.exit_code !== undefined &&
                        c.exit_code !== 0 && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onFixWithAI(c)}
                            className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                          >
                            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                            Fix with AI
                          </button>
                        )}
                    </div>
                  )}
                </div>
                );
              })
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="px-4 pb-4 pt-2">
        {contextFiles.length > 0 && (
          <div className="mb-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Attached ({contextFiles.length})</span>
              <button
                type="button"
                onClick={onClearContext}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {contextFiles.map((f) => (
                <span
                  key={f}
                  className="rounded-md bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-xs text-[var(--text-secondary)]"
                >
                  {f}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 pl-4 pr-2 transition-colors focus-within:border-[var(--border-strong)]">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            aria-label="Prompt for Gemini Agent"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder="Message Gemini..."
            className="max-h-40 flex-1 resize-none bg-transparent py-1 text-sm leading-6 text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
          />
          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generation"
              title="Stop generation"
              className="flex h-8 w-8 shrink-0 self-end items-center justify-center rounded-full bg-rose-600 text-white hover:bg-rose-500"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              aria-label="Send prompt"
              disabled={!input.trim()}
              className="flex h-8 w-8 shrink-0 self-end items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] disabled:bg-[var(--bg-active)] disabled:text-[var(--text-muted)]"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
