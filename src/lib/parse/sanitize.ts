import * as cheerio from "cheerio";

const DROP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "meta",
  "link",
  "base",
]);

const ALLOWED_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:", ""]);

function isSafeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("#") || trimmed.startsWith("/")) return true;
  try {
    const url = new URL(trimmed);
    return ALLOWED_PROTOCOLS.has(url.protocol);
  } catch {
    // Relative URLs like "foo/bar" are fine.
    return !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  }
}

/**
 * Sanitizes HTML and removes obviously unsafe or non-content elements.
 * Returns a clean HTML fragment.
 */
export function sanitizeHtml(html: string): string {
  const $ = cheerio.load(`<div id="root">${html}</div>`);
  const root = $("#root");

  root.find("*").each((_, el) => {
    if (!("tagName" in el)) return;
    const tag = el.tagName.toLowerCase();

    if (DROP_TAGS.has(tag)) {
      $(el).remove();
      return;
    }

    // Remove event handlers and dangerous attributes.
    const attribs = { ...(el.attribs || {}) };
    for (const name of Object.keys(attribs)) {
      const lower = name.toLowerCase();
      const value = attribs[name] ?? "";
      if (lower.startsWith("on")) {
        $(el).removeAttr(name);
        continue;
      }
      if ((lower === "src" || lower === "href" || lower === "action") && !isSafeUrl(value)) {
        $(el).removeAttr(name);
        continue;
      }
      if (lower === "srcdoc") {
        $(el).removeAttr(name);
      }
    }

    // Force safe link behavior.
    if (tag === "a") {
      const href = $(el).attr("href");
      if (href && /^https?:/i.test(href)) {
        $(el).attr("rel", "noopener noreferrer");
      }
    }
  });

  // Remove comments.
  root.find("*").contents().each((_, node) => {
    if (node.type === "comment") {
      $(node).remove();
    }
  });

  return root.html()?.trim() ?? "";
}

export function stripTags(html: string): string {
  const $ = cheerio.load(`<body>${html}</body>`);
  return $("body").text().replace(/\s+/g, " ").trim();
}
