import { useCallback, useEffect, useRef, useState } from "react";
import { FilePlus, FolderOpen, X } from "lucide-react";
import { api } from "./api/client";
import { ChatPanel, type PanelTab } from "./components/ChatPanel";
import { DiffViewer } from "./components/DiffViewer";
import { EditorTabs } from "./components/EditorTabs";
import { CommandPaletteModal, type PaletteAction } from "./components/CommandPaletteModal";
import { ProjectSearchModal } from "./components/ProjectSearchModal";
import { FileTree } from "./components/FileTree";
import { StatusBar } from "./components/StatusBar";
import { WorkspaceHeader } from "./components/WorkspaceHeader";
import {
  NewFileModal,
  ProjectModal,
  SessionModal,
  SettingsModal,
} from "./components/WorkspaceModals";
import { useAgentStream } from "./hooks/useAgentStream";
import { useResizablePanel } from "./hooks/useResizablePanel";
import { useTheme } from "./hooks/useTheme";
import type {
  CommandRequest,
  FileContent,
  HealthStatus,
  Message,
  Project,
  Proposal,
  Session,
  TreeNode,
} from "./types/workspace";

const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-pro"];

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    width: chatWidth,
    resizing: resizingChat,
    startResize: startChatResize,
  } = useResizablePanel({
    storageKey: "gemini-workspace-chat-width",
    defaultWidth: 440,
    minWidth: 360,
    maxWidth: 720,
  });

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [models, setModels] = useState<string[]>(FALLBACK_MODELS);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [gitStatus, setGitStatus] = useState<Record<string, string>>({});
  const [showSidebar, setShowSidebar] = useState(true);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [activeFile, setActiveFile] = useState<FileContent | null>(null);
  const [openFiles, setOpenFiles] = useState<FileContent[]>([]);
  const [dirtyPaths, setDirtyPaths] = useState<Set<string>>(() => new Set());
  const [showProjectSearch, setShowProjectSearch] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [jumpToLine, setJumpToLine] = useState<{ path: string; line: number; nonce: number } | null>(null);
  const [fileDirty, setFileDirty] = useState(false);
  const [contextFiles, setContextFiles] = useState<string[]>([]);

  const [sessions, setSessions] = useState<Session[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [commands, setCommands] = useState<CommandRequest[]>([]);
  const [activeProposal, setActiveProposal] = useState<Proposal | null>(null);
  const [panelTab, setPanelTab] = useState<PanelTab>("chat");

  const [model, setModel] = useState("gemini-3.5-flash-lite");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; kind: "success" | "error" | "info" } | null>(null);

  const activeProposalIdRef = useRef<string | null>(null);

  const [showProjectModal, setShowProjectModal] = useState(false);
  const [newProjectPath, setNewProjectPath] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [projectModalError, setProjectModalError] = useState<string | null>(null);

  const [sessionModalMode, setSessionModalMode] = useState<"create" | "rename" | null>(null);
  const [sessionModalTitle, setSessionModalTitle] = useState("");
  const [sessionModalError, setSessionModalError] = useState<string | null>(null);

  const [showNewFileModal, setShowNewFileModal] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");
  const [newFileError, setNewFileError] = useState<string | null>(null);

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsName, setSettingsName] = useState("");
  const [settingsModel, setSettingsModel] = useState("gemini-3.5-flash-lite");
  const [settingsPrompt, setSettingsPrompt] = useState("");
  const [settingsError, setSettingsError] = useState<string | null>(null);

  useEffect(() => {
    activeProposalIdRef.current = activeProposal?.id ?? null;
  }, [activeProposal]);

  const showToast = useCallback((message: string, kind: "success" | "error" | "info" = "info") => {
    setToast({ message, kind });
  }, []);

  const refreshSession = useCallback(async (sessionId: string) => {
    const [msgs, props, cmds] = await Promise.all([
      api.getMessages(sessionId),
      api.getProposals(sessionId),
      api.getCommands(sessionId),
    ]);
    setMessages(msgs);
    setProposals(props);
    setCommands(cmds);
    const openProposalId = activeProposalIdRef.current;
    if (openProposalId) {
      const updated = props.find((p) => p.id === openProposalId) ?? null;
      setActiveProposal(updated);
    }
  }, []);

  const {
    streaming,
    statusText,
    streamBuffer,
    toolActivities,
    sendPrompt,
    stopStream,
  } = useAgentStream({
    onOptimisticMessage: (msg) => setMessages((prev) => [...prev, msg]),
    onProposal: (p) => setActiveProposal(p),
    onCommandRequest: (cmd) =>
      setCommands((prev) => [cmd, ...prev.filter((item) => item.id !== cmd.id)]),
    onRefreshSession: refreshSession,
    onError: setError,
    onToast: showToast,
  });

  useEffect(() => {
    let cancelled = false;
    const bootstrap = async () => {
      try {
        const [healthRes, modelsRes, list] = await Promise.all([
          api.getHealth().catch(() => null),
          api.listModels().catch(() => null),
          api.listProjects(),
        ]);
        if (cancelled) return;
        if (healthRes) setHealth(healthRes);
        if (modelsRes?.models?.length) {
          setModels(modelsRes.models);
          setModel(modelsRes.default);
        }
        setProjects(list);
        if (list.length > 0) setActiveProject(list[0]);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load workspace");
      }
    };
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowProjectModal(false);
        setSessionModalMode(null);
        setShowNewFileModal(false);
        setShowSettingsModal(false);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setShowSidebar((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowSidebar(true);
        setTimeout(() => {
          const el = document.querySelector<HTMLInputElement>('[data-file-filter="true"]');
          el?.focus();
          el?.select();
        }, 30);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setPanelTab((prev) =>
          prev === "chat" ? "changes" : prev === "changes" ? "commands" : "chat"
        );
      }
    };
    const onGlobalSearch = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setShowProjectSearch(true);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setShowCommandPalette(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keydown", onGlobalSearch);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keydown", onGlobalSearch);
    };
  }, []);

  const activeProjectId = activeProject?.id ?? null;
  const activeProjectDefaultModel = activeProject?.default_model ?? null;

  useEffect(() => {
    if (!activeProjectId) return;
    let cancelled = false;
    const loadProjectData = async () => {
      setError(null);
      setSelectedPath(null);
      setActiveFile(null);
      setOpenFiles([]);
      setDirtyPaths(new Set());
      setActiveProposal(null);
      setFileDirty(false);
      setContextFiles([]);
      setMessages([]);
      setProposals([]);
      setCommands([]);
      setPanelTab("chat");
      if (activeProjectDefaultModel) setModel(activeProjectDefaultModel);

      try {
        const [treeRes, sessList, gitRes] = await Promise.all([
          api.getTree(activeProjectId),
          api.listSessions(activeProjectId),
          api.getGitStatus(activeProjectId).catch(() => ({ is_git_repo: false, files: {} })),
        ]);
        if (cancelled) return;
        setTree(treeRes.tree);
        setGitStatus(gitRes.files);
        if (sessList.length > 0) {
          setSessions(sessList);
          setSession(sessList[0]);
        } else {
          const created = await api.createSession(activeProjectId, "Main Session");
          if (cancelled) return;
          setSessions([created]);
          setSession(created);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load project data");
      }
    };
    void loadProjectData();
    return () => {
      cancelled = true;
    };
  }, [activeProjectId, activeProjectDefaultModel]);

  const activeSessionId = session?.id ?? null;

  useEffect(() => {
    if (!activeSessionId) return;
    let cancelled = false;
    const loadSession = async () => {
      setMessages([]);
      setProposals([]);
      setCommands([]);
      setActiveProposal(null);
      try {
        await refreshSession(activeSessionId);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load session");
      }
    };
    void loadSession();
    return () => {
      cancelled = true;
    };
  }, [activeSessionId, refreshSession]);

  const selectProject = (proj: Project | null) => {
    if (fileDirty && !window.confirm("You have unsaved file edits. Discard them and switch projects?")) {
      return;
    }
    setActiveProject(proj);
  };

  const openProjectModal = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const picked = await api.pickFolder();
      if (picked.canceled || !picked.path) return;
      const trimmedPath = picked.path.trim();
      const existing = projects.find((p) => p.root_path === trimmedPath);
      if (existing) {
        setActiveProject(existing);
        return;
      }
      const name = trimmedPath.split("/").filter(Boolean).pop() || "Project";
      const created = await api.createProject(name, trimmedPath);
      setProjects((prev) => [created, ...prev]);
      setActiveProject(created);
      showToast(`Opened ${created.name}`, "success");
    } catch (err) {
      setProjectModalError(err instanceof Error ? err.message : "Failed to open folder");
      setShowProjectModal(true);
    } finally {
      setBusy(false);
    }
  };

  const submitAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPath = newProjectPath.trim();
    if (!trimmedPath) {
      setProjectModalError("Please enter an absolute directory path.");
      return;
    }
    const name = newProjectName.trim() || trimmedPath.split("/").filter(Boolean).pop() || "Project";
    setBusy(true);
    setProjectModalError(null);
    try {
      const created = await api.createProject(name, trimmedPath);
      setProjects((prev) => [created, ...prev]);
      setActiveProject(created);
      setShowProjectModal(false);
      setNewProjectPath("");
      setNewProjectName("");
      showToast(`Opened ${created.name}`, "success");
    } catch (err) {
      setProjectModalError(err instanceof Error ? err.message : "Failed to register project");
    } finally {
      setBusy(false);
    }
  };

  const openCreateSessionModal = () => {
    if (!activeProject || streaming) return;
    setSessionModalTitle(`Session ${sessions.length + 1}`);
    setSessionModalError(null);
    setSessionModalMode("create");
  };

  const openRenameSessionModal = () => {
    if (!session || streaming) return;
    setSessionModalTitle(session.title);
    setSessionModalError(null);
    setSessionModalMode("rename");
  };

  const submitSessionModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !sessionModalMode) return;
    const trimmedTitle = sessionModalTitle.trim();
    if (!trimmedTitle) {
      setSessionModalError("Please enter a session title.");
      return;
    }
    setBusy(true);
    setSessionModalError(null);
    try {
      if (sessionModalMode === "create") {
        const created = await api.createSession(activeProject.id, trimmedTitle);
        setSessions((prev) => [created, ...prev]);
        setSession(created);
        setActiveProposal(null);
        setPanelTab("chat");
        showToast("Session created", "success");
      } else if (session) {
        const updated = await api.updateSession(session.id, trimmedTitle);
        setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setSession(updated);
        showToast("Session renamed", "success");
      }
      setSessionModalMode(null);
    } catch (err) {
      setSessionModalError(err instanceof Error ? err.message : "Failed to update session");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!activeProject || !session || streaming || busy) return;
    if (!window.confirm(`Delete session "${session.title}" and its chat history?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteSession(session.id);
      const remaining = sessions.filter((s) => s.id !== session.id);
      if (remaining.length > 0) {
        setSessions(remaining);
        setSession(remaining[0]);
      } else {
        const fresh = await api.createSession(activeProject.id, "Main Session");
        setSessions([fresh]);
        setSession(fresh);
      }
      showToast("Session deleted", "info");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete session");
    } finally {
      setBusy(false);
    }
  };

  const upsertOpenFile = (file: FileContent) => {
    setOpenFiles((prev) => {
      const idx = prev.findIndex((f) => f.path === file.path);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = file;
        return next;
      }
      return [...prev, file];
    });
  };

  const handleCloseTab = (path: string) => {
    if (dirtyPaths.has(path)) {
      if (!window.confirm(`Discard unsaved changes in ${path}?`)) return;
    }
    setOpenFiles((prev) => {
      const idx = prev.findIndex((f) => f.path === path);
      const next = prev.filter((f) => f.path !== path);
      if (selectedPath === path) {
        const fallback = next[Math.min(idx, next.length - 1)] ?? null;
        setSelectedPath(fallback?.path ?? null);
        setActiveFile(fallback);
      }
      return next;
    });
  };

  const handleCloseAllTabs = () => {
    if (dirtyPaths.size > 0) {
      if (!window.confirm("Some open tabs have unsaved changes. Close all anyway?")) return;
    }
    setOpenFiles([]);
    setSelectedPath(null);
    setActiveFile(null);
  };

  const handleSelectFile = async (path: string) => {
    if (!activeProject) return;

    setSelectedPath(path);
    setActiveProposal(null);
    try {
      const file = await api.readFile(activeProject.id, path);
      setActiveFile(file);
      upsertOpenFile(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to read file");
    }
  };

  const submitNewFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const trimmed = newFilePath.trim();
    if (!trimmed) {
      setNewFileError("Please enter a relative file path.");
      return;
    }
    setBusy(true);
    setNewFileError(null);
    try {
      const created = await api.createFile(activeProject.id, trimmed, "");
      const treeRes = await api.getTree(activeProject.id);
      setTree(treeRes.tree);
      setSelectedPath(created.path);
      setActiveProposal(null);
      setActiveFile(created);
      upsertOpenFile(created);
      setShowNewFileModal(false);
      setNewFilePath("");
      showToast(`Created ${created.path}`, "success");
    } catch (err) {
      setNewFileError(err instanceof Error ? err.message : "Failed to create file");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFile = async (filePath: string) => {
    if (!activeProject) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteFile(activeProject.id, filePath);
      const treeRes = await api.getTree(activeProject.id);
      setTree(treeRes.tree);
      setContextFiles((prev) => prev.filter((p) => p !== filePath));
      setOpenFiles((prev) => {
        const next = prev.filter((f) => f.path !== filePath);
        if (selectedPath === filePath) {
          const fallback = next[next.length - 1] ?? null;
          setSelectedPath(fallback?.path ?? null);
          setActiveFile(fallback);
        }
        return next;
      });
      showToast(`Deleted ${filePath}`, "info");
    } finally {
      setBusy(false);
    }
  };

  const openSettingsModal = () => {
    if (!activeProject) return;
    setSettingsName(activeProject.name);
    setSettingsModel(activeProject.default_model || models[0] || "gemini-3.5-flash-lite");
    setSettingsPrompt(activeProject.system_prompt || "");
    setSettingsError(null);
    setShowSettingsModal(true);
  };

  const submitSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    setBusy(true);
    setSettingsError(null);
    try {
      const updated = await api.updateProject(activeProject.id, {
        name: settingsName.trim() || activeProject.name,
        default_model: settingsModel,
        system_prompt: settingsPrompt,
      });
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setActiveProject(updated);
      setModel(updated.default_model);
      setShowSettingsModal(false);
      showToast("Settings saved", "success");
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!activeProject || busy) return;
    setBusy(true);
    setSettingsError(null);
    try {
      await api.deleteProject(activeProject.id);
      const remaining = projects.filter((p) => p.id !== activeProject.id);
      setProjects(remaining);
      setActiveProject(remaining[0] ?? null);
      if (remaining.length === 0) {
        setTree([]);
        setGitStatus({});
        setSessions([]);
        setSession(null);
        setMessages([]);
        setProposals([]);
        setCommands([]);
        setActiveFile(null);
        setOpenFiles([]);
        setDirtyPaths(new Set());
        setActiveProposal(null);
      }
      setShowSettingsModal(false);
      showToast(`Unregistered ${activeProject.name}`, "info");
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Failed to unregister project");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveFile = async (filePath: string, content: string, expectedSha?: string) => {
    if (!activeProject) return;
    setError(null);
    const saved = await api.saveFile(activeProject.id, filePath, content, expectedSha);
    setActiveFile(saved);
    upsertOpenFile(saved);
    void api.getGitStatus(activeProject.id).then((g) => setGitStatus(g.files)).catch(() => {});
    showToast(`Saved ${filePath}`, "success");
  };

  const handleQuickVerify = async (commandKey: string) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      await api.requestCommand(session.id, commandKey, "Post-apply verification");
      await refreshSession(session.id);
      setPanelTab("commands");
      showToast(`Queued ${commandKey}`, "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to request verification command");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleContext = (path: string) => {
    setContextFiles((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleSend = (prompt: string) => {
    if (!session || streaming) return;
    setError(null);
    setPanelTab("chat");
    void sendPrompt({ sessionId: session.id, prompt, contextFiles, model });
  };

  const handleProposalAction = async (
    action: "apply" | "reject" | "revert",
    proposalId: string
  ) => {
    if (!session || !activeProject) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "apply") {
        await api.applyProposal(proposalId);
        showToast("Proposal applied", "success");
      } else if (action === "reject") {
        await api.rejectProposal(proposalId);
        showToast("Proposal rejected", "info");
      } else {
        await api.revertProposal(proposalId);
        showToast("Proposal reverted", "info");
      }
      await refreshSession(session.id);
      const treeRes = await api.getTree(activeProject.id);
      setTree(treeRes.tree);
      if (selectedPath) {
        try {
          const file = await api.readFile(activeProject.id, selectedPath);
          setActiveFile(file);
          upsertOpenFile(file);
        } catch {
          setOpenFiles((prev) => prev.filter((f) => f.path !== selectedPath));
          setSelectedPath(null);
          setActiveFile(null);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed to ${action} proposal`);
    } finally {
      setBusy(false);
    }
  };

  const handleCommandAction = async (action: "approve" | "reject", commandId: string) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "approve") await api.approveCommand(commandId);
      else await api.rejectCommand(commandId);
      await refreshSession(session.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed to ${action} command`);
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshTree = () => {
    if (!activeProject) return;
    api
      .getTree(activeProject.id)
      .then((r) => setTree(r.tree))
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to refresh tree"));
  };

  const pendingProposals = proposals.filter((p) => p.status === "pending").length;
  const pendingCommands = commands.filter((c) => c.status === "pending").length;

  return (
    <div
      className={`flex h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        resizingChat ? "select-none cursor-col-resize" : ""
      }`}
    >
      <WorkspaceHeader
        theme={theme}
        onToggleTheme={toggleTheme}
        showSidebar={showSidebar}
        onToggleSidebar={() => setShowSidebar((v) => !v)}
        health={health}
        projects={projects}
        activeProject={activeProject}
        onSelectProject={selectProject}
        onOpenProject={() => void openProjectModal()}
        sessions={sessions}
        session={session}
        onSelectSession={(s) => {
          setSession(s);
          setActiveProposal(null);
        }}
        onRenameSession={openRenameSessionModal}
        onDeleteSession={() => void handleDeleteSession()}
        onCreateSession={openCreateSessionModal}
        onOpenSettings={openSettingsModal}
        onRefreshTree={handleRefreshTree}
        streaming={streaming}
        busy={busy}
      />

      {error && (
        <div
          role="alert"
          style={{
            backgroundColor: "var(--danger-bg)",
            borderColor: "var(--danger-border)",
            color: "var(--danger-text)",
          }}
          className="flex items-center justify-between border-b px-5 py-2 text-sm"
        >
          <span>{error}</span>
          <button
            onClick={() => setError(null)}
            className="font-medium underline underline-offset-2 hover:opacity-80"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {showSidebar && (
          <nav
            aria-label="Project files"
            className="w-72 shrink-0 overflow-auto border-r border-[var(--border-subtle)] bg-[var(--bg-panel)]"
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-1">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Files
              </span>
              {activeProject && (
                <button
                  type="button"
                  aria-label="Create new file"
                  onClick={() => {
                    setNewFilePath("");
                    setNewFileError(null);
                    setShowNewFileModal(true);
                  }}
                  className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  title="New file"
                >
                  <FilePlus className="h-4 w-4" />
                </button>
              )}
            </div>
            <FileTree
              nodes={tree}
              selectedPath={selectedPath}
              contextFiles={contextFiles}
              gitStatus={gitStatus}
              onSelectFile={(p) => void handleSelectFile(p)}
              onToggleContext={handleToggleContext}
            />
          </nav>
        )}

        <main className="min-w-0 flex-1 overflow-hidden bg-[var(--bg-canvas)]">
          {!activeProject ? (
            <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
              <div className="space-y-1.5">
                <h1 className="text-base font-medium text-[var(--text-primary)]">
                  Open a local project
                </h1>
                <p className="text-sm text-[var(--text-muted)]">
                  Inspect files, review proposed diffs, and run verification commands.
                </p>
              </div>
              <button
                onClick={() => void openProjectModal()}
                className="flex h-9 items-center gap-2 rounded-lg bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
              >
                <FolderOpen className="h-4 w-4" /> Open Project
              </button>
            </div>
          ) : (
            <div className="flex h-full flex-col overflow-hidden">
              <EditorTabs
                openFiles={openFiles}
                activePath={selectedPath}
                showingProposal={activeProposal !== null}
                dirtyPaths={dirtyPaths}
                onSelect={(p) => void handleSelectFile(p)}
                onClose={handleCloseTab}
                onCloseAll={handleCloseAllTabs}
              />
              <div className="flex-1 min-h-0 overflow-hidden">
                <DiffViewer
                  projectId={activeProject.id}
                  activeFile={activeFile}
                  activeProposal={activeProposal}
                  inContext={activeFile ? contextFiles.includes(activeFile.path) : false}
                  onToggleContext={handleToggleContext}
                  busy={busy}
                  onApply={(id) => void handleProposalAction("apply", id)}
                  onReject={(id) => void handleProposalAction("reject", id)}
                  onRevert={(id) => void handleProposalAction("revert", id)}
                  onSaveFile={handleSaveFile}
                  onDeleteFile={handleDeleteFile}
                  onQuickVerify={(key) => void handleQuickVerify(key)}
                  onFixPreviewError={(filePath, errors) => {
                    const summary = errors.join("\n");
                    const prompt = `Runtime errors appeared in the live preview of \`${filePath}\`:\n\n\`\`\`\n${summary}\n\`\`\`\n\nPlease diagnose and propose a fix for \`${filePath}\`.`;
                    setPanelTab("chat");
                    handleSend(prompt);
                  }}
                  onDirtyChange={setFileDirty}
                  onDirtyPathsChange={setDirtyPaths}
                  jumpToLine={jumpToLine}
                  onError={setError}
                />
              </div>
            </div>
          )}
        </main>

        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize agent panel"
          onMouseDown={startChatResize}
          className="w-px shrink-0 cursor-col-resize bg-[var(--border-subtle)] transition-colors hover:w-1 hover:bg-[var(--border-strong)]"
          title="Drag to resize agent panel"
        />

        <section
          aria-label="Gemini Agent panel"
          style={{ width: `${chatWidth}px` }}
          className="shrink-0 overflow-hidden bg-[var(--bg-panel)]"
        >
          <ChatPanel
            messages={messages}
            proposals={proposals}
            commands={commands}
            contextFiles={contextFiles}
            streaming={streaming}
            busy={busy}
            statusText={statusText}
            streamBuffer={streamBuffer}
            toolActivities={toolActivities}
            model={model}
            models={models}
            activeTab={panelTab}
            onTabChange={setPanelTab}
            onModelChange={setModel}
            onSend={handleSend}
            onStop={stopStream}
            onOpenProposal={(p) => setActiveProposal(p)}
            onApproveCommand={(id) => void handleCommandAction("approve", id)}
            onRejectCommand={(id) => void handleCommandAction("reject", id)}
            onFixWithAI={(cmd) => {
              const tailErr = (cmd.stderr || cmd.stdout || "").slice(-1800);
              const prompt = `Command \`${cmd.command_key}\` failed with exit code ${cmd.exit_code}. Please diagnose and propose a fix:\n\n\`\`\`\n${tailErr}\n\`\`\``;
              setPanelTab("chat");
              handleSend(prompt);
            }}
            onClearContext={() => setContextFiles([])}
          />
        </section>
      </div>

      <StatusBar
        health={health}
        activeProject={activeProject}
        pendingProposals={pendingProposals}
        pendingCommands={pendingCommands}
        model={model}
        theme={theme}
        onOpenTab={setPanelTab}
      />

      <CommandPaletteModal
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        actions={[
          {
            id: "search-project",
            label: "Search Across Project",
            group: "Search",
            shortcut: "⌘⇧F",
            disabled: !activeProject,
            onRun: () => setShowProjectSearch(true),
          },
          {
            id: "new-file",
            label: "Create New File",
            group: "File",
            disabled: !activeProject,
            onRun: () => {
              setNewFilePath("");
              setNewFileError(null);
              setShowNewFileModal(true);
            },
          },
          {
            id: "open-project",
            label: "Open / Register Project",
            group: "Project",
            onRun: () => void openProjectModal(),
          },
          {
            id: "new-session",
            label: "New Chat Session",
            group: "Session",
            disabled: !activeProject,
            onRun: openCreateSessionModal,
          },
          {
            id: "settings",
            label: "Project Settings",
            group: "Project",
            disabled: !activeProject,
            onRun: openSettingsModal,
          },
          {
            id: "toggle-sidebar",
            label: "Toggle File Sidebar",
            group: "View",
            shortcut: "⌘B",
            onRun: () => setShowSidebar((v) => !v),
          },
          {
            id: "toggle-theme",
            label: theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme",
            group: "Appearance",
            onRun: toggleTheme,
          },
          {
            id: "tab-chat",
            label: "Show Chat Tab",
            group: "Panel",
            onRun: () => setPanelTab("chat"),
          },
          {
            id: "tab-changes",
            label: "Show Changes Tab",
            group: "Panel",
            onRun: () => setPanelTab("changes"),
          },
          {
            id: "tab-commands",
            label: "Show Commands Tab",
            group: "Panel",
            onRun: () => setPanelTab("commands"),
          },
          {
            id: "verify-pytest",
            label: "Run pytest",
            group: "Verify",
            disabled: !session,
            onRun: () => void handleQuickVerify("pytest"),
          },
          {
            id: "verify-build",
            label: "Run npm_build",
            group: "Verify",
            disabled: !session,
            onRun: () => void handleQuickVerify("npm_build"),
          },
          {
            id: "verify-lint",
            label: "Run npm_lint",
            group: "Verify",
            disabled: !session,
            onRun: () => void handleQuickVerify("npm_lint"),
          },
          {
            id: "verify-git",
            label: "Run git_status",
            group: "Verify",
            disabled: !session,
            onRun: () => void handleQuickVerify("git_status"),
          },
        ] satisfies PaletteAction[]}
      />

      <ProjectSearchModal
        open={showProjectSearch}
        projectId={activeProject?.id ?? null}
        onClose={() => setShowProjectSearch(false)}
        onSelectMatch={(path, line) => {
          void handleSelectFile(path).then(() => {
            setJumpToLine({ path, line, nonce: Date.now() });
          });
        }}
      />

      {showProjectModal && (
        <ProjectModal
          path={newProjectPath}
          name={newProjectName}
          error={projectModalError}
          busy={busy}
          onPathChange={setNewProjectPath}
          onNameChange={setNewProjectName}
          onSubmit={(e) => void submitAddProject(e)}
          onClose={() => setShowProjectModal(false)}
        />
      )}

      {sessionModalMode && (
        <SessionModal
          mode={sessionModalMode}
          title={sessionModalTitle}
          error={sessionModalError}
          busy={busy}
          onTitleChange={setSessionModalTitle}
          onSubmit={(e) => void submitSessionModal(e)}
          onClose={() => setSessionModalMode(null)}
        />
      )}

      {showNewFileModal && (
        <NewFileModal
          path={newFilePath}
          error={newFileError}
          busy={busy}
          onPathChange={setNewFilePath}
          onSubmit={(e) => void submitNewFile(e)}
          onClose={() => setShowNewFileModal(false)}
        />
      )}

      {showSettingsModal && activeProject && (
        <SettingsModal
          project={activeProject}
          name={settingsName}
          model={settingsModel}
          models={models}
          prompt={settingsPrompt}
          error={settingsError}
          busy={busy}
          onNameChange={setSettingsName}
          onModelChange={setSettingsModel}
          onPromptChange={setSettingsPrompt}
          onSubmit={(e) => void submitSettings(e)}
          onDeleteProject={() => void handleDeleteProject()}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={
            toast.kind === "success"
              ? {
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--success-border)",
                  color: "var(--success-text)",
                }
              : toast.kind === "error"
              ? {
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--danger-border)",
                  color: "var(--danger-text)",
                }
              : {
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-strong)",
                  color: "var(--text-primary)",
                }
          }
          className="fixed bottom-10 right-5 z-[60] flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm shadow-lg transition-all"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="ml-1 rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
