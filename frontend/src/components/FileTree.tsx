import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Database,
  FileCode2,
  FileImage,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  Search,
  Terminal,
  X,
} from "lucide-react";
import type { TreeNode } from "../types/workspace";

interface FileTreeProps {
  nodes: TreeNode[];
  selectedPath: string | null;
  contextFiles: string[];
  gitStatus?: Record<string, string>;
  onSelectFile: (path: string) => void;
  onToggleContext: (path: string) => void;
}

const GIT_BADGE_STYLE: Record<string, { label: string; cls: string }> = {
  M: { label: "Modified", cls: "text-amber-400" },
  U: { label: "Untracked", cls: "text-emerald-400" },
  A: { label: "Added", cls: "text-emerald-400" },
  D: { label: "Deleted", cls: "text-rose-400" },
  R: { label: "Renamed", cls: "text-sky-400" },
};

function getFileIcon(filename: string) {
  const lower = filename.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|svg|ico|bmp)$/.test(lower)) {
    return <FileImage className="h-4 w-4 text-pink-400 shrink-0" />;
  }
  if (/\.(db|sqlite3?|sql)$/.test(lower)) {
    return <Database className="h-4 w-4 text-teal-400 shrink-0" />;
  }
  if (/\.(sh|zsh|bash)$/.test(lower)) {
    return <Terminal className="h-4 w-4 text-lime-400 shrink-0" />;
  }
  if (/\.(json|toml|ya?ml)$/.test(lower) || lower.startsWith(".env")) {
    return <FileJson className="h-4 w-4 text-orange-400 shrink-0" />;
  }
  if (/\.(md|txt|pdf)$/.test(lower)) {
    return <FileText className="h-4 w-4 text-sky-400 shrink-0" />;
  }
  if (/\.tsx?$/.test(lower)) {
    return <FileCode2 className="h-4 w-4 text-blue-400 shrink-0" />;
  }
  if (/\.(jsx?|mjs|cjs)$/.test(lower)) {
    return <FileCode2 className="h-4 w-4 text-amber-400 shrink-0" />;
  }
  if (/\.py$/.test(lower)) {
    return <FileCode2 className="h-4 w-4 text-emerald-400 shrink-0" />;
  }
  if (/\.(css|scss|sass|less)$/.test(lower)) {
    return <FileCode2 className="h-4 w-4 text-violet-400 shrink-0" />;
  }
  if (/\.html?$/.test(lower)) {
    return <FileCode2 className="h-4 w-4 text-rose-400 shrink-0" />;
  }
  return <FileCode2 className="h-4 w-4 text-[var(--text-muted)] shrink-0" />;
}

function filterTree(nodes: TreeNode[], query: string): TreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: TreeNode[] = [];
  for (const node of nodes) {
    if (node.type === "dir") {
      const children = filterTree(node.children || [], q);
      if (node.name.toLowerCase().includes(q) || children.length > 0) {
        out.push({ ...node, children });
      }
    } else if (node.name.toLowerCase().includes(q) || node.path.toLowerCase().includes(q)) {
      out.push(node);
    }
  }
  return out;
}

function TreeItem({
  node,
  depth,
  selectedPath,
  contextFiles,
  gitStatus,
  forceOpen,
  onSelectFile,
  onToggleContext,
}: {
  node: TreeNode;
  depth: number;
  selectedPath: string | null;
  contextFiles: string[];
  gitStatus: Record<string, string>;
  forceOpen: boolean;
  onSelectFile: (path: string) => void;
  onToggleContext: (path: string) => void;
}) {
  const [open, setOpen] = useState(depth < 1);
  const isOpen = forceOpen || open;
  const isDir = node.type === "dir";
  const isSelected = selectedPath === node.path;
  const inContext = contextFiles.includes(node.path);
  const gitCode = !isDir ? gitStatus[node.path] : undefined;
  const gitBadge = gitCode ? GIT_BADGE_STYLE[gitCode] : undefined;

  return (
    <div role="treeitem" aria-expanded={isDir ? isOpen : undefined} aria-selected={isSelected}>
      <div
        role="button"
        tabIndex={0}
        className={`group flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm cursor-pointer select-none transition-colors ${
          isSelected
            ? "bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
            : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        }`}
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
        onClick={() => (isDir ? setOpen((v) => !v) : onSelectFile(node.path))}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (isDir) setOpen((v) => !v);
            else onSelectFile(node.path);
          }
        }}
      >
        {isDir ? (
          <>
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
            )}
            {isOpen ? (
              <FolderOpen className="h-4 w-4 text-amber-400 shrink-0" />
            ) : (
              <Folder className="h-4 w-4 text-amber-500/85 shrink-0" />
            )}
            <span className="truncate">{node.name}</span>
          </>
        ) : (
          <>
            <input
              type="checkbox"
              checked={inContext}
              aria-label={`Attach ${node.path} to agent context`}
              onClick={(e) => e.stopPropagation()}
              onChange={() => onToggleContext(node.path)}
              title="Attach to context"
              className={`h-3.5 w-3.5 cursor-pointer shrink-0 rounded accent-[var(--text-primary)] transition-opacity ${
                inContext ? "opacity-100" : "opacity-55 group-hover:opacity-100"
              }`}
            />
            {getFileIcon(node.name)}
            <span className="min-w-0 flex-1 truncate">{node.name}</span>
            {gitBadge && (
              <span
                title={gitBadge.label}
                aria-label={gitBadge.label}
                className={`ml-1 shrink-0 font-mono text-[11px] font-semibold ${gitBadge.cls}`}
              >
                {gitCode}
              </span>
            )}
          </>
        )}
      </div>
      {isDir && isOpen && node.children && (
        <div role="group">
          {node.children.map((child) => (
            <TreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              contextFiles={contextFiles}
              gitStatus={gitStatus}
              forceOpen={forceOpen}
              onSelectFile={onSelectFile}
              onToggleContext={onToggleContext}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function FileTree({
  nodes,
  selectedPath,
  contextFiles,
  gitStatus = {},
  onSelectFile,
  onToggleContext,
}: FileTreeProps) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => filterTree(nodes, query), [nodes, query]);
  const isFiltering = query.trim().length > 0;

  return (
    <div className="flex flex-col">
      <div className="px-3 pt-2 pb-2">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-file-filter="true"
            aria-label="Filter project files"
            placeholder="Filter files (⌘K)"
            className="h-9 w-full rounded-lg bg-[var(--bg-elevated)] pl-9 pr-8 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition-colors focus:ring-1 focus:ring-[var(--border-strong)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear file filter"
              className="absolute right-2 rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              title="Clear filter"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {!nodes.length ? (
        <div className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
          No files in this directory.
        </div>
      ) : !filtered.length ? (
        <div className="px-4 py-8 text-center text-sm text-[var(--text-muted)]">
          No files match &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div role="tree" aria-label="Project file tree" className="space-y-0.5 px-2 pb-4">
          {filtered.map((node) => (
            <TreeItem
              key={node.path}
              node={node}
              depth={0}
              selectedPath={selectedPath}
              contextFiles={contextFiles}
              gitStatus={gitStatus}
              forceOpen={isFiltering}
              onSelectFile={onSelectFile}
              onToggleContext={onToggleContext}
            />
          ))}
        </div>
      )}
    </div>
  );
}
