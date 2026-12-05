import { NextResponse } from "next/server";
import { getJob } from "@/lib/url-to-book/jobs";
import { readChapter } from "@/lib/url-to-book/storage";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function GET(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await context.params;
  const job = getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.status !== "awaiting-preview") {
    return NextResponse.json({ error: "Chapter preview is available after scraping finishes." }, { status: 409 });
  }

  const index = Number(new URL(request.url).searchParams.get("index"));
  if (!Number.isSafeInteger(index) || index < 0 || index >= job.chapterCount) {
    return NextResponse.json({ error: "Chapter index is out of range." }, { status: 400 });
  }

  try {
    const chapter = await readChapter(jobId, index);
    const baseUrl = escapeHtml(new URL(chapter.url).origin);
    const document = `<!doctype html><html lang="en"><head><meta charset="utf-8"><base href="${baseUrl}/"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(chapter.title)}</title><style>body{max-width:850px;margin:32px auto;padding:0 24px;color:#172033;font:16px/1.65 system-ui,sans-serif}img{max-width:100%;height:auto}pre{overflow:auto;padding:16px;background:#f3f5f8;border-radius:8px}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #cbd5e1;padding:8px}a{color:#5145cd}</style></head><body><h1>${escapeHtml(chapter.title)}</h1><p><a href="${escapeHtml(chapter.url)}">${escapeHtml(chapter.url)}</a></p><hr>${chapter.html}</body></html>`;
    return NextResponse.json({
      index,
      count: job.chapterCount,
      title: chapter.title,
      url: chapter.url,
      document,
    }, {
      headers: { "cache-control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Could not load this chapter preview." }, { status: 500 });
  }
}
