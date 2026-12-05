"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  BookOpen,
  Link2,
  LoaderCircle,
  Search,
  CheckSquare,
  Square,
  ArrowUp,
  ArrowDown,
  WandSparkles,
  AlertCircle,
  ListChecks,
  Settings2,
  ChevronDown,
  Languages,
  Moon,
  Sun,
  Globe2,
} from "lucide-react";
import { parseContentToBook } from "@/lib/parse";
import { DEFAULT_BOOK_SETTINGS, type BookDocument, type BookSettings, type DocumentSection } from "@/lib/document";
import { CODE_FONT_OPTIONS, CODE_THEMES, TEXT_FONT_OPTIONS } from "@/lib/customization";
import { TRANSLATION_LANGUAGES, languageName } from "@/lib/languages";
import { UI_LANGUAGE_LABELS, useI18n, type UiLanguage } from "@/lib/i18n";

type Mode = "manual" | "auto";

interface DiscoveredPage {
  url: string;
  title: string;
  depth: number;
  source: "start" | "sidebar" | "nav" | "link" | "sitemap";
  section?: string;
  selected: boolean;
}

export default function Home() {
  const { language, setLanguage, theme, setTheme, t } = useI18n();
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<Mode>("manual");
  const [pages, setPages] = useState<DiscoveredPage[]>([]);
  const [analyzedUrl, setAnalyzedUrl] = useState<string | null>(null);
  const [discoverySource, setDiscoverySource] = useState<string | null>(null);
  const [loadingDiscover, setLoadingDiscover] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
    current?: string;
    stage?: "extract" | "translate";
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failedPages, setFailedPages] = useState<string[]>([]);
  const [settings, setSettings] = useState<BookSettings>(DEFAULT_BOOK_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);

  const selectedPages = useMemo(() => pages.filter((p) => p.selected), [pages]);
  const selectedCount = selectedPages.length;

  async function handleAnalyze() {
    const value = url.trim();
    if (!value) return;
    setLoadingDiscover(true);
    setError(null);
    setPages([]);
    setAnalyzedUrl(null);
    setDiscoverySource(null);
    setFailedPages([]);
    setProgress(null);
    try {
      const res = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: value, mode }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        pages?: Array<{ url: string; title: string; depth: number; source: DiscoveredPage["source"]; section?: string }>;
        startUrl?: string;
        discoverySource?: string;
      };
      if (!res.ok || !data.ok || !data.pages) {
        throw new Error(data.error || "Failed to analyze the website.");
      }
      const discovered: DiscoveredPage[] = data.pages.map((p, i) => ({
        ...p,
        selected: mode === "auto" ? true : i === 0, // manual: select start page by default
      }));
      setPages(discovered);
      setAnalyzedUrl(data.startUrl || value);
      setDiscoverySource(data.discoverySource || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyze the website.");
    } finally {
      setLoadingDiscover(false);
    }
  }

  function togglePage(urlToToggle: string) {
    setPages((prev) => prev.map((p) => (p.url === urlToToggle ? { ...p, selected: !p.selected } : p)));
  }

  function toggleSection(index: number) {
    setPages((prev) => {
      const next = [...prev];
      const root = next[index];
      if (!root) return prev;
      // Select/deselect this page and its descendants (following items with deeper depth).
      let end = index + 1;
      while (end < next.length && next[end].depth > root.depth) end++;
      const shouldSelect = !next.slice(index, end).every((p) => p.selected);
      for (let i = index; i < end; i++) {
        next[i] = { ...next[i], selected: shouldSelect };
      }
      return next;
    });
  }

  function setAll(selected: boolean) {
    setPages((prev) => prev.map((p) => ({ ...p, selected })));
  }

  function move(index: number, dir: -1 | 1) {
    setPages((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  async function handleGenerate() {
    if (selectedPages.length === 0) {
      setError("Select at least one page to include in the book.");
      return;
    }
    setGenerating(true);
    setError(null);
    setFailedPages([]);
    setProgress({ done: 0, total: selectedPages.length });

    const pageDocs: { page: DiscoveredPage; doc: BookDocument }[] = [];
    const failures: string[] = [];
    try {
      for (let i = 0; i < selectedPages.length; i++) {
        const page = selectedPages[i];
        setProgress({ done: i, total: selectedPages.length, current: page.title || page.url, stage: "extract" });

        const res = await fetch("/api/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: page.url }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          url?: string;
          title?: string;
          content?: string;
          format?: "html" | "text";
        };
        if (!res.ok || !data.ok || !data.content) {
          failures.push(`${page.title || page.url}${data.error ? ` (${data.error})` : ""}`);
          continue;
        }
        const parsed = parseContentToBook({
          content: data.content,
          format: data.format === "text" ? "text" : "html",
          source: { kind: "url", label: data.title || page.title, origin: data.url || page.url },
          fallbackTitle: data.title || page.title,
          boldDefinitions: settings.boldDefinitions,
        });
        pageDocs.push({ page, doc: parsed });
      }

      if (pageDocs.length === 0) {
        throw new Error("Could not extract content from the selected pages.");
      }

      setProgress({ done: selectedPages.length, total: selectedPages.length, current: "Building book...", stage: "extract" });
      setFailedPages(failures);

      let book = buildBook(pageDocs, analyzedUrl || url, settings);

      if (settings.translateTo) {
        book = await translateBookOnServer(book, settings, (done, total, current) => {
          setProgress({ done, total, current, stage: "translate" });
        });
      }

      sessionStorage.setItem("docubook.preview", JSON.stringify({ doc: book, settings, failedPages: failures }));
      window.dispatchEvent(new Event("docubook-preview-updated"));
      router.push("/preview");
    } catch (err) {
      setFailedPages(failures);
      setError(err instanceof Error ? err.message : "Failed to generate the book.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-surface/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#6558d9] to-[#0ea5e9] text-white shadow-lg shadow-indigo-200/70">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <div className="text-lg font-semibold tracking-tight text-foreground">DocuBook</div>
            <div className="text-xs text-muted">{t("brandTag")}</div>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/url-to-book"
              className="hidden rounded-lg border bg-surface px-3 py-2 text-xs font-medium text-foreground hover:bg-surface-alt sm:inline-flex"
            >
              URL-to-Book
            </Link>
            <label className="relative inline-flex items-center">
              <Globe2 className="pointer-events-none absolute left-2.5 h-4 w-4 text-muted" />
              <select
                aria-label="Interface language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as UiLanguage)}
                className="rounded-lg border bg-surface py-2 pl-8 pr-2 text-xs font-medium text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
              >
                {Object.entries(UI_LANGUAGE_LABELS).map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-surface text-foreground hover:bg-surface-alt"
              aria-label={theme === "light" ? t("dark") : t("light")}
              title={theme === "light" ? t("dark") : t("light")}
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="mb-10 max-w-3xl">
          <p className="mb-3 inline-flex items-center rounded-full border border-indigo-100 bg-white/80 px-3 py-1 text-xs font-semibold text-accent shadow-sm">
            {t("brandTag")}
          </p>
          <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            {t("heroTitle")}
          </h1>
          <p className="mt-4 text-base leading-7 text-muted">
            {t("heroText")}
          </p>
        </div>

        <section className="rounded-2xl border bg-surface p-6 shadow-sm">
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-foreground">{t("urlLabel")}</span>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleAnalyze();
                    }
                  }}
                  placeholder="https://docs.example.com/"
                  className="w-full rounded-lg border bg-background py-3 pl-10 pr-4 text-sm text-foreground placeholder:text-muted/70 outline-none transition focus:border-accent focus:ring-2 focus:ring-ring"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleAnalyze()}
                disabled={loadingDiscover || !url.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-foreground px-5 py-3 text-sm font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingDiscover ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                {t("analyze")}
              </button>
            </div>
          </label>

          <div className="mt-5 flex flex-wrap gap-3">
            <ModeCard
              active={mode === "manual"}
              onClick={() => setMode("manual")}
              icon={ListChecks}
              title={t("manualTitle")}
              description={t("manualText")}
            />
            <ModeCard
              active={mode === "auto"}
              onClick={() => setMode("auto")}
              icon={WandSparkles}
              title={t("autoTitle")}
              description={t("autoText")}
            />
          </div>
          <p className="mt-3 text-xs text-muted">
            Choose a mode, then analyze the site. You can switch mode and re-analyze.
          </p>
        </section>

        <section className="mt-6 rounded-2xl border bg-surface shadow-sm">
          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className="flex w-full items-center justify-between gap-4 px-6 py-4 text-left"
            aria-expanded={showSettings}
          >
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-surface-alt p-2 text-accent">
                <Settings2 className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-foreground">{t("settingsTitle")}</div>
                <div className="text-xs text-muted">{t("settingsText")}</div>
              </div>
            </div>
            <ChevronDown className={`h-4 w-4 text-muted transition ${showSettings ? "rotate-180" : ""}`} />
          </button>

          {showSettings && (
            <div className="space-y-6 border-t px-6 py-5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Text typography</h3>
                <p className="mt-1 text-xs text-muted">Independent from code styling. “Original” uses a clean book fallback.</p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Font</span>
                    <select
                      value={settings.textFont}
                      onChange={(e) => setSettings((s) => ({ ...s, textFont: e.target.value }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {TEXT_FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Size</span>
                    <select
                      value={settings.textFontSize}
                      onChange={(e) => setSettings((s) => ({ ...s, textFontSize: Number(e.target.value) }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {[9, 10, 11, 12, 13, 14].map((n) => <option key={n} value={n}>{n} pt</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Line height</span>
                    <select
                      value={settings.textLineHeight}
                      onChange={(e) => setSettings((s) => ({ ...s, textLineHeight: Number(e.target.value) }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {[1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Weight</span>
                    <select
                      value={settings.textFontWeight}
                      onChange={(e) => setSettings((s) => ({ ...s, textFontWeight: Number(e.target.value) }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {[300, 400, 500, 600].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                </div>
                <label className="mt-3 flex max-w-xs items-center justify-between gap-3 text-xs text-foreground">
                  <span className="font-medium">Paragraph spacing</span>
                  <span className="flex items-center gap-2">
                    <input
                      type="number"
                      min={4}
                      max={28}
                      value={settings.paragraphSpacing}
                      onChange={(e) => setSettings((s) => ({ ...s, paragraphSpacing: Number(e.target.value) || 12 }))}
                      className="w-20 rounded-lg border bg-background px-3 py-1.5 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    />
                    <span className="text-muted">px</span>
                  </span>
                </label>
              </div>

              <div className="border-t pt-5">
                <h3 className="text-sm font-semibold text-foreground">Code typography &amp; theme</h3>
                <p className="mt-1 text-xs text-muted">
                  Code settings never affect the normal text font.
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Theme</span>
                    <select
                      value={settings.codeTheme}
                      onChange={(e) => setSettings((s) => ({ ...s, codeTheme: e.target.value as BookSettings["codeTheme"] }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {CODE_THEMES.map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Font</span>
                    <select
                      value={settings.codeFont}
                      onChange={(e) => setSettings((s) => ({ ...s, codeFont: e.target.value }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {CODE_FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Size</span>
                    <select
                      value={settings.codeFontSize}
                      onChange={(e) => setSettings((s) => ({ ...s, codeFontSize: Number(e.target.value) }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {[8, 8.5, 9, 9.5, 10, 10.5, 11, 12].map((n) => <option key={n} value={n}>{n} pt</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Line height</span>
                    <select
                      value={settings.codeLineHeight}
                      onChange={(e) => setSettings((s) => ({ ...s, codeLineHeight: Number(e.target.value) }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {[1.3, 1.4, 1.5, 1.6, 1.7, 1.8].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Weight</span>
                    <select
                      value={settings.codeFontWeight}
                      onChange={(e) => setSettings((s) => ({ ...s, codeFontWeight: Number(e.target.value) }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      {[300, 400, 500, 600].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <label className="flex items-end gap-3 pb-1 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={settings.codeLineNumbers}
                      onChange={(e) => setSettings((s) => ({ ...s, codeLineNumbers: e.target.checked }))}
                      className="h-4 w-4 rounded border-border"
                    />
                    Show code line numbers
                  </label>
                </div>
                {settings.codeTheme === "original" && (
                  <p className="mt-3 rounded-lg border bg-background px-3 py-2 text-xs leading-5 text-muted">
                    Original code styling cannot always be detected reliably. A neutral fallback is used by default; choose a theme to override it.
                  </p>
                )}
              </div>

              <div className="border-t pt-5">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Languages className="h-4 w-4 text-accent" />
                  Language &amp; translation
                </h3>
                <p className="mt-1 text-xs text-muted">
                  Translate the generated book with Google Translate (google-translate-api-x). Code blocks, inline
                  code, links, and document structure are preserved.
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Translate book to</span>
                    <select
                      value={settings.translateTo}
                      onChange={(e) => setSettings((s) => ({ ...s, translateTo: e.target.value }))}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring"
                    >
                      <option value="">None (keep original language)</option>
                      {TRANSLATION_LANGUAGES.map((language) => (
                        <option key={language.code} value={language.code}>
                          {language.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium text-foreground">Source language</span>
                    <select
                      value={settings.translateFrom}
                      onChange={(e) => setSettings((s) => ({ ...s, translateFrom: e.target.value }))}
                      disabled={!settings.translateTo}
                      className="w-full rounded-lg border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <option value="">Auto-detect</option>
                      {TRANSLATION_LANGUAGES.map((language) => (
                        <option key={language.code} value={language.code}>
                          {language.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {settings.translateTo && (
                  <p className="mt-3 rounded-lg border bg-background px-3 py-2 text-xs leading-5 text-muted">
                    The whole book will be translated to {languageName(settings.translateTo)}. No API key is required;
                    translation runs through Google Translate on the server, and code blocks are never altered.
                  </p>
                )}
              </div>

              <div className="border-t pt-5">
                <h3 className="text-sm font-semibold text-foreground">Content emphasis</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="flex items-start gap-3 rounded-lg border bg-background px-3 py-3 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={settings.boldDefinitions}
                      onChange={(e) => setSettings((s) => ({ ...s, boldDefinitions: e.target.checked }))}
                      className="mt-0.5 h-4 w-4 rounded border-border"
                    />
                    <span>
                      <span className="block font-medium">Bold definitions &amp; key statements</span>
                      <span className="mt-0.5 block text-xs text-muted">Only normal prose is emphasized; code is never altered.</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-3 rounded-lg border bg-background px-3 py-3 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={settings.includeInterviewQuestions}
                      onChange={(e) => setSettings((s) => ({ ...s, includeInterviewQuestions: e.target.checked }))}
                      className="mt-0.5 h-4 w-4 rounded border-border"
                    />
                    <span>
                      <span className="block font-medium">Interview questions appendix</span>
                      <span className="mt-0.5 block text-xs text-muted">Adds common questions and frequently asked topics at the end.</span>
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSettings(DEFAULT_BOOK_SETTINGS)}
                  className="rounded-lg border bg-background px-3 py-2 text-xs font-medium text-muted hover:bg-surface-alt hover:text-foreground"
                >
                  Reset to defaults
                </button>
              </div>
            </div>
          )}
        </section>

        {error && (
          <div className="mt-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none" />
            <p>{error}</p>
          </div>
        )}

        {pages.length > 0 && (
          <section className="mt-6 rounded-2xl border bg-surface p-6 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-foreground">{t("discovered")}</h2>
                <p className="mt-1 text-sm text-muted">
                  {pages.length} page{pages.length === 1 ? "" : "s"} found
                  {analyzedUrl ? <> for <span className="text-foreground/80">{analyzedUrl}</span></> : null}.{" "}
                  <span className="font-medium text-foreground">{selectedCount}</span> selected.
                </p>
                {discoverySource && (
                  <p className="mt-1 text-xs text-muted">
                    Discovery source: <span className="font-medium text-foreground/80">{discoverySource === "sidebar" ? "Documentation sidebar (primary)" : discoverySource}</span>. Original order preserved.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setAll(true)} className="rounded-lg border bg-background px-3 py-2 text-sm text-foreground hover:bg-surface-alt">
                  {t("selectAll")}
                </button>
                <button type="button" onClick={() => setAll(false)} className="rounded-lg border bg-background px-3 py-2 text-sm text-foreground hover:bg-surface-alt">
                  {t("selectNone")}
                </button>
              </div>
            </div>

            <div className="mt-5 divide-y rounded-xl border bg-background">
              {pages.map((page, index) => {
                const hasChildren = index < pages.length - 1 && pages[index + 1].depth > page.depth;
                return (
                  <div key={page.url} className="flex items-center gap-3 px-4 py-3">
                    <button
                      type="button"
                      onClick={() => togglePage(page.url)}
                      className="flex-none text-accent"
                      aria-label={page.selected ? `Deselect ${page.title}` : `Select ${page.title}`}
                    >
                      {page.selected ? <CheckSquare className="h-5 w-5" /> : <Square className="h-5 w-5 text-muted" />}
                    </button>
                    <div className="min-w-0 flex-1" style={{ paddingLeft: `${Math.min(page.depth, 5) * 16}px` }}>
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">{page.title}</p>
                        {index === 0 && (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">Start</span>
                        )}
                        {page.section && page.depth > 0 && (
                          <span className="hidden rounded-full bg-surface-alt px-2 py-0.5 text-[10px] text-muted sm:inline">{page.section}</span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted">{page.url}</p>
                    </div>
                    <div className="flex flex-none items-center gap-1">
                      {hasChildren && (
                        <button
                          type="button"
                          onClick={() => toggleSection(index)}
                          className="mr-1 hidden rounded-md border px-2 py-1 text-[11px] text-muted hover:bg-surface-alt hover:text-foreground sm:inline-flex"
                          title="Select/deselect this section and its child pages"
                        >
                          Section
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => move(index, -1)}
                        disabled={index === 0}
                        className="rounded-md p-1.5 text-muted hover:bg-surface-alt hover:text-foreground disabled:opacity-30"
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, 1)}
                        disabled={index === pages.length - 1}
                        className="rounded-md p-1.5 text-muted hover:bg-surface-alt hover:text-foreground disabled:opacity-30"
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {failedPages.length > 0 && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                <p className="font-medium">Some pages could not be extracted ({failedPages.length}):</p>
                <ul className="mt-1 list-disc pl-5 text-xs">
                  {failedPages.slice(0, 8).map((f) => <li key={f} className="truncate">{f}</li>)}
                </ul>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-4 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm text-muted">
                {generating && progress ? (
                  progress.stage === "translate" ? (
                    <span className="block min-w-52">
                      <span className="inline-flex items-center gap-2 text-foreground">
                        <LoaderCircle className="h-4 w-4 animate-spin text-accent" />
                        {t("translating")}
                        <span className="text-muted">{progress.done}/{progress.total}</span>
                        {progress.current ? <span className="text-muted">— {progress.current}</span> : null}
                      </span>
                      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-alt" role="progressbar" aria-label="Translation progress">
                        <span className="block h-full w-1/3 animate-pulse rounded-full bg-accent" />
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-foreground">
                      <LoaderCircle className="h-4 w-4 animate-spin text-accent" />
                      {t("generatingExtract")} {Math.min(progress.done + 1, progress.total)} / {progress.total}
                      {progress.current ? <span className="text-muted">— {progress.current}</span> : null}
                    </span>
                  )
                ) : (
                  <span>
                    {t("ready")} · <span className="font-medium text-foreground">{selectedCount}</span> selected
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={generating || selectedCount === 0}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-medium text-white transition hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-50"
              >
                {generating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4" />}
                {t("generate")}
              </button>
            </div>
          </section>
        )}

        <footer className="mt-10 text-xs leading-5 text-muted">
          DocuBook only fetches public pages, respects safe URL rules, and does not bypass authentication or paywalls.
          Use it only for content you have the right to save.
        </footer>
      </main>
    </div>
  );
}

function ModeCard({
  active,
  onClick,
  icon: Icon,
  title,
  description,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof BookOpen;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "flex min-w-[220px] flex-1 items-start gap-3 rounded-xl border p-4 text-left transition",
        active ? "border-accent bg-accent-soft/50 ring-1 ring-accent/30" : "bg-background hover:bg-surface-alt",
      ].join(" ")}
    >
      <div className={["mt-0.5 rounded-lg p-2", active ? "bg-accent text-white" : "bg-surface-alt text-muted"].join(" ")}>
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <div className="text-sm font-medium text-foreground">{title}</div>
        <div className="mt-1 text-xs leading-5 text-muted">{description}</div>
      </div>
    </button>
  );
}

function normalizeTitle(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").replace(/[^a-z0-9 ]/g, "").trim();
}

async function translateBookOnServer(
  book: BookDocument,
  settings: BookSettings,
  onProgress: (done: number, total: number, current: string) => void,
): Promise<BookDocument> {
  const total = book.sections.length + 1;
  const translateDocument = async (doc: BookDocument): Promise<BookDocument> => {
    const response = await fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        doc,
        target: settings.translateTo,
        source: settings.translateFrom || undefined,
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      doc?: BookDocument;
    };

    if (!response.ok || !data.ok || !data.doc) {
      throw new Error(data.error || "Translation failed.");
    }

    return data.doc;
  };

  onProgress(0, total, "Translating book title");
  const translatedTitle = await translateDocument({ ...book, sections: [], bodyHtml: "" });
  const sections: DocumentSection[] = [];
  let translatedFrom = translatedTitle.translatedFrom;

  for (const [index, section] of book.sections.entries()) {
    onProgress(index + 1, total, `Translating ${section.title || `section ${index + 1}`}`);
    const translated = await translateDocument({
      ...book,
      title: "",
      subtitle: undefined,
      sections: [section],
      bodyHtml: "",
    });
    const translatedSection = translated.sections[0];
    if (!translatedSection) throw new Error(`Translation returned no content for "${section.title}".`);
    sections.push(translatedSection);
    translatedFrom ||= translated.translatedFrom;
  }

  onProgress(total, total, "Translation complete");
  const wordCount = sections.reduce((count, section) => {
    const text = new DOMParser().parseFromString(section.html, "text/html").body.textContent || "";
    return count + text.split(/\s+/).filter(Boolean).length + section.title.split(/\s+/).filter(Boolean).length;
  }, 0);

  return {
    ...book,
    title: translatedTitle.title,
    subtitle: translatedTitle.subtitle,
    sections,
    bodyHtml: sections
      .map((section) => `<h${section.level}>${escapeHtml(section.title)}</h${section.level}>${section.html}`)
      .join("\n"),
    wordCount,
    translatedTo: settings.translateTo,
    translatedFrom: settings.translateFrom || translatedFrom,
  };
}

function buildBook(
  pages: { page: DiscoveredPage; doc: BookDocument }[],
  sourceUrl: string,
  settings: BookSettings,
): BookDocument {
  const sections: DocumentSection[] = [];
  let totalWords = 0;

  for (let i = 0; i < pages.length; i++) {
    const { page, doc } = pages[i];
    totalWords += doc.wordCount;
    const pageId = `page-${i + 1}`;
    const pageTitle = page.title || doc.title || `Page ${i + 1}`;
    // Sidebar depth becomes the book hierarchy: depth 0 -> chapter, depth 1 -> subchapter.
    const baseLevel = Math.min(Math.max(page.depth + 1, 1), 3);

    if (doc.sections.length <= 1) {
      const only = doc.sections[0];
      sections.push({
        id: pageId,
        title: pageTitle,
        level: baseLevel,
        html: only?.html || doc.bodyHtml || "",
      });
      continue;
    }

    // Keep the page as one book section containing its content.
    // The first internal heading is skipped when it duplicates the page title.
    const first = doc.sections[0];
    const firstIsDuplicate = normalizeTitle(first.title) === normalizeTitle(pageTitle);

    const pageHtml = firstIsDuplicate ? first.html : "";
    const internalSections = firstIsDuplicate ? doc.sections.slice(1) : doc.sections;

    sections.push({
      id: pageId,
      title: pageTitle,
      level: baseLevel,
      html: pageHtml,
    });

    for (let j = 0; j < internalSections.length; j++) {
      const s = internalSections[j];
      sections.push({
        id: `${pageId}-${j + 1}`,
        title: s.title,
        level: Math.min(3, Math.max(baseLevel + 1, baseLevel + Math.min(s.level, 2))),
        html: s.html,
      });
    }
  }

  if (settings.includeInterviewQuestions) {
    sections.push(buildInterviewAppendix(sections));
  }

  const firstDoc = pages[0]?.doc;
  return {
    title: pages.length === 1 ? (firstDoc?.title || pageLabel(sourceUrl)) : (pageLabel(sourceUrl) + " Book"),
    subtitle: pages.length > 1 ? `Compiled from ${pages.length} pages in documentation order` : undefined,
    source: { kind: "url", label: sourceUrl, origin: sourceUrl },
    generatedAt: new Date().toISOString(),
    sections,
    bodyHtml: sections.map((s) => `<h${s.level}>${escapeHtml(s.title)}</h${s.level}>${s.html}`).join("\n"),
    wordCount: totalWords,
  };
}

function buildInterviewAppendix(sections: DocumentSection[]): DocumentSection {
  const topics: string[] = [];
  const seen = new Set<string>();

  for (const section of sections) {
    if (section.level > 2) continue;
    const title = section.title.replace(/\s+/g, " ").trim();
    if (title.length < 3 || title.length > 90) continue;
    const key = normalizeTitle(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    topics.push(title);
    if (topics.length >= 18) break;
  }

  if (topics.length === 0) {
    topics.push("The main concepts covered in this documentation");
  }

  const questionGroups = topics
    .map(
      (topic, index) => `<li>
<strong>${index + 1}. ${escapeHtml(topic)}</strong>
<ul>
<li>What is ${escapeHtml(topic)}, and why does it matter?</li>
<li>How would you explain ${escapeHtml(topic)} to a teammate with a short example?</li>
<li>What common mistakes, edge cases, or trade-offs should you watch for with ${escapeHtml(topic)}?</li>
</ul>
</li>`,
    )
    .join("\n");

  const topicList = topics.map((topic) => `<li>${escapeHtml(topic)}</li>`).join("\n");

  return {
    id: "interview-questions",
    title: "Interview Questions & Frequently Asked Topics",
    level: 1,
    html: `<p>Use this appendix for a final review of the concepts covered in this book. It focuses on definitions, theories, and practical scenarios that commonly appear in technical interviews.</p>
<h3>Common interview questions</h3>
<ol class="interview-questions">
${questionGroups}
</ol>
<h3>Frequently asked topics</h3>
<ul class="interview-topics">
${topicList}
</ul>`,
  };
}

function pageLabel(raw: string): string {
  try {
    const u = new URL(raw);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "DocuBook Export";
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
