import type { CodeThemeId } from "./document";

export interface FontOption {
  id: string;
  name: string;
  stack: string;
  /** Google Fonts family name when the font is available there. */
  googleFamily?: string;
}

export const TEXT_FONT_OPTIONS: FontOption[] = [
  {
    id: "original",
    name: "Original / book fallback",
    stack: "Georgia, 'Times New Roman', Times, serif",
  },
  { id: "georgia", name: "Georgia", stack: "Georgia, 'Times New Roman', Times, serif" },
  { id: "palatino", name: "Palatino", stack: "Palatino, 'Palatino Linotype', 'Book Antiqua', serif" },
  { id: "times", name: "Times New Roman", stack: "'Times New Roman', Times, serif" },
  {
    id: "inter",
    name: "Inter",
    stack: "Inter, 'Segoe UI', ui-sans-serif, system-ui, sans-serif",
    googleFamily: "Inter",
  },
  {
    id: "source-sans",
    name: "Source Sans 3",
    stack: "'Source Sans 3', 'Source Sans Pro', 'Segoe UI', system-ui, sans-serif",
    googleFamily: "Source Sans 3",
  },
  {
    id: "ibm-plex-sans",
    name: "IBM Plex Sans",
    stack: "'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif",
    googleFamily: "IBM Plex Sans",
  },
  {
    id: "system",
    name: "System sans-serif",
    stack: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  },
];

