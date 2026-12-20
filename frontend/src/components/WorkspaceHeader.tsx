import {
  AlertTriangle,
  Code2,
  FolderOpen,
  MessageSquarePlus,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  RefreshCw,
  Settings,
  Sun,
  Trash2,
} from "lucide-react";
import type { Theme } from "../hooks/useTheme";
import type { HealthStatus, Project, Session } from "../types/workspace";

interface WorkspaceHeaderProps {
  theme: Theme;
  onToggleTheme: () => void;
  showSidebar: boolean;
  onToggleSidebar: () => void;
  health: HealthStatus | null;
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (project: Project | null) => void;
  onOpenProject: () => void;
  sessions: Session[];
  session: Session | null;
  onSelectSession: (session: Session) => void;
  onRenameSession: () => void;
  onDeleteSession: () => void;
  onCreateSession: () => void;
  onOpenSettings: () => void;
  onRefreshTree: () => void;
  streaming: boolean;
  busy: boolean;
}

export function WorkspaceHeader({
  theme,
  onToggleTheme,
  showSidebar,
  onToggleSidebar,
  health,
  projects,
  activeProject,
  onSelectProject,
  onOpenProject,
  sessions,
  session,
  onSelectSession,
  onRenameSession,
  onDeleteSession,
  onCreateSession,
  onOpenSettings,
  onRefreshTree,
  streaming,
  busy,
}: WorkspaceHeaderProps) {
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-header)] px-4">
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={onToggleSidebar}
          aria-label={showSidebar ? "Collapse file tree" : "Expand file tree"}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
          title={showSidebar ? "Collapse sidebar (⌘B)" : "Expand sidebar (⌘B)"}
        >
          {showSidebar ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
        </button>

        <div className="flex items-center gap-2 shrink-0 pr-1">
          <span
            aria-hidden="true"
            className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-fg)]"
          >
            <Code2 className="h-3.5 w-3.5 stroke-[2.25]" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Agentcode Studio
          </span>
        </div>

        <span aria-hidden="true" className="text-[var(--border-strong)] select-none">/</span>

        <div className="flex items-center gap-1 min-w-0">
          <select
            aria-label="Active project"
            value={activeProject?.id || ""}
            onChange={(e) => {
              const found = projects.find((p) => p.id === e.target.value) || null;
              onSelectProject(found);
            }}
            className="h-8 max-w-48 rounded-lg bg-transparent px-2 text-sm font-medium text-[var(--text-primary)] outline-none transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            {projects.length === 0 && <option value="">No project</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            onClick={onOpenProject}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] shrink-0"
            title="Open project folder"
            aria-label="Open project folder"
          >
            <FolderOpen className="h-4 w-4" />
          </button>
        </div>

        {activeProject && (
          <>
            <span aria-hidden="true" className="text-[var(--border-strong)] select-none">/</span>
            <div className="flex items-center gap-0.5 min-w-0">
              <select
                aria-label="Active chat session"
                value={session?.id || ""}
                onChange={(e) => {
                  const found = sessions.find((s) => s.id === e.target.value);
                  if (found) onSelectSession(found);
                }}
                disabled={streaming}
                className="h-8 max-w-48 rounded-lg bg-transparent px-2 text-sm text-[var(--text-secondary)] outline-none transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
                title="Switch chat session"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <button
                onClick={onCreateSession}
                disabled={streaming}
                aria-label="Create new session"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 shrink-0"
                title="New session"
              >
                <MessageSquarePlus className="h-4 w-4" />
              </button>
              <button
                onClick={onRenameSession}
                disabled={!session || streaming}
                aria-label="Rename current session"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40 shrink-0"
                title="Rename session"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={onDeleteSession}
                disabled={!session || streaming || busy}
                aria-label="Delete current session"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] disabled:opacity-40 shrink-0"
                title="Delete session"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {health && !health.api_key_configured && (
          <span
            style={{
              backgroundColor: "var(--warning-bg)",
              borderColor: "var(--warning-border)",
              color: "var(--warning-text)",
            }}
            className="mr-1 flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium"
            title="Set GEMINI_API_KEY in .env or shell environment"
          >
            <AlertTriangle className="h-3.5 w-3.5" /> API Key missing
          </span>
        )}
        <button
          onClick={onRefreshTree}
          aria-label="Refresh file tree"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          title="Refresh file tree"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
        {activeProject && (
          <button
            onClick={onOpenSettings}
            aria-label="Project settings"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            title="Project settings"
          >
            <Settings className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          title={theme === "dark" ? "Light mode" : "Dark mode"}
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}
