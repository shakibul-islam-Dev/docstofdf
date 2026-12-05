export type SourceKind = "url" | "html" | "markdown" | "text" | "file";

export interface SourceRef {
  kind: SourceKind;
  label: string;
  origin?: string;
}

export interface DocumentSection {
  id: string;
  title: string;
  level: number; // 1 = chapter, 2 = subchapter, etc.
  /** Sanitized HTML content for the section body. */
  html: string;
}

export interface BookDocument {
  title: string;
  subtitle?: string;
  author?: string;
  source: SourceRef;
  generatedAt: string;
  sections: DocumentSection[];
  /** Full sanitized HTML content when section splitting is not possible. */
  bodyHtml: string;
  /** Plain-text word count estimate. */
  wordCount: number;
  /** Target language code when the book was translated. */
  translatedTo?: string;
  /** Source language code (or detected language) when the book was translated. */
  translatedFrom?: string;
}

export type CodeThemeId =
  | "original"
  | "dark-plus"
  | "light-plus"
  | "monokai"
  | "dracula"
  | "github-dark"
  | "github-light"
  | "nord"
  | "one-dark-pro"
  | "tokyo-night"
  | "solarized-dark";

export interface BookSettings {
  template: "classic-technical";
  pageSize: "A4" | "A5" | "Letter";
  marginMm: number;
  showToc: boolean;
  showPageNumbers: boolean;
  showSource: boolean;

  /** Text / prose typography. "original" uses a sensible book fallback. */
  textFont: string;
  textFontSize: number;
  textFontWeight: number;
  textLineHeight: number;
  paragraphSpacing: number;

  /** Code typography. Independent from prose. "original" uses a neutral fallback. */
  codeTheme: CodeThemeId;
  codeFont: string;
  codeFontSize: number;
  codeFontWeight: number;
  codeLineHeight: number;
  codeLineNumbers: boolean;

  /** Content emphasis features. */
  boldDefinitions: boolean;
  includeInterviewQuestions: boolean;

  /** Translation via google-translate-api-x. Empty string disables it. */
  translateTo: string;
  /** Source language code. Empty string lets Google auto-detect. */
  translateFrom: string;
}

export const DEFAULT_BOOK_SETTINGS: BookSettings = {
  template: "classic-technical",
  pageSize: "A4",
  marginMm: 20,
  showToc: true,
  showPageNumbers: true,
  showSource: true,

  textFont: "original",
  textFontSize: 11,
  textFontWeight: 400,
  textLineHeight: 1.7,
  paragraphSpacing: 12,

  codeTheme: "original",
  codeFont: "original",
  codeFontSize: 9.5,
  codeFontWeight: 400,
  codeLineHeight: 1.6,
  codeLineNumbers: false,

  boldDefinitions: true,
  includeInterviewQuestions: true,

  translateTo: "",
  translateFrom: "",
};
