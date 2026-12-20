export interface Project {
  id: string;
  name: string;
  root_path: string;
  system_prompt?: string;
  default_model: string;
  created_at: string;
}

export interface HealthStatus {
  status: string;
  db: string;
  api_key_configured: boolean;
  default_model: string;
  version: string;
}

export interface ModelsResponse {
  default: string;
  models: string[];
}

export interface TreeNode {
  name: string;
  path: string;
  type: "dir" | "file";
  size?: number;
  children?: TreeNode[];
}

export interface FileContent {
  path: string;
  size: number;
  sha256: string;
  total_lines: number;
  kind?: "text" | "image" | "pdf" | "binary";
  mime_type?: string;
  content: string;
}

export interface Session {
  id: string;
  project_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  role: "user" | "model" | "tool";
  content: string;
  tool_calls_json?: string | null;
  input_tokens?: number;
  output_tokens?: number;
  created_at: string;
}

export interface Proposal {
  id: string;
  file_path: string;
  original_hash?: string | null;
  diff_text: string;
  reason: string;
  status: "pending" | "applied" | "rejected" | "reverted";
  created_at: string;
}

export interface CommandRequest {
  id: string;
  session_id?: string;
  command_key: string;
  reason: string;
  status: "pending" | "executed" | "rejected";
  exit_code?: number | null;
  stdout?: string;
  stderr?: string;
  created_at: string;
  executed_at?: string | null;
}

export interface ToolActivity {
  name: string;
  args: Record<string, unknown>;
}

export interface SearchMatch {
  path: string;
  line: number;
  column: number;
  snippet: string;
}

export interface ProjectSearchResponse {
  project_id: string;
  query: string;
  matches: SearchMatch[];
  total: number;
  truncated: boolean;
}

export interface GitStatusResponse {
  is_git_repo: boolean;
  files: Record<string, string>;
}
