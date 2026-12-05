export const MAX_PAGES_AUTO = 25;
export const MAX_PAGES_MANUAL = 100;
export const FETCH_TIMEOUT_MS = 12_000;
export const MAX_HTML_BYTES = 2_000_000;

export function isPrivateHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (
    h === "localhost" ||
    h === "localhost.localdomain" ||
    h.endsWith(".localhost") ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }

  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const parts = ipv4.slice(1).map((n) => Number(n));
    if (parts.some((n) => n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a >= 224) return true;
    return false;
  }

  if (h.startsWith("[") && h.endsWith("]")) {
    const inner = h.slice(1, -1).toLowerCase();
    if (inner === "::1" || inner.startsWith("fc") || inner.startsWith("fd") || inner.startsWith("fe80")) {
      return true;
    }
  }
  return false;
}

export function normalizeInputUrl(raw: string): URL {
  let value = raw.trim();
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http(s) URLs are supported.");
  }
  if (isPrivateHostname(url.hostname)) {
    throw new Error("This URL is not allowed.");
  }
  url.hash = "";
  return url;
}

export function normalizePageUrl(raw: string, base: URL): URL | null {
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (isPrivateHostname(url.hostname)) return null;
    if (url.origin !== base.origin) return null;
    url.hash = "";
    // Skip obvious non-document assets.
    if (/\.(png|jpe?g|gif|svg|webp|ico|css|js|mjs|json|xml|pdf|zip|tar|gz|mp4|mp3|wav|woff2?|ttf|eot)(\?|$)/i.test(url.pathname)) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export function isLikelyJunkPage(url: URL): boolean {
  const p = `/${url.pathname.toLowerCase().replace(/^\/+|\/+$/g, "").replace(/\/+/g, "/")}/`;
  const junkSegments = [
    "/practice/",
    "/practices/",
    "/playground/",
    "/playgrounds/",
    "/code-practice/",
    "/codepractice/",
    "/faq/",
    "/faqs/",
    "/frequently-asked/",
    "/community/",
    "/communities/",
    "/forum/",
    "/forums/",
    "/discussion/",
    "/discussions/",
    "/video/",
    "/videos/",
    "/watch/",
    "/devtools/",
    "/developer-tools/",
    "/about/",
    "/about-us/",
    "/media/",
    "/press/",
    "/sponsor/",
    "/sponsors/",
    "/sponsorship/",
    "/newsletter/",
    "/newsletters/",
    "/articles/",
    "/article/",
    "/blog/",
    "/blogs/",
    "/news/",
    "/podcast/",
    "/podcasts/",
    "/advertising/",
    "/advertisement/",
    "/promo/",
    "/promotions/",
    "/careers/",
    "/jobs/",
    "/merch/",
    "/store/",
    "/shop/",
  ];
  if (junkSegments.some((segment) => p.includes(segment))) return true;
  return (
    p.includes("/login") ||
    p.includes("/signin") ||
    p.includes("/signup") ||
    p.includes("/register") ||
    p.includes("/auth") ||
    p.includes("/search") ||
    p.includes("/cart") ||
    p.includes("/checkout") ||
    p.includes("/account") ||
    p.includes("/privacy") ||
    p.includes("/terms") ||
    p.includes("/cookies") ||
    p.includes("/cookie-policy")
  );
}

export function pageLabelFromUrl(url: URL): string {
  const parts = url.pathname.split("/").filter(Boolean);
  const last = parts[parts.length - 1];
  if (!last) return url.hostname.replace(/^www\./, "");
  return decodeURIComponent(last)
    .replace(/[-_]+/g, " ")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\b\w/g, (m) => m.toUpperCase())
    .slice(0, 90);
}

export async function fetchHtml(url: URL): Promise<{ html: string; finalUrl: URL; contentType: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": "DocuBook/0.1 (+https://github.com/docubook) URL-to-Book converter",
        accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
      },
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch (${response.status})`);
    }
    const finalUrl = normalizeInputUrl(response.url || url.toString());
    if (finalUrl.origin !== url.origin) {
      throw new Error("Redirected to a different origin.");
    }
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const text = await readTextWithLimit(response, MAX_HTML_BYTES);
    return { html: text, finalUrl, contentType };
  } finally {
    clearTimeout(timer);
  }
}

async function readTextWithLimit(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return await response.text();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        reader.cancel().catch(() => undefined);
        throw new Error("Page is too large to import.");
      }
      chunks.push(value);
    }
  }
  const buffer = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(buffer);
}
