import type { Theme } from "../hooks/useTheme";
import type { HealthStatus, Project } from "../types/workspace";
import type { PanelTab } from "./ChatPanel";

interface StatusBarProps {
  health: HealthStatus | null;
  activeProject: Project | null;
  pendingProposals: number;
  pendingCommands: number;
  model: string;
  theme: Theme;
  onOpenTab: (tab: PanelTab) => void;
}

export function StatusBar({
  health,
  activeProject,
  pendingProposals,
  pendingCommands,
  model,
  theme,
  onOpenTab,
}: StatusBarProps) {
  return (
    <footer className="flex h-7 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-header)] px-4 text-xs text-[var(--text-muted)]">
      <div className="flex items-center gap-3 min-w-0">
        <span className="flex items-center gap-1.5 shrink-0">
          <span
            className={`h-2 w-2 rounded-full ${
              health?.api_key_configured ? "bg-emerald-500" : "bg-amber-500"
            }`}
          />
          {health?.api_key_configured ? "Ready" : "API key not set"}
        </span>
        {activeProject && (
          <span className="truncate">{activeProject.root_path}</span>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0 text-xs">
        {pendingProposals > 0 && (
          <>
            <button
              type="button"
              onClick={() => onOpenTab("changes")}
              style={{ color: "var(--warning-text)" }}
              className="font-medium hover:underline tabular-nums"
            >
              {pendingProposals} pending diff{pendingProposals > 1 ? "s" : ""}
            </button>
            <span aria-hidden="true" className="opacity-50">·</span>
          </>
        )}
        {pendingCommands > 0 && (
          <>
            <button
              type="button"
              onClick={() => onOpenTab("commands")}
              style={{ color: "var(--warning-text)" }}
              className="font-medium hover:underline tabular-nums"
            >
              {pendingCommands} pending cmd{pendingCommands > 1 ? "s" : ""}
            </button>
            <span aria-hidden="true" className="opacity-50">·</span>
          </>
        )}
        <span>{model}</span>
        <span aria-hidden="true" className="opacity-50">·</span>
        <span className="capitalize">{theme}</span>
      </div>
    </footer>
  );
}
