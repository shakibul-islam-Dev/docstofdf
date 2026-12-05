import { NextResponse } from "next/server";
import { normalizeScopedUrl, validateAndNormalizeUrl } from "@/lib/url-to-book/crawler";
import { createJob } from "@/lib/url-to-book/jobs";
import { scrapeJob } from "@/lib/url-to-book/job-runner";

export const maxDuration = 300;

const LANGUAGE_CODE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/;

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const payload = body as {
    startUrl?: unknown;
    seedUrls?: unknown;
    maxPages?: unknown;
    translateTo?: unknown;
    translateFrom?: unknown;
  };
  const startUrl = typeof payload.startUrl === "string" ? payload.startUrl.trim() : "";
  if (!startUrl) return NextResponse.json({ error: "A starting URL is required." }, { status: 400 });

  const maxPages = payload.maxPages === null || payload.maxPages === undefined || payload.maxPages === ""
    ? null
    : Number(payload.maxPages);
  if (maxPages !== null && (!Number.isSafeInteger(maxPages) || maxPages < 1)) {
    return NextResponse.json({ error: "Page limit must be a positive whole number or unlimited." }, { status: 400 });
  }

  const translateTo = typeof payload.translateTo === "string" ? payload.translateTo.trim() : "";
  const translateFrom = typeof payload.translateFrom === "string" ? payload.translateFrom.trim() : "";
  if (translateTo && !LANGUAGE_CODE.test(translateTo)) {
    return NextResponse.json({ error: "Choose a valid target language." }, { status: 400 });
  }
  if (translateFrom && !LANGUAGE_CODE.test(translateFrom)) {
    return NextResponse.json({ error: "Choose a valid source language." }, { status: 400 });
  }

  try {
    const normalizedStart = validateAndNormalizeUrl(startUrl);
    const seedInputs = Array.isArray(payload.seedUrls)
      ? payload.seedUrls.filter((url): url is string => typeof url === "string")
      : [];
    const uniqueSeeds = new Set<string>();
    for (const rawUrl of seedInputs) {
      const normalized = normalizeScopedUrl(rawUrl, normalizedStart, normalizedStart);
      if (normalized && normalized.toString() !== normalizedStart.toString()) {
        uniqueSeeds.add(normalized.toString());
      }
    }

    const job = createJob(
      normalizedStart.toString(),
      [...uniqueSeeds],
      maxPages,
      translateTo || undefined,
      translateFrom || undefined,
    );
    void scrapeJob(job.id);
    return NextResponse.json({ ok: true, jobId: job.id, status: job.status }, { status: 202 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid start URL." },
      { status: 400 },
    );
  }
}
