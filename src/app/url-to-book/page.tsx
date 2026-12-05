"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  AlertCircle,
  BookOpen,
  Download,
  FileText,
  FileUp,
  LoaderCircle,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { TRANSLATION_LANGUAGES } from "@/lib/languages";

type JobStatus = "queued" | "scraping" | "awaiting-preview" | "translating" | "generating-pdf" | "completed" | "failed";

interface Job {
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
  error?: string;
  createdAt: string;
  updatedAt: string;
}

const LINK_PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const FIELD_CLASS = "h-12 w-full rounded-xl border border-border bg-background px-4 text-sm text-foreground shadow-sm outline-none transition placeholder:text-muted/70 hover:border-muted/50 focus:border-accent focus:ring-4 focus:ring-accent/15";
const SECONDARY_BUTTON_CLASS = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground shadow-sm transition hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-45";
const PRIMARY_BUTTON_CLASS = "inline-flex min-h-12 items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-accent to-accent-strong px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-accent/20 transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-accent/25 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/25 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-55";
const FIELD_LABEL_CLASS = "mb-2 block text-sm font-semibold text-foreground";
const SECTION_CLASS = "mt-8 border-t border-border pt-7";

function extractPastedUrls(text: string): string[] {
  const found = text.match(/(?:https?:\/\/|www\.)[^\s<>"'`]+/gi);
  const candidates = found?.length
    ? found
    : text.split(/[\r\n,;\t|]+/).map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, ""));
  return [...new Set(candidates
    .map((value) => value.trim().replace(/^["'(<\[]+|["')>\],.;:!?]+$/g, ""))
    .filter((value) => /^(?:https?:\/\/)?(?:www\.)?[\w.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(value)))];
}

function percentage(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function ProgressBar({
  value,
  color = "bg-accent",
  label,
  indeterminate = false,
}: {
  value: number;
  color?: string;
  label: string;
  indeterminate?: boolean;
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={indeterminate ? undefined : percentage(value)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2.5 overflow-hidden rounded-full bg-surface-alt"
    >
      {indeterminate ? (
        <div className={`h-full w-1/3 animate-pulse rounded-full ${color}`} />
      ) : (
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${percentage(value)}%` }} />
      )}
    </div>
  );
}

export default function UrlToBookPage() {
  const [startUrl, setStartUrl] = useState("");
  const [linkDraft, setLinkDraft] = useState("");
  const [bulkDraft, setBulkDraft] = useState("");
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [seedUrls, setSeedUrls] = useState<string[]>([]);
  const [listPage, setListPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [unlimitedPages, setUnlimitedPages] = useState(true);
  const [maxPages, setMaxPages] = useState(100);
  const [translateTo, setTranslateTo] = useState("");
  const [translateFrom, setTranslateFrom] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [chapterPreview, setChapterPreview] = useState<{
    key: string;
    document?: string;
    title?: string;
    url?: string;
    error?: string;
  } | null>(null);

  const pageCount = Math.max(1, Math.ceil(seedUrls.length / pageSize));
  const visibleUrls = useMemo(
    () => seedUrls.slice((listPage - 1) * pageSize, listPage * pageSize),
    [seedUrls, listPage, pageSize],
  );

  useEffect(() => {
    if (!job?.id || job.status === "awaiting-preview" || job.status === "completed" || job.status === "failed") return;
    let active = true;
    const poll = async () => {
      try {
        const response = await fetch(`/api/url-to-book/jobs/${job.id}`, { cache: "no-store" });
        const data = await response.json() as { ok?: boolean; job?: Job; error?: string };
        if (!response.ok || !data.job) throw new Error(data.error || "Could not read job status.");
        if (active) setJob(data.job);
      } catch (pollError) {
        if (active) setError(pollError instanceof Error ? pollError.message : "Status polling failed.");
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [job?.id, job?.status]);

  useEffect(() => {
    if (!job?.id || job.status !== "awaiting-preview") return;

    const controller = new AbortController();
    const key = `${job.id}:${previewIndex}`;
    fetch(`/api/url-to-book/jobs/${job.id}/preview?index=${previewIndex}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json() as { document?: string; title?: string; url?: string; error?: string };
        if (!response.ok || !data.document) throw new Error(data.error || "Could not load chapter preview.");
        setChapterPreview({
          key,
          document: data.document,
          title: data.title,
          url: data.url,
        });
      })
      .catch((previewFetchError: unknown) => {
        if (!controller.signal.aborted) {
          setChapterPreview({
            key,
            error: previewFetchError instanceof Error ? previewFetchError.message : "Could not load chapter preview.",
          });
        }
      });

    return () => controller.abort();
  }, [job?.id, job?.status, previewIndex]);

  function addLinks(values: string[]): number {
    const cleaned = values.map((value) => value.trim()).filter(Boolean);
    if (!cleaned.length) return 0;
    const known = new Set(seedUrls.map((value) => value.trim()));
    const additions = cleaned.filter((value) => {
      if (known.has(value)) return false;
      known.add(value);
      return true;
    });
    if (!additions.length) return 0;
    setSeedUrls((current) => {
      const currentKnown = new Set(current.map((value) => value.trim()));
      return [...current, ...additions.filter((value) => !currentKnown.has(value.trim()))];
    });
    setListPage(1);
    setBulkNotice(`${additions.length} URL${additions.length === 1 ? "" : "s"} added to the crawl list.`);
    setError(null);
    return additions.length;
  }

  function addSingleLink(): void {
    addLinks([linkDraft]);
    setLinkDraft("");
  }

  function addBulkLinks(): void {
    const count = addLinks(extractPastedUrls(bulkDraft));
    if (count) setBulkDraft("");
    else setBulkNotice("No new URLs found in the pasted text.");
  }

  function removeLink(index: number): void {
    setSeedUrls((current) => current.filter((_, currentIndex) => currentIndex !== index));
    setListPage((current) => Math.min(current, Math.max(1, Math.ceil((seedUrls.length - 1) / pageSize))));
  }

  function moveLink(index: number, direction: -1 | 1): void {
    setSeedUrls((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
  }

  async function importLinks(file: File | undefined): Promise<void> {
    if (!file) return;
    try {
      const count = addLinks(extractPastedUrls(await file.text()));
      if (!count) setBulkNotice("No new URLs found in that file.");
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "Could not read the URL list file.");
    }
  }

  async function submitJob(): Promise<void> {
    if (!startUrl.trim()) {
      setError("Enter a documentation or tutorial starting URL.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setJob(null);
    setPreviewIndex(0);
    try {
      const response = await fetch("/api/url-to-book/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startUrl: startUrl.trim(),
          seedUrls,
          maxPages: unlimitedPages ? null : maxPages,
          translateTo: translateTo || undefined,
          translateFrom: translateFrom || undefined,
        }),
      });
      const data = await response.json() as { ok?: boolean; jobId?: string; error?: string };
      if (!response.ok || !data.jobId) throw new Error(data.error || "Could not create the job.");
      const statusResponse = await fetch(`/api/url-to-book/jobs/${data.jobId}`, { cache: "no-store" });
      const statusData = await statusResponse.json() as { job?: Job; error?: string };
      if (!statusResponse.ok || !statusData.job) throw new Error(statusData.error || "Could not start the job.");
      setJob(statusData.job);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not create the job.");
    } finally {
      setSubmitting(false);
    }
  }

  async function startPdfGeneration(): Promise<void> {
    if (!job) return;
    setError(null);
    setGeneratingPdf(true);
    try {
      const response = await fetch(`/api/url-to-book/jobs/${job.id}/generate`, { method: "POST" });
      const data = await response.json() as { status?: JobStatus; error?: string };
      if (!response.ok || !data.status) throw new Error(data.error || "Could not generate the PDF.");
      const status = data.status;
      setJob((current) => current ? { ...current, status } : current);
    } catch (generationError) {
      setError(generationError instanceof Error ? generationError.message : "Could not generate the PDF.");
    } finally {
      setGeneratingPdf(false);
    }
  }

  const statusLabels: Record<JobStatus, string> = {
    queued: "Queued",
    scraping: "Discovering and scraping pages",
    "awaiting-preview": "Review scraped chapters",
    translating: "Translating text",
    "generating-pdf": "Generating PDF",
    completed: "Completed",
    failed: "Failed",
  };
  const firstItemIndex = (listPage - 1) * pageSize;
  const currentPreviewKey = job ? `${job.id}:${previewIndex}` : "";
  const currentPreview = chapterPreview?.key === currentPreviewKey ? chapterPreview : null;

  return (
    <main className="min-h-screen bg-background px-4 py-7 sm:px-6 sm:py-10 lg:py-12">
      <div className="mx-auto max-w-4xl">
        <Link href="/" className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-muted transition hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20">
          <ArrowLeft className="h-4 w-4" />
          Back to DocuBook
        </Link>

        <header className="mb-7 mt-7 flex items-start gap-4 sm:mb-8 sm:mt-8">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-sky-500 text-white shadow-lg shadow-accent/20 sm:h-14 sm:w-14">
            <BookOpen className="h-6 w-6" />
          </div>
          <div className="min-w-0 pt-0.5">
            <div className="mb-1 text-xs font-bold uppercase tracking-[0.16em] text-accent">URL-to-Book</div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Create a documentation book</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted sm:text-base">
              Collect pages, review the chapters, then export a clean, print-ready PDF.
            </p>
          </div>
        </header>

        <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-xl shadow-slate-900/[0.04]">
          <div className="p-5 sm:p-8">
            <div className="mb-4 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">1</span>
              <h2 className="text-base font-semibold text-foreground">Choose your source</h2>
            </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_250px]">
            <label className="block">
              <span className={FIELD_LABEL_CLASS}>Starting URL</span>
              <input
                type="url"
                value={startUrl}
                onChange={(event) => setStartUrl(event.target.value)}
                placeholder="https://docs.example.com/guide"
                className={FIELD_CLASS}
              />
            </label>

            <fieldset className="rounded-2xl border border-border bg-background p-4 shadow-sm">
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">Page limit</legend>
              <label className="flex min-h-7 cursor-pointer items-center gap-3 text-sm font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={unlimitedPages}
                  onChange={(event) => setUnlimitedPages(event.target.checked)}
                  className="h-4 w-4 rounded accent-accent focus-visible:ring-4 focus-visible:ring-accent/20"
                />
                No page limit
              </label>
              {!unlimitedPages && (
                <input
                  type="number"
                  min={1}
                  value={maxPages}
                  onChange={(event) => setMaxPages(Math.max(1, Number(event.target.value) || 1))}
                  aria-label="Maximum pages to crawl"
                  className={`${FIELD_CLASS} mt-3`}
                />
              )}
            </fieldset>
          </div>

          <section className={SECTION_CLASS}>
            <div className="mb-4 flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">2</span>
              <div>
                <h2 className="text-base font-semibold text-foreground">Add pages to include</h2>
                <p className="mt-1 text-sm leading-5 text-muted">
                  Add individual URLs or paste a list. Pasted links are added automatically.
                </p>
              </div>
            </div>
            <p className="mb-4 rounded-xl bg-surface-alt/70 px-4 py-3 text-xs leading-5 text-muted">
              Extra URLs are processed after the starting page. Only URLs under the same site and base path are included.
            </p>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <input
                type="url"
                value={linkDraft}
                onChange={(event) => setLinkDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addSingleLink();
                  }
                }}
                placeholder="https://docs.example.com/guide/install"
                aria-label="Add a URL"
                className={`${FIELD_CLASS} min-w-0 flex-1`}
              />
              <button
                type="button"
                onClick={addSingleLink}
                disabled={!linkDraft.trim()}
                className={SECONDARY_BUTTON_CLASS}
              >
                <Plus className="h-4 w-4" /> Add URL
              </button>
              <label className={`${SECONDARY_BUTTON_CLASS} cursor-pointer`}>
                <FileUp className="h-4 w-4" /> Import list
                <input type="file" accept=".txt,text/plain" className="sr-only" onChange={(event) => void importLinks(event.target.files?.[0])} />
              </label>
            </div>

            <label className="mt-5 block">
              <span className={FIELD_LABEL_CLASS}>Paste multiple URLs</span>
              <textarea
                rows={4}
                value={bulkDraft}
                onChange={(event) => setBulkDraft(event.target.value)}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData("text/plain");
                  const urls = extractPastedUrls(pasted);
                  if (!urls.length) return;
                  event.preventDefault();
                  const count = addLinks(urls);
                  setBulkDraft("");
                  if (!count) setBulkNotice("Those URLs are already in the crawl list.");
                }}
                placeholder={"Paste one URL per line, or paste a copied list of links…\nhttps://docs.example.com/guide/install\nhttps://docs.example.com/guide/configuration"}
                className="min-h-32 w-full resize-y rounded-xl border border-border bg-background px-4 py-3 text-sm leading-6 text-foreground shadow-sm outline-none transition placeholder:text-muted/70 focus:border-accent focus:ring-4 focus:ring-accent/15"
              />
            </label>
            <button
              type="button"
              onClick={addBulkLinks}
              disabled={!bulkDraft.trim()}
              className={`${SECONDARY_BUTTON_CLASS} mt-3 min-h-10 px-3 text-xs`}
            >
              <Plus className="h-4 w-4" /> Add typed URLs
            </button>
            {bulkNotice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">{bulkNotice}</p>}

            {seedUrls.length > 0 && (
              <div className="mt-5 overflow-hidden rounded-2xl border border-border bg-background">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-alt/60 px-4 py-3.5 sm:px-5">
                  <div>
                    <div className="text-sm font-semibold text-foreground">Pages in your list</div>
                    <div className="mt-0.5 text-xs text-muted">{seedUrls.length} URL{seedUrls.length === 1 ? "" : "s"} queued</div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted">
                    Page size
                    <select
                      value={pageSize}
                      onChange={(event) => {
                        setPageSize(Number(event.target.value));
                        setListPage(1);
                      }}
                      className="h-9 rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-accent focus:ring-4 focus:ring-accent/15"
                    >
                      {LINK_PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
                    </select>
                  </label>
                </div>
                <ul className="divide-y divide-border/70 bg-surface">
                  {visibleUrls.map((url, visibleIndex) => {
                    const index = firstItemIndex + visibleIndex;
                    return (
                      <li key={`${url}-${index}`} className="flex items-center gap-2.5 px-3 py-3 transition hover:bg-surface-alt/40 sm:px-4">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-xs font-semibold tabular-nums text-accent">{index + 1}</span>
                        <span className="min-w-0 flex-1 break-all text-sm leading-5 text-foreground">{url}</span>
                        <button
                          type="button"
                          onClick={() => moveLink(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move URL ${index + 1} up`}
                          className="rounded-lg p-2 text-muted transition hover:bg-surface-alt hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20 disabled:opacity-30"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveLink(index, 1)}
                          disabled={index === seedUrls.length - 1}
                          aria-label={`Move URL ${index + 1} down`}
                          className="rounded-lg p-2 text-muted transition hover:bg-surface-alt hover:text-foreground focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20 disabled:opacity-30"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeLink(index)}
                          aria-label={`Remove URL ${index + 1}`}
                          className="rounded-lg p-2 text-red-600 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-500/20 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface-alt/40 px-4 py-3 text-xs text-muted sm:px-5">
                  <span>Page {listPage} of {pageCount} · {seedUrls.length} URLs</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setListPage((page) => Math.max(1, page - 1))}
                      disabled={listPage <= 1}
                      className="rounded-lg border border-border bg-surface px-3 py-2 font-medium text-foreground transition hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => setListPage((page) => Math.min(pageCount, page + 1))}
                      disabled={listPage >= pageCount}
                      className="rounded-lg border border-border bg-surface px-3 py-2 font-medium text-foreground transition hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className={SECTION_CLASS}>
            <div className="mb-4 flex items-start gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">3</span>
              <div>
                <h2 className="text-base font-semibold text-foreground">Translation</h2>
                <p className="mt-1 text-sm leading-5 text-muted">Optional. Code examples remain unchanged.</p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className={FIELD_LABEL_CLASS}>Translate to</span>
                <select
                  value={translateTo}
                  onChange={(event) => setTranslateTo(event.target.value)}
                  className={FIELD_CLASS}
                >
                  <option value="">Do not translate</option>
                  {TRANSLATION_LANGUAGES.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className={FIELD_LABEL_CLASS}>Translate from</span>
                <select
                  value={translateFrom}
                  onChange={(event) => setTranslateFrom(event.target.value)}
                  disabled={!translateTo}
                  className={`${FIELD_CLASS} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <option value="">Auto-detect</option>
                  {TRANSLATION_LANGUAGES.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
                </select>
              </label>
            </div>
            {translateTo && (
              <p className="mt-4 rounded-xl bg-surface-alt/70 px-4 py-3 text-xs leading-5 text-muted">
                Translation uses the existing Google Translate integration. Code blocks are kept intact.
              </p>
            )}
          </section>

          <div className="mt-8 flex flex-col gap-4 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs leading-5 text-muted">
              <div className="font-semibold text-foreground">Ready when you are</div>
              <div>Review your pages before the PDF is rendered.</div>
            </div>
            <button
              type="button"
              onClick={() => void submitJob()}
              disabled={submitting || !startUrl.trim()}
              className={`${PRIMARY_BUTTON_CLASS} w-full sm:w-auto`}
            >
              {submitting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {submitting ? "Starting crawl…" : "Discover and review pages"}
            </button>
          </div>
          {error && (
            <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3.5 text-sm leading-5 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
        </div>

        {job && (
          <section className="mt-6 rounded-3xl border border-border bg-surface p-5 shadow-lg shadow-slate-900/[0.03] sm:p-7">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-muted">Job {job.id.slice(0, 8)}</div>
                <h2 className="mt-1 text-lg font-semibold text-foreground">{statusLabels[job.status]}</h2>
              </div>
              {job.status === "completed" && (
                <a
                  href={`/api/url-to-book/jobs/${job.id}/download`}
                  download
                  className={PRIMARY_BUTTON_CLASS}
                >
                  <Download className="h-4 w-4" /> Download PDF
                </a>
              )}
            </div>

            <div className="mt-7 space-y-7">
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="font-semibold text-foreground">Scraping pages</span>
                  <span className="text-xs tabular-nums text-muted sm:text-sm">
                    {job.scrapedPages} scraped / {job.totalPages || "discovering"} discovered
                    {" · "}{percentage(job.scrapingPercent)}%
                  </span>
                </div>
                <ProgressBar value={job.scrapingPercent} label="Scraping progress" />
                {job.currentUrl && job.status === "scraping" && (
                  <p className="mt-3 break-all rounded-lg bg-background px-3 py-2 text-xs leading-5 text-muted">Current page: {job.currentUrl}</p>
                )}
              </div>

              {job.translationTarget && (
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-foreground">Text translation ({job.translationTarget})</span>
                    <span className="text-xs tabular-nums text-muted sm:text-sm">
                      {job.translatedPages}/{job.chapterCount || job.totalPages} pages · {job.translatedChunks}/{job.totalToTranslate} chunks
                      {" · "}{percentage(job.translationPercent)}%
                    </span>
                  </div>
                  <ProgressBar
                    value={job.translationPercent}
                    color="bg-sky-500"
                    label="Translation progress"
                    indeterminate={job.status === "translating" && job.totalToTranslate === 0}
                  />
                  {job.currentTranslationItem && job.status === "translating" && (
                    <p className="mt-3 rounded-lg bg-background px-3 py-2 text-xs leading-5 text-muted">Current item: {job.currentTranslationItem}</p>
                  )}
                </div>
              )}
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              <span className="rounded-full bg-accent-soft px-3 py-1.5 text-xs font-medium text-accent">{job.chapterCount} chapters</span>
              <span className="rounded-full bg-surface-alt px-3 py-1.5 text-xs font-medium text-muted">{job.discoveredCount} links discovered</span>
              {job.truncated && <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Page limit reached</span>}
              {job.failedPages.length > 0 && <span className="rounded-full bg-red-100 px-3 py-1.5 text-xs font-medium text-red-800 dark:bg-red-950/40 dark:text-red-200">{job.failedPages.length} page(s) failed</span>}
            </div>

            {job.status === "awaiting-preview" && (
              <div className="mt-7 border-t border-border pt-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Preview scraped chapters</h3>
                    <p className="mt-1.5 max-w-xl text-sm leading-5 text-muted">
                      {job.chapterCount} successful pages; each becomes one chapter named from its URL filename, without the file extension.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-background p-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewIndex((index) => Math.max(0, index - 1))}
                      disabled={previewIndex <= 0}
                      className={`${SECONDARY_BUTTON_CLASS} min-h-10 rounded-lg px-3 py-2 text-xs`}
                    >
                      Previous
                    </button>
                    <label className="flex items-center gap-2 px-2 text-xs font-medium text-muted">
                      Chapter
                      <input
                        type="number"
                        min={1}
                        max={job.chapterCount}
                        value={previewIndex + 1}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          if (Number.isFinite(value)) setPreviewIndex(Math.max(0, Math.min(job.chapterCount - 1, value - 1)));
                        }}
                        className="h-10 w-16 rounded-lg border border-border bg-surface px-2 text-center text-sm font-semibold tabular-nums text-foreground outline-none focus:border-accent focus:ring-4 focus:ring-accent/15"
                      />
                      of {job.chapterCount}
                    </label>
                    <button
                      type="button"
                      onClick={() => setPreviewIndex((index) => Math.min(job.chapterCount - 1, index + 1))}
                      disabled={previewIndex >= job.chapterCount - 1}
                      className={`${SECONDARY_BUTTON_CLASS} min-h-10 rounded-lg px-3 py-2 text-xs`}
                    >
                      Next
                    </button>
                  </div>
                </div>
                {(currentPreview?.title || currentPreview?.url) && (
                  <div className="mt-4 rounded-lg bg-surface-alt px-4 py-3">
                    <div className="text-sm font-medium text-foreground">{currentPreview.title}</div>
                    {currentPreview.url && <div className="mt-1 break-all text-xs text-muted">{currentPreview.url}</div>}
                  </div>
                )}
                <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-white shadow-sm">
                  {!currentPreview ? (
                    <div className="flex h-[420px] items-center justify-center gap-2 text-sm text-muted sm:h-[560px]">
                      <LoaderCircle className="h-4 w-4 animate-spin" /> Loading chapter preview…
                    </div>
                  ) : currentPreview.error ? (
                    <div role="alert" className="flex h-40 items-center justify-center px-6 text-sm text-red-700">
                      {currentPreview.error}
                    </div>
                  ) : currentPreview.document ? (
                    <iframe
                      title={`Preview chapter ${previewIndex + 1}`}
                      srcDoc={currentPreview.document}
                      sandbox=""
                      referrerPolicy="no-referrer"
                      className="h-[420px] w-full bg-white sm:h-[560px]"
                    />
                  ) : (
                    <div className="flex h-40 items-center justify-center text-sm text-muted">Chapter preview is unavailable.</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void startPdfGeneration()}
                  disabled={generatingPdf}
                  className={`${PRIMARY_BUTTON_CLASS} mt-5 w-full sm:w-auto`}
                >
                  {generatingPdf ? <LoaderCircle className="h-4 w-4 animate-spin" /> : job.translationTarget ? <RefreshCw className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                  {job.translationTarget ? "Translate and generate PDF" : "Generate PDF"}
                </button>
              </div>
            )}

            {job.status === "failed" && (
              <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3.5 text-sm leading-5 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {job.error || "The PDF job failed."}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
