import * as cheerio from "cheerio";
import type { DiscoveredChapter, ScrapedChapter } from "./types";

const FETCH_TIMEOUT_MS = 15_000;
const MAX_HTML_BYTES = 3_000_000;

interface FetchResult {
  html: string;
  finalUrl: URL;
  contentType: string;
}

interface CrawlerOptions {
  startUrl: string;
  seedUrls: string[];
  maxPages: number | null;
  concurrency: number;
  onProgress?: (scrapedPages: number, totalPages: number, currentUrl: string) => void;
  onChapter: (chapter: ScrapedChapter, index: number) => Promise<void>;
}

export interface CrawlResult {
  chapters: Omit<ScrapedChapter, "html">[];
  discoveredCount: number;
  failedPages: string[];
  truncated: boolean;
}

function isPrivateHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) return true;

  const ipv4 = host.match(/^(\d{1,3}\.){3}\d{1,3}$/);
  if (ipv4) {
    const parts = host.split(".").map(Number);
    if (parts.some((part) => part > 255)) return true;
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (host.startsWith("[") && (host.startsWith("[::1") || host.startsWith("[fc") || host.startsWith("[fd"))) return true;
  return false;
}

export function validateAndNormalizeUrl(raw: string): URL {
  let value = raw.trim();
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP(S) URLs are allowed.");
  if (isPrivateHostname(url.hostname)) throw new Error("Private and local URLs are not allowed.");
  url.hash = "";
  return url;
}

async function fetchHtml(url: URL, retries = 2): Promise<FetchResult> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url.toString(), {
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "user-agent": "DocuBook URL-to-Book/1.0",
          accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const finalUrl = validateAndNormalizeUrl(response.url || url.toString());
      if (finalUrl.origin !== url.origin) throw new Error("Redirected outside the starting origin.");
      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      const text = await readLimited(response, MAX_HTML_BYTES);
      return { html: text, finalUrl, contentType };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await delay(350 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Failed to fetch page.");
}

async function readLimited(response: Response, limit: number): Promise<string> {
  if (!response.body) return response.text();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error("Page exceeds the 3 MB safety limit.");
      }
      chunks.push(value);
    }
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(output);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function basePathScope(startUrl: URL): string {
  if (startUrl.pathname === "/") return "/";
  if (startUrl.pathname.endsWith("/")) return startUrl.pathname;
  if (/\.[a-z0-9]{1,8}$/i.test(startUrl.pathname)) {
    const directory = startUrl.pathname.slice(0, startUrl.pathname.lastIndexOf("/") + 1);
    return directory || "/";
  }
  return `${startUrl.pathname}/`;
}

function normalizeScopeUrl(raw: string, pageUrl: URL, startUrl: URL): URL | null {
  try {
    if (/^(mailto|javascript|tel):/i.test(raw)) return null;
    const url = new URL(raw, pageUrl);
    url.hash = "";
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.origin !== startUrl.origin) return null;
    if (isPrivateHostname(url.hostname)) return null;
    if (/\.(zip|pdf|png|jpe?g|gif|svg|webp|ico|css|js|mjs|json|xml|mp4|mp3|woff2?|ttf|eot)(\?|$)/i.test(url.pathname)) return null;
    if (/(?:\/(?:login|logout|signin|signout|signup|register|auth|account|cart|checkout)\b)/i.test(url.pathname)) return null;

    const scope = basePathScope(startUrl);
    if (scope !== "/" && url.pathname !== scope.slice(0, -1) && !url.pathname.startsWith(scope)) return null;
    return url;
  } catch {
    return null;
  }
}

export function normalizeScopedUrl(raw: string, pageUrl: URL, startUrl: URL): URL | null {
  return normalizeScopeUrl(raw, pageUrl, startUrl);
}

function cleanTitle($: cheerio.CheerioAPI, fallback: string): string {
  return (
    $("meta[property='og:title']").attr("content") ||
    $("h1").first().text() ||
    $("title").text() ||
    fallback
  ).replace(/\s+/g, " ").trim().slice(0, 160);
}

