export type TokenType =
  | "plain"
  | "keyword"
  | "string"
  | "comment"
  | "number"
  | "type"
  | "func"
  | "attr";

export interface SyntaxToken {
  text: string;
  type: TokenType;
}

export type HighlightLanguage =
  | "ts"
  | "js"
  | "py"
  | "json"
  | "css"
  | "html"
  | "md"
  | "sh"
  | "sql"
  | "config"
  | "plain";

export interface LanguageMeta {
  id: HighlightLanguage;
  label: string;
}

export function detectLanguage(filePath: string): LanguageMeta {
  const base = (filePath.split("/").pop() || "").toLowerCase();
  const dotIdx = base.lastIndexOf(".");
  const ext = dotIdx > 0 ? base.slice(dotIdx + 1) : "";
  if (ext === "tsx") return { id: "ts", label: "TSX" };
  if (ext === "ts") return { id: "ts", label: "TS" };
  if (ext === "jsx") return { id: "js", label: "JSX" };
  if (ext === "js" || ext === "mjs" || ext === "cjs") return { id: "js", label: "JS" };
  if (ext === "py") return { id: "py", label: "PY" };
  if (ext === "json") return { id: "json", label: "JSON" };
  if (ext === "css" || ext === "scss" || ext === "sass" || ext === "less") {
    return { id: "css", label: ext.toUpperCase() };
  }
  if (ext === "html" || ext === "htm" || ext === "xml" || ext === "svg") {
    return { id: "html", label: ext.toUpperCase() };
  }
  if (ext === "md" || ext === "mdx") return { id: "md", label: "MD" };
  if (ext === "sh" || ext === "bash" || ext === "zsh") return { id: "sh", label: "SH" };
  if (ext === "sql") return { id: "sql", label: "SQL" };
  if (base.startsWith(".env") || ["yml", "yaml", "toml", "ini", "conf"].includes(ext)) {
    return { id: "config", label: base.startsWith(".env") ? "ENV" : ext.toUpperCase() };
  }
  return { id: "plain", label: ext ? ext.toUpperCase() : "TXT" };
}

const TS_PRIMITIVE_TYPES = new Set([
  "string", "number", "boolean", "bigint", "symbol", "any", "unknown", "never", "object",
]);

const JS_TS_KEYWORDS = new Set([
  "import", "export", "from", "default", "const", "let", "var", "function",
  "return", "if", "else", "for", "while", "do", "switch", "case", "break",
  "continue", "try", "catch", "finally", "throw", "new", "class", "extends",
  "implements", "interface", "type", "enum", "async", "await", "yield",
  "typeof", "instanceof", "in", "of", "as", "is", "true", "false", "null",
  "undefined", "void", "this", "super", "readonly", "private", "public",
  "protected", "static", "abstract", "satisfies", "keyof",
]);

const PY_KEYWORDS = new Set([
  "import", "from", "as", "def", "class", "return", "if", "elif", "else",
  "for", "while", "break", "continue", "pass", "try", "except", "finally",
  "raise", "with", "yield", "lambda", "async", "await", "and", "or", "not",
  "in", "is", "True", "False", "None", "global", "nonlocal", "assert", "del",
]);

const SH_KEYWORDS = new Set([
  "if", "then", "else", "elif", "fi", "for", "do", "done", "while", "case",
  "esac", "function", "return", "exit", "export", "local", "set", "unset",
  "echo", "cd", "exec", "trap", "source", "true", "false",
]);

const SQL_KEYWORDS = new Set([
  "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET",
  "DELETE", "CREATE", "TABLE", "ALTER", "DROP", "INDEX", "JOIN", "LEFT",
  "RIGHT", "INNER", "ON", "GROUP", "BY", "ORDER", "LIMIT", "OFFSET", "AS",
  "AND", "OR", "NOT", "NULL", "IS", "IN", "PRIMARY", "KEY", "FOREIGN",
  "REFERENCES", "UNIQUE", "DEFAULT", "BEGIN", "COMMIT", "ROLLBACK",
]);

const KEYWORD_SETS: Partial<Record<HighlightLanguage, Set<string>>> = {
  ts: JS_TS_KEYWORDS,
  js: JS_TS_KEYWORDS,
  py: PY_KEYWORDS,
  sh: SH_KEYWORDS,
  sql: SQL_KEYWORDS,
  json: new Set(["true", "false", "null"]),
  config: new Set(["true", "false", "null", "yes", "no"]),
};

