import * as cheerio from "cheerio";
import type { BookDocument, DocumentSection, SourceRef } from "@/lib/document";
import { sanitizeHtml, stripTags } from "./sanitize";

function slugify(text: string, index: number): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return base ? `${base}-${index}` : `section-${index}`;
}

function pickTitle($: cheerio.CheerioAPI, fallback: string): string {
  const candidates = [
    $("meta[property='og:title']").attr("content"),
    $("title").first().text(),
    $("h1").first().text(),
    fallback,
  ];
  for (const c of candidates) {
    const t = c?.replace(/\s+/g, " ").trim();
    if (t) return t.slice(0, 160);
  }
  return fallback;
}

const NOISE_TEXT_PATTERN =
  /(?:code\s*practice|practice\s*(?:tools?|problems?|exercises?)?|playground|frequently asked|^faq\b|community|discussion forum|developer tools?|devtools|about us|press(?: room)?|media kit|sponsor(?:ship|ed)?|newsletter|subscribe|^articles?\b|^blog\b|podcast|^videos?\b|social media|share this|advertis(?:e|ement|ing)|promotion|promoted|merchandise|careers?|job openings?|cookie (?:notice|policy)|legal notice)/i;

const NOISE_MARKUP_PATTERN =
  /(?:^|[-_ ])(?:practice|playground|faq|community|forum|discussion|video|devtools?|developer-tools?|about-us?|media-kit|press|sponsor(?:s|ship)?|newsletter|podcast|advert(?:isement|ising)?|promo(?:tion)?|career|jobs?|store|shop|cookie)(?:$|[-_ ])/i;

function removeNoiseElements($: cheerio.CheerioAPI, root: cheerio.Cheerio<never>): void {
  root.find("*").each((_, el) => {
    if (!("attribs" in el)) return;
    const marker = [
      el.attribs.id,
      el.attribs.class,
      el.attribs["aria-label"],
      el.attribs["data-testid"],
      el.attribs["data-section"],
    ].filter(Boolean).join(" ");
    if (NOISE_MARKUP_PATTERN.test(marker)) {
      $(el).remove();
    }
  });
}

function removeNoiseSections($: cheerio.CheerioAPI, root: cheerio.Cheerio<never>): void {
  root.find("h1, h2, h3").each((_, el) => {
    const heading = $(el);
    const title = heading.text().replace(/\s+/g, " ").trim();
    if (!NOISE_TEXT_PATTERN.test(title)) return;

    const tag = ("tagName" in el ? el.tagName : "").toLowerCase();
    const level = tag === "h1" ? 1 : tag === "h2" ? 2 : 3;
    let cursor = heading.next();
    heading.remove();

    while (cursor.length) {
      const node = cursor.get(0);
      if (node && "tagName" in node) {
        const nextTag = node.tagName.toLowerCase();
        if (["h1", "h2", "h3"].includes(nextTag)) {
          const nextLevel = nextTag === "h1" ? 1 : nextTag === "h2" ? 2 : 3;
          if (nextLevel <= level) break;
        }
      }
      const next = cursor.next();
      cursor.remove();
      cursor = next;
    }
  });
}

function pickMainHtml($: cheerio.CheerioAPI): string {
  const selectors = ["article", "main", "[role='main']", ".content", ".post", ".article", "body"];
  for (const sel of selectors) {
    const el = $(sel).first();
    if (el.length) {
      // Remove obvious chrome inside the selected container.
      el.find([
        "nav",
        "header",
        "footer",
        "aside",
        "[role='navigation']",
        "[role='banner']",
        "[role='complementary']",
        "[role='dialog']",
        "[aria-label*='community' i]",
        "[aria-label*='newsletter' i]",
        ".nav",
        ".navbar",
        ".menu",
        ".sidebar",
        ".ads",
        ".ad",
        ".advertisement",
        ".cookie",
        ".newsletter",
        ".sponsor",
        ".sponsors",
        ".social",
        ".share",
        ".popup",
        ".modal",
        ".playground",
        ".code-playground",
        ".faq",
        ".community",
        ".devtools",
        "script",
        "style",
        "noscript",
        "form",
        "button",
      ].join(",")).remove();
      removeNoiseElements($, el as unknown as cheerio.Cheerio<never>);
      removeNoiseSections($, el as unknown as cheerio.Cheerio<never>);
      const html = el.html();
      if (html && stripTags(html).length > 80) return html;
    }
  }
  return $("body").html() || $.root().html() || "";
}

