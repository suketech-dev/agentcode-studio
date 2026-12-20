import { X } from "lucide-react";
import type { FileContent } from "../types/workspace";

interface EditorTabsProps {
  openFiles: FileContent[];
  activePath: string | null;
  showingProposal: boolean;
  dirtyPaths: Set<string>;
  onSelect: (path: string) => void;
  onClose: (path: string) => void;
  onCloseAll: () => void;
}

export function EditorTabs({
  openFiles,
  activePath,
  showingProposal,
  dirtyPaths,
  onSelect,
  onClose,
  onCloseAll,
}: EditorTabsProps) {
  if (openFiles.length === 0) return null;

  return (
    <div
      role="tablist"
      aria-label="Open files"
      className="flex h-9 shrink-0 items-center border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]"
    >
      <div className="flex flex-1 min-w-0 items-center overflow-x-auto h-full">
        {openFiles.map((file) => {
          const isActive = !showingProposal && activePath === file.path;
          const isDirty = dirtyPaths.has(file.path);
          const name = file.path.split("/").pop() || file.path;
          return (
            <div
              key={file.path}
              role="tab"
              aria-selected={isActive}
              title={file.path}
              className={`group flex h-full shrink-0 items-center gap-1.5 border-r border-[var(--border-subtle)] px-3 text-xs transition-colors cursor-pointer ${
                isActive
                  ? "border-b-2 border-b-[var(--accent)] bg-[var(--bg-canvas)] font-medium text-[var(--text-primary)]"
                  : "border-b-2 border-b-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]"
              }`}
              onClick={() => onSelect(file.path)}
            >
              <span className="max-w-[160px] truncate">{name}</span>
              {isDirty && (
                <span
                  aria-label="Unsaved changes"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                />
              )}
              <button
                type="button"
                aria-label={`Close ${name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(file.path);
                }}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--text-muted)] opacity-60 transition-opacity hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      {openFiles.length > 2 && (
        <button
          type="button"
          onClick={onCloseAll}
          title="Close all tabs"
          className="h-full shrink-0 border-l border-[var(--border-subtle)] px-2.5 text-[11px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          Close all
        </button>
      )}
    </div>
  );
}
