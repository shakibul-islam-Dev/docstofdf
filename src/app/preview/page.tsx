"use client";

import Link from "next/link";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { ArrowLeft, Globe2, Moon, Printer, Sun } from "lucide-react";
import type { BookDocument, BookSettings } from "@/lib/document";
import {
  CODE_FONT_OPTIONS,
  TEXT_FONT_OPTIONS,
  codeThemeCss,
  fontStack,
  googleFontsUrl,
} from "@/lib/customization";
import { languageName } from "@/lib/languages";
import { UI_LANGUAGE_LABELS, useI18n, type UiLanguage } from "@/lib/i18n";
import "./print.css";

interface PreviewPayload {
  doc: BookDocument;
  settings: BookSettings;
  failedPages?: string[];
}

const PREVIEW_STORAGE_KEY = "docubook.preview";

function getPreviewStorageSnapshot(): string | null {
  return typeof window === "undefined" ? null : window.sessionStorage.getItem(PREVIEW_STORAGE_KEY);
}

function subscribeToPreviewStorage(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("docubook-preview-updated", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("docubook-preview-updated", onStoreChange);
  };
}

function subscribeToHydration(onStoreChange: () => void): () => void {
  void onStoreChange;
  return () => {};
}

function getHydrationSnapshot(): boolean {
  return typeof window !== "undefined";
}

function isPayload(value: unknown): value is PreviewPayload {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  const doc = v.doc as Record<string, unknown> | undefined;
  const settings = v.settings as Record<string, unknown> | undefined;
  return !!doc && typeof doc.title === "string" && Array.isArray(doc.sections) && !!settings;
}

