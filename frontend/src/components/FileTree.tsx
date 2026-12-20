import { useState } from "react";
import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen } from "lucide-react";
import type { TreeNode } from "../types/workspace";

interface FileTreeProps {
  nodes: TreeNode[];
  selectedPath: string | null;
  contextFiles: string[];
  onSelectFile: (path: string) => void;
  onToggleContext: (path: string) => void;
}

function TreeItem({
  node,
  depth,
  selectedPath,
  contextFiles,
  onSelectFile,
  onToggleContext,
}: {
  node: TreeNode;
  depth: number;
  selectedPath: string | null;
  contextFiles: string[];
  onSelectFile: (path: string) => void;
  onToggleContext: (path: string) => void;
}) {
  const [open, setOpen] = useState(depth < 1);
  const isDir = node.type === "dir";
  const isSelected = selectedPath === node.path;
  const inContext = contextFiles.includes(node.path);

  return (
    <div>
      <div
        className={`flex items-center gap-2 rounded px-2 py-1.5 text-xs cursor-pointer select-none transition-colors ${
          isSelected ? "bg-zinc-800 text-white" : "text-zinc-300 hover:bg-zinc-900"
        }`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        onClick={() => (isDir ? setOpen((v) => !v) : onSelectFile(node.path))}
      >
        {isDir ? (
          <>
            {open ? <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" />}
            {open ? <FolderOpen className="h-3.5 w-3.5 text-amber-400/90 shrink-0" /> : <Folder className="h-3.5 w-3.5 text-amber-400/90 shrink-0" />}
            <span className="truncate">{node.name}</span>
          </>
        ) : (
          <>
            <input
              type="checkbox"
              checked={inContext}
              onClick={(e) => e.stopPropagation()}
              onChange={() => onToggleContext(node.path)}
              title="Attach to Agent Context"
              className="h-3.5 w-3.5 accent-blue-500 cursor-pointer shrink-0"
            />
            <FileCode2 className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            <span className="truncate">{node.name}</span>
          </>
        )}
      </div>
      {isDir && open && node.children && (
        <div>
          {node.children.map((child) => (
            <TreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              contextFiles={contextFiles}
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
  onSelectFile,
  onToggleContext,
}: FileTreeProps) {
  if (!nodes.length) {
    return <div className="p-3 text-xs text-zinc-400">No files loaded.</div>;
  }
  return (
    <div className="space-y-0.5 py-2">
      {nodes.map((node) => (
        <TreeItem
          key={node.path}
          node={node}
          depth={0}
          selectedPath={selectedPath}
          contextFiles={contextFiles}
          onSelectFile={onSelectFile}
          onToggleContext={onToggleContext}
        />
      ))}
    </div>
  );
}
