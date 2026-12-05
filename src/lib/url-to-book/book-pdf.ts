import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ScrapedChapter } from "./types";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function pageNameFromUrl(rawUrl: string): string {
  const pathname = new URL(rawUrl).pathname;
  const segments = pathname.split("/").filter(Boolean);
  const name = decodeURIComponent(segments.at(-1) || "index");
  return name.replace(/\.(?:html?|xhtml|shtml|php\d*|asp|aspx|jsp|md|mdx|markdown|txt|rst)$/i, "") || "index";
}

export function buildBookHtml(startUrl: string, chapters: ScrapedChapter[]): string {
  const toc = chapters.map((chapter, index) =>
    `<li><a href="#chapter-${index + 1}"><span>${index + 1}</span><strong>${escapeHtml(pageNameFromUrl(chapter.url))}</strong></a></li>`
  ).join("");

  const bodies = chapters.map((chapter, index) => `
    <section class="chapter" id="chapter-${index + 1}">
      <div class="chapter-kicker">Chapter ${index + 1}</div>
      <h1>${escapeHtml(pageNameFromUrl(chapter.url))}</h1>
      <div class="chapter-source">${escapeHtml(chapter.url)}</div>
      <div class="chapter-content">${chapter.html}</div>
    </section>
  `).join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(pageNameFromUrl(startUrl))}</title>
  <style>
    @page {
      size: A4;
      margin: 18mm 16mm 20mm 16mm;
      @bottom-center {
        content: "Page " counter(page) " of " counter(pages);
        color: #667085;
        font-family: Georgia, serif;
        font-size: 9pt;
      }
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; color: #172033; font-family: Georgia, "Times New Roman", serif; }
    body { font-size: 11pt; line-height: 1.62; }
    .toc { break-after: page; page-break-after: always; padding-top: 12mm; }
    .toc h1 { font-size: 28pt; margin: 0 0 12mm; }
    .toc ol { list-style: none; margin: 0; padding: 0; }
    .toc li { border-bottom: 1px dotted #cbd5e1; }
    .toc a { color: #172033; text-decoration: none; display: flex; gap: 5mm; padding: 4mm 0; }
    .toc a span { min-width: 12mm; color: #6558d9; }
    .chapter { break-before: page; page-break-before: always; }
    .chapter-kicker { color: #6558d9; text-transform: uppercase; letter-spacing: .12em; font-size: 9pt; }
    .chapter h1 { font-size: 25pt; line-height: 1.12; margin: 3mm 0 4mm; break-after: avoid; overflow-wrap: anywhere; }
    .chapter-source { color: #667085; font-size: 8.5pt; border-bottom: 1px solid #dbe3ef; padding-bottom: 4mm; margin-bottom: 7mm; overflow-wrap: anywhere; }
    .chapter-content h1, .chapter-content h2, .chapter-content h3 { break-after: avoid; page-break-after: avoid; }
    .chapter-content h1 { font-size: 20pt; }
    .chapter-content h2 { font-size: 16pt; margin-top: 8mm; }
    .chapter-content h3 { font-size: 13pt; margin-top: 6mm; }
    .chapter-content p { margin: 0 0 4mm; }
    .chapter-content ul, .chapter-content ol { margin: 2mm 0 5mm; padding-left: 7mm; }
    .chapter-content li { margin-bottom: 1.5mm; }
    .chapter-content a { color: #4f46b9; }
    .chapter-content img { max-width: 100%; height: auto; break-inside: avoid; }
    .chapter-content pre {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      background: #f6f8fb;
      border: 1px solid #dbe3ef;
      border-radius: 5px;
      padding: 4mm;
      font-family: "Courier New", monospace;
      font-size: 8.5pt;
      line-height: 1.45;
      break-inside: avoid;
    }
    .chapter-content code { font-family: "Courier New", monospace; }
    .chapter-content table { width: 100%; border-collapse: collapse; margin: 5mm 0; break-inside: avoid; }
    .chapter-content th, .chapter-content td { border: 1px solid #dbe3ef; padding: 2mm; vertical-align: top; }
    .chapter-content th { background: #eef2ff; }
  </style>
</head>
<body>
  <section class="toc">
    <h1>Table of Contents</h1>
    <ol>${toc}</ol>
  </section>
  ${bodies}
</body>
</html>`;
}

export async function writeBookHtmlFile(
  startUrl: string,
  chapters: Omit<ScrapedChapter, "html">[],
  readChapterHtml: (index: number) => Promise<string>,
  htmlPath: string,
): Promise<void> {
  const toc = chapters.map((chapter, index) =>
    `<li><a href="#chapter-${index + 1}"><span>${index + 1}</span><strong>${escapeHtml(pageNameFromUrl(chapter.url))}</strong></a></li>`,
  ).join("");

  const file = await fs.open(htmlPath, "w");
  try {
    await file.writeFile(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(pageNameFromUrl(startUrl))}</title>
<style>
@page{size:A4;margin:18mm 16mm 20mm 16mm;@bottom-center{content:"Page " counter(page) " of " counter(pages);color:#667085;font-family:Georgia,serif;font-size:9pt}}
*{box-sizing:border-box}html,body{margin:0;padding:0;color:#172033;font-family:Georgia,"Times New Roman",serif}body{font-size:11pt;line-height:1.62}
.chapter-kicker{color:#6558d9;text-transform:uppercase;letter-spacing:.14em;font-size:9pt}
.toc{break-after:page;page-break-after:always;padding-top:12mm}.toc h1{font-size:28pt;margin:0 0 12mm}.toc ol{list-style:none;margin:0;padding:0}.toc li{border-bottom:1px dotted #cbd5e1}
.toc a{color:#172033;text-decoration:none;display:flex;gap:5mm;padding:4mm 0}.toc a span{min-width:12mm;color:#6558d9}
.chapter{break-before:page;page-break-before:always}.chapter h1{font-size:25pt;line-height:1.12;margin:3mm 0 4mm;break-after:avoid;overflow-wrap:anywhere}
.chapter-source{font-size:8.5pt;color:#667085;border-bottom:1px solid #dbe3ef;padding-bottom:4mm;margin-bottom:7mm;overflow-wrap:anywhere}
.chapter-content h1,.chapter-content h2,.chapter-content h3{break-after:avoid;page-break-after:avoid}.chapter-content h1{font-size:20pt}.chapter-content h2{font-size:16pt;margin-top:8mm}.chapter-content h3{font-size:13pt;margin-top:6mm}
.chapter-content p{margin:0 0 4mm}.chapter-content ul,.chapter-content ol{margin:2mm 0 5mm;padding-left:7mm}.chapter-content li{margin-bottom:1.5mm}
.chapter-content a{color:#4f46b9}.chapter-content img{max-width:100%;height:auto;break-inside:avoid}
.chapter-content pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f6f8fb;border:1px solid #dbe3ef;border-radius:5px;padding:4mm;font-family:"Courier New",monospace;font-size:8.5pt;line-height:1.45;break-inside:avoid}
.chapter-content code{font-family:"Courier New",monospace}.chapter-content table{width:100%;border-collapse:collapse;margin:5mm 0;break-inside:avoid}
.chapter-content th,.chapter-content td{border:1px solid #dbe3ef;padding:2mm;vertical-align:top}.chapter-content th{background:#eef2ff}
</style></head><body>
<section class="toc"><h1>Table of Contents</h1><ol>${toc}</ol></section>`);

    for (let index = 0; index < chapters.length; index++) {
      const chapter = chapters[index];
      const html = await readChapterHtml(index);
      await file.writeFile(`<section class="chapter" id="chapter-${index + 1}">
<div class="chapter-kicker">Chapter ${index + 1}</div><h1>${escapeHtml(pageNameFromUrl(chapter.url))}</h1>
<div class="chapter-source">${escapeHtml(chapter.url)}</div><div class="chapter-content">${html}</div></section>`);
    }

    await file.writeFile("</body></html>");
  } finally {
    await file.close();
  }
}

export async function renderPdf(html: string, jobId: string): Promise<string> {
  const dir = join(tmpdir(), "docubook-url-to-book");
  await fs.mkdir(dir, { recursive: true });
  const htmlPath = join(dir, `${jobId}.html`);
  await fs.writeFile(htmlPath, html, "utf8");
  return renderPdfFromFile(htmlPath, jobId);
}

export async function renderPdfFromFile(htmlPath: string, jobId: string): Promise<string> {
  const dir = join(tmpdir(), "docubook-url-to-book");
  await fs.mkdir(dir, { recursive: true });
  const pdfPath = join(dir, `${jobId}.pdf`);
  const executable =
    process.env.CHROME_EXECUTABLE_PATH ||
    (await resolveChromeExecutable());

  await new Promise<void>((resolve, reject) => {
    const args = [
      "--headless",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      `--print-to-pdf=${pdfPath}`,
      "--no-pdf-header-footer",
      `file://${htmlPath}`,
    ];
    const child = spawn(/*turbopackIgnore: true*/ executable, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr?.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`Chrome PDF rendering failed (${code}): ${stderr.slice(0, 500)}`)));
  });

  return pdfPath;
}

async function resolveChromeExecutable(): Promise<string> {
  const candidates = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error("Chrome was not found. Set CHROME_EXECUTABLE_PATH to a Chrome/Chromium executable.");
}
