import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Monitor,
  RotateCw,
  Smartphone,
  Sparkles,
  Tablet,
  Terminal,
  Trash2,
} from "lucide-react";
import {
  TOKEN_COLOR_VAR,
  detectLanguage,
  tokenizeLine,
} from "../utils/syntaxHighlight";

import type { PreviewKind } from "../utils/previewKind";

type ViewportMode = "desktop" | "tablet" | "mobile";

const VIEWPORT_WIDTH: Record<ViewportMode, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "390px",
};

function safeHref(url: string): string | null {
  const trimmed = url.trim();
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("#")
  ) {
    return trimmed;
  }
  return null;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const pattern = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<span key={key++}>{text.slice(lastIndex, match.index)}</span>);
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[13px] text-[var(--text-primary)]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const sep = token.indexOf("](");
      const label = token.slice(1, sep);
      const href = safeHref(token.slice(sep + 2, -1));
      if (href) {
        nodes.push(
          <a
            key={key++}
            href={href}
            target="_blank"
            rel="noreferrer"
            className="text-[var(--syn-func)] underline underline-offset-2 hover:opacity-80"
          >
            {label}
          </a>,
        );
      } else {
        nodes.push(<span key={key++}>{label}</span>);
      }
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key++} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    nodes.push(<span key={key++}>{text.slice(lastIndex)}</span>);
  }
  return nodes;
}

function MarkdownCodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const langMeta = detectLanguage(`file.${lang || "txt"}`);
  const lines = code.split("\n");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard may be unavailable
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-1.5 text-xs text-[var(--text-muted)]">
        <span className="font-mono">{lang || "code"}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-6 text-[var(--text-primary)]">
        <code>
          {lines.map((line, i) => (
            <div key={i} className="whitespace-pre">
              {tokenizeLine(line, langMeta.id).map((tok, j) => {
                const color = TOKEN_COLOR_VAR[tok.type];
                return (
                  <span
                    key={j}
                    style={color ? { color } : undefined}
                    className={tok.type === "comment" ? "italic" : undefined}
                  >
                    {tok.text}
                  </span>
                );
              })}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

function MarkdownPreview({ content }: { content: string }) {
  const blocks = useMemo(() => {
    const lines = content.split("\n");
    const result: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trimStart().startsWith("```")) {
        const lang = line.trimStart().slice(3).trim();
        const codeLines: string[] = [];
        i += 1;
        while (i < lines.length && !lines[i].trimStart().startsWith("```")) {
          codeLines.push(lines[i]);
          i += 1;
        }
        i += 1;
        result.push(
          <MarkdownCodeBlock key={key++} lang={lang} code={codeLines.join("\n")} />,
        );
        continue;
      }

      if (/^\s*$/.test(line)) {
        i += 1;
        continue;
      }

      const heading = line.match(/^(#{1,4})\s+(.*)$/);
      if (heading) {
        const level = heading[1].length;
        const text = heading[2];
        const cls =
          level === 1
            ? "mt-2 mb-3 text-2xl font-semibold tracking-tight text-[var(--text-primary)] border-b border-[var(--border-subtle)] pb-2"
            : level === 2
              ? "mt-6 mb-2 text-lg font-semibold text-[var(--text-primary)]"
              : level === 3
                ? "mt-5 mb-1.5 text-base font-semibold text-[var(--text-primary)]"
                : "mt-4 mb-1 text-sm font-semibold text-[var(--text-secondary)]";
        result.push(
          <div key={key++} className={cls}>
            {renderInlineMarkdown(text)}
          </div>,
        );
        i += 1;
        continue;
      }

      if (line.startsWith("> ")) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].startsWith("> ")) {
          quoteLines.push(lines[i].slice(2));
          i += 1;
        }
        result.push(
          <blockquote
            key={key++}
            className="my-3 border-l-2 border-[var(--border-strong)] pl-4 text-[var(--text-secondary)]"
          >
            {renderInlineMarkdown(quoteLines.join(" "))}
          </blockquote>,
        );
        continue;
      }

      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])
      ) {
        const parseRow = (r: string) =>
          r
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim());
        const headers = parseRow(line);
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
          rows.push(parseRow(lines[i]));
          i += 1;
        }
        result.push(
          <div key={key++} className="my-4 overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-[var(--bg-elevated)] text-xs font-medium text-[var(--text-secondary)]">
                <tr>
                  {headers.map((h, hi) => (
                    <th key={hi} className="border-b border-[var(--border-subtle)] px-3 py-2">
                      {renderInlineMarkdown(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri} className="border-b border-[var(--border-subtle)] last:border-b-0">
                    {headers.map((_, ci) => (
                      <td key={ci} className="px-3 py-2 text-[var(--text-secondary)]">
                        {renderInlineMarkdown(row[ci] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        continue;
      }

      if (/^\s*[-*]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
          i += 1;
        }
        result.push(
          <ul key={key++} className="my-2 list-disc space-y-1 pl-6 text-[var(--text-secondary)]">
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item)}</li>
            ))}
          </ul>,
        );
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
          i += 1;
        }
        result.push(
          <ol key={key++} className="my-2 list-decimal space-y-1 pl-6 text-[var(--text-secondary)]">
            {items.map((item, idx) => (
              <li key={idx}>{renderInlineMarkdown(item)}</li>
            ))}
          </ol>,
        );
        continue;
      }

      const paraLines: string[] = [line];
      i += 1;
      while (
        i < lines.length &&
        !/^\s*$/.test(lines[i]) &&
        !lines[i].trimStart().startsWith("```") &&
        !/^(#{1,4})\s+/.test(lines[i]) &&
        !/^\s*[-*]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !lines[i].startsWith("> ")
      ) {
        paraLines.push(lines[i]);
        i += 1;
      }
      result.push(
        <p key={key++} className="my-2 text-sm leading-6 text-[var(--text-secondary)]">
          {renderInlineMarkdown(paraLines.join(" "))}
        </p>,
      );
    }

    return result;
  }, [content]);

  return (
    <article className="mx-auto w-full max-w-3xl px-8 py-6">
      {blocks.length > 0 ? (
        blocks
      ) : (
        <p className="text-sm text-[var(--text-muted)]">Empty markdown document.</p>
      )}
    </article>
  );
}

