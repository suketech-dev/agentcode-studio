import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCopy,
  Code2,
  Columns2,
  Copy,
  Eye,
  Paperclip,
  Pencil,
  Play,
  RotateCcw,
  Save,
  Search,
  Trash2,
  WrapText,
  X,
} from "lucide-react";
import type { FileContent, Proposal } from "../types/workspace";
import { formatBytes, getStatusBadgeStyle } from "../utils/statusStyles";
import {
  TOKEN_COLOR_VAR,
  detectLanguage,
  tokenizeLine,
  type HighlightLanguage,
} from "../utils/syntaxHighlight";
import { parseUnifiedDiffToSideBySide, type DiffCell } from "../utils/diffParser";
import { getPreviewKind } from "../utils/previewKind";
import { LivePreview } from "./LivePreview";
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
  onFixPreviewError?: (filePath: string, errors: string[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onDirtyPathsChange?: (paths: Set<string>) => void;
  jumpToLine?: { path: string; line: number; nonce: number } | null;
  onError?: (message: string) => void;
  busy: boolean;
}

const SHORTCUTS = [
  { key: "⌘K", label: "Filter" },
  { key: "⌘F", label: "Find in file" },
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

function renderTextWithQueryHighlight(
  text: string,
  queryLower: string,
  isCurrentMatchLine: boolean,
) {
  if (!queryLower) return text;
  const lower = text.toLowerCase();
  if (!lower.includes(queryLower)) return text;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let idx = lower.indexOf(queryLower, cursor);
  while (idx !== -1) {
    if (idx > cursor) nodes.push(text.slice(cursor, idx));
    nodes.push(
      <mark
        key={`${idx}-${cursor}`}
        style={{
          backgroundColor: isCurrentMatchLine ? "var(--match-active-bg)" : "var(--match-bg)",
          color: "inherit",
        }}
        className="rounded-xs px-0"
      >
        {text.slice(idx, idx + queryLower.length)}
      </mark>,
    );
    cursor = idx + queryLower.length;
    idx = lower.indexOf(queryLower, cursor);
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function HighlightedCodeLine({
  line,
  lang,
  queryLower,
  isCurrentMatchLine,
}: {
  line: string;
  lang: HighlightLanguage;
  queryLower: string;
  isCurrentMatchLine: boolean;
}) {
  const tokens = useMemo(() => tokenizeLine(line, lang), [line, lang]);
  return (
    <>
      {tokens.map((tok, i) => {
        const colorVar = TOKEN_COLOR_VAR[tok.type];
        const content = renderTextWithQueryHighlight(tok.text, queryLower, isCurrentMatchLine);
        if (!colorVar) {
          return <span key={i}>{content}</span>;
        }
        return (
          <span
            key={i}
            style={{ color: colorVar }}
            className={tok.type === "comment" ? "italic" : undefined}
          >
            {content}
          </span>
        );
      })}
    </>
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
  onFixPreviewError,
  onDirtyChange,
  onDirtyPathsChange,
  jumpToLine,
  onError,
  busy,
}: DiffViewerProps) {
  const fileKey = activeFile ? `${activeFile.path}:${activeFile.sha256}` : "";
  const [draftsByKey, setDraftsByKey] = useState<Record<string, { path: string; draft: string; baseContent: string }>>({});
  const [diffMode, setDiffMode] = useState<"unified" | "split">("unified");
  const [saving, setSaving] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [viewMode, setViewMode] = useState<"code" | "split" | "preview">("code");
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  const currentEntry = fileKey ? draftsByKey[fileKey] : undefined;
  const editing = currentEntry !== undefined;
  const draft = editing ? currentEntry.draft : (activeFile?.content ?? "");
  const isDirty = editing && activeFile !== null && draft !== activeFile.content;
  const confirmingDelete = confirmDeleteKey === fileKey && fileKey !== "";

  const langMeta = useMemo(
    () => detectLanguage(activeProposal?.file_path || activeFile?.path || ""),
    [activeFile?.path, activeProposal?.file_path],
  );
  const previewKind = useMemo(
    () => (activeFile && !activeProposal ? getPreviewKind(activeFile.path) : null),
    [activeFile, activeProposal],
  );
  const effectiveViewMode = previewKind ? viewMode : "code";

  const fileContent = activeFile?.content ?? "";
  const codeLines = useMemo(
    () => (fileContent ? fileContent.split("\n") : []),
    [fileContent],
  );

  const queryLower = searchOpen ? searchQuery.trim().toLowerCase() : "";

  const matchedLineIndices = useMemo(() => {
    if (!queryLower || editing || activeProposal) return [];
    const hits: number[] = [];
    for (let i = 0; i < codeLines.length; i += 1) {
      if (codeLines[i].toLowerCase().includes(queryLower)) hits.push(i);
    }
    return hits;
  }, [activeProposal, codeLines, editing, queryLower]);

  const safeMatchIdx =
    matchedLineIndices.length > 0 ? activeMatchIdx % matchedLineIndices.length : 0;
  const activeMatchedLine =
    matchedLineIndices.length > 0 ? matchedLineIndices[safeMatchIdx] : -1;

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

  const proposalDiffText = activeProposal?.diff_text ?? "";
  const sideBySideRows = useMemo(
    () => (proposalDiffText ? parseUnifiedDiffToSideBySide(proposalDiffText) : []),
    [proposalDiffText],
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!onDirtyPathsChange) return;
    const dirty = new Set<string>();
    for (const entry of Object.values(draftsByKey)) {
      if (entry.draft !== entry.baseContent) dirty.add(entry.path);
    }
    onDirtyPathsChange(dirty);
  }, [draftsByKey, onDirtyPathsChange]);

  useEffect(() => {
    if (activeMatchedLine >= 0) {
      const el = lineRefs.current.get(activeMatchedLine);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [activeMatchedLine]);

  useEffect(() => {
    if (!jumpToLine || !activeFile || jumpToLine.path !== activeFile.path) return;
    const targetIdx = jumpToLine.line - 1;
    requestAnimationFrame(() => {
      const el = lineRefs.current.get(targetIdx);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  }, [activeFile, jumpToLine]);

  useEffect(() => {
    if (!searchOpen) return;
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  }, [searchOpen]);

  const handleSave = useCallback(async () => {
    if (!activeFile || !onSaveFile || saving || !isDirty) return;
    setSaving(true);
    try {
      await onSaveFile(activeFile.path, draft, activeFile.sha256);
      setDraftsByKey((prev) => {
        const next = { ...prev };
        delete next[fileKey];
        return next;
      });
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Failed to save file");
    } finally {
      setSaving(false);
    }
  }, [activeFile, draft, fileKey, isDirty, onError, onSaveFile, saving]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      } else if (
        !editing &&
        !activeProposal &&
        activeFile &&
        activeFile.kind !== "image" &&
        activeFile.kind !== "pdf" &&
        activeFile.kind !== "binary" &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        setSearchOpen(true);
        searchInputRef.current?.focus();
      } else if (searchOpen && e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeFile, activeProposal, editing, handleSave, searchOpen]);

  const handleCopyPath = async (p: string) => {
    try {
      await navigator.clipboard.writeText(p);
      setCopiedPath(true);
      setTimeout(() => setCopiedPath(false), 1400);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleCopyCode = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1400);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const handleDelete = async () => {
    if (!activeFile || !onDeleteFile || busy) return;
    try {
      await onDeleteFile(activeFile.path);
      setConfirmDeleteKey(null);
      setDraftsByKey((prev) => {
        const next = { ...prev };
        delete next[fileKey];
        return next;
      });
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Failed to delete file");
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const target = e.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const next = `${draft.slice(0, start)}  ${draft.slice(end)}`;
    if (activeFile) {
      setDraftsByKey((prev) => ({
        ...prev,
        [fileKey]: { path: activeFile.path, draft: next, baseContent: activeFile.content },
      }));
    }
    requestAnimationFrame(() => {
      target.selectionStart = start + 2;
      target.selectionEnd = start + 2;
    });
  };

  if (activeProposal) {
    const lines = (activeProposal.diff_text || "").split("\n");
    return (
      <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <BreadcrumbPath path={activeProposal.file_path} />
              <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                {langMeta.label}
              </span>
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
            <div
              role="tablist"
              aria-label="Diff layout"
              className="flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-0.5"
            >
              {(["unified", "split"] as const).map((mode) => (
                <button
                  key={mode}
                  role="tab"
                  type="button"
                  aria-selected={diffMode === mode}
                  onClick={() => setDiffMode(mode)}
                  className={`h-7 rounded-md px-2 text-xs font-medium capitalize transition-colors ${
                    diffMode === mode
                      ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setWrapLines((v) => !v)}
              aria-label="Toggle word wrap"
              title="Toggle word wrap"
              className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                wrapLines
                  ? "border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <WrapText className="h-4 w-4" />
            </button>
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
              {(["npm_install", "npm_build", "npm_lint", "pytest", "git_status"] as const).map((key) => (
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

        <div className="flex-1 overflow-auto bg-[var(--bg-code)] py-3 font-mono text-[13.5px] leading-6">
          {diffMode === "split" ? (
            <div className="min-w-full">
              {sideBySideRows.map((row, idx) => {
                if (row.isHunk || row.isMeta) {
                  return (
                    <div
                      key={idx}
                      style={
                        row.isHunk
                          ? { backgroundColor: "var(--diff-hunk-bg)", color: "var(--diff-hunk-text)" }
                          : { color: "var(--text-muted)" }
                      }
                      className="px-4 py-0.5 text-xs whitespace-pre"
                    >
                      {row.hunkText}
                    </div>
                  );
                }
                const renderCell = (cell: DiffCell | undefined, side: "left" | "right") => {
                  if (!cell || cell.kind === "empty") {
                    return (
                      <div
                        className={`flex flex-1 min-w-0 px-3 opacity-35 ${
                          side === "left" ? "border-r border-[var(--border-subtle)]" : ""
                        }`}
                      >
                        <span className="w-10 shrink-0 select-none pr-2 text-right text-xs leading-6" />
                        <span className="flex-1"> </span>
                      </div>
                    );
                  }
                  const style: React.CSSProperties =
                    cell.kind === "add"
                      ? { backgroundColor: "var(--diff-add-bg)", color: "var(--diff-add-text)" }
                      : cell.kind === "del"
                        ? { backgroundColor: "var(--diff-del-bg)", color: "var(--diff-del-text)" }
                        : { color: "var(--text-secondary)" };
                  return (
                    <div
                      style={style}
                      className={`flex flex-1 min-w-0 px-3 ${
                        side === "left" ? "border-r border-[var(--border-subtle)]" : ""
                      } ${wrapLines ? "whitespace-pre-wrap break-words" : "whitespace-pre overflow-x-auto"}`}
                    >
                      <span className="w-10 shrink-0 select-none pr-2 mr-2 border-r border-[var(--border-subtle)] text-right text-xs leading-6 tabular-nums opacity-60">
                        {cell.lineNum ?? ""}
                      </span>
                      <span className="min-w-0 flex-1">
                        {cell.kind === "context" ? (
                          <HighlightedCodeLine
                            line={cell.text || " "}
                            lang={langMeta.id}
                            queryLower=""
                            isCurrentMatchLine={false}
                          />
                        ) : (
                          cell.text || " "
                        )}
                      </span>
                    </div>
                  );
                };
                return (
                  <div key={idx} className="grid grid-cols-2 min-w-0">
                    {renderCell(row.left, "left")}
                    {renderCell(row.right, "right")}
                  </div>
                );
              })}
            </div>
          ) : lines.map((line, i) => {
            const isAdd = line.startsWith("+") && !line.startsWith("+++");
            const isDel = line.startsWith("-") && !line.startsWith("---");
            const isHunk = line.startsWith("@@");
            const isMeta = line.startsWith("+++") || line.startsWith("---");
            let style: React.CSSProperties = { color: "var(--text-secondary)" };
            if (isAdd) {
              style = { backgroundColor: "var(--diff-add-bg)", color: "var(--diff-add-text)" };
            } else if (isDel) {
              style = { backgroundColor: "var(--diff-del-bg)", color: "var(--diff-del-text)" };
            } else if (isHunk) {
              style = { backgroundColor: "var(--diff-hunk-bg)", color: "var(--diff-hunk-text)" };
            }
            const showSyntax = !isAdd && !isDel && !isHunk && !isMeta && line.startsWith(" ");
            return (
              <div
                key={i}
                style={style}
                className={`flex px-4 ${wrapLines ? "whitespace-pre-wrap break-words" : "whitespace-pre"}`}
              >
                <span className="w-11 shrink-0 select-none border-r border-[var(--border-subtle)] pr-3 mr-4 text-right text-xs leading-6 tabular-nums opacity-60">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  {showSyntax ? (
                    <HighlightedCodeLine
                      line={line}
                      lang={langMeta.id}
                      queryLower=""
                      isCurrentMatchLine={false}
                    />
                  ) : (
                    line || " "
                  )}
                </span>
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

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <BreadcrumbPath path={activeFile.path} />
          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)] shrink-0">
            {langMeta.label}
          </span>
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
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden xl:inline text-xs text-[var(--text-muted)] pr-1.5 tabular-nums">
            {activeFile.total_lines} lines · {formatBytes(activeFile.size)}
          </span>
          {previewKind && (
            <div
              role="tablist"
              aria-label="View mode"
              className="flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-0.5 mr-1"
            >
              {(
                [
                  { id: "code", icon: Code2, label: "Code" },
                  { id: "split", icon: Columns2, label: "Split" },
                  { id: "preview", icon: Eye, label: "Preview" },
                ] as const
              ).map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={effectiveViewMode === id}
                  onClick={() => setViewMode(id)}
                  title={`${label} view`}
                  className={`flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors ${
                    effectiveViewMode === id
                      ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
            </div>
          )}
          {!editing && effectiveViewMode !== "preview" && (
            <>
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                aria-label="Find in file"
                title="Find in file (Cmd+F / Ctrl+F)"
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  searchOpen
                    ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Search className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setWrapLines((v) => !v)}
                aria-label="Toggle word wrap"
                title="Toggle word wrap"
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  wrapLines
                    ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                }`}
              >
                <WrapText className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void handleCopyCode(activeFile.content)}
                aria-label="Copy file content"
                title="Copy code"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                {copiedCode ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <ClipboardCopy className="h-3.5 w-3.5" />
                )}
              </button>
            </>
          )}
          {!editing && contextToggleButton}
          {onSaveFile && !editing && (
            <button
              onClick={() =>
                setDraftsByKey((prev) => ({
                  ...prev,
                  [fileKey]: {
                    path: activeFile.path,
                    draft: activeFile.content,
                    baseContent: activeFile.content,
                  },
                }))
              }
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
                onClick={() =>
                  setDraftsByKey((prev) => {
                    const next = { ...prev };
                    delete next[fileKey];
                    return next;
                  })
                }
                className="flex h-8 items-center rounded-lg border border-[var(--border-strong)] px-3 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </>
          )}
          {!editing && deleteControls}
        </div>
      </div>

      {!editing && effectiveViewMode !== "preview" && searchOpen && (
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-5 py-2">
          <div className="flex flex-1 items-center gap-2 min-w-0">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setActiveMatchIdx(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matchedLineIndices.length > 0) {
                  e.preventDefault();
                  setActiveMatchIdx((prev) =>
                    e.shiftKey
                      ? (prev - 1 + matchedLineIndices.length) % matchedLineIndices.length
                      : (prev + 1) % matchedLineIndices.length,
                  );
                } else if (e.key === "Escape") {
                  setSearchOpen(false);
                }
              }}
              placeholder="Find in file..."
              aria-label="Find text in file"
              className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none min-w-0"
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {queryLower && (
              <span className="text-xs text-[var(--text-muted)] tabular-nums pr-1">
                {matchedLineIndices.length > 0
                  ? `${safeMatchIdx + 1} / ${matchedLineIndices.length}`
                  : "0 results"}
              </span>
            )}
            <button
              type="button"
              disabled={matchedLineIndices.length === 0}
              onClick={() =>
                setActiveMatchIdx(
                  (prev) => (prev - 1 + matchedLineIndices.length) % matchedLineIndices.length,
                )
              }
              aria-label="Previous match"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={matchedLineIndices.length === 0}
              onClick={() =>
                setActiveMatchIdx((prev) => (prev + 1) % matchedLineIndices.length)
              }
              aria-label="Next match"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label="Close find bar"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {effectiveViewMode !== "preview" && (
          <div
            className={`flex flex-1 min-w-0 flex-col overflow-hidden ${
              effectiveViewMode === "split" ? "border-r border-[var(--border-subtle)]" : ""
            }`}
          >
            {editing ? (
              <textarea
                value={draft}
                onChange={(e) =>
                  setDraftsByKey((prev) => ({
                    ...prev,
                    [fileKey]: {
                      path: activeFile.path,
                      draft: e.target.value,
                      baseContent: activeFile.content,
                    },
                  }))
                }
                onKeyDown={handleEditorKeyDown}
                spellCheck={false}
                aria-label={`Edit ${activeFile.path}`}
                className="flex-1 w-full resize-none bg-[var(--bg-code)] p-5 font-mono text-[13.5px] leading-6 text-[var(--text-primary)] outline-none"
              />
            ) : (
              <div className="flex-1 overflow-auto bg-[var(--bg-code)] py-3 font-mono text-[13.5px] leading-6">
                {codeLines.map((line, i) => {
                  const isMatchedLine = queryLower !== "" && line.toLowerCase().includes(queryLower);
                  const isCurrentMatch = i === activeMatchedLine || (jumpToLine !== null && jumpToLine !== undefined && jumpToLine.path === activeFile.path && jumpToLine.line - 1 === i);
                  return (
                    <div
                      key={i}
                      ref={(el) => {
                        if (el) lineRefs.current.set(i, el);
                        else lineRefs.current.delete(i);
                      }}
                      style={
                        isCurrentMatch
                          ? { backgroundColor: "var(--accent-soft)" }
                          : undefined
                      }
                      className={`flex px-4 transition-colors hover:bg-[var(--bg-hover)] ${
                        wrapLines ? "whitespace-pre-wrap break-words" : "whitespace-pre"
                      }`}
                    >
                      <span className="w-11 shrink-0 select-none border-r border-[var(--border-subtle)] pr-3 mr-4 text-right text-xs leading-6 text-[var(--text-muted)] tabular-nums">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 text-[var(--text-primary)]">
                        <HighlightedCodeLine
                          line={line}
                          lang={langMeta.id}
                          queryLower={isMatchedLine ? queryLower : ""}
                          isCurrentMatchLine={isCurrentMatch}
                        />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {previewKind && effectiveViewMode !== "code" && (
          <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
            <LivePreview
              kind={previewKind}
              content={editing ? draft : activeFile.content}
              filePath={activeFile.path}
              onFixWithAI={onFixPreviewError}
            />
          </div>
        )}
      </div>
    </div>
  );
}
