import type { CSSProperties } from "react";

export function getStatusBadgeStyle(status: string): CSSProperties {
  switch (status) {
    case "pending":
      return {
        backgroundColor: "var(--warning-bg)",
        color: "var(--warning-text)",
        borderColor: "var(--warning-border)",
      };
    case "applied":
    case "executed":
      return {
        backgroundColor: "var(--success-bg)",
        color: "var(--success-text)",
        borderColor: "var(--success-border)",
      };
    case "rejected":
    case "failed":
      return {
        backgroundColor: "var(--danger-bg)",
        color: "var(--danger-text)",
        borderColor: "var(--danger-border)",
      };
    default:
      return {
        backgroundColor: "var(--bg-hover)",
        color: "var(--text-secondary)",
        borderColor: "var(--border-strong)",
      };
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
