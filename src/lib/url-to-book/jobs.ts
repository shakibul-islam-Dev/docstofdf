import { randomUUID } from "node:crypto";
import type { UrlToBookJob } from "./types";

const jobs = new Map<string, UrlToBookJob>();

export function createJob(
  startUrl: string,
  seedUrls: string[],
  maxPages: number | null,
  translationTarget?: string,
  translationSource?: string,
): UrlToBookJob {
  const now = new Date().toISOString();
  const job: UrlToBookJob = {
    id: randomUUID(),
    status: "queued",
    startUrl,
    seedUrls,
    maxPages,
    scrapedPages: 0,
    totalPages: 0,
    scrapingPercent: 0,
    translatedPages: 0,
    translatedChunks: 0,
    totalToTranslate: 0,
    translationPercent: 0,
    translationTarget,
    translationSource,
    chapterCount: 0,
    discoveredCount: 0,
    truncated: false,
    failedPages: [],
    createdAt: now,
    updatedAt: now,
  };
  jobs.set(job.id, job);
  return job;
}

export function getJob(jobId: string): UrlToBookJob | undefined {
  return jobs.get(jobId);
}

export function updateJob(jobId: string, patch: Partial<UrlToBookJob>): UrlToBookJob {
  const current = jobs.get(jobId);
  if (!current) throw new Error("Job not found.");
  const updated = { ...current, ...patch, updatedAt: new Date().toISOString() };
  jobs.set(jobId, updated);
  return updated;
}
