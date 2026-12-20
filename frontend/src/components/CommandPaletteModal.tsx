import { useEffect, useMemo, useRef, useState } from "react";
import { Command, Search, X } from "lucide-react";

export interface PaletteAction {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  disabled?: boolean;
  onRun: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  actions: PaletteAction[];
  onClose: () => void;
}

export function CommandPaletteModal({
  open,
  actions,
  onClose,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const available = actions.filter((a) => !a.disabled);
    if (!q) return available;
    return available.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q),
    );
  }, [actions, query]);

  const safeIndex = filtered.length > 0 ? activeIndex % filtered.length : 0;

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [open]);

  if (!open) return null;

  const runAction = (action: PaletteAction) => {
    onClose();
    setQuery("");
    setActiveIndex(0);
    action.onRun();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-20 backdrop-blur-[2px]"
      onClick={() => {
        onClose();
        setQuery("");
        setActiveIndex(0);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        style={{ boxShadow: "var(--shadow-modal)" }}
        className="flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          <Command className="h-4 w-4 text-[var(--text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && filtered.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev + 1) % filtered.length);
              } else if (e.key === "ArrowUp" && filtered.length > 0) {
                e.preventDefault();
                setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
              } else if (e.key === "Enter" && filtered[safeIndex]) {
                e.preventDefault();
                runAction(filtered[safeIndex]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
                setQuery("");
                setActiveIndex(0);
              }
            }}
            placeholder="Type a command..."
            aria-label="Search commands"
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none min-w-0"
          />
          <button
            type="button"
            onClick={() => {
              onClose();
              setQuery("");
              setActiveIndex(0);
            }}
            aria-label="Close command palette"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 py-8 text-xs text-[var(--text-muted)]">
              <Search className="h-4 w-4 opacity-60" />
              <span>No commands match &ldquo;{query}&rdquo;.</span>
            </div>
          ) : (
            filtered.map((action, idx) => {
              const isSelected = idx === safeIndex;
              return (
                <button
                  key={action.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runAction(action)}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    isSelected
                      ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate font-medium">{action.label}</span>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                      {action.group}
                    </span>
                  </div>
                  {action.shortcut && (
                    <kbd className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {action.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
