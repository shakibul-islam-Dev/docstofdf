import { promises as fs } from "node:fs";
import { join } from "node:path";
import { crawlUrlToBook } from "./crawler";
import { renderPdfFromFile, writeBookHtmlFile } from "./book-pdf";
import { getJobDirectory, readChapter, writeChapter } from "./storage";
import { countChapterTranslationChunks, translateChapter } from "./translation";
import { getJob, updateJob } from "./jobs";
import type { ScrapedChapter } from "./types";

export async function scrapeJob(jobId: string): Promise<void> {
  const job = getJob(jobId);
  if (!job) return;
  const directory = getJobDirectory(jobId);

  try {
    await fs.mkdir(directory, { recursive: true });
    updateJob(jobId, {
      status: "scraping",
      scrapedPages: 0,
      totalPages: 0,
      scrapingPercent: 0,
      failedPages: [],
      currentUrl: job.startUrl,
    });

    const result = await crawlUrlToBook({
      startUrl: job.startUrl,
      seedUrls: job.seedUrls,
      maxPages: job.maxPages,
      concurrency: 3,
      onChapter: (chapter, index) => writeChapter(jobId, index, chapter),
      onProgress: (scrapedPages, totalPages, currentUrl) => {
        updateJob(jobId, {
          scrapedPages,
          totalPages,
          scrapingPercent: Math.min(99, Math.floor((scrapedPages / Math.max(totalPages, 1)) * 100)),
          currentUrl,
        });
      },
    });

    if (result.chapters.length === 0) throw new Error("No usable documentation content was found.");
    const processedPageCount = job.maxPages === null
      ? result.discoveredCount
      : Math.min(result.discoveredCount, job.maxPages);
    updateJob(jobId, {
      status: "awaiting-preview",
      scrapedPages: result.chapters.length,
      totalPages: processedPageCount,
      scrapingPercent: 100,
      chapterCount: result.chapters.length,
      discoveredCount: result.discoveredCount,
      truncated: result.truncated,
      failedPages: result.failedPages,
      currentUrl: undefined,
    });
  } catch (error) {
    updateJob(jobId, {
      status: "failed",
      error: error instanceof Error ? error.message : "Failed to scrape the requested pages.",
      currentUrl: undefined,
    });
  }
}

export async function generatePdfJob(jobId: string): Promise<void> {
  const job = getJob(jobId);
  if (!job) return;
  const directory = getJobDirectory(jobId);

  try {
    const chapterMetadata: Array<Omit<ScrapedChapter, "html">> = [];
    for (let index = 0; index < job.chapterCount; index++) {
      const chapter = await readChapter(jobId, index);
      chapterMetadata.push({ url: chapter.url, title: chapter.title, depth: chapter.depth });
    }

    if (job.translationTarget) {
      updateJob(jobId, {
        status: "translating",
        translatedPages: 0,
        translatedChunks: 0,
        totalToTranslate: 0,
        translationPercent: 0,
        currentTranslationItem: "Preparing translation",
      });

      const totalToTranslate = await countAllTranslationChunks(jobId, chapterMetadata, (chapterIndex, chapterCount) => {
        updateJob(jobId, {
          currentTranslationItem: `Preparing chapter ${chapterIndex + 1} of ${chapterCount}`,
        });
      });
      updateJob(jobId, {
        status: "translating",
        translatedPages: 0,
        translatedChunks: 0,
        totalToTranslate,
        translationPercent: totalToTranslate === 0 ? 100 : 0,
        currentTranslationItem: totalToTranslate ? "Preparing translation" : undefined,
      });

      let translatedChunks = 0;
      for (let index = 0; index < chapterMetadata.length; index++) {
        const chapter = await readChapter(jobId, index);
        const translated = await translateChapter(
          chapter,
          { target: job.translationTarget, source: job.translationSource },
          (progress) => {
            translatedChunks = progress.translatedChunks;
            updateJob(jobId, {
              translatedChunks,
              translationPercent: totalToTranslate
                ? Math.min(99, Math.floor((translatedChunks / totalToTranslate) * 100))
                : 100,
              currentTranslationItem: progress.currentItem,
            });
          },
          translatedChunks,
          totalToTranslate,
        );
        await writeChapter(jobId, index, translated);
        updateJob(jobId, {
          translatedPages: index + 1,
          translatedChunks,
          translationPercent: totalToTranslate
            ? Math.min(99, Math.floor((translatedChunks / totalToTranslate) * 100))
            : 100,
        });
      }
      updateJob(jobId, {
        translationPercent: 100,
        currentTranslationItem: undefined,
      });
    } else {
      updateJob(jobId, {
        translatedPages: 0,
        translatedChunks: 0,
        totalToTranslate: 0,
        translationPercent: 100,
      });
    }

    updateJob(jobId, { status: "generating-pdf" });
    const htmlPath = join(directory, "book.html");
    await writeBookHtmlFile(
      job.startUrl,
      chapterMetadata,
      async (index) => (await readChapter(jobId, index)).html,
      htmlPath,
    );
    const pdfPath = await renderPdfFromFile(htmlPath, jobId);
    updateJob(jobId, {
      status: "completed",
      pdfPath,
      scrapingPercent: 100,
      translationPercent: 100,
      currentUrl: undefined,
      currentTranslationItem: undefined,
    });
    await fs.rm(directory, { recursive: true, force: true });
  } catch (error) {
    updateJob(jobId, {
      status: "failed",
      error: error instanceof Error ? error.message : "Failed to generate the PDF.",
      currentUrl: undefined,
      currentTranslationItem: undefined,
    });
  }
}

async function countAllTranslationChunks(
  jobId: string,
  chapters: Array<Omit<ScrapedChapter, "html">>,
  onChapter: (chapterIndex: number, chapterCount: number) => void,
): Promise<number> {
  let total = 0;
  for (let index = 0; index < chapters.length; index++) {
    onChapter(index, chapters.length);
    total += countChapterTranslationChunks(await readChapter(jobId, index));
  }
  return total;
}
