import { marked } from "marked";
import type { BookDocument, SourceRef } from "@/lib/document";
import { parseHtmlToBook } from "./html";

export function parseMarkdownToBook(input: {
  markdown: string;
  source: SourceRef;
  fallbackTitle?: string;
  boldDefinitions?: boolean;
}): BookDocument {
  const html = marked.parse(input.markdown, {
    async: false,
    gfm: true,
    breaks: false,
  }) as string;

  return parseHtmlToBook({
    html,
    source: input.source,
    fallbackTitle: input.fallbackTitle || input.source.label,
    boldDefinitions: input.boldDefinitions,
  });
}
