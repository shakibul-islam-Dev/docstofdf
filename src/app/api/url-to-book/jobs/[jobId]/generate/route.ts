import { NextResponse } from "next/server";
import { generatePdfJob } from "@/lib/url-to-book/job-runner";
import { getJob, updateJob } from "@/lib/url-to-book/jobs";

export const maxDuration = 300;

export async function POST(
  _request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await context.params;
  const job = getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.status !== "awaiting-preview") {
    return NextResponse.json({ error: "The scraped chapters are not ready for PDF generation." }, { status: 409 });
  }

  updateJob(jobId, {
    status: job.translationTarget ? "translating" : "generating-pdf",
    ...(job.translationTarget
      ? {
          translatedPages: 0,
          translatedChunks: 0,
          totalToTranslate: 0,
          translationPercent: 0,
          currentTranslationItem: "Preparing translation",
        }
      : {}),
  });
  void generatePdfJob(jobId);
  return NextResponse.json({ ok: true, status: job.translationTarget ? "translating" : "generating-pdf" }, { status: 202 });
}
