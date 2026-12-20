import { Check, RotateCcw, X } from "lucide-react";
import type { FileContent, Proposal } from "../types/workspace";

interface DiffViewerProps {
  activeFile: FileContent | null;
  activeProposal: Proposal | null;
  onApply: (proposalId: string) => void;
  onReject: (proposalId: string) => void;
  onRevert: (proposalId: string) => void;
  busy: boolean;
}

function getStatusBadgeClass(status: Proposal["status"]): string {
  switch (status) {
    case "pending":
      return "bg-amber-950/80 text-amber-300 border border-amber-800/60";
    case "applied":
      return "bg-emerald-950/80 text-emerald-300 border border-emerald-800/60";
    case "rejected":
      return "bg-rose-950/80 text-rose-300 border border-rose-800/60";
    default:
      return "bg-zinc-800 text-zinc-300 border border-zinc-700";
  }
}

export function DiffViewer({
  activeFile,
  activeProposal,
  onApply,
  onReject,
  onRevert,
  busy,
}: DiffViewerProps) {
  if (activeProposal) {
    const lines = (activeProposal.diff_text || "").split("\n");
    return (
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5 bg-zinc-950">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-white truncate">
                {activeProposal.file_path}
              </span>
              <span
                className={`rounded px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide ${getStatusBadgeClass(activeProposal.status)}`}
              >
                {activeProposal.status}
              </span>
            </div>
            {activeProposal.reason && (
              <p className="mt-0.5 text-xs text-zinc-400 truncate">
                {activeProposal.reason}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {activeProposal.status === "pending" && (
              <>
                <button
                  disabled={busy}
                  onClick={() => onApply(activeProposal.id)}
                  className="flex h-7 items-center gap-1 rounded bg-emerald-600 px-2.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  <Check className="h-3.5 w-3.5" /> Apply
                </button>
                <button
                  disabled={busy}
                  onClick={() => onReject(activeProposal.id)}
                  className="flex h-7 items-center gap-1 rounded bg-zinc-800 px-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
                >
                  <X className="h-3.5 w-3.5" /> Reject
                </button>
              </>
            )}
            {activeProposal.status === "applied" && (
              <button
                disabled={busy}
                onClick={() => onRevert(activeProposal.id)}
                className="flex h-7 items-center gap-1 rounded bg-amber-600 px-2.5 text-xs font-medium text-white hover:bg-amber-500 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Revert
              </button>
            )}
          </div>
        </div>
        <div className="flex-1 overflow-auto p-3 font-mono text-xs leading-5">
          {lines.map((line, i) => {
            let cls = "text-zinc-300";
            if (line.startsWith("+") && !line.startsWith("+++")) {
              cls = "bg-emerald-950/60 text-emerald-300";
            } else if (line.startsWith("-") && !line.startsWith("---")) {
              cls = "bg-rose-950/60 text-rose-300";
            } else if (line.startsWith("@@")) {
              cls = "bg-zinc-900 text-sky-300";
            }
            return (
              <div key={i} className={`whitespace-pre px-2 ${cls}`}>
                {line || " "}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (!activeFile) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-xs text-zinc-400">
        Select a file from the left tree or click a diff proposal to inspect.
      </div>
    );
  }

  const codeLines = activeFile.content.split("\n");
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5 bg-zinc-950">
        <span className="text-xs font-medium text-zinc-200 truncate">{activeFile.path}</span>
        <span className="text-xs text-zinc-400">
          {activeFile.total_lines} lines · {activeFile.size} B
        </span>
      </div>
      <div className="flex-1 overflow-auto p-3 font-mono text-xs leading-5">
        {codeLines.map((line, i) => (
          <div key={i} className="flex whitespace-pre hover:bg-zinc-900/60">
            <span className="w-10 shrink-0 select-none pr-3 text-right text-zinc-500">
              {i + 1}
            </span>
            <span className="text-zinc-200">{line || " "}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