export function parseHtmlToBook(input: {
  html: string;
  source: SourceRef;
  fallbackTitle?: string;
  boldDefinitions?: boolean;
}): BookDocument {
  const $ = cheerio.load(input.html);
  const title = pickTitle($, input.fallbackTitle || input.source.label || "Untitled Document");
  let mainHtml = sanitizeHtml(pickMainHtml($));
  if (input.boldDefinitions !== false) {
    mainHtml = emphasizeDefinitions(mainHtml);
  }
  const sections = splitIntoSections(mainHtml);
  const bodyHtml = sections.length > 0 ? sections.map(renderSection).join("\n") : mainHtml;
  const wordCount = countWords(stripTags(mainHtml));

  return {
    title,
    subtitle: undefined,
    source: input.source,
    generatedAt: new Date().toISOString(),
    sections,
    bodyHtml,
    wordCount,
  };
}

function renderSection(section: DocumentSection): string {
  const tag = section.level <= 1 ? "h1" : section.level === 2 ? "h2" : "h3";
  return `<section class="book-section" id="${escapeAttr(section.id)}">
  <${tag} class="book-heading book-heading-${section.level}">${escapeHtml(section.title)}</${tag}>
  <div class="book-section-body">${section.html}</div>
</section>`;
}

export function splitIntoSections(html: string): DocumentSection[] {
  const $ = cheerio.load(`<div id="root">${html}</div>`);
  const root = $("#root");
  const headings = root.find("h1, h2, h3");

  if (headings.length === 0) {
    const content = root.html()?.trim() || "";
    if (!content) return [];
    return [
      {
        id: "section-1",
        title: "Content",
        level: 1,
        html: content,
      },
    ];
  }

  const sections: DocumentSection[] = [];
  let index = 0;

  headings.each((_, el) => {
    if (!("tagName" in el)) return;
    const tag = el.tagName.toLowerCase();
    const level = tag === "h1" ? 1 : tag === "h2" ? 2 : 3;
    const title = $(el).text().replace(/\s+/g, " ").trim() || `Section ${index + 1}`;

    // Collect sibling content until next heading of same or higher level.
    const bodyParts: string[] = [];
    let cursor = $(el).next();
    while (cursor.length) {
      const node = cursor.get(0);
      if (node && "tagName" in node) {
        const nextTag = node.tagName.toLowerCase();
        const nextLevel = nextTag === "h1" ? 1 : nextTag === "h2" ? 2 : nextTag === "h3" ? 3 : 99;
        if (nextLevel <= level) break;
        // If it's a subheading that will be its own section, stop only when higher/equal;
        // but we want h2 under h1 to be its own section too. So stop at any heading.
        if (nextTag === "h1" || nextTag === "h2" || nextTag === "h3") break;
      }
      bodyParts.push($.html(cursor));
      cursor = cursor.next();
    }

    index += 1;
    sections.push({
      id: slugify(title, index),
      title,
      level,
      html: bodyParts.join("\n").trim(),
    });
  });

  // If there was leading content before the first heading, preserve it.
  const firstHeading = headings.first();
  let prev = firstHeading.prev();
  const leadingStack: string[] = [];
  while (prev.length) {
    leadingStack.unshift($.html(prev));
    prev = prev.prev();
  }
  const leadingHtml = leadingStack.join("\n").trim();
  if (leadingHtml && stripTags(leadingHtml).length > 0) {
    sections.unshift({
      id: "introduction-0",
      title: "Introduction",
      level: 1,
      html: leadingHtml,
    });
  }

  return sections.filter(
    (s) => (s.title || s.html) && !NOISE_TEXT_PATTERN.test(s.title),
  );
}

/**
 * Conservatively bolds the defined term in prose sentences such as:
 * "A closure is a function that remembers its lexical scope."
 * Skips paragraphs that contain code or explicit markup in the leading text.
 */
function emphasizeDefinitions(html: string): string {
  const $ = cheerio.load(`<div id="root">${html}</div>`);
  const root = $("#root");

  root.find("p").each((_, el) => {
    if ($(el).find("code, pre, a, strong, em, b, i").length > 0) return;
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (!text || text.length < 18) return;

    const match = text.match(
      /^([A-Z][^.!?]{1,80}?)\s+(is|are|refers to|means|is defined as|describes|represents|consists of)\s+(.{12,})$/,
    );
    if (!match) return;

    const subject = match[1].replace(/,\s*$/, "").trim();
    const words = subject.split(/\s+/).filter(Boolean);
    if (words.length === 0 || words.length > 8) return;

    const inner = $(el).html();
    if (!inner) return;
    const normalizedInner = inner.replace(/\s+/g, " ").trim();
    if (!normalizedInner.startsWith(subject)) return;

    const rest = normalizedInner.slice(subject.length);
    $(el).html(`<strong>${escapeHtml(subject)}</strong>${rest}`);
  });

  return root.html() ?? html;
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

function escapeAttr(value: string): string {
  return escapeHtml(value);
}
