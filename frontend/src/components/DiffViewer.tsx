import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronRight,
  Copy,
  Paperclip,
  Pencil,
  Play,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type { FileContent, Proposal } from "../types/workspace";
import { formatBytes, getStatusBadgeStyle } from "../utils/statusStyles";
import { MediaPreview } from "./MediaPreview";

interface DiffViewerProps {
  projectId?: string | null;
  activeFile: FileContent | null;
  activeProposal: Proposal | null;
  inContext?: boolean;
  onToggleContext?: (path: string) => void;
  onApply: (proposalId: string) => void;
  onReject: (proposalId: string) => void;
  onRevert: (proposalId: string) => void;
  onSaveFile?: (path: string, content: string, expectedSha?: string) => Promise<void>;
  onDeleteFile?: (path: string) => Promise<void>;
  onQuickVerify?: (commandKey: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onError?: (message: string) => void;
  busy: boolean;
}

const SHORTCUTS = [
  { key: "⌘K", label: "Filter" },
  { key: "⌘B", label: "Sidebar" },
  { key: "⌘J", label: "Switch tab" },
  { key: "⌘S", label: "Save" },
];

function BreadcrumbPath({ path }: { path: string }) {
  const parts = path.split("/");
  return (
    <div className="flex items-center gap-1 min-w-0 text-sm">
      {parts.map((part, idx) => {
        const isLast = idx === parts.length - 1;
        return (
          <span key={`${part}-${idx}`} className="flex items-center gap-1 min-w-0">
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />}
            <span
              className={
                isLast
                  ? "font-medium text-[var(--text-primary)] truncate"
                  : "text-[var(--text-muted)] truncate"
              }
            >
              {part}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function DiffViewer({
  projectId,
  activeFile,
  activeProposal,
  inContext = false,
  onToggleContext,
  onApply,
  onReject,
  onRevert,
  onSaveFile,
  onDeleteFile,
  onQuickVerify,
  onDirtyChange,
  onError,
  busy,
}: DiffViewerProps) {
  const fileKey = activeFile ? `${activeFile.path}:${activeFile.sha256}` : "";
  const [editState, setEditState] = useState<{ key: string; draft: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const editing = editState !== null && editState.key === fileKey;
  const draft = editing ? editState.draft : (activeFile?.content ?? "");
  const isDirty = editing && activeFile !== null && draft !== activeFile.content;
  const confirmingDelete = confirmDeleteKey === fileKey && fileKey !== "";

  const diffStats = useMemo(() => {
    if (!activeProposal) return { adds: 0, dels: 0 };
    let adds = 0;
    let dels = 0;
    for (const line of (activeProposal.diff_text || "").split("\n")) {
      if (line.startsWith("+") && !line.startsWith("+++")) adds += 1;
      else if (line.startsWith("-") && !line.startsWith("---")) dels += 1;
    }
    return { adds, dels };
  }, [activeProposal]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const handleSave = useCallback(async () => {
    if (!activeFile || !onSaveFile || saving || !isDirty) return;
    setSaving(true);
    try {
      await onSaveFile(activeFile.path, draft, activeFile.sha256);
      setEditState(null);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Failed to save file");
    } finally {
      setSaving(false);
    }
  }, [activeFile, draft, isDirty, onError, onSaveFile, saving]);

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, handleSave]);

  const handleCopyPath = async (p: string) => {
    try {
      await navigator.clipboard.writeText(p);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1400);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleDelete = async () => {
    if (!activeFile || !onDeleteFile || busy) return;
    try {
      await onDeleteFile(activeFile.path);
      setConfirmDeleteKey(null);
      setEditState(null);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Failed to delete file");
    }
  };

  if (activeProposal) {
    const lines = (activeProposal.diff_text || "").split("\n");
    return (
      <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <BreadcrumbPath path={activeProposal.file_path} />
              <span
                style={getStatusBadgeStyle(activeProposal.status)}
                className="rounded-full border px-2 py-0.5 text-xs font-medium capitalize"
              >
                {activeProposal.status}
              </span>
              <span className="flex items-center gap-1.5 font-mono text-xs tabular-nums">
                <span style={{ color: "var(--success-text)" }}>+{diffStats.adds}</span>
                <span style={{ color: "var(--danger-text)" }}>-{diffStats.dels}</span>
              </span>
            </div>
            {activeProposal.reason && (
              <p className="mt-1 text-sm text-[var(--text-secondary)] truncate">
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
                  className="flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Check className="h-4 w-4" /> Apply
                </button>
                <button
                  disabled={busy}
                  onClick={() => onReject(activeProposal.id)}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                >
                  <X className="h-4 w-4" /> Reject
                </button>
              </>
            )}
            {activeProposal.status === "applied" && (
              <button
                disabled={busy}
                onClick={() => onRevert(activeProposal.id)}
                className="flex h-8 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-sm font-medium text-white hover:bg-amber-500 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" /> Revert
              </button>
            )}
          </div>
        </div>

        {activeProposal.status === "applied" && onQuickVerify && (
          <div
            style={{
              backgroundColor: "var(--success-bg)",
              borderColor: "var(--success-border)",
            }}
            className="flex items-center justify-between gap-2 border-b px-5 py-2 text-xs"
          >
            <span style={{ color: "var(--success-text)" }} className="font-medium">
              Proposal applied. Run verification:
            </span>
            <div className="flex items-center gap-1.5">
              {(["pytest", "npm_build", "npm_lint", "git_status"] as const).map((key) => (
                <button
                  key={key}
                  disabled={busy}
                  onClick={() => onQuickVerify(key)}
                  className="flex h-7 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 font-mono text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                >
                  <Play className="h-3 w-3 text-emerald-500" /> {key}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-auto bg-[var(--bg-code)] p-4 font-mono text-[13.5px] leading-6">
          {lines.map((line, i) => {
            let style: React.CSSProperties = { color: "var(--text-secondary)" };
            if (line.startsWith("+") && !line.startsWith("+++")) {
              style = { backgroundColor: "var(--diff-add-bg)", color: "var(--diff-add-text)" };
            } else if (line.startsWith("-") && !line.startsWith("---")) {
              style = { backgroundColor: "var(--diff-del-bg)", color: "var(--diff-del-text)" };
            } else if (line.startsWith("@@")) {
              style = { backgroundColor: "var(--diff-hunk-bg)", color: "var(--diff-hunk-text)" };
            }
            return (
              <div key={i} style={style} className="flex whitespace-pre px-2 rounded-sm">
                <span className="w-11 shrink-0 select-none pr-4 text-right tabular-nums opacity-60">
                  {i + 1}
                </span>
                <span>{line || " "}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (!activeFile) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-8 text-center bg-[var(--bg-canvas)]">
        <div className="max-w-md space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-base font-medium text-[var(--text-primary)]">
              Select a file to inspect or edit
            </h2>
            <p className="text-sm text-[var(--text-muted)]">
              Choose a file from the sidebar or open a proposed diff from the Changes tab.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-1 text-xs text-[var(--text-muted)]">
            {SHORTCUTS.map((s) => (
              <span key={s.key} className="inline-flex items-center gap-1.5">
                <kbd className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-secondary)]">
                  {s.key}
                </kbd>
                <span>{s.label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const rawUrl = projectId
    ? `/api/projects/${projectId}/raw?path=${encodeURIComponent(activeFile.path)}`
    : "";
  const downloadUrl = rawUrl ? `${rawUrl}&download=true` : "";
  const kind = activeFile.kind || "text";

  const copyPathButton = (
    <button
      type="button"
      onClick={() => void handleCopyPath(activeFile.path)}
      aria-label="Copy relative file path"
      className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
      title="Copy relative path"
    >
      {copiedPath ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );

  const deleteControls = onDeleteFile ? (
    confirmingDelete ? (
      <div className="flex items-center gap-1.5">
        <button
          disabled={busy}
          onClick={() => void handleDelete()}
          className="flex h-8 items-center gap-1 rounded-lg bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50"
        >
          Confirm Delete
        </button>
        <button
          disabled={busy}
          onClick={() => setConfirmDeleteKey(null)}
          className="flex h-8 items-center rounded-lg border border-[var(--border-strong)] px-2.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          Cancel
        </button>
      </div>
    ) : (
      <button
        disabled={busy}
        onClick={() => setConfirmDeleteKey(fileKey)}
        aria-label={`Delete ${activeFile.path}`}
        className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
        title="Delete file"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    )
  ) : null;

  if (kind === "image" || kind === "pdf" || kind === "binary") {
    return (
      <MediaPreview
        file={activeFile}
        rawUrl={rawUrl}
        downloadUrl={downloadUrl}
        breadcrumb={<BreadcrumbPath path={activeFile.path} />}
        copyPathButton={copyPathButton}
        deleteControls={deleteControls}
      />
    );
  }

  const contextToggleButton = onToggleContext ? (
    <button
      type="button"
      onClick={() => onToggleContext(activeFile.path)}
      className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
        inContext
          ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
          : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      }`}
      title={inContext ? "Remove from agent context" : "Attach file to agent context"}
    >
      <Paperclip className="h-3.5 w-3.5" />
      {inContext ? "In Context" : "Attach"}
    </button>
  ) : null;

  const codeLines = activeFile.content.split("\n");
  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <BreadcrumbPath path={activeFile.path} />
          {copyPathButton}
          {isDirty && (
            <span
              style={{
                backgroundColor: "var(--warning-bg)",
                color: "var(--warning-text)",
                borderColor: "var(--warning-border)",
              }}
              className="rounded-full border px-2 py-0.5 text-xs font-medium shrink-0"
            >
              Unsaved
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-[var(--text-muted)] pr-1 tabular-nums">
            {activeFile.total_lines} lines · {formatBytes(activeFile.size)}
          </span>
          {!editing && contextToggleButton}
          {onSaveFile && !editing && (
            <button
              onClick={() => setEditState({ key: fileKey, draft: activeFile.content })}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
          )}
          {editing && (
            <>
              <button
                disabled={saving || !isDirty}
                onClick={() => void handleSave()}
                className="flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-40"
                title="Save (Cmd+S / Ctrl+S)"
              >
                <Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save"}
              </button>
              <button
                disabled={saving}
                onClick={() => setEditState(null)}
                className="flex h-8 items-center rounded-lg border border-[var(--border-strong)] px-3 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </>
          )}
          {!editing && deleteControls}
        </div>
      </div>

      {editing ? (
        <textarea
          value={draft}
          onChange={(e) => setEditState({ key: fileKey, draft: e.target.value })}
          spellCheck={false}
          aria-label={`Edit ${activeFile.path}`}
          className="flex-1 w-full resize-none bg-[var(--bg-code)] p-5 font-mono text-[13.5px] leading-6 text-[var(--text-primary)] outline-none"
        />
      ) : (
        <div className="flex-1 overflow-auto bg-[var(--bg-code)] p-4 font-mono text-[13.5px] leading-6">
          {codeLines.map((line, i) => (
            <div key={i} className="flex whitespace-pre rounded-sm hover:bg-[var(--bg-hover)]">
              <span className="w-11 shrink-0 select-none pr-4 text-right text-[var(--text-muted)] tabular-nums">
                {i + 1}
              </span>
              <span className="text-[var(--text-primary)]">{line || " "}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
