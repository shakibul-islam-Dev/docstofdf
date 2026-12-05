import * as cheerio from "cheerio";
import translate from "google-translate-api-x";
import type { BookDocument, DocumentSection } from "./document";
import { sanitizeHtml, stripTags } from "./parse/sanitize";

// The free Google Translate endpoints accept multiple strings per batch.
// Keep requests modest so a single oversized segment cannot fail a whole book.
const MAX_SEGMENTS_PER_REQUEST = 12;
const MAX_CHARS_PER_REQUEST = 6_000;
const MAX_SINGLE_TEXT_CHARS = 4_500;
const RETRY_DELAYS_MS = [800, 1_600, 3_200];
const TLD_FALLBACKS = ["com", "co.uk", "com.au"];

const VERBATIM_SELECTOR = "pre, code, script, style, kbd, samp";

export interface TranslateBookOptions {
  target: string;
  source?: string;
}

interface TranslationBatchResult {
  translations: string[];
  detectedSourceLanguage?: string;
}

interface TextNode {
  type?: string;
  data?: string;
}

interface PendingText {
  node: TextNode;
  original: string;
  leading: string;
  trailing: string;
  start: number;
  partCount: number;
}

interface PendingAttribute {
  element: { attribs?: Record<string, string> };
  attribute: "alt" | "title";
  original: string;
  start: number;
  partCount: number;
}

interface PreparedSection {
  $: cheerio.CheerioAPI;
  root: cheerio.Cheerio<never>;
  inputs: string[];
  pending: PendingText[];
  pendingAttributes: PendingAttribute[];
}

function readTld(): string | undefined {
  const value = process.env.GOOGLE_TRANSLATE_TLD?.trim();
  return value && /^[a-z.]{2,12}$/i.test(value) ? value : undefined;
}

/**
 * Split very long text on a sentence or word boundary so each segment stays
 * under Google Translate's per-string limit.
 */
function splitLongText(text: string, max: number): string[] {
  if (text.length <= max) return [text];

  const parts: string[] = [];
  let remaining = text;

  while (remaining.length > max) {
    let cut = remaining.lastIndexOf(" ", max);
    const sentence = Math.max(
      remaining.lastIndexOf(". ", max),
      remaining.lastIndexOf("! ", max),
      remaining.lastIndexOf("? ", max),
      remaining.lastIndexOf("; ", max),
    );
    if (sentence > max * 0.5) cut = sentence + 1;
    if (cut < max * 0.5) cut = max;

    parts.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }

  if (remaining) parts.push(remaining);
  return parts;
}

function chunkTexts(texts: string[]): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [];
  let characters = 0;

  for (const text of texts) {
    if (
      current.length > 0 &&
      (current.length >= MAX_SEGMENTS_PER_REQUEST || characters + text.length > MAX_CHARS_PER_REQUEST)
    ) {
      chunks.push(current);
      current = [];
      characters = 0;
    }
    current.push(text);
    characters += text.length;
  }

  if (current.length > 0) chunks.push(current);
  return chunks;
}

function friendlyError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/too many requests|\b429\b|\b403\b|forbidden|rate.?limit/i.test(message)) {
    return new Error(
      "Google Translate rate-limited this book. Please wait a moment and try again, or set GOOGLE_TRANSLATE_TLD to another region.",
    );
  }
  return new Error(`Google Translate failed: ${message}`);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /too many requests|\b429\b|\b503\b|temporarily unavailable|rate.?limit/i.test(message);
}