export const CODE_FONT_OPTIONS: FontOption[] = [
  {
    id: "original",
    name: "Original / mono fallback",
    stack: "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  },
  {
    id: "jetbrains-mono",
    name: "JetBrains Mono",
    stack: "'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace",
    googleFamily: "JetBrains Mono",
  },
  {
    id: "fira-code",
    name: "Fira Code",
    stack: "'Fira Code', ui-monospace, Menlo, Consolas, monospace",
    googleFamily: "Fira Code",
  },
  {
    id: "cascadia-code",
    name: "Cascadia Code",
    stack: "'Cascadia Code', 'Cascadia Mono', ui-monospace, Consolas, monospace",
  },
  {
    id: "source-code-pro",
    name: "Source Code Pro",
    stack: "'Source Code Pro', ui-monospace, Menlo, Consolas, monospace",
    googleFamily: "Source Code Pro",
  },
  {
    id: "ibm-plex-mono",
    name: "IBM Plex Mono",
    stack: "'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace",
    googleFamily: "IBM Plex Mono",
  },
];

export function fontStack(options: FontOption[], id: string): string {
  return options.find((o) => o.id === id)?.stack ?? options[0].stack;
}

export function googleFontsUrl(...ids: Array<string | undefined>): string | null {
  const families = new Set<string>();
  for (const id of ids) {
    if (!id) continue;
    const match = [...TEXT_FONT_OPTIONS, ...CODE_FONT_OPTIONS].find((f) => f.id === id);
    if (match?.googleFamily) families.add(match.googleFamily);
  }
  if (families.size === 0) return null;
  const params = [...families]
    .map((family) => `family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@400;500;600;700`)
    .join("&");
  return `https://fonts.googleapis.com/css2?${params}&display=swap`;
}

export interface CodeTheme {
  id: CodeThemeId;
  name: string;
  background: string;
  text: string;
  keyword: string;
  string: string;
  comment: string;
  number: string;
  function: string;
  punctuation: string;
  variable: string;
  meta: string;
}

export const CODE_THEMES: CodeTheme[] = [
  {
    id: "original",
    name: "Original / neutral fallback",
    background: "#f6f5f2",
    text: "#2b2a28",
    keyword: "#7a3e9d",
    string: "#2f6f3e",
    comment: "#8a857c",
    number: "#a25a1a",
    function: "#2b5f8a",
    punctuation: "#5a5854",
    variable: "#8a4b1f",
    meta: "#6b6760",
  },
  {
    id: "dark-plus",
    name: "VS Code Dark+",
    background: "#1e1e1e",
    text: "#d4d4d4",
    keyword: "#569cd6",
    string: "#ce9178",
    comment: "#6a9955",
    number: "#b5cea8",
    function: "#dcdcaa",
    punctuation: "#d4d4d4",
    variable: "#9cdcfe",
    meta: "#c586c0",
  },
  {
    id: "light-plus",
    name: "VS Code Light+",
    background: "#f6f6f6",
    text: "#1f1f1f",
    keyword: "#0000ff",
    string: "#a31515",
    comment: "#008000",
    number: "#098658",
    function: "#795e26",
    punctuation: "#3b3b3b",
    variable: "#001080",
    meta: "#af00db",
  },
  {
    id: "monokai",
    name: "Monokai",
    background: "#272822",
    text: "#f8f8f2",
    keyword: "#f92672",
    string: "#e6db74",
    comment: "#75715e",
    number: "#ae81ff",
    function: "#a6e22e",
    punctuation: "#f8f8f2",
    variable: "#fd971f",
    meta: "#ae81ff",
  },
  {
    id: "dracula",
    name: "Dracula",
    background: "#282a36",
    text: "#f8f8f2",
    keyword: "#ff79c6",
    string: "#f1fa8c",
    comment: "#6272a4",
    number: "#bd93f9",
    function: "#50fa7b",
    punctuation: "#f8f8f2",
    variable: "#8be9fd",
    meta: "#ffb86c",
  },
  {
    id: "github-dark",
    name: "GitHub Dark",
    background: "#0d1117",
    text: "#c9d1d9",
    keyword: "#ff7b72",
    string: "#a5d6ff",
    comment: "#8b949e",
    number: "#79c0ff",
    function: "#d2a8ff",
    punctuation: "#c9d1d9",
    variable: "#ffa657",
    meta: "#ffa657",
  },
  {
    id: "github-light",
    name: "GitHub Light",
    background: "#f6f8fa",
    text: "#24292f",
    keyword: "#cf222e",
    string: "#0a3069",
    comment: "#6e7781",
    number: "#0550ae",
    function: "#8250df",
    punctuation: "#24292f",
    variable: "#953800",
    meta: "#953800",
  },
  {
    id: "nord",
    name: "Nord",
    background: "#2e3440",
    text: "#d8dee9",
    keyword: "#81a1c1",
    string: "#a3be8c",
    comment: "#616e88",
    number: "#b48ead",
    function: "#88c0d0",
    punctuation: "#eceff4",
    variable: "#8fbcbb",
    meta: "#b48ead",
  },
  {
    id: "one-dark-pro",
    name: "One Dark Pro",
    background: "#282c34",
    text: "#abb2bf",
    keyword: "#c678dd",
    string: "#98c379",
    comment: "#5c6370",
    number: "#d19a66",
    function: "#61afef",
    punctuation: "#abb2bf",
    variable: "#e06c75",
    meta: "#e5c07b",
  },
  {
    id: "tokyo-night",
    name: "Tokyo Night",
    background: "#1a1b26",
    text: "#a9b1d6",
    keyword: "#bb9af7",
    string: "#9ece6a",
    comment: "#565f89",
    number: "#ff9e64",
    function: "#7aa2f7",
    punctuation: "#89ddff",
    variable: "#c0caf5",
    meta: "#e0af68",
  },
  {
    id: "solarized-dark",
    name: "Solarized Dark",
    background: "#002b36",
    text: "#93a1a1",
    keyword: "#859900",
    string: "#2aa198",
    comment: "#586e75",
    number: "#d33682",
    function: "#268bd2",
    punctuation: "#93a1a1",
    variable: "#b58900",
    meta: "#cb4b16",
  },
];

export function codeThemeById(id: CodeThemeId): CodeTheme {
  return CODE_THEMES.find((t) => t.id === id) ?? CODE_THEMES[0];
}

/** CSS for code blocks plus common Prism/Shiki token classes. */
export function codeThemeCss(id: CodeThemeId): string {
  const t = codeThemeById(id);
  return `
.book-section-body pre { background: ${t.background} !important; color: ${t.text} !important; border-color: ${t.background}; }
.book-section-body pre code { color: ${t.text} !important; }
.book-section-body pre .token.keyword,
.book-section-body pre .token.selector,
.book-section-body pre .token.builtin,
.book-section-body pre .keyword,
.book-section-body pre .hljs-keyword { color: ${t.keyword}; }
.book-section-body pre .token.string,
.book-section-body pre .token.attr-value,
.book-section-body pre .string,
.book-section-body pre .hljs-string { color: ${t.string}; }
.book-section-body pre .token.comment,
.book-section-body pre .token.prolog,
.book-section-body pre .token.doctype,
.book-section-body pre .comment,
.book-section-body pre .hljs-comment { color: ${t.comment}; }
.book-section-body pre .token.number,
.book-section-body pre .token.boolean,
.book-section-body pre .number,
.book-section-body pre .hljs-number { color: ${t.number}; }
.book-section-body pre .token.function,
.book-section-body pre .token.class-name,
.book-section-body pre .function,
.book-section-body pre .hljs-title { color: ${t.function}; }
.book-section-body pre .token.punctuation,
.book-section-body pre .token.operator,
.book-section-body pre .punctuation { color: ${t.punctuation}; }
.book-section-body pre .token.variable,
.book-section-body pre .token.property,
.book-section-body pre .token.tag,
.book-section-body pre .token.attr-name,
.book-section-body pre .hljs-variable { color: ${t.variable}; }
.book-section-body pre .token.meta,
.book-section-body pre .token.annotation { color: ${t.meta}; }
.book-section-body code:not(pre code) { background: ${t.background}; color: ${t.text} !important; }
`;
}
