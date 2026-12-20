export interface DiffCell {
  lineNum: number | null;
  text: string;
  kind: "context" | "add" | "del" | "empty";
}

export interface SideBySideRow {
  isHunk?: boolean;
  isMeta?: boolean;
  hunkText?: string;
  left?: DiffCell;
  right?: DiffCell;
}

const HUNK_RE = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/;

export function parseUnifiedDiffToSideBySide(diffText: string): SideBySideRow[] {
  const lines = (diffText || "").split("\n");
  const rows: SideBySideRow[] = [];
  let oldLine = 1;
  let newLine = 1;
  let pendingDels: DiffCell[] = [];
  let pendingAdds: DiffCell[] = [];

  const flushPending = () => {
    const count = Math.max(pendingDels.length, pendingAdds.length);
    for (let i = 0; i < count; i += 1) {
      rows.push({
        left: pendingDels[i] ?? { lineNum: null, text: "", kind: "empty" },
        right: pendingAdds[i] ?? { lineNum: null, text: "", kind: "empty" },
      });
    }
    pendingDels = [];
    pendingAdds = [];
  };

  for (const raw of lines) {
    if (raw.startsWith("+++") || raw.startsWith("---")) {
      flushPending();
      rows.push({ isMeta: true, hunkText: raw });
      continue;
    }
    if (raw.startsWith("@@")) {
      flushPending();
      const match = raw.match(HUNK_RE);
      if (match) {
        oldLine = Number.parseInt(match[1], 10);
        newLine = Number.parseInt(match[2], 10);
      }
      rows.push({ isHunk: true, hunkText: raw });
      continue;
    }
    if (raw.startsWith("-")) {
      pendingDels.push({ lineNum: oldLine, text: raw.slice(1), kind: "del" });
      oldLine += 1;
      continue;
    }
    if (raw.startsWith("+")) {
      pendingAdds.push({ lineNum: newLine, text: raw.slice(1), kind: "add" });
      newLine += 1;
      continue;
    }

    flushPending();
    const content = raw.startsWith(" ") ? raw.slice(1) : raw;
    rows.push({
      left: { lineNum: oldLine, text: content, kind: "context" },
      right: { lineNum: newLine, text: content, kind: "context" },
    });
    oldLine += 1;
    newLine += 1;
  }

  flushPending();
  return rows;
}