async function translateBatchWithRetry(
  chunk: string[],
  options: TranslateBookOptions,
  tld: string | undefined,
): Promise<Array<{ text: string; from: { language: { iso: string } } }>> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      const regionalTld = tld || TLD_FALLBACKS[attempt % TLD_FALLBACKS.length];
      return (await translate(chunk, {
        from: options.source || "auto",
        to: options.target,
        forceFrom: !!options.source,
        forceTo: true,
        forceBatch: true,
        fallbackBatch: true,
        tld: regionalTld,
        rejectOnPartialFail: true,
      })) as Array<{ text: string; from: { language: { iso: string } } }>;
    } catch (error) {
      lastError = error;
      if (!isLimitError(error) || attempt === RETRY_DELAYS_MS.length) break;
      await delay(RETRY_DELAYS_MS[attempt] + Math.floor(Math.random() * 300));
    }
  }

  const results: Array<{ text: string; from: { language: { iso: string } } }> = [];
  for (const text of chunk) {
    let result: { text: string; from: { language: { iso: string } } } | undefined;
    let lastSingleError: unknown;

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
      try {
        result = (await translate(text, {
          from: options.source || "auto",
          to: options.target,
          forceFrom: !!options.source,
          forceTo: true,
          forceBatch: false,
          fallbackBatch: false,
          tld: tld || TLD_FALLBACKS[attempt % TLD_FALLBACKS.length],
        })) as { text: string; from: { language: { iso: string } } };
        break;
      } catch (error) {
        lastSingleError = error;
        if (!isLimitError(error) || attempt === RETRY_DELAYS_MS.length) break;
        await delay(RETRY_DELAYS_MS[attempt] + Math.floor(Math.random() * 300));
      }
    }

    if (!result) throw friendlyError(lastSingleError || lastError);
    results.push(result);
    await delay(90);
  }

  return results;
}

/** Translate a list of strings while preserving order and skipping blanks. */
async function translateBatch(
  texts: string[],
  options: TranslateBookOptions,
): Promise<TranslationBatchResult> {
  const output = [...texts];
  const indexes: number[] = [];
  const nonEmpty: string[] = [];

  texts.forEach((text, index) => {
    if (text && text.trim()) {
      indexes.push(index);
      nonEmpty.push(text);
    }
  });

  if (nonEmpty.length === 0) return { translations: output };

  const tld = readTld();
  let detectedSourceLanguage: string | undefined;
  let offset = 0;

  for (const chunk of chunkTexts(nonEmpty)) {
    let results;
    try {
      results = await translateBatchWithRetry(chunk, options, tld);
    } catch (error) {
      throw friendlyError(error);
    }

    if (!Array.isArray(results) || results.length !== chunk.length) {
      throw new Error("Google Translate returned an unexpected response.");
    }

    results.forEach((result, index) => {
      const translated = typeof result?.text === "string" ? result.text.trim() : "";
      output[indexes[offset + index]] = translated || chunk[index];
      if (!detectedSourceLanguage && result?.from?.language?.iso) {
        detectedSourceLanguage = result.from.language.iso;
      }
    });

    offset += chunk.length;
    if (offset < nonEmpty.length) await delay(250);
  }

  return { translations: output, detectedSourceLanguage };
}

function isInsideVerbatim($: cheerio.CheerioAPI, node: unknown): boolean {
  return $(node as never).parent().closest(VERBATIM_SELECTOR).length > 0;
}

/**
 * Collect every translatable text node in a section, leaving code-like elements
 * untouched. Only text is sent to Google; markup, attributes, links, and
 * syntax highlighting are never modified.
 */
function collectSectionText(
  $: cheerio.CheerioAPI,
  root: cheerio.Cheerio<never>,
  inputs: string[],
  pending: PendingText[],
  pendingAttributes: PendingAttribute[],
): void {
  function walk(node: unknown): void {
    if (!node || typeof node !== "object") return;
    const raw = node as { type?: string; data?: string; children?: unknown[]; attribs?: Record<string, string> };

    if (raw.type === "text") {
      const original = raw.data ?? "";
      if (!original.trim()) return;
      if (isInsideVerbatim($, node)) return;

      const leading = original.match(/^\s*/)?.[0] ?? "";
      const trailing = original.match(/\s*$/)?.[0] ?? "";
      const core = original.trim();
      const parts = splitLongText(core, MAX_SINGLE_TEXT_CHARS);

      pending.push({
        node: raw,
        original,
        leading,
        trailing,
        start: inputs.length,
        partCount: parts.length,
      });
      inputs.push(...parts);
      return;
    }

    if (raw.type === "tag") {
      const element = node as { attribs?: Record<string, string> };
      if (raw.attribs?.hidden !== undefined || raw.attribs?.["aria-hidden"] === "true") return;
      if (raw.attribs?.class?.match(/(?:visually-hidden|sr-only|screen-reader)/i)) return;

      for (const attribute of ["alt", "title"] as const) {
        const value = raw.attribs?.[attribute]?.trim();
        if (!value || value.length < 2 || isInsideVerbatim($, node)) continue;
        const parts = splitLongText(value, MAX_SINGLE_TEXT_CHARS);
        pendingAttributes.push({
          element,
          attribute,
          original: value,
          start: inputs.length,
          partCount: parts.length,
        });
        inputs.push(...parts);
      }
    }

    for (const child of raw.children ?? []) walk(child);
  }

  walk(root.get(0));
}

