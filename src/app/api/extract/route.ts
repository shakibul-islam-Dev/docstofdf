import { NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { fetchHtml, normalizeInputUrl } from "@/lib/url-utils";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const urlValue = typeof (body as { url?: unknown }).url === "string" ? (body as { url: string }).url : "";
  if (!urlValue.trim()) {
    return NextResponse.json({ error: "A URL is required." }, { status: 400 });
  }

  let url: URL;
  try {
    url = normalizeInputUrl(urlValue);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid URL." },
      { status: 400 },
    );
  }

  try {
    const { html: text, finalUrl, contentType } = await fetchHtml(url);
    const isHtml = contentType.includes("text/html") || contentType.includes("application/xhtml") || /<html|<!doctype html/i.test(text);
    const isPlain = contentType.includes("text/plain");

    const $ = cheerio.load(text);
    const title =
      $("meta[property='og:title']").attr("content")?.trim() ||
      $("h1").first().text().replace(/\s+/g, " ").trim() ||
      $("title").first().text().replace(/\s+/g, " ").trim() ||
      finalUrl.hostname;

    return NextResponse.json({
      ok: true,
      url: finalUrl.toString(),
      title: title.slice(0, 160),
      contentType,
      format: isHtml ? "html" : isPlain ? "text" : "html",
      content: text,
    });
  } catch (err) {
    const message =
      err instanceof Error && err.name === "AbortError"
        ? "The request timed out."
        : err instanceof Error
          ? err.message
          : "Failed to fetch the URL.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
