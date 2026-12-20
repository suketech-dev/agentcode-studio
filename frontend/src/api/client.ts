import type {
  CommandRequest,
  FileContent,
  GitStatusResponse,
  HealthStatus,
  Message,
  ModelsResponse,
  Project,
  ProjectSearchResponse,
  Proposal,
  Session,
  TreeNode,
} from "../types/workspace";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      const text = await res.text();
      if (text) detail = text;
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<HealthStatus>("/health"),
  listModels: () => request<ModelsResponse>("/api/models"),
  listProjects: () => request<Project[]>("/api/projects"),
  updateProject: (
    projectId: string,
    payload: { name?: string; system_prompt?: string; default_model?: string }
  ) =>
    request<Project>(`/api/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteProject: (projectId: string) =>
    request<{ id: string; name: string; deleted: boolean }>(`/api/projects/${projectId}`, {
      method: "DELETE",
    }),
  saveFile: (
    projectId: string,
    path: string,
    content: string,
    expected_sha256?: string
  ) =>
    request<FileContent>(`/api/projects/${projectId}/file`, {
      method: "PUT",
      body: JSON.stringify({ path, content, expected_sha256 }),
    }),
  createFile: (projectId: string, path: string, content = "") =>
    request<FileContent>(`/api/projects/${projectId}/file`, {
      method: "PUT",
      body: JSON.stringify({ path, content, create_only: true }),
    }),
  deleteFile: (projectId: string, path: string) =>
    request<{ path: string; deleted: boolean }>(
      `/api/projects/${projectId}/file?path=${encodeURIComponent(path)}`,
      { method: "DELETE" }
    ),
  requestCommand: (sessionId: string, command_key: string, reason = "Post-apply verification") =>
    request<CommandRequest>(`/api/sessions/${sessionId}/commands`, {
      method: "POST",
      body: JSON.stringify({ command_key, reason }),
    }),
  pickFolder: () =>
    request<{ canceled: boolean; path: string | null }>("/api/projects/pick-folder", {
      method: "POST",
    }),
  createProject: (name: string, root_path: string) =>
    request<Project>("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name, root_path }),
    }),
  getTree: (projectId: string) =>
    request<{ project_id: string; root_path: string; tree: TreeNode[] }>(
      `/api/projects/${projectId}/tree`
    ),
  getGitStatus: (projectId: string) =>
    request<GitStatusResponse>(`/api/projects/${projectId}/git-status`),
  searchProject: (projectId: string, q: string, caseSensitive = false, limit = 80) =>
    request<ProjectSearchResponse>(
      `/api/projects/${projectId}/search?q=${encodeURIComponent(q)}&case_sensitive=${String(caseSensitive)}&limit=${limit}`
    ),
  readFile: (projectId: string, path: string) =>
    request<FileContent>(
      `/api/projects/${projectId}/file?path=${encodeURIComponent(path)}`
    ),
  listSessions: (projectId: string) =>
    request<Session[]>(`/api/projects/${projectId}/sessions`),
  createSession: (project_id: string, title: string) =>
    request<Session>("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ project_id, title }),
    }),
  updateSession: (sessionId: string, title: string) =>
    request<Session>(`/api/sessions/${sessionId}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  deleteSession: (sessionId: string) =>
    request<{ id: string; title: string; deleted: boolean }>(`/api/sessions/${sessionId}`, {
      method: "DELETE",
    }),
  getMessages: (sessionId: string) =>
    request<Message[]>(`/api/sessions/${sessionId}/messages`),
  getProposals: (sessionId: string) =>
    request<Proposal[]>(`/api/sessions/${sessionId}/proposals`),
  getCommands: (sessionId: string) =>
    request<CommandRequest[]>(`/api/sessions/${sessionId}/commands`),
  applyProposal: (proposalId: string) =>
    request<{ status: string }>(`/api/proposals/${proposalId}/apply`, {
      method: "POST",
    }),
  rejectProposal: (proposalId: string) =>
    request<{ status: string }>(`/api/proposals/${proposalId}/reject`, {
      method: "POST",
    }),
  revertProposal: (proposalId: string) =>
    request<{ status: string }>(`/api/proposals/${proposalId}/revert`, {
      method: "POST",
    }),
  approveCommand: (commandId: string) =>
    request<CommandRequest>(`/api/commands/${commandId}/approve`, {
      method: "POST",
    }),
  rejectCommand: (commandId: string) =>
    request<{ status: string }>(`/api/commands/${commandId}/reject`, {
      method: "POST",
    }),
};