interface ConsoleEntry {
  id: number;
  level: "log" | "warn" | "error";
  message: string;
}

const CONSOLE_SHIM = `<script>(function(){
  if(window.__acConsoleShim) return;
  window.__acConsoleShim = true;
  function send(level, args){
    try{
      var msg = args.map(function(a){
        if(a instanceof Error) return a.stack || a.message || String(a);
        if(typeof a === "object" && a !== null){
          try{ return JSON.stringify(a); }catch(_){ return String(a); }
        }
        return String(a);
      }).join(" ");
      parent.postMessage({ source: "agentcode-preview-console", level: level, message: msg.slice(0, 1200) }, "*");
    }catch(_){}
  }
  ["log","warn","error"].forEach(function(lvl){
    var orig = console[lvl];
    console[lvl] = function(){
      send(lvl, Array.prototype.slice.call(arguments));
      if(typeof orig === "function") return orig.apply(console, arguments);
    };
  });
  window.addEventListener("error", function(ev){
    var loc = ev.lineno ? " (line " + ev.lineno + ")" : "";
    send("error", [String(ev.message || "Script error") + loc]);
  });
  window.addEventListener("unhandledrejection", function(ev){
    send("error", ["Unhandled promise rejection:", ev.reason]);
  });
})();</script>`;

