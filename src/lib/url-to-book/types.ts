export type JobStatus =
  | "queued"
  | "scraping"
  | "awaiting-preview"
  | "translating"
  | "generating-pdf"
  | "completed"
  | "failed";

export interface DiscoveredChapter {
  url: string;
  title: string;
  depth: number;
  source: "start" | "sidebar" | "nav" | "toc" | "link";
}

export interface ScrapedChapter {
  url: string;
  title: string;
  html: string;
  depth: number;
}

export interface UrlToBookJob {
  id: string;
  status: JobStatus;
  startUrl: string;
  seedUrls: string[];
  maxPages: number | null;
  scrapedPages: number;
  totalPages: number;
  scrapingPercent: number;
  currentUrl?: string;
  translatedPages: number;
  translatedChunks: number;
  totalToTranslate: number;
  translationPercent: number;
  currentTranslationItem?: string;
  translationTarget?: string;
  translationSource?: string;
  chapterCount: number;
  discoveredCount: number;
  truncated: boolean;
  failedPages: string[];
  pdfPath?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}
