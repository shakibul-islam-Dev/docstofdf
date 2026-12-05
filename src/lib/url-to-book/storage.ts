import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ScrapedChapter } from "./types";

export function getJobDirectory(jobId: string): string {
  return join(tmpdir(), "docubook-url-to-book", jobId);
}

export async function writeChapter(jobId: string, index: number, chapter: ScrapedChapter): Promise<void> {
  const directory = getJobDirectory(jobId);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(chapterPath(directory, index), JSON.stringify(chapter), "utf8");
}

export async function readChapter(jobId: string, index: number): Promise<ScrapedChapter> {
  const raw = await fs.readFile(chapterPath(getJobDirectory(jobId), index), "utf8");
  return JSON.parse(raw) as ScrapedChapter;
}

function chapterPath(directory: string, index: number): string {
  return join(directory, `chapter-${String(index).padStart(8, "0")}.json`);
}