export default function PreviewPage() {
  const { language, setLanguage, theme, setTheme, t } = useI18n();
  const hydrated = useSyncExternalStore(subscribeToHydration, getHydrationSnapshot, () => false);
  const rawPayload = useSyncExternalStore(
    subscribeToPreviewStorage,
    getPreviewStorageSnapshot,
    () => null,
  );
  const payload = useMemo<PreviewPayload | null>(() => {
    try {
      if (!rawPayload) return null;
      const parsed = JSON.parse(rawPayload) as unknown;
      return isPayload(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }, [rawPayload]);
  const checked = hydrated;

  const pageStyle = useMemo(() => {
    if (!payload) return "";
    const { settings } = payload;
    const size = settings.pageSize;
    const margin = settings.marginMm;
    const textFont = fontStack(TEXT_FONT_OPTIONS, settings.textFont);
    const codeFont = fontStack(CODE_FONT_OPTIONS, settings.codeFont);
    const lineNumberCss = settings.codeLineNumbers
      ? `.book-section-body pre code .code-line { display: block; }
.book-section-body pre code .code-line-number { display: inline-block; width: 2.6em; margin-right: 1em; text-align: right; opacity: 0.55; user-select: none; }`
      : "";

    return `@page { size: ${size}; margin: ${margin}mm; ${settings.showPageNumbers ? "@bottom-center { content: counter(page); font-size: 9px; color: #777; }" : ""} }
@media print { .book-paper-inner, .book-cover, .book-toc, .book-content { padding-left: ${margin}mm; padding-right: ${margin}mm; } .book-cover { padding-top: ${margin + 8}mm; padding-bottom: ${margin}mm; } }
.book-paper .book-section-body, .book-paper .book-heading, .book-paper .book-cover-title, .book-paper .book-toc-title, .book-paper .book-cover-subtitle { font-family: ${textFont}; }
.book-paper .book-section-body { font-size: ${settings.textFontSize}pt; line-height: ${settings.textLineHeight}; font-weight: ${settings.textFontWeight}; }
.book-paper .book-section-body p { margin-bottom: ${settings.paragraphSpacing}px; }
.book-paper .book-section-body strong { font-weight: 700; }
.book-paper .book-section-body pre, .book-paper .book-section-body code { font-family: ${codeFont}; }
.book-paper .book-section-body pre { font-size: ${settings.codeFontSize}pt; line-height: ${settings.codeLineHeight}; font-weight: ${settings.codeFontWeight}; }
.book-paper .book-section-body code:not(pre code) { font-size: 0.9em; }
.book-appendix { page-break-before: always; break-before: page; }
${codeThemeCss(settings.codeTheme)}
${lineNumberCss}`;
  }, [payload]);

  // Add line numbers only to plain-text code blocks. Highlighted blocks are left intact.
  useEffect(() => {
    if (!payload?.settings.codeLineNumbers) return;
    const codeBlocks = document.querySelectorAll<HTMLElement>(".book-section-body pre > code");
    codeBlocks.forEach((code) => {
      if (code.querySelector("*")) return;
      const text = (code.textContent ?? "").replace(/\n$/, "");
      const lines = text.split("\n");
      code.innerHTML = lines
        .map(
          (line, index) =>
            `<span class="code-line"><span class="code-line-number">${index + 1}</span><span class="code-line-content">${escapeHtml(line) || " "}</span></span>`,
        )
        .join("");
    });
  }, [payload]);

  if (!checked) {
    return <div className="min-h-screen bg-[#eceae6]" />;
  }

  if (!payload) {
    return (
      <div className="book-page">
        <div className="book-empty">
          <h1>{t("noBook")}</h1>
          <p>{t("noBookText")}</p>
          <Link href="/" className="book-btn book-btn-primary">
            <ArrowLeft size={16} />
            {t("backWorkspace")}
          </Link>
        </div>
      </div>
    );
  }

  const { doc, settings } = payload;
  const generatedLocale = language === "bn" ? "bn-BD" : language === "hi" ? "hi-IN" : language === "ar" ? "ar" : language === "fr" ? "fr-FR" : language === "de" ? "de-DE" : language === "es" ? "es-ES" : "en-US";
  const generatedDate = new Date(doc.generatedAt).toLocaleDateString(generatedLocale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const fontsHref = googleFontsUrl(settings.textFont, settings.codeFont);
  const handlePrint = () => {
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => window.print()).catch(() => window.print());
    } else {
      window.print();
    }
  };

  return (
    <div className="book-page">
      <style dangerouslySetInnerHTML={{ __html: pageStyle }} />
      {fontsHref && <link rel="stylesheet" href={fontsHref} />}
      <div className="book-toolbar">
        <div className="book-toolbar-inner">
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Link href="/" className="book-btn" style={{ padding: "9px 12px" }}>
              <ArrowLeft size={16} />
              {t("back")}
            </Link>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: "#1f1d1a" }}>{doc.title}</div>
              <div style={{ fontSize: 12, color: "#6b6760" }}>
                {doc.sections.length} sections · {doc.wordCount.toLocaleString()} words
              </div>
            </div>
          </div>
          <div className="book-toolbar-actions">
            <label style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
              <Globe2 size={15} style={{ position: "absolute", left: 8, color: "#667085", pointerEvents: "none" }} />
              <select
                aria-label="Interface language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as UiLanguage)}
                style={{ height: 36, border: "1px solid #dbe3ef", borderRadius: 8, background: "#fff", color: "#172033", padding: "0 8px 0 30px", fontSize: 12 }}
              >
                {Object.entries(UI_LANGUAGE_LABELS).map(([code, name]) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className="book-btn"
              style={{ width: 36, height: 36, justifyContent: "center", padding: 0 }}
              aria-label={theme === "light" ? t("dark") : t("light")}
            >
              {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}
            </button>
            <button type="button" className="book-btn book-btn-primary" onClick={handlePrint}>
              <Printer size={16} />
              {t("print")}
            </button>
          </div>
        </div>
      </div>

      <div className="book-shell">
        {payload.failedPages && payload.failedPages.length > 0 && (
          <div className="no-print" style={{ maxWidth: 1100, margin: "0 auto 16px", padding: "12px 16px", background: "#fff8e6", border: "1px solid #f0e0a8", borderRadius: 10, color: "#7a5b00", fontSize: 13 }}>
            <strong>{payload.failedPages.length} page(s) could not be extracted</strong> and were not included in this book:
            <ul style={{ margin: "6px 0 0 18px" }}>
              {payload.failedPages.slice(0, 10).map((f) => <li key={f}>{f}</li>)}
            </ul>
          </div>
        )}
        <article className="book-paper">
          <section className="book-cover">
            <div>
              <div className="book-cover-top">DocuBook</div>
            </div>
            <div>
              <h1 className="book-cover-title">{doc.title}</h1>
              {doc.subtitle && <p className="book-cover-subtitle">{doc.subtitle}</p>}
              <div className="book-cover-rule" />
              <div className="book-cover-meta">
                {settings.showSource && doc.source.origin && (
                  <div>
                    <strong>Source:</strong> {doc.source.origin}
                  </div>
                )}
                {settings.showSource && !doc.source.origin && doc.source.label && (
                  <div>
                    <strong>Source:</strong> {doc.source.label}
                  </div>
                )}
                <div>
                  <strong>Generated:</strong> {generatedDate}
                </div>
                <div>
                  <strong>Format:</strong> Classic Technical Book · {settings.pageSize}
                </div>
                {doc.translatedTo && (
                  <div>
                    <strong>Language:</strong> {languageName(doc.translatedTo)}
                    {doc.translatedFrom ? ` (from ${languageName(doc.translatedFrom)})` : ""}
                    {" · Google Translate"}
                  </div>
                )}
              </div>
            </div>
            <div className="book-cover-meta" style={{ fontSize: 11 }}>
              Generated with DocuBook
            </div>
          </section>

          {settings.showToc && doc.sections.length > 0 && (
            <nav className="book-toc" aria-label="Table of contents">
              <h2 className="book-toc-title">{t("toc")}</h2>
              <ol className="book-toc-list">
                {doc.sections.map((section, index) => (
                  <li key={section.id} className="book-toc-item">
                    <a
                      href={`#${section.id}`}
                      className={[
                        "book-toc-link",
                        section.level === 2 ? "book-toc-level-2" : "",
                        section.level >= 3 ? "book-toc-level-3" : "",
                      ].join(" ")}
                    >
                      <span className="book-toc-num">{index + 1}.</span>
                      <span>{section.title}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          <div className="book-content">
            {doc.sections.map((section) => {
              const Tag = section.level <= 1 ? "h1" : section.level === 2 ? "h2" : "h3";
              return (
                <section
                  key={section.id}
                  id={section.id}
                  className={`book-section ${section.id === "interview-questions" ? "book-appendix" : ""}`}
                >
                  <Tag className={`book-heading book-heading-${section.level}`}>{section.title}</Tag>
                  <div
                    className="book-section-body"
                    // Content is sanitized by the parse pipeline before being stored.
                    dangerouslySetInnerHTML={{ __html: section.html }}
                  />
                </section>
              );
            })}

            {settings.showSource && doc.source.origin && (
              <div className="book-footer-note">
                Source: {doc.source.origin}
                <br />
                Generated on {generatedDate} with DocuBook. Original content remains the property of its respective owner.
              </div>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
