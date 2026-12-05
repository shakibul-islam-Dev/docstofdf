import { NextResponse } from "next/server";
import * as cheerio from "cheerio";
import {
  fetchHtml,
  isLikelyJunkPage,
  MAX_PAGES_AUTO,
  MAX_PAGES_MANUAL,
  normalizeInputUrl,
  normalizePageUrl,
  pageLabelFromUrl,
} from "@/lib/url-utils";

interface DiscoveredPage {
  url: string;
  title: string;
  depth: number; // hierarchy depth in sidebar (0 = top)
  source: "start" | "sidebar" | "nav" | "link" | "sitemap";
  parentUrl?: string;
  section?: string;
}

type DomEl = { type?: string; tagName?: string; attribs?: Record<string, string> };

const JUNK_LINK_TEXT =
  /(?:code\s*practice|practice\s*(?:tool|problem|exercise)?|playground|faq\b|frequently asked|community|forum|discussion|video|watch now|developer tools?|devtools|about us|media kit|media|press|sponsor(?:ship|ed)?|newsletter|subscribe|article|blog|podcast|social media|career|job|shop|store|merchandise)/i;

const SIDEBAR_SELECTORS = [
  "nav[aria-label*='Sidebar' i]",
  "nav[aria-label*='Docs' i]",
  "nav[aria-label*='Documentation' i]",
  "aside nav",
  "aside[aria-label*='Sidebar' i]",
  ".theme-doc-sidebar-container",
  ".theme-doc-sidebar-menu",
  ".doc-sidebar",
  ".docs-sidebar",
  ".sidebar",
  "#sidebar",
  "[class*='sidebar'] nav",
  "[class*='Sidebar'] nav",
  "[class*='docSidebar']",
  "[class*='docs-sidebar']",
  "[class*='toc-sidebar']",
  ".VPDocAside",
  ".VPDocAsideOutline",
  ".VPSidebar",
  ".wy-nav-side",
  ".wy-menu",
  ".md-sidebar--primary",
  ".md-nav--primary",
  ".nextra-sidebar-container",
  ".gitbook-root nav",
  "[data-testid*='sidebar']",
  "nav.toc",
  ".menu__list",
];

function textOf($: cheerio.CheerioAPI, el: DomEl | null | undefined): string {
  if (!el) return "";
  return $(el as never).text().replace(/\s+/g, " ").trim();
}

function isTag(node: unknown): node is DomEl {
  return !!node && typeof node === "object" && (node as DomEl).type === "tag";
}

function extractSidebarLinks($: cheerio.CheerioAPI, base: URL): DiscoveredPage[] {
  let best: DiscoveredPage[] = [];

  for (const selector of SIDEBAR_SELECTORS) {
    const container = $(selector).first();
    if (!container.length) continue;

    const pages: DiscoveredPage[] = [];
    const seen = new Set<string>();

    // Walk links in DOM order and estimate hierarchy depth by ancestor list nesting.
    container.find("a[href]").each((_, el) => {
      if (!isTag(el)) return;
      const href = $(el).attr("href");
      if (!href) return;
      const normalized = normalizePageUrl(href, base);
      if (!normalized) return;
      if (isLikelyJunkPage(normalized)) return;
      const key = normalized.toString();
      if (seen.has(key)) return;
      seen.add(key);

      // Depth heuristic: count nested ul/ol/list ancestors within the sidebar container.
      let depth = 0;
      let cur = $(el).parent();
      while (cur.length && cur.get(0) !== container.get(0)) {
        const tag = (cur.get(0) as DomEl | undefined)?.tagName?.toLowerCase();
        if (tag === "ul" || tag === "ol") depth++;
        cur = cur.parent();
      }
      // Normalize: top-level list usually gives depth 1.
      depth = Math.max(0, depth - 1);

      // Section/group label: nearest previous heading/button/summary in the same list branch.
      let section: string | undefined;
      const li = $(el).closest("li");
      if (li.length) {
        const groupLabel = li.parent().closest("li").children("a,button,span,div").first();
        const t = textOf($, groupLabel.get(0) as DomEl | undefined);
        if (t && t !== textOf($, el as DomEl)) section = t.slice(0, 120);
      }

      const title = textOf($, el) || pageLabelFromUrl(normalized);
      if (JUNK_LINK_TEXT.test(title)) return;
      pages.push({
        url: key,
        title: title.slice(0, 140),
        depth: Math.min(depth, 4),
        source: "sidebar",
        section,
      });
    });

    if (pages.length > best.length) best = pages;
  }

  return best;
}

function extractNavLinks($: cheerio.CheerioAPI, base: URL): DiscoveredPage[] {
  const pages: DiscoveredPage[] = [];
  const seen = new Set<string>();
  const push = (el: DomEl, source: DiscoveredPage["source"]) => {
    const href = $(el as never).attr("href");
    if (!href) return;
    const normalized = normalizePageUrl(href, base);
    if (!normalized) return;
    if (isLikelyJunkPage(normalized)) return;
    const key = normalized.toString();
    if (seen.has(key)) return;
    seen.add(key);
    const title = textOf($, el) || pageLabelFromUrl(normalized);
    if (JUNK_LINK_TEXT.test(title)) return;
    pages.push({ url: key, title: title.slice(0, 140), depth: 0, source });
  };

  $("nav a[href], [role='navigation'] a[href]").each((_, el) => isTag(el) && push(el, "nav"));
  if (pages.length < 3) {
    $("main a[href], article a[href], .content a[href]").each((_, el) => isTag(el) && push(el, "link"));
  }
  return pages;
}

