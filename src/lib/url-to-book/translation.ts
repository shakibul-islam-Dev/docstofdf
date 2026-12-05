import * as cheerio from "cheerio";
import translate from "google-translate-api-x";
import type { ScrapedChapter } from "./types";

const CODE_SELECTOR = "pre, code, script, style, kbd, samp";
const MAX_TEXT_CHARS = 4_500;
const MAX_CHUNK_CHARS = 6_000;
const MAX_CHUNK_ITEMS = 12;
const RETRY_DELAYS = [700, 1_500, 3_000];
const REGIONAL_TLDS = ["com", "co.uk", "com.au"];

interface TextRef {
  node: { data?: string };
  original: string;
  start: number;
  partCount: number;
}

interface AttributeRef {
  element: { attribs?: Record<string, string> };
  attribute: "alt" | "title";
  start: number;
  partCount: number;
}

export interface TranslationChunkProgress {
  translatedChunks: number;
  totalChunks: number;
  currentItem: string;
}

async function translateChunk(
  chunk: string[],
  options: { target: string; source?: string },
): Promise<Array<{ text: string }>> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    try {
      return (await translate(chunk, {
        from: options.source || "auto",
        to: options.target,
        forceFrom: !!options.source,
        forceTo: true,
        forceBatch: true,
        fallbackBatch: true,
        rejectOnPartialFail: true,
        tld: process.env.GOOGLE_TRANSLATE_TLD?.trim() || REGIONAL_TLDS[attempt % REGIONAL_TLDS.length],
      })) as Array<{ text: string }>;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (!/(?:429|403|503|rate.?limit|too many requests)/i.test(message) || attempt === RETRY_DELAYS.length) break;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS[attempt]));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Translation failed.");
}

export function splitTranslationText(text: string): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > MAX_TEXT_CHARS) {
    let cut = rest.lastIndexOf(" ", MAX_TEXT_CHARS);
    if (cut < MAX_TEXT_CHARS * 0.5) cut = MAX_TEXT_CHARS;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export function chunkTranslationInputs(inputs: string[]): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [];
  let length = 0;
  for (const input of inputs) {
    if (current.length && (current.length >= MAX_CHUNK_ITEMS || length + input.length > MAX_CHUNK_CHARS)) {
      chunks.push(current);
      current = [];
      length = 0;
    }
    current.push(input);
    length += input.length;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

function prepareChapter(chapter: ScrapedChapter): {
  $: cheerio.CheerioAPI;
  root: cheerio.Cheerio<never>;
  inputs: string[];
  texts: TextRef[];
  attributes: AttributeRef[];
} {
  const $ = cheerio.load(`<div id="translate-root">${chapter.html}</div>`);
  const root = $("#translate-root") as unknown as cheerio.Cheerio<never>;
  const inputs = [chapter.title];
  const texts: TextRef[] = [];
  const attributes: AttributeRef[] = [];

  function walk(node: unknown): void {
    if (!node || typeof node !== "object") return;
    const raw = node as { type?: string; data?: string; children?: unknown[]; attribs?: Record<string, string> };
    if (raw.type === "text") {
      const original = raw.data ?? "";
      const trimmed = original.trim();
      if (!trimmed || $(node as never).parent().closest(CODE_SELECTOR).length) return;
      const pieces = splitTranslationText(trimmed);
      texts.push({ node: raw, original, start: inputs.length, partCount: pieces.length });
      inputs.push(...pieces);
      return;
    }
    if (raw.type === "tag" && !$(node as never).closest(CODE_SELECTOR).length) {
      const element = node as { attribs?: Record<string, string> };
      for (const attribute of ["alt", "title"] as const) {
        const value = raw.attribs?.[attribute]?.trim();
        if (!value) continue;
        const pieces = splitTranslationText(value);
        attributes.push({ element, attribute, start: inputs.length, partCount: pieces.length });
        inputs.push(...pieces);
      }
    }
    for (const child of raw.children ?? []) walk(child);
  }
  walk(root.get(0));
  return { $, root, inputs, texts, attributes };
}

export function countChapterTranslationChunks(chapter: ScrapedChapter): number {
  return chunkTranslationInputs(prepareChapter(chapter).inputs).length;
}

export async function translateChapter(
  chapter: ScrapedChapter,
  options: { target: string; source?: string },
  onProgress: (progress: TranslationChunkProgress) => void,
  translatedChunksBefore = 0,
  totalChunks = 0,
): Promise<ScrapedChapter> {
  const prepared = prepareChapter(chapter);
  const chunks = chunkTranslationInputs(prepared.inputs);
  const translations: string[] = [];
  let translatedChunks = translatedChunksBefore;

  for (const [chunkIndex, chunk] of chunks.entries()) {
    onProgress({
      translatedChunks,
      totalChunks,
      currentItem: `Translating ${chapter.title} (${chunkIndex + 1}/${chunks.length})`,
    });
    const results = await translateChunk(chunk, options);
    if (!Array.isArray(results) || results.length !== chunk.length) {
      throw new Error("Google Translate returned an incomplete translation chunk.");
    }
    for (let index = 0; index < results.length; index++) {
      const translated = results[index]?.text?.trim();
      translations.push(translated || chunk[index]);
    }
    translatedChunks++;
    onProgress({
      translatedChunks,
      totalChunks,
      currentItem: `${chapter.title} (${chunkIndex + 1}/${chunks.length})`,
    });
  }

  chapter.title = translations[0]?.trim() || chapter.title;
  for (const ref of prepared.texts) {
    const translated = translations.slice(ref.start, ref.start + ref.partCount).join(" ").trim();
    if (translated) {
      const leading = ref.original.match(/^\s*/)?.[0] ?? "";
      const trailing = ref.original.match(/\s*$/)?.[0] ?? "";
      ref.node.data = `${leading}${translated}${trailing}`;
    }
  }
  for (const ref of prepared.attributes) {
    const translated = translations.slice(ref.start, ref.start + ref.partCount).join(" ").trim();
    if (translated && ref.element.attribs) ref.element.attribs[ref.attribute] = translated;
  }
  chapter.html = prepared.root.html() ?? chapter.html;
  return chapter;
}
