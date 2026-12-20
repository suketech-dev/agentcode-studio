import { useState } from "react";
import { Trash2, X } from "lucide-react";
import type { Project } from "../types/workspace";

interface ProjectModalProps {
  path: string;
  name: string;
  error: string | null;
  busy: boolean;
  onPathChange: (v: string) => void;
  onNameChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function ProjectModal({
  path,
  name,
  error,
  busy,
  onPathChange,
  onNameChange,
  onSubmit,
  onClose,
}: ProjectModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
    >
      <form
        onSubmit={onSubmit}
        style={{ boxShadow: "var(--shadow-modal)" }}
        className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 id="project-modal-title" className="text-base font-semibold text-[var(--text-primary)]">
            Open folder
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4">
          <div>
            <label htmlFor="project-path-input" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
              Directory path
            </label>
            <input
              id="project-path-input"
              autoFocus
              type="text"
              value={path}
              onChange={(e) => onPathChange(e.target.value)}
              placeholder="/Users/you/Projects/my-app"
              className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>
          <div>
            <label htmlFor="project-name-input" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
              Display name (optional)
            </label>
            <input
              id="project-name-input"
              type="text"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Defaults to folder name"
              className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>
          {error && (
            <p role="alert" style={{ color: "var(--danger-text)" }} className="text-sm">
              {error}
            </p>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-[var(--border-strong)] px-4 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-9 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            Open
          </button>
        </div>
      </form>
    </div>
  );
}

interface SessionModalProps {
  mode: "create" | "rename";
  title: string;
  error: string | null;
  busy: boolean;
  onTitleChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function SessionModal({
  mode,
  title,
  error,
  busy,
  onTitleChange,
  onSubmit,
  onClose,
}: SessionModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
    >
      <form
        onSubmit={onSubmit}
        style={{ boxShadow: "var(--shadow-modal)" }}
        className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 id="session-modal-title" className="text-base font-semibold text-[var(--text-primary)]">
            {mode === "create" ? "New Session" : "Rename Session"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div>
          <label htmlFor="session-title-input" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
            Session title
          </label>
          <input
            id="session-title-input"
            autoFocus
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="e.g. Refactor API routes"
            className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
          />
          {error && (
            <p role="alert" style={{ color: "var(--danger-text)" }} className="mt-2 text-sm">
              {error}
            </p>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-[var(--border-strong)] px-4 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-9 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            {mode === "create" ? "Create" : "Rename"}
          </button>
        </div>
      </form>
    </div>
  );
}

interface NewFileModalProps {
  path: string;
  error: string | null;
  busy: boolean;
  onPathChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function NewFileModal({
  path,
  error,
  busy,
  onPathChange,
  onSubmit,
  onClose,
}: NewFileModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-file-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
    >
      <form
        onSubmit={onSubmit}
        style={{ boxShadow: "var(--shadow-modal)" }}
        className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 id="new-file-modal-title" className="text-base font-semibold text-[var(--text-primary)]">
            New File
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div>
          <label htmlFor="new-file-path-input" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
            Relative file path
          </label>
          <input
            id="new-file-path-input"
            autoFocus
            type="text"
            value={path}
            onChange={(e) => onPathChange(e.target.value)}
            placeholder="e.g. src/utils/helpers.ts"
            className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
          />
          {error && (
            <p role="alert" style={{ color: "var(--danger-text)" }} className="mt-2 text-sm">
              {error}
            </p>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-lg border border-[var(--border-strong)] px-4 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="h-9 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            Create
          </button>
        </div>
      </form>
    </div>
  );
}

interface SettingsModalProps {
  project: Project;
  name: string;
  model: string;
  models: string[];
  prompt: string;
  error: string | null;
  busy: boolean;
  onNameChange: (v: string) => void;
  onModelChange: (v: string) => void;
  onPromptChange: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onDeleteProject: () => void;
  onClose: () => void;
}

export function SettingsModal({
  project,
  name,
  model,
  models,
  prompt,
  error,
  busy,
  onNameChange,
  onModelChange,
  onPromptChange,
  onSubmit,
  onDeleteProject,
  onClose,
}: SettingsModalProps) {
  const [confirmUnregister, setConfirmUnregister] = useState(false);
  const modelOptions = models.includes(model) ? models : [model, ...models];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
    >
      <form
        onSubmit={onSubmit}
        style={{ boxShadow: "var(--shadow-modal)" }}
        className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="min-w-0">
            <h2 id="settings-modal-title" className="text-base font-semibold text-[var(--text-primary)]">
              Project Settings
            </h2>
            <p className="mt-0.5 text-xs font-mono text-[var(--text-muted)] truncate max-w-md">
              {project.root_path}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4">
          <div>
            <label htmlFor="settings-name-input" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
              Project name
            </label>
            <input
              id="settings-name-input"
              type="text"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>
          <div>
            <label htmlFor="settings-model-select" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
              Default model
            </label>
            <select
              id="settings-model-select"
              value={model}
              onChange={(e) => onModelChange(e.target.value)}
              className="h-10 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            >
              {modelOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="settings-prompt-input" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
              System prompt
            </label>
            <textarea
              id="settings-prompt-input"
              rows={4}
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              placeholder="Optional project-specific coding rules or conventions..."
              className="w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>
          {error && (
            <p role="alert" style={{ color: "var(--danger-text)" }} className="text-sm">
              {error}
            </p>
          )}
        </div>
        <div className="mt-6 flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
          <div>
            {confirmUnregister ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onDeleteProject}
                  className="h-9 rounded-lg bg-rose-600 px-3 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmUnregister(false)}
                  className="h-9 rounded-lg border border-[var(--border-strong)] px-3 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmUnregister(true)}
                style={{
                  borderColor: "var(--danger-border)",
                  color: "var(--danger-text)",
                }}
                className="flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm hover:bg-[var(--danger-bg)]"
              >
                <Trash2 className="h-4 w-4" /> Unregister
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-lg border border-[var(--border-strong)] px-4 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