function extractSequentialLinks($: cheerio.CheerioAPI, base: URL): string[] {
  const candidates = [
    "a[rel='next']",
    "a[aria-label*='Next' i]",
    "a.next",
    ".pagination-next a",
    ".next a",
  ];
  for (const sel of candidates) {
    const href = $(sel).first().attr("href");
    if (!href) continue;
    const normalized = normalizePageUrl(href, base);
    if (normalized) return [normalized.toString()];
  }
  return [];
}

async function trySitemap(base: URL): Promise<DiscoveredPage[]> {
  const candidates = ["/sitemap.xml", "/sitemap-index.xml"];
  for (const path of candidates) {
    try {
      const sitemapUrl = new URL(path, base);
      const res = await fetchHtml(sitemapUrl);
      if (!res.contentType.includes("xml") && !res.html.includes("<urlset") && !res.html.includes("<sitemapindex")) continue;
      const $ = cheerio.load(res.html, { xml: true });
      const urls: string[] = [];
      $("url > loc").each((_, el) => {
        const loc = $(el).text().trim();
        const normalized = normalizePageUrl(loc, base);
        if (normalized && !isLikelyJunkPage(normalized)) urls.push(normalized.toString());
      });
      if (urls.length === 0) continue;
      // Keep only URLs under the same path prefix as the start page when possible.
      const prefix = base.pathname === "/" ? "/" : base.pathname.replace(/\/$/, "");
      const filtered = urls.filter((u) => {
        try { return new URL(u).pathname.startsWith(prefix) || prefix === "/"; } catch { return false; }
      });
      const list = (filtered.length > 0 ? filtered : urls).slice(0, MAX_PAGES_MANUAL);
      return list.map((u) => ({
        url: u,
        title: pageLabelFromUrl(new URL(u)),
        depth: Math.max(0, new URL(u).pathname.split("/").filter(Boolean).length - 1),
        source: "sitemap" as const,
      }));
    } catch {
      // ignore
    }
  }
  return [];
}

function titleFromHtml(html: string, fallback: string): string {
  const $ = cheerio.load(html);
  const t =
    $("meta[property='og:title']").attr("content")?.trim() ||
    $("h1").first().text().replace(/\s+/g, " ").trim() ||
    $("title").first().text().replace(/\s+/g, " ").trim() ||
    fallback;
  return t.slice(0, 160);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const rawUrl = typeof (body as { url?: unknown }).url === "string" ? (body as { url: string }).url : "";
  const mode = (body as { mode?: unknown }).mode === "auto" ? "auto" : "manual";
  if (!rawUrl.trim()) {
    return NextResponse.json({ error: "A URL is required." }, { status: 400 });
  }

  let startUrl: URL;
  try {
    startUrl = normalizeInputUrl(rawUrl);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Invalid URL." }, { status: 400 });
  }

  try {
    const start = await fetchHtml(startUrl);
    const startTitle = titleFromHtml(start.html, pageLabelFromUrl(start.finalUrl));
    const $ = cheerio.load(start.html);

    // Primary: sidebar navigation (docs index) in original order.
    let discovered = extractSidebarLinks($, start.finalUrl);
    let discoverySource: "sidebar" | "nav" | "sitemap" | "mixed" = "sidebar";

    // Fallback: nav/content links.
    if (discovered.length < 2) {
      const navLinks = extractNavLinks($, start.finalUrl);
      if (navLinks.length > discovered.length) {
        discovered = navLinks;
        discoverySource = "nav";
      }
    }

    // Fallback: sitemap when still sparse.
    if (discovered.length < 2) {
      const sitemapPages = await trySitemap(start.finalUrl);
      if (sitemapPages.length > discovered.length) {
        discovered = sitemapPages;
        discoverySource = "sitemap";
      }
    }

    // Ensure start page is included at top.
    const startPage: DiscoveredPage = {
      url: start.finalUrl.toString(),
      title: startTitle,
      depth: 0,
      source: "start",
    };

    const deduped: DiscoveredPage[] = [];
    const seen = new Set<string>();
    const add = (p: DiscoveredPage) => {
      if (seen.has(p.url)) return;
      seen.add(p.url);
      deduped.push(p);
    };
    add(startPage);
    for (const p of discovered) add(p);

    const maxPages = mode === "auto" ? MAX_PAGES_AUTO : MAX_PAGES_MANUAL;
    let pages = deduped.slice(0, maxPages);

    // Auto mode: if we only got a few from sidebar/nav, do a bounded follow of sequential/linked pages.
    if (mode === "auto" && pages.length < Math.min(10, maxPages)) {
      const queue = pages.slice(1);
      let qi = 0;
      while (qi < queue.length && pages.length < maxPages) {
        const current = queue[qi++];
        try {
          const res = await fetchHtml(new URL(current.url));
          const $$ = cheerio.load(res.html);
          const more = [...extractSidebarLinks($$, res.finalUrl), ...extractSequentialLinks($$, res.finalUrl).map((u) => ({
            url: u, title: pageLabelFromUrl(new URL(u)), depth: 0, source: "link" as const,
          }))];
          for (const p of more) {
            if (seen.has(p.url)) continue;
            seen.add(p.url);
            const item = typeof p === "string" ? null : p;
            if (!item) continue;
            pages.push(item);
            queue.push(item);
            if (pages.length >= maxPages) break;
          }
        } catch {
          // skip
        }
      }
      pages = pages.slice(0, maxPages);
    }

    return NextResponse.json({
      ok: true,
      startUrl: start.finalUrl.toString(),
      mode,
      discoverySource,
      pages,
      total: pages.length,
      truncated: pages.length >= maxPages,
    });
  } catch (err) {
    const message =
      err instanceof Error && err.name === "AbortError"
        ? "The request timed out."
        : err instanceof Error
          ? err.message
          : "Failed to analyze the URL.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
