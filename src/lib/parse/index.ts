import type { BookDocument, SourceRef } from "@/lib/document";
import { parseHtmlToBook } from "./html";
import { parseMarkdownToBook } from "./markdown";
import { parseTextToBook } from "./text";

export type InputFormat = "html" | "markdown" | "text";

export function detectFormatFromName(name: string): InputFormat {
  const lower = name.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "markdown";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "html";
  if (lower.endsWith(".txt")) return "text";
  return "text";
}

export function parseContentToBook(input: {
  content: string;
  format: InputFormat;
  source: SourceRef;
  fallbackTitle?: string;
  boldDefinitions?: boolean;
}): BookDocument {
  switch (input.format) {
    case "markdown":
      return parseMarkdownToBook({
        markdown: input.content,
        source: input.source,
        fallbackTitle: input.fallbackTitle,
        boldDefinitions: input.boldDefinitions,
      });
    case "html":
      return parseHtmlToBook({
        html: input.content,
        source: input.source,
        fallbackTitle: input.fallbackTitle,
        boldDefinitions: input.boldDefinitions,
      });
    case "text":
    default:
      return parseTextToBook({
        text: input.content,
        source: input.source,
        fallbackTitle: input.fallbackTitle,
        boldDefinitions: input.boldDefinitions,
      });
  }
}

export function formatLabel(format: InputFormat): string {
  switch (format) {
    case "markdown":
      return "Markdown";
    case "html":
      return "HTML";
    case "text":
      return "Plain text";
    default:
      return "Text";
  }
}