function pageLabel(url: URL): string {
  const last = url.pathname.split("/").filter(Boolean).pop();
  return last ? decodeURIComponent(last).replace(/[-_]+/g, " ").replace(/\.\w+$/, "").replace(/\b\w/g, (value) => value.toUpperCase()) : url.hostname;
}

function extractDiscovered(pageUrl: URL, scopeUrl: URL, html: string): DiscoveredChapter[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const result: DiscoveredChapter[] = [];
  const startTitle = cleanTitle($, pageLabel(pageUrl));

  const add = (rawUrl: string, title: string, source: DiscoveredChapter["source"], depth: number) => {
    const url = normalizeScopeUrl(rawUrl, pageUrl, scopeUrl);
    if (!url) return;
    const key = url.toString();
    if (seen.has(key)) return;
    seen.add(key);
    result.push({ url: key, title: title.replace(/\s+/g, " ").trim().slice(0, 140) || pageLabel(url), depth, source });
  };

  add(pageUrl.toString(), startTitle, "start", 0);

  const sidebarSelectors = [
    "nav[aria-label*='sidebar' i]",
    "nav[aria-label*='docs' i]",
    "aside nav",
    ".sidebar",
    ".theme-doc-sidebar-container",
    ".VPSidebar",
    ".md-sidebar--primary",
    ".nextra-sidebar",
  ];
  let sidebarCount = 0;
  for (const selector of sidebarSelectors) {
    const container = $(selector).first();
    if (!container.length) continue;
    container.find("a[href]").each((_, element) => {
      const href = $(element).attr("href");
      if (!href) return;
      const title = $(element).text();
      let depth = 0;
      let parent = $(element).parent();
      while (parent.length && parent.get(0) !== container.get(0)) {
        const node = parent.get(0) as unknown as { tagName?: string };
        if (["UL", "OL"].includes(node.tagName?.toUpperCase() || "")) depth++;
        parent = parent.parent();
      }
      add(href, title, "sidebar", Math.min(4, Math.max(0, depth - 1)));
      sidebarCount++;
    });
  }

  if (sidebarCount < 2) {
    $("nav a[href], aside a[href], [role='navigation'] a[href], [role='toc'] a[href]").each((_, element) => {
      const href = $(element).attr("href");
      if (!href) return;
      add(href, $(element).text(), "nav", 0);
    });
  }

  if (result.length < 3) {
    $("main a[href], article a[href], [role='main'] a[href]").each((_, element) => {
      const href = $(element).attr("href");
      if (!href) return;
      add(href, $(element).text(), "link", 0);
    });
  }

  return result;
}

