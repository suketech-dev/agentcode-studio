import type {
  CommandRequest,
  FileContent,
  Message,
  Project,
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
      if (body?.detail) detail = body.detail;
    } catch {
      detail = await res.text();
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  listProjects: () => request<Project[]>("/api/projects"),
  createProject: (name: string, root_path: string) =>
    request<Project>("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name, root_path }),
    }),
  getTree: (projectId: string) =>
    request<{ project_id: string; root_path: string; tree: TreeNode[] }>(
      `/api/projects/${projectId}/tree`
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
