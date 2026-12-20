import { useState } from "react";
import { FileDiff, MessageSquare, Play, Send, Sparkles, Terminal, Wrench, X } from "lucide-react";
import type { CommandRequest, Message, Proposal, ToolActivity } from "../types/workspace";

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
  activeTab: PanelTab;
  onTabChange: (tab: PanelTab) => void;
  onModelChange: (model: string) => void;
  onSend: (prompt: string) => void;
  onOpenProposal: (proposal: Proposal) => void;
  onApproveCommand: (commandId: string) => void;
  onRejectCommand: (commandId: string) => void;
  onClearContext: () => void;
}

function getBadgeStyle(status: string): string {
  switch (status) {
    case "pending":
      return "bg-amber-950/80 text-amber-300 border border-amber-800/60";
    case "applied":
    case "executed":
      return "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60";
    case "rejected":
      return "bg-rose-950/80 text-rose-300 border border-rose-800/60";
    default:
      return "bg-zinc-800 text-zinc-300 border border-zinc-700";
  }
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
  activeTab,
  onTabChange,
  onModelChange,
  onSend,
  onOpenProposal,
  onApproveCommand,
  onRejectCommand,
  onClearContext,
}: ChatPanelProps) {
  const [input, setInput] = useState("");

  const pendingProposals = proposals.filter((p) => p.status === "pending").length;
  const pendingCommands = commands.filter((c) => c.status === "pending").length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput("");
    onSend(trimmed);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2 bg-zinc-950">
        <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
          <Sparkles className="h-3.5 w-3.5 text-sky-400" />
          Gemini Agent
        </div>
        <select
          value={model}
          onChange={(e) => onModelChange(e.target.value)}
          className="h-7 rounded border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200 outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
        >
          <option value="gemini-2.5-flash">gemini-2.5-flash</option>
          <option value="gemini-2.5-pro">gemini-2.5-pro</option>
        </select>
      </div>

      <div className="grid grid-cols-3 border-b border-zinc-800 bg-zinc-950/60 text-xs">
        <button
          type="button"
          onClick={() => onTabChange("chat")}
          className={`flex items-center justify-center gap-1.5 py-2 border-b-2 transition-colors ${
            activeTab === "chat"
              ? "border-sky-400 text-white font-medium"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Chat
        </button>
        <button
          type="button"
          onClick={() => onTabChange("changes")}
          className={`flex items-center justify-center gap-1.5 py-2 border-b-2 transition-colors ${
            activeTab === "changes"
              ? "border-emerald-400 text-white font-medium"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <FileDiff className="h-3.5 w-3.5" />
          Changes
          {pendingProposals > 0 ? (
            <span className="rounded bg-amber-900/80 px-1.5 text-[10px] text-amber-200">
              {pendingProposals}
            </span>
          ) : proposals.length > 0 ? (
            <span className="text-[11px] text-zinc-500">({proposals.length})</span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => onTabChange("commands")}
          className={`flex items-center justify-center gap-1.5 py-2 border-b-2 transition-colors ${
            activeTab === "commands"
              ? "border-amber-400 text-white font-medium"
              : "border-transparent text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Terminal className="h-3.5 w-3.5" />
          Commands
          {pendingCommands > 0 ? (
            <span className="rounded bg-amber-900/80 px-1.5 text-[10px] text-amber-200">
              {pendingCommands}
            </span>
          ) : commands.length > 0 ? (
            <span className="text-[11px] text-zinc-500">({commands.length})</span>
          ) : null}
        </button>
      </div>

      <div className="flex-1 overflow-auto p-3">
        {activeTab === "chat" && (
          <div className="space-y-3">
            {messages.length === 0 && !streaming && (
              <div className="py-10 text-center text-xs text-zinc-400">
                Ask Gemini to inspect files, propose edits, or request a verification command.
              </div>
            )}
            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                  m.role === "user"
                    ? "ml-6 bg-blue-600/20 border border-blue-500/30 text-blue-50"
                    : "mr-4 bg-zinc-900 border border-zinc-800 text-zinc-200"
                }`}
              >
                {m.content}
                {(m.input_tokens || m.output_tokens) ? (
                  <div className="mt-1.5 text-[11px] text-zinc-400">
                    in: {m.input_tokens ?? 0} · out: {m.output_tokens ?? 0} tokens
                  </div>
                ) : null}
              </div>
            ))}

            {streaming && (
              <div className="mr-4 space-y-2 rounded-lg border border-zinc-800 bg-zinc-900/70 p-3 text-xs">
                <div className="text-xs text-sky-400">{statusText || "Working..."}</div>
                {toolActivities.length > 0 && (
                  <div className="space-y-1">
                    {toolActivities.map((t, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-1.5 rounded bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300"
                      >
                        <Wrench className="h-3 w-3 shrink-0 text-zinc-400" />
                        <span className="font-mono text-zinc-200">{t.name}</span>
                      </div>
                    ))}
                  </div>
                )}
                {streamBuffer && (
                  <div className="whitespace-pre-wrap text-zinc-200">{streamBuffer}</div>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === "changes" && (
          <div className="space-y-2">
            {proposals.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-400">
                No diff proposals in this session yet.
              </div>
            ) : (
              proposals.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onOpenProposal(p)}
                  className="flex w-full items-start justify-between gap-2 rounded border border-zinc-800 bg-zinc-900/80 p-2.5 text-left hover:border-zinc-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <FileDiff className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate text-xs font-medium text-zinc-100">
                        {p.file_path}
                      </span>
                    </div>
                    {p.reason && (
                      <p className="mt-1 text-[11px] text-zinc-400 line-clamp-2">{p.reason}</p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${getBadgeStyle(p.status)}`}
                  >
                    {p.status}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {activeTab === "commands" && (
          <div className="space-y-2">
            {commands.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-400">
                No command requests in this session yet.
              </div>
            ) : (
              commands.map((c) => (
                <div
                  key={c.id}
                  className="rounded border border-zinc-800 bg-zinc-900/80 p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Terminal className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <span className="font-mono text-xs text-zinc-100 truncate">
                        {c.command_key}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium ${getBadgeStyle(c.status)}`}
                    >
                      {c.status}
                      {c.status === "executed" && c.exit_code !== null && c.exit_code !== undefined
                        ? ` (${c.exit_code})`
                        : ""}
                    </span>
                  </div>
                  {c.reason && (
                    <p className="mt-1 text-xs text-zinc-400">{c.reason}</p>
                  )}
                  {c.status === "pending" && (
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        disabled={busy}
                        onClick={() => onApproveCommand(c.id)}
                        className="flex h-7 items-center gap-1 rounded bg-emerald-600 px-2.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                      >
                        <Play className="h-3 w-3" /> Run
                      </button>
                      <button
                        disabled={busy}
                        onClick={() => onRejectCommand(c.id)}
                        className="flex h-7 items-center gap-1 rounded bg-zinc-800 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
                      >
                        <X className="h-3 w-3" /> Reject
                      </button>
                    </div>
                  )}
                  {c.status === "executed" && (c.stdout || c.stderr) && (
                    <pre className="mt-2 max-h-48 overflow-auto rounded bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300 whitespace-pre-wrap">
                      {c.stdout || ""}
                      {c.stderr ? `\n${c.stderr}` : ""}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-zinc-800 p-3 bg-zinc-950">
        {contextFiles.length > 0 && (
          <div className="mb-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>Context ({contextFiles.length})</span>
              <button
                type="button"
                onClick={onClearContext}
                className="text-zinc-400 hover:text-zinc-200 underline underline-offset-2"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {contextFiles.map((f) => (
                <span
                  key={f}
                  className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-200"
                >
                  {f}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder="Ask Gemini to inspect, edit, or run tests..."
            className="flex-1 resize-none rounded border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100 placeholder-zinc-400 outline-none focus:border-zinc-500"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