function extractMainContent($: cheerio.CheerioAPI, pageUrl: URL): { title: string; html: string } {
  const title = cleanTitle($, pageLabel(pageUrl));
  const selectors = ["main", "article", "[role='main']", ".content", ".markdown", ".post", "body"];

  for (const selector of selectors) {
    const root = $(selector).first();
    if (!root.length) continue;
    root.find([
      "nav", "header", "footer", "aside", "[role='navigation']", "[role='banner']",
      "[role='complementary']", "script", "style", "noscript", "iframe",
      ".sidebar", ".nav", ".navbar", ".menu", ".ads", ".advertisement",
      ".cookie", ".popup", ".modal", ".newsletter", ".social", ".share",
    ].join(",")).remove();

    root.find("a[href]").each((_, element) => {
      const href = $(element).attr("href");
      if (href) $(element).attr("href", new URL(href, pageUrl).href);
    });
    root.find("img[src]").each((_, element) => {
      const src = $(element).attr("src");
      if (src) $(element).attr("src", new URL(src, pageUrl).href);
    });
    root.find("img[srcset]").each((_, element) => {
      const srcset = $(element).attr("srcset");
      if (srcset) {
        $(element).attr("srcset", srcset.split(",").map((entry) => {
          const [src, size] = entry.trim().split(/\s+/);
          if (!src) return entry;
          return `${new URL(src, pageUrl).href}${size ? ` ${size}` : ""}`;
        }).join(", "));
      }
    });

    const html = root.html()?.trim();
    if (html && cheerio.load(html).text().replace(/\s+/g, " ").trim().length > 40) {
      return { title, html };
    }
  }

  return { title, html: "" };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const output = new Array<R>(items.length);
  let cursor = 0;
  async function run(): Promise<void> {
    while (cursor < items.length) {
      const index = cursor++;
      output[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, run));
  return output;
}

export async function crawlUrlToBook(options: CrawlerOptions): Promise<CrawlResult> {
  const startUrl = validateAndNormalizeUrl(options.startUrl);
  const initial = await fetchHtml(startUrl);
  const firstWave = extractDiscovered(initial.finalUrl, startUrl, initial.html);
  const discovered = new Map<string, DiscoveredChapter>();
  const queue: DiscoveredChapter[] = [];
  const addDiscovered = (chapter: DiscoveredChapter) => {
    if (discovered.has(chapter.url)) return;
    discovered.set(chapter.url, chapter);
    queue.push(chapter);
  };
  if (firstWave[0]) addDiscovered(firstWave[0]);
  for (const rawUrl of options.seedUrls) {
    const normalized = normalizeScopeUrl(rawUrl, startUrl, startUrl);
    if (!normalized) continue;
    addDiscovered({
      url: normalized.toString(),
      title: pageLabel(normalized),
      depth: 0,
      source: "link",
    });
  }
  for (const chapter of firstWave.slice(1)) addDiscovered(chapter);

  const chapterMetadata: Omit<ScrapedChapter, "html">[] = [];
  const failedPages: string[] = [];
  let scrapedPages = 0;
  let cursor = 0;
  const batchSize = 12;
  const maxPages = options.maxPages;
  let truncated = false;

  while (cursor < queue.length) {
    if (maxPages !== null && cursor >= maxPages) {
      truncated = true;
      break;
    }

    const end = Math.min(queue.length, cursor + batchSize, maxPages ?? Number.MAX_SAFE_INTEGER);
    const batch = queue.slice(cursor, end);
    const batchResults = await mapWithConcurrency(
      batch,
      Math.min(3, Math.max(1, options.concurrency)),
      async (chapter) => {
        try {
          const result = await fetchHtml(new URL(chapter.url));
          const $ = cheerio.load(result.html);
          const content = extractMainContent($, result.finalUrl);
          return {
            chapter,
            result: content.html
              ? {
                  url: result.finalUrl.toString(),
                  title: content.title || chapter.title,
                  html: content.html,
                  depth: chapter.depth,
                } satisfies ScrapedChapter
              : null,
            links: extractDiscovered(result.finalUrl, startUrl, result.html).slice(1),
            error: null as string | null,
          };
        } catch (error) {
          return {
            chapter,
            result: null,
            links: [],
            error: error instanceof Error ? error.message : "Page could not be scraped.",
          };
        }
      },
    );

    for (const item of batchResults) {
      if (item.result) {
        const index = chapterMetadata.length;
        chapterMetadata.push({
          url: item.result.url,
          title: item.result.title,
          depth: item.result.depth,
        });
        await options.onChapter(item.result, index);
      } else {
        failedPages.push(`${item.chapter.url}${item.error ? ` (${item.error})` : ""}`);
      }

      for (const link of item.links) {
        const normalized = normalizeScopeUrl(link.url, new URL(item.chapter.url), startUrl);
        if (!normalized || discovered.has(normalized.toString())) continue;
        addDiscovered({ ...link, url: normalized.toString() });
      }

      scrapedPages++;
      const progressTotal = maxPages === null ? queue.length : Math.min(queue.length, maxPages);
      options.onProgress?.(scrapedPages, progressTotal, item.chapter.url);
    }
    cursor += batch.length;
  }

  return {
    chapters: chapterMetadata,
    discoveredCount: discovered.size,
    failedPages,
    truncated,
  };
}
