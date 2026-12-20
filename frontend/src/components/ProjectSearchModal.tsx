import { useEffect, useRef, useState } from "react";
import { CaseSensitive, FileCode2, Loader2, Search, X } from "lucide-react";
import { api } from "../api/client";
import type { SearchMatch } from "../types/workspace";

interface ProjectSearchModalProps {
  open: boolean;
  projectId: string | null;
  onClose: () => void;
  onSelectMatch: (path: string, line: number) => void;
}

function HighlightedSnippet({
  snippet,
  query,
  caseSensitive,
}: {
  snippet: string;
  query: string;
  caseSensitive: boolean;
}) {
  if (!query) return <span>{snippet}</span>;
  const hay = caseSensitive ? snippet : snippet.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();
  const idx = hay.indexOf(needle);
  if (idx === -1) return <span>{snippet}</span>;
  return (
    <>
      <span>{snippet.slice(0, idx)}</span>
      <mark
        style={{ backgroundColor: "var(--match-active-bg)", color: "inherit" }}
        className="rounded-xs px-0.5"
      >
        {snippet.slice(idx, idx + query.length)}
      </mark>
      <span>{snippet.slice(idx + query.length)}</span>
    </>
  );
}

export function ProjectSearchModal({
  open,
  projectId,
  onClose,
  onSelectMatch,
}: ProjectSearchModalProps) {
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (!open || !projectId) return;
    const trimmed = query.trim();
    if (!trimmed) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      api
        .searchProject(projectId, trimmed, caseSensitive)
        .then((res) => {
          if (cancelled) return;
          setMatches(res.matches);
          setTruncated(res.truncated);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : "Search failed");
          setMatches([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [caseSensitive, open, projectId, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-20 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search across project"
        style={{ boxShadow: "var(--shadow-modal)" }}
        className="flex w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin text-[var(--text-muted)] shrink-0" />
          ) : (
            <Search className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              const next = e.target.value;
              setQuery(next);
              if (!next.trim()) {
                setMatches([]);
                setTruncated(false);
                setError(null);
                setLoading(false);
              }
            }}
            placeholder="Search text across project files..."
            aria-label="Search query"
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none min-w-0"
          />
          <button
            type="button"
            onClick={() => setCaseSensitive((v) => !v)}
            title="Match case"
            aria-label="Match case"
            aria-pressed={caseSensitive}
            className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors shrink-0 ${
              caseSensitive
                ? "border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            }`}
          >
            <CaseSensitive className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto p-2">
          {error && (
            <div className="rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]">
              {error}
            </div>
          )}

          {!error && !query.trim() && (
            <div className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
              Type to search code across the project. Secrets, binaries, and ignored folders are excluded automatically.
            </div>
          )}

          {!error && query.trim() && !loading && matches.length === 0 && (
            <div className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
              No matches found for &ldquo;{query.trim()}&rdquo;.
            </div>
          )}

          {matches.map((m, idx) => (
            <button
              key={`${m.path}:${m.line}:${m.column}:${idx}`}
              type="button"
              onClick={() => {
                onSelectMatch(m.path, m.line);
                onClose();
              }}
              className="flex w-full flex-col gap-0.5 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] truncate">
                  <FileCode2 className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
                  <span className="truncate">{m.path}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                  L{m.line}:{m.column}
                </span>
              </div>
              <div className="truncate pl-5 font-mono text-xs text-[var(--text-secondary)]">
                <HighlightedSnippet
                  snippet={m.snippet}
                  query={query.trim()}
                  caseSensitive={caseSensitive}
                />
              </div>
            </button>
          ))}
        </div>

        {(matches.length > 0 || truncated) && (
          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-1.5 text-[11px] text-[var(--text-muted)]">
            <span className="tabular-nums">
              {matches.length} {matches.length === 1 ? "match" : "matches"}
              {truncated ? " (showing first 80)" : ""}
            </span>
            <span>Click a result to open &amp; jump to line</span>
          </div>
        )}
      </div>
    </div>
  );
}