function countWords(text: string): number {
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderSectionBody(section: DocumentSection): string {
  const tag = section.level <= 1 ? "h1" : section.level === 2 ? "h2" : "h3";
  return `<${tag}>${escapeHtml(section.title)}</${tag}>${section.html}`;
}

/**
 * Translate the prose of a book using google-translate-api-x without touching
 * code blocks, inline code, links, or document structure.
 */
export async function translateBook(
  doc: BookDocument,
  options: TranslateBookOptions,
): Promise<BookDocument> {
  const prepared: PreparedSection[] = doc.sections.map((section) => {
    const $ = cheerio.load(`<div id="dbk-translate-root">${section.html}</div>`);
    const root = $("#dbk-translate-root") as unknown as cheerio.Cheerio<never>;
    const inputs: string[] = [];
    const pending: PendingText[] = [];
    const pendingAttributes: PendingAttribute[] = [];
    collectSectionText($, root, inputs, pending, pendingAttributes);
    return { $, root, inputs, pending, pendingAttributes };
  });

  const titleInputs = [doc.title, doc.subtitle ?? "", ...doc.sections.map((section) => section.title)];
  const bodyInputs = prepared.flatMap((section) => section.inputs);

  let bodyOffset = 0;
  for (const section of prepared) {
    for (const text of section.pending) {
      text.start += bodyOffset;
    }
    for (const attribute of section.pendingAttributes) {
      attribute.start += bodyOffset;
    }
    bodyOffset += section.inputs.length;
  }

  const titles = await translateBatch(titleInputs, options);
  const bodies = await translateBatch(bodyInputs, options);

  const sections: DocumentSection[] = doc.sections.map((section, index) => {
    const preparedSection = prepared[index];

    for (const text of preparedSection.pending) {
      const translated = bodies.translations
        .slice(text.start, text.start + text.partCount)
        .join(" ")
        .trim();
      if (translated) {
        text.node.data = `${text.leading}${translated}${text.trailing}`;
      } else {
        text.node.data = text.original;
      }
    }

    for (const attribute of preparedSection.pendingAttributes) {
      const translated = bodies.translations
        .slice(attribute.start, attribute.start + attribute.partCount)
        .join(" ")
        .trim();
      if (translated && attribute.element.attribs) {
        attribute.element.attribs[attribute.attribute] = translated;
      }
    }

    return {
      ...section,
      title: titles.translations[index + 2]?.trim() || section.title,
      html: sanitizeHtml(preparedSection.root.html() ?? section.html),
    };
  });

  const wordCount = sections.reduce(
    (total, section) => total + countWords(stripTags(section.html)) + countWords(section.title),
    0,
  );

  return {
    ...doc,
    title: titles.translations[0]?.trim() || doc.title,
    subtitle: doc.subtitle ? titles.translations[1]?.trim() || doc.subtitle : undefined,
    sections,
    bodyHtml: sections.map(renderSectionBody).join("\n"),
    wordCount,
    translatedTo: options.target,
    translatedFrom: options.source || bodies.detectedSourceLanguage || titles.detectedSourceLanguage,
  };
}
