import type { ReactNode } from "react";
import { Download, FileBox } from "lucide-react";
import type { FileContent } from "../types/workspace";
import { formatBytes } from "../utils/statusStyles";

interface MediaPreviewProps {
  file: FileContent;
  rawUrl: string;
  downloadUrl: string;
  breadcrumb: ReactNode;
  copyPathButton: ReactNode;
  deleteControls: ReactNode;
}

export function MediaPreview({
  file,
  rawUrl,
  downloadUrl,
  breadcrumb,
  copyPathButton,
  deleteControls,
}: MediaPreviewProps) {
  const kind = file.kind || "binary";

  if (kind === "image" && rawUrl) {
    return (
      <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            {breadcrumb}
            {copyPathButton}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-[var(--text-muted)]">
              {file.mime_type} · {formatBytes(file.size)}
            </span>
            <a
              href={downloadUrl}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </a>
            {deleteControls}
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto bg-[var(--bg-code)] p-8">
          <img
            src={rawUrl}
            alt={file.path}
            className="max-h-full max-w-full rounded-xl border border-[var(--border-subtle)] object-contain"
          />
        </div>
      </div>
    );
  }

  if (kind === "pdf" && rawUrl) {
    return (
      <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            {breadcrumb}
            {copyPathButton}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-[var(--text-muted)]">PDF · {formatBytes(file.size)}</span>
            <a
              href={downloadUrl}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </a>
            {deleteControls}
          </div>
        </div>
        <iframe src={rawUrl} title={file.path} className="flex-1 w-full bg-[var(--bg-code)]" />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          {breadcrumb}
          {copyPathButton}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-[var(--text-muted)]">{formatBytes(file.size)}</span>
          {deleteControls}
        </div>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <FileBox className="h-10 w-10 text-[var(--text-muted)]" />
        <div className="space-y-1">
          <p className="text-base font-medium text-[var(--text-primary)]">Binary File</p>
          <p className="text-sm text-[var(--text-secondary)]">
            {file.mime_type || "application/octet-stream"} · {formatBytes(file.size)}
          </p>
          <p className="font-mono text-xs text-[var(--text-muted)]">
            SHA-256: {file.sha256.slice(0, 16)}…
          </p>
        </div>
        {downloadUrl && (
          <a
            href={downloadUrl}
            className="mt-2 flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Download className="h-4 w-4" /> Download File
          </a>
        )}
      </div>
    </div>
  );
}
