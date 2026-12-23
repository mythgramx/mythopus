import hljs from "highlight.js/lib/common";

/** Extensions mapped to a highlight.js language that ships in the common bundle. */
const EXTENSION_LANGUAGES: Record<string, string> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "typescript",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "javascript",
  json: "json",
  jsonc: "json",
  json5: "json",
  html: "xml",
  htm: "xml",
  xhtml: "xml",
  xml: "xml",
  svg: "xml",
  xsl: "xml",
  plist: "xml",
  css: "css",
  scss: "scss",
  sass: "scss",
  less: "less",
  md: "markdown",
  mdx: "markdown",
  markdown: "markdown",
  py: "python",
  pyw: "python",
  rb: "ruby",
  php: "php",
  go: "go",
  rs: "rust",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  swift: "swift",
  c: "c",
  h: "c",
  cc: "cpp",
  cpp: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  hh: "cpp",
  hxx: "cpp",
  cs: "csharp",
  m: "objectivec",
  mm: "objectivec",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  fish: "bash",
  yaml: "yaml",
  yml: "yaml",
  toml: "ini",
  ini: "ini",
  cfg: "ini",
  conf: "ini",
  env: "ini",
  properties: "ini",
  sql: "sql",
  lua: "lua",
  pl: "perl",
  pm: "perl",
  r: "r",
  vb: "vbnet",
  diff: "diff",
  patch: "diff",
  graphql: "graphql",
  gql: "graphql",
  mk: "makefile",
  mak: "makefile",
  txt: "plaintext",
  text: "plaintext",
  log: "plaintext",
  csv: "plaintext",
  tsv: "plaintext",
};

const FILENAME_LANGUAGES: Record<string, string> = {
  dockerfile: "plaintext",
  makefile: "makefile",
  gnumakefile: "makefile",
  "cmakelists.txt": "plaintext",
  ".gitignore": "plaintext",
  ".gitattributes": "plaintext",
  ".dockerignore": "plaintext",
  ".npmrc": "ini",
  ".editorconfig": "ini",
  ".env": "ini",
};

const SHEBANG_LANGUAGES: { pattern: RegExp; language: string }[] = [
  { pattern: /\bnode\b|\bdeno\b|\bbun\b/, language: "javascript" },
  { pattern: /\bpython[0-9.]*\b/, language: "python" },
  { pattern: /\b(?:ba|z|fi)?sh\b/, language: "bash" },
  { pattern: /\bruby\b/, language: "ruby" },
  { pattern: /\bperl\b/, language: "perl" },
];

/** Files above this size are rendered as plain text; highlighting them is not worth the stall. */
const MAX_HIGHLIGHT_CHARS = 200_000;
const MAX_AUTO_DETECT_CHARS = 80_000;

export function languageForPath(path: string): string | null {
  const name = path.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  if (!name) return null;
  if (FILENAME_LANGUAGES[name]) return FILENAME_LANGUAGES[name];
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return null;
  return EXTENSION_LANGUAGES[name.slice(dot + 1)] ?? null;
}

function shebangLanguage(code: string): string | null {
  if (!code.startsWith("#!")) return null;
  const firstLine = code.slice(0, code.indexOf("\n") === -1 ? undefined : code.indexOf("\n"));
  return SHEBANG_LANGUAGES.find((entry) => entry.pattern.test(firstLine))?.language ?? null;
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export interface HighlightedCode {
  html: string;
  language: string;
}

/** Highlight a file's contents for display; always returns escaped, render-ready HTML. */
export function highlightCode(code: string, path: string): HighlightedCode {
  if (!code) return { html: "", language: "" };
  if (code.length > MAX_HIGHLIGHT_CHARS) return { html: escapeHtml(code), language: "" };
  const known = languageForPath(path) ?? shebangLanguage(code);
  if (known && hljs.getLanguage(known)) {
    try {
      return { html: hljs.highlight(code, { language: known, ignoreIllegals: true }).value, language: known };
    } catch {
      return { html: escapeHtml(code), language: known };
    }
  }
  if (!known && code.length <= MAX_AUTO_DETECT_CHARS) {
    try {
      const auto = hljs.highlightAuto(code);
      return { html: auto.value, language: auto.language ?? "" };
    } catch {
      return { html: escapeHtml(code), language: "" };
    }
  }
  return { html: escapeHtml(code), language: known ?? "" };
}