const COMBINED_REGEX: Record<Exclude<HighlightLanguage, "plain" | "md" | "html">, RegExp> = {
  ts: /(\/\/.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[A-Z][A-Za-z0-9_]*\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm,
  js: /(\/\/.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[A-Z][A-Za-z0-9_]*\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm,
  py: /(#.*$|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|@[A-Za-z_][A-Za-z0-9_.]*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b(?=\s*\()|\b[A-Z][A-Za-z0-9_]*\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm,
  json: /("(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|-?\b\d+(?:\.\d+)?\b|\b(?:true|false|null)\b)/gm,
  css: /(\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#[0-9a-fA-F]{3,8}\b|--[A-Za-z0-9_-]+|@[A-Za-z_-]+|\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw|s|ms)?\b|[A-Za-z-]+(?=\s*:))/gm,
  sh: /(#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\$[A-Za-z_][A-Za-z0-9_]*|\$\{[^}]+\}|\b\d+\b|\b[A-Za-z_][A-Za-z0-9_-]*\b)/gm,
  sql: /(--.*$|'(?:''|[^'])*'|"(?:\\.|[^"\\])*"|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm,
  config: /(#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|^[A-Za-z0-9_.-]+(?=\s*[:=])|\b\d+(?:\.\d+)?\b|\b(?:true|false|null|yes|no)\b)/gm,
};

function classifyToken(token: string, lang: HighlightLanguage): TokenType {
  if (lang === "ts" || lang === "js") {
    if (token.startsWith("//") || token.startsWith("/*")) return "comment";
    if (token.startsWith('"') || token.startsWith("'") || token.startsWith("`")) return "string";
    if (/^\d/.test(token)) return "number";
    if (JS_TS_KEYWORDS.has(token)) return "keyword";
    if (TS_PRIMITIVE_TYPES.has(token) || /^[A-Z]/.test(token)) return "type";
    return "plain";
  }

  if (lang === "py") {
    if (token.startsWith("#")) return "comment";
    if (token.startsWith('"') || token.startsWith("'")) return "string";
    if (token.startsWith("@")) return "attr";
    if (/^\d/.test(token)) return "number";
    if (PY_KEYWORDS.has(token)) return "keyword";
    if (/^[A-Z]/.test(token)) return "type";
    return "plain";
  }

  if (lang === "json") {
    if (token.startsWith('"')) return "string";
    if (/^-?\d/.test(token)) return "number";
    if (KEYWORD_SETS.json?.has(token)) return "keyword";
    return "plain";
  }

  if (lang === "css") {
    if (token.startsWith("/*")) return "comment";
    if (token.startsWith('"') || token.startsWith("'")) return "string";
    if (token.startsWith("@")) return "keyword";
    if (token.startsWith("--")) return "attr";
    if (token.startsWith("#") || /^\d/.test(token)) return "number";
    return "func";
  }

  if (lang === "sh") {
    if (token.startsWith("#")) return "comment";
    if (token.startsWith('"') || token.startsWith("'")) return "string";
    if (token.startsWith("$")) return "attr";
    if (/^\d/.test(token)) return "number";
    if (SH_KEYWORDS.has(token)) return "keyword";
    return "plain";
  }

  if (lang === "sql") {
    if (token.startsWith("--")) return "comment";
    if (token.startsWith("'") || token.startsWith('"')) return "string";
    if (/^\d/.test(token)) return "number";
    if (SQL_KEYWORDS.has(token.toUpperCase())) return "keyword";
    return "plain";
  }

  if (lang === "config") {
    if (token.startsWith("#")) return "comment";
    if (token.startsWith('"') || token.startsWith("'")) return "string";
    if (/^\d/.test(token)) return "number";
    if (KEYWORD_SETS.config?.has(token.toLowerCase())) return "keyword";
    return "attr";
  }

  return "plain";
}

function tokenizeHtmlLine(line: string): SyntaxToken[] {
  const regex = /(<!--[\s\S]*?-->|<\/?[A-Za-z][A-Za-z0-9:-]*|\s[A-Za-z_:][A-Za-z0-9_.:-]*(?=\s*=)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/?>)/g;
  const tokens: SyntaxToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, match.index), type: "plain" });
    }
    const text = match[0];
    let type: TokenType = "plain";
    if (text.startsWith("<!--")) type = "comment";
    else if (text.startsWith('"') || text.startsWith("'")) type = "string";
    else if (text.startsWith("<") || text === ">" || text === "/>") type = "keyword";
    else type = "attr";
    tokens.push({ text, type });
    lastIndex = match.index + text.length;
  }
  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), type: "plain" });
  }
  return tokens;
}

function tokenizeMarkdownLine(line: string): SyntaxToken[] {
  if (/^\s*#{1,6}\s/.test(line)) {
    return [{ text: line, type: "keyword" }];
  }
  if (/^\s*```/.test(line)) {
    return [{ text: line, type: "comment" }];
  }
  const regex = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g;
  const tokens: SyntaxToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, match.index), type: "plain" });
    }
    const text = match[0];
    const type: TokenType = text.startsWith("`")
      ? "string"
      : text.startsWith("[")
        ? "func"
        : "type";
    tokens.push({ text, type });
    lastIndex = match.index + text.length;
  }
  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), type: "plain" });
  }
  return tokens;
}

export function tokenizeLine(line: string, lang: HighlightLanguage): SyntaxToken[] {
  if (!line || lang === "plain") {
    return [{ text: line || " ", type: "plain" }];
  }
  if (lang === "html") return tokenizeHtmlLine(line);
  if (lang === "md") return tokenizeMarkdownLine(line);

  const regex = COMBINED_REGEX[lang];
  regex.lastIndex = 0;
  const tokens: SyntaxToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ text: line.slice(lastIndex, match.index), type: "plain" });
    }
    const text = match[0];
    let type = classifyToken(text, lang);
    if (lang === "json" && type === "string" && /^\s*:/.test(line.slice(match.index + text.length))) {
      type = "attr";
    } else if (
      (lang === "ts" || lang === "js" || lang === "py") &&
      type === "plain" &&
      /^\s*\(/.test(line.slice(match.index + text.length))
    ) {
      type = "func";
    } else if (
      lang === "config" &&
      type === "attr" &&
      !/^\s*[:=]/.test(line.slice(match.index + text.length))
    ) {
      type = "plain";
    }
    tokens.push({ text, type });
    lastIndex = match.index + text.length;
    if (match[0].length === 0) regex.lastIndex += 1;
  }

  if (lastIndex < line.length) {
    tokens.push({ text: line.slice(lastIndex), type: "plain" });
  }
  return tokens.length > 0 ? tokens : [{ text: line, type: "plain" }];
}

export const TOKEN_COLOR_VAR: Record<TokenType, string | undefined> = {
  plain: undefined,
  keyword: "var(--syn-keyword)",
  string: "var(--syn-string)",
  comment: "var(--syn-comment)",
  number: "var(--syn-number)",
  type: "var(--syn-type)",
  func: "var(--syn-func)",
  attr: "var(--syn-attr)",
};
