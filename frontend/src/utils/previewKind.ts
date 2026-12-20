export type PreviewKind = "html" | "svg" | "markdown" | null;

export function getPreviewKind(filePath: string): PreviewKind {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (lower.endsWith(".svg")) return "svg";
  if (lower.endsWith(".md") || lower.endsWith(".mdx")) return "markdown";
  return null;
}
