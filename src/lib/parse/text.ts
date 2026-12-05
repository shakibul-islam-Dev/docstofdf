import type { BookDocument, SourceRef } from "@/lib/document";
import { parseHtmlToBook } from "./html";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Converts plain text to a simple HTML structure.
 * - Lines starting with # / ## / ### become headings (lightweight markdown support).
 * - Blank lines separate paragraphs.
 */
export function parseTextToBook(input: {
  text: string;
  source: SourceRef;
  fallbackTitle?: string;
  boldDefinitions?: boolean;
}): BookDocument {
  const normalized = input.text.replace(/\r\n?/g, "\n").trim();
  const lines = normalized.split("\n");
  const blocks: string[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    const text = paragraph.join(" ").trim();
    if (text) blocks.push(`<p>${escapeHtml(text)}</p>`);
    paragraph = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      flushParagraph();
      const level = headingMatch[1].length;
      blocks.push(`<h${level}>${escapeHtml(headingMatch[2].trim())}</h${level}>`);
      continue;
    }

    // Bullet list items.
    const bullet = trimmed.match(/^[-*]\s+(.*)$/);
    if (bullet) {
      flushParagraph();
      // Simple handling: collect consecutive bullets into a list.
      const prev = blocks[blocks.length - 1];
      if (prev && prev.endsWith("</ul>")) {
        blocks[blocks.length - 1] = prev.slice(0, -5) + `<li>${escapeHtml(bullet[1].trim())}</li></ul>`;
      } else {
        blocks.push(`<ul><li>${escapeHtml(bullet[1].trim())}</li></ul>`);
      }
      continue;
    }

    paragraph.push(trimmed);
  }
  flushParagraph();

  const html = blocks.join("\n");
  return parseHtmlToBook({
    html,
    source: input.source,
    fallbackTitle: input.fallbackTitle || input.source.label,
    boldDefinitions: input.boldDefinitions,
  });
}
