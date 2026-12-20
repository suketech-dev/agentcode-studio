import { useEffect, useState } from "react";
import { MessageSquarePlus, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, X } from "lucide-react";
import { api } from "./api/client";
import { ChatPanel, type PanelTab } from "./components/ChatPanel";
import { DiffViewer } from "./components/DiffViewer";
import { FileTree } from "./components/FileTree";
import type {
  CommandRequest,
  FileContent,
  Message,
  Project,
  Proposal,
  Session,
  ToolActivity,
  TreeNode,
} from "./types/workspace";

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [showSidebar, setShowSidebar] = useState(true);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [activeFile, setActiveFile] = useState<FileContent | null>(null);
  const [contextFiles, setContextFiles] = useState<string[]>([]);

  const [sessions, setSessions] = useState<Session[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [commands, setCommands] = useState<CommandRequest[]>([]);
  const [activeProposal, setActiveProposal] = useState<Proposal | null>(null);
  const [panelTab, setPanelTab] = useState<PanelTab>("chat");

  const [model, setModel] = useState("gemini-2.5-flash");
  const [streaming, setStreaming] = useState(false);
  const [statusText, setStatusText] = useState("");
  const [streamBuffer, setStreamBuffer] = useState("");
  const [toolActivities, setToolActivities] = useState<ToolActivity[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showProjectModal, setShowProjectModal] = useState(false);
  const [newProjectPath, setNewProjectPath] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [projectModalError, setProjectModalError] = useState<string | null>(null);

  const [showSessionModal, setShowSessionModal] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [sessionModalError, setSessionModalError] = useState<string | null>(null);

  const loadProjects = async () => {
    try {
      const list = await api.listProjects();
      setProjects(list);
      if (list.length > 0 && !activeProject) {
        setActiveProject(list[0]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load projects");
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  useEffect(() => {
    if (!activeProject) return;
    setError(null);
    setSelectedPath(null);
    setActiveFile(null);
    setActiveProposal(null);
    setContextFiles([]);
    setMessages([]);
    setProposals([]);
    setCommands([]);
    setPanelTab("chat");

    api.getTree(activeProject.id).then((res) => setTree(res.tree)).catch((e) => setError(e.message));
    api.listSessions(activeProject.id).then(async (list) => {
      if (list.length > 0) {
        setSessions(list);
        setSession(list[0]);
      } else {
        const created = await api.createSession(activeProject.id, "Main Session");
        setSessions([created]);
        setSession(created);
      }
    }).catch((e) => setError(e.message));
  }, [activeProject?.id]);

  const refreshSession = async (sessionId: string) => {
    const [msgs, props, cmds] = await Promise.all([
      api.getMessages(sessionId),
      api.getProposals(sessionId),
      api.getCommands(sessionId),
    ]);
    setMessages(msgs);
    setProposals(props);
    setCommands(cmds);
    if (activeProposal) {
      const updated = props.find((p) => p.id === activeProposal.id);
      if (updated) setActiveProposal(updated);
    }
  };

  useEffect(() => {
    if (!session) return;
    setMessages([]);
    setProposals([]);
    setCommands([]);
    setActiveProposal(null);
    refreshSession(session.id).catch((e) => setError(e.message));
  }, [session?.id]);

  const openProjectModal = () => {
    setNewProjectPath("");
    setNewProjectName("");
    setProjectModalError(null);
    setShowProjectModal(true);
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
    } catch (err) {
      setProjectModalError(err instanceof Error ? err.message : "Failed to register project");
    } finally {
      setBusy(false);
    }
  };

  const openSessionModal = () => {
    if (!activeProject || streaming) return;
    setNewSessionTitle(`Session ${sessions.length + 1}`);
    setSessionModalError(null);
    setShowSessionModal(true);
  };

  const submitNewSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const trimmedTitle = newSessionTitle.trim();
    if (!trimmedTitle) {
      setSessionModalError("Please enter a session title.");
      return;
    }
    setBusy(true);
    setSessionModalError(null);
    try {
      const created = await api.createSession(activeProject.id, trimmedTitle);
      setSessions((prev) => [created, ...prev]);
      setSession(created);
      setActiveProposal(null);
      setPanelTab("chat");
      setShowSessionModal(false);
    } catch (err) {
      setSessionModalError(err instanceof Error ? err.message : "Failed to create session");
    } finally {
      setBusy(false);
    }
  };

  const handleSelectFile = async (path: string) => {
    if (!activeProject) return;
    setSelectedPath(path);
    setActiveProposal(null);
    try {
      const file = await api.readFile(activeProject.id, path);
      setActiveFile(file);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to read file");
    }
  };

  const handleToggleContext = (path: string) => {
    setContextFiles((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const handleSend = async (prompt: string) => {
    if (!session || streaming) return;
    setError(null);
    setPanelTab("chat");
    setStreaming(true);
    setStatusText("Connecting...");
    setStreamBuffer("");
    setToolActivities([]);

    const tempUserMsg: Message = {
      id: `tmp-${Date.now()}`,
      role: "user",
      content: prompt,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: session.id,
          prompt,
          context_files: contextFiles,
          model,
        }),
      });
      if (!res.ok || !res.body) {
        throw new Error(`Stream failed (HTTP ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() || "";

        for (const chunk of chunks) {
          let eventName = "message";
          let dataLine = "";
          for (const line of chunk.split("\n")) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            if (line.startsWith("data:")) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (eventName === "status") {
            setStatusText(payload.message || "");
          } else if (eventName === "tool_call") {
            setToolActivities((prev) => [...prev, { name: payload.name, args: payload.args || {} }]);
          } else if (eventName === "text") {
            setStreamBuffer((prev) => prev + (payload.delta || ""));
          } else if (eventName === "proposal") {
            const p: Proposal = {
              id: payload.proposal_id,
              file_path: payload.file_path,
              diff_text: payload.diff_text,
              reason: payload.reason || "",
              status: payload.status || "pending",
              created_at: new Date().toISOString(),
            };
            setActiveProposal(p);
          } else if (eventName === "command_request") {
            const c: CommandRequest = {
              id: payload.command_id,
              session_id: session.id,
              command_key: payload.command_key,
              reason: payload.reason || "",
              status: payload.status || "pending",
              created_at: payload.created_at || new Date().toISOString(),
            };
            setCommands((prev) => [c, ...prev.filter((item) => item.id !== c.id)]);
          } else if (eventName === "error") {
            setError(payload.message || "Agent error");
          }
        }
      }

      await refreshSession(session.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chat stream error");
    } finally {
      setStreaming(false);
      setStreamBuffer("");
      setStatusText("");
    }
  };

  const handleProposalAction = async (
    action: "apply" | "reject" | "revert",
    proposalId: string
  ) => {
    if (!session || !activeProject) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "apply") await api.applyProposal(proposalId);
      if (action === "reject") await api.rejectProposal(proposalId);
      if (action === "revert") await api.revertProposal(proposalId);
      await refreshSession(session.id);
      const treeRes = await api.getTree(activeProject.id);
      setTree(treeRes.tree);
      if (selectedPath) {
        const file = await api.readFile(activeProject.id, selectedPath);
        setActiveFile(file);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed to ${action} proposal`);
    } finally {
      setBusy(false);
    }
  };

  const handleCommandAction = async (
    action: "approve" | "reject",
    commandId: string
  ) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "approve") await api.approveCommand(commandId);
      if (action === "reject") await api.rejectCommand(commandId);
      await refreshSession(session.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Failed to ${action} command`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-screen flex-col bg-[var(--bg-canvas)] text-zinc-100">
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-zinc-800 px-3 bg-[var(--bg-header)]">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => setShowSidebar((v) => !v)}
            className="flex h-7 w-7 items-center justify-center rounded text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 shrink-0"
            title={showSidebar ? "Collapse file tree" : "Expand file tree"}
          >
            {showSidebar ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
          <span className="text-xs font-semibold tracking-tight text-white shrink-0">
            Gemini Agent Workspace
          </span>
          <select
            value={activeProject?.id || ""}
            onChange={(e) => {
              const found = projects.find((p) => p.id === e.target.value) || null;
              setActiveProject(found);
            }}
            className="h-7 rounded border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200 outline-none focus-visible:ring-2 focus-visible:ring-zinc-500"
          >
            {projects.length === 0 && <option value="">No project registered</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            onClick={openProjectModal}
            className="flex h-7 items-center gap-1 rounded border border-zinc-700 px-2.5 text-xs text-zinc-200 hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 shrink-0"
          >
            <Plus className="h-3.5 w-3.5" /> Add Project
          </button>

          {activeProject && (
            <>
              <span className="h-4 w-px bg-zinc-800 shrink-0" />
              <select
                value={session?.id || ""}
                onChange={(e) => {
                  const found = sessions.find((s) => s.id === e.target.value) || null;
                  if (found) {
                    setSession(found);
                    setActiveProposal(null);
                  }
                }}
                disabled={streaming}
                className="h-7 max-w-44 rounded border border-zinc-800 bg-zinc-900 px-2 text-xs text-zinc-200 outline-none disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-zinc-500"
                title="Switch chat session"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <button
                onClick={openSessionModal}
                disabled={streaming}
                className="flex h-7 items-center gap-1 rounded border border-zinc-700 px-2.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 shrink-0"
                title="Create new session"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" /> New Session
              </button>
            </>
          )}
        </div>
        <button
          onClick={() => activeProject && api.getTree(activeProject.id).then((r) => setTree(r.tree))}
          className="flex h-7 items-center gap-1 rounded px-2 text-xs text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 shrink-0"
          title="Refresh file tree"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </header>

      {error && (
        <div className="flex items-center justify-between border-b border-rose-900 bg-rose-950/60 px-4 py-1.5 text-xs text-rose-200">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-rose-300 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {showSidebar && (
          <aside className="w-64 shrink-0 overflow-auto border-r border-zinc-800 bg-[var(--bg-panel)]">
            <div className="border-b border-zinc-800 px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
              Files (check to attach)
            </div>
            <FileTree
              nodes={tree}
              selectedPath={selectedPath}
              contextFiles={contextFiles}
              onSelectFile={handleSelectFile}
              onToggleContext={handleToggleContext}
            />
          </aside>
        )}

        <main className="min-w-0 flex-1 overflow-hidden border-r border-zinc-800 bg-[var(--bg-canvas)]">
          {!activeProject ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-xs text-zinc-400">No project registered yet.</p>
              <button
                onClick={openProjectModal}
                className="flex h-8 items-center gap-1.5 rounded bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" /> Add Project
              </button>
            </div>
          ) : (
            <DiffViewer
              activeFile={activeFile}
              activeProposal={activeProposal}
              busy={busy}
              onApply={(id) => handleProposalAction("apply", id)}
              onReject={(id) => handleProposalAction("reject", id)}
              onRevert={(id) => handleProposalAction("revert", id)}
            />
          )}
        </main>

        <section className="w-96 shrink-0 overflow-hidden bg-[var(--bg-panel)]">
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
            activeTab={panelTab}
            onTabChange={setPanelTab}
            onModelChange={setModel}
            onSend={handleSend}
            onOpenProposal={(p) => setActiveProposal(p)}
            onApproveCommand={(id) => handleCommandAction("approve", id)}
            onRejectCommand={(id) => handleCommandAction("reject", id)}
            onClearContext={() => setContextFiles([])}
          />
        </section>
      </div>

      {showProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={submitAddProject}
            className="w-full max-w-md rounded-lg border border-zinc-800 bg-zinc-950 p-4 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium text-white">Add Project</h2>
              <button
                type="button"
                onClick={() => setShowProjectModal(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Absolute directory path
                </label>
                <input
                  autoFocus
                  type="text"
                  value={newProjectPath}
                  onChange={(e) => setNewProjectPath(e.target.value)}
                  placeholder="/Users/you/Projects/my-app"
                  className="h-8 w-full rounded border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Display name (optional)
                </label>
                <input
                  type="text"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Defaults to folder name"
                  className="h-8 w-full rounded border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
                />
              </div>
              {projectModalError && (
                <p className="text-xs text-rose-400">{projectModalError}</p>
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowProjectModal(false)}
                className="h-7 rounded border border-zinc-700 px-3 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-7 rounded bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                Register
              </button>
            </div>
          </form>
        </div>
      )}

      {showSessionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={submitNewSession}
            className="w-full max-w-sm rounded-lg border border-zinc-800 bg-zinc-950 p-4 shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-medium text-white">New Session</h2>
              <button
                type="button"
                onClick={() => setShowSessionModal(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Session title</label>
              <input
                autoFocus
                type="text"
                value={newSessionTitle}
                onChange={(e) => setNewSessionTitle(e.target.value)}
                placeholder="e.g. Refactor API routes"
                className="h-8 w-full rounded border border-zinc-800 bg-zinc-900 px-2.5 text-xs text-zinc-100 outline-none focus:border-zinc-500"
              />
              {sessionModalError && (
                <p className="mt-2 text-xs text-rose-400">{sessionModalError}</p>
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSessionModal(false)}
                className="h-7 rounded border border-zinc-700 px-3 text-xs text-zinc-200 hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-7 rounded bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