function injectConsoleShim(html: string): string {
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}${CONSOLE_SHIM}`);
  }
  return `${CONSOLE_SHIM}${html}`;
}

interface LivePreviewProps {
  kind: Exclude<PreviewKind, null>;
  content: string;
  filePath: string;
  onFixWithAI?: (filePath: string, errors: string[]) => void;
}

export function LivePreview({ kind, content, filePath, onFixWithAI }: LivePreviewProps) {
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [svgDarkBg, setSvgDarkBg] = useState(true);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const nextLogId = useRef(1);

  useEffect(() => {
    if (kind !== "html") return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const payload = event.data as { source?: string; level?: string; message?: string } | null;
      if (!payload || payload.source !== "agentcode-preview-console") return;
      const level =
        payload.level === "error" || payload.level === "warn" ? payload.level : "log";
      const message = String(payload.message ?? "");
      setLogs((prev) => {
        const entry: ConsoleEntry = { id: nextLogId.current++, level, message };
        const next = prev.length >= 100 ? [...prev.slice(-99), entry] : [...prev, entry];
        return next;
      });
      if (level === "error") {
        setConsoleOpen(true);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [kind]);

  const errorCount = logs.filter((l) => l.level === "error").length;
  const warnCount = logs.filter((l) => l.level === "warn").length;

  const openInNewTab = () => {
    const mime = kind === "svg" ? "image/svg+xml" : "text/html";
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  if (kind === "markdown") {
    return (
      <div className="flex h-full flex-col bg-[var(--bg-canvas)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-1.5 text-xs text-[var(--text-muted)]">
          <span>Markdown Preview</span>
          <span className="truncate font-mono">{filePath}</span>
        </div>
        <div className="flex-1 overflow-auto bg-[var(--bg-canvas)]">
          <MarkdownPreview content={content} />
        </div>
      </div>
    );
  }

  const srcDoc =
    kind === "svg"
      ? `<!doctype html><html><head><style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center;background:${
          svgDarkBg ? "#121316" : "#f8f9fb"
        };}svg{max-width:92%;max-height:92%;height:auto;}</style></head><body>${content}</body></html>`
      : injectConsoleShim(content);

  return (
    <div className="flex h-full flex-col bg-[var(--bg-panel)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-1.5">
        <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
          {(
            [
              { id: "desktop", icon: Monitor, label: "Desktop" },
              { id: "tablet", icon: Tablet, label: "Tablet (768px)" },
              { id: "mobile", icon: Smartphone, label: "Mobile (390px)" },
            ] as const
          ).map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewport(id)}
              title={label}
              aria-label={label}
              className={`flex h-6 w-7 items-center justify-center rounded-md transition-colors ${
                viewport === id
                  ? "bg-[var(--bg-active)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>

        <span className="hidden md:inline truncate font-mono text-[11px] text-[var(--text-muted)]">
          {kind === "svg" ? "SVG Sandbox" : "Live Sandbox"} · {VIEWPORT_WIDTH[viewport]}
        </span>

        <div className="flex items-center gap-1">
          {kind === "svg" && (
            <button
              type="button"
              onClick={() => setSvgDarkBg((v) => !v)}
              className="flex h-6 items-center rounded-md border border-[var(--border-subtle)] px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              {svgDarkBg ? "Dark BG" : "Light BG"}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setLogs([]);
              setReloadNonce((n) => n + 1);
            }}
            title="Reload preview"
            aria-label="Reload preview"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={openInNewTab}
            title="Open in new tab"
            aria-label="Open preview in new tab"
            className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 min-h-0 items-stretch justify-center overflow-auto bg-[var(--bg-code)] p-3">
        <div
          style={{ width: VIEWPORT_WIDTH[viewport], maxWidth: "100%" }}
          className={`flex flex-1 overflow-hidden bg-white transition-all duration-200 ${
            viewport !== "desktop"
              ? "rounded-xl border border-[var(--border-strong)] shadow-lg"
              : "rounded-lg border border-[var(--border-subtle)]"
          }`}
        >
          <iframe
            ref={iframeRef}
            key={`${filePath}-${reloadNonce}-${kind === "svg" ? String(svgDarkBg) : ""}`}
            title={`Preview ${filePath}`}
            srcDoc={srcDoc}
            sandbox="allow-scripts allow-forms allow-modals"
            className="h-full w-full border-0"
          />
        </div>
      </div>

      {kind === "html" && (
        <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)]">
          <div className="flex h-8 items-center justify-between gap-2 px-3 text-xs">
            <button
              type="button"
              onClick={() => setConsoleOpen((v) => !v)}
              className="flex items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Terminal className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span className="font-medium">Console</span>
              {errorCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--danger-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--danger-text)] tabular-nums">
                  <AlertCircle className="h-3 w-3" /> {errorCount}
                </span>
              )}
              {warnCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--warning-text)] tabular-nums">
                  <AlertTriangle className="h-3 w-3" /> {warnCount}
                </span>
              )}
              {consoleOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              )}
            </button>

            <div className="flex items-center gap-1.5">
              {onFixWithAI && errorCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const errs = logs
                      .filter((l) => l.level === "error")
                      .slice(-8)
                      .map((l) => l.message);
                    onFixWithAI(filePath, errs);
                  }}
                  className="flex h-6 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Sparkles className="h-3 w-3 text-amber-400" />
                  Fix with AI
                </button>
              )}
              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLogs([])}
                  title="Clear console"
                  aria-label="Clear console"
                  className="flex h-6 w-6 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {consoleOpen && (
            <div className="max-h-36 overflow-y-auto border-t border-[var(--border-subtle)] bg-[var(--bg-code)] px-3 py-2 font-mono text-xs leading-5">
              {logs.length === 0 ? (
                <div className="text-[var(--text-muted)]">No console output yet.</div>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    className={`border-b border-[var(--border-subtle)] py-1 last:border-b-0 whitespace-pre-wrap break-words ${
                      entry.level === "error"
                        ? "text-[var(--danger-text)]"
                        : entry.level === "warn"
                          ? "text-[var(--warning-text)]"
                          : "text-[var(--text-secondary)]"
                    }`}
                  >
                    <span className="mr-2 uppercase text-[10px] opacity-70">{entry.level}</span>
                    {entry.message}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
