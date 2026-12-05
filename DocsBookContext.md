# DocuBook Project Context

Updated: 2026-12-05

This section records the current implementation and the decisions that future work
must preserve. The product goals below are useful guidance, but check the code
before assuming a goal is already implemented.

## Application Structure

- The application uses Next.js 16 App Router, TypeScript, React, and Tailwind CSS.
- `/` is the existing URL/document-to-book workspace. `/preview` is its existing
  print preview. Keep these routes and their APIs intact when changing the
  URL-to-Book feature.
- `/url-to-book` is a separate URL-to-Book PDF workflow.
- Shared theme colors and dark-mode tokens are defined in
  `src/app/globals.css`.

## URL-to-Book Implementation

### User flow

1. The user enters a starting URL and can add more URLs individually, by pasting
   multiple links, or by importing a text file.
2. Pasted links are parsed and added to the queued URL list immediately. The list
   supports reordering, removal, and pagination.
3. The user chooses unlimited crawling or a page limit and may enable text
   translation.
4. The async job discovers and scrapes pages. Its status and scrape progress are
   polled by the UI.
5. Once scraping finishes, the job pauses at `awaiting-preview`. The user can
   inspect chapters one at a time before requesting PDF generation.
6. If translation is enabled, translation progress is reported separately.
   The job then creates an A4 PDF for download.

### Important files

- `src/app/url-to-book/page.tsx`: URL-to-Book form, responsive controls, queued
  URL pagination, progress display, chapter preview, and PDF actions.
- `src/app/api/url-to-book/jobs/route.ts`: validates a job request and starts
  scraping.
- `src/app/api/url-to-book/jobs/[jobId]/route.ts`: returns the current job status.
- `src/app/api/url-to-book/jobs/[jobId]/preview/route.ts`: returns one scraped
  chapter for the sandboxed preview iframe.
- `src/app/api/url-to-book/jobs/[jobId]/generate/route.ts`: starts translation
  and PDF generation after preview.
- `src/app/api/url-to-book/jobs/[jobId]/download/route.ts`: serves the completed
  PDF.
- `src/lib/url-to-book/job-runner.ts`: async scrape and PDF job stages.
- `src/lib/url-to-book/crawler.ts`: URL validation, scoped link discovery,
  filtering, fetch/retry, content extraction, and ordered crawl.
- `src/lib/url-to-book/storage.ts`: spools chapter JSON files to the OS temp
  directory while a job is active.
- `src/lib/url-to-book/book-pdf.ts`: builds the book HTML and renders the PDF
  using the available Chrome/Chromium executable.
- `src/lib/url-to-book/types.ts` and `jobs.ts`: job state and progress types/store.
- `src/lib/url-to-book/translation.ts`: optional text translation. This uses the
  existing `google-translate-api-x` integration; no AI API is used.

### Current behavior and product decisions

- Preserve the existing routes, components, and APIs. Keep new URL-to-Book work
  inside its dedicated page, API routes, and `src/lib/url-to-book` modules.
- Crawl scope is restricted to the starting URL's origin and base path. Sidebar
  and navigation links are prioritized; URLs are normalized and deduplicated.
- Crawling uses bounded batches and concurrency, retries, a per-page body limit,
  and an optional maximum-page cap. `maxPages: null` means unlimited.
- Output chapters follow the crawler's discovered/queued order. Each successfully
  scraped unique URL becomes one chapter. Failed pages are excluded and reported.
- **Do not add a cover page** to URL-to-Book PDFs. The table of contents is the
  first book page; each scraped URL then gets a chapter heading and content.
- Chapter headings are derived from the URL's final path segment and omit common
  document extensions such as `.html`, `.htm`, `.php`, `.md`, and `.txt`.
- The chapter preview is available before PDF generation. Preview markup must
  remain inside an iframe with scripts disabled.
- Keep form fields, buttons, focus states, and spacing consistent with the shared
  theme tokens and responsive styles in `src/app/url-to-book/page.tsx`.

### Operational limitations to keep in mind

- Job records are held in an in-memory `Map`; jobs/statuses do not survive a
  process restart and are not shared across independent server instances.
- The crawler uses server-side `fetch` and Cheerio, so pages that require
  client-side JavaScript to expose their content may not be fully scraped.
- PDF rendering requires Chrome or Chromium to be available to the server.
- Chapters are spooled to disk to reduce crawl-time memory use, but PDF rendering
  still loads the assembled book HTML in the browser process.

The sections below describe broader product requirements and design goals for
DocuBook. Treat the current behavior above and explicit user decisions as the
source of truth for the URL-to-Book workflow.

## Documentation Sidebar & Navigation Intelligence

This is one of the most important features of DocuBook.

The software must understand and follow the original documentation website's left sidebar navigation (documentation index).

Do not simply collect every link found on a webpage.

The original documentation sidebar must be treated as the primary source of truth for page discovery, chapter hierarchy, and reading order.

### A. Sidebar Detection

Automatically detect documentation navigation elements, including:

- Left sidebar navigation.
- Nested navigation menus.
- Parent categories.
- Child pages.
- Collapsible sections.
- Navigation groups.
- Active page indicators.
- Documentation table of contents.

Use semantic HTML, navigation landmarks, accessible labels, and common documentation framework structures to identify the sidebar.

Support common documentation platforms where possible, including:

- Docusaurus
- VitePress
- VuePress
- MkDocs
- GitBook
- Read the Docs
- Nextra
- Custom documentation websites.

### B. Navigation-Based URL Collection

After detecting the sidebar:

1. Extract documentation links from the sidebar.
2. Identify parent and child relationships.
3. Preserve the exact navigation sequence.
4. Collect URLs in their original order.
5. Resolve relative URLs into absolute URLs.
6. Remove duplicate URLs.
7. Identify links belonging to the documentation section.
8. Exclude unrelated website links.

If sidebar navigation is incomplete or unavailable, use alternative sources such as sitemap.xml, documentation configuration files when publicly accessible, and sequential navigation links.

### C. Sequential Page Extraction

Visit each discovered documentation URL in the correct sidebar order.

For every page:

- Extract the main article content.
- Preserve heading hierarchy.
- Preserve paragraphs and lists.
- Preserve code examples and syntax.
- Preserve images and tables where possible.
- Remove repeated headers, footers, navigation menus, and unnecessary website elements.
- Preserve useful internal references.

Do not extract the same content multiple times.

### D. Book Structure Generation

Transform the original documentation navigation into a real book structure.

Example:

Part 1: Getting Started
Chapter 1: Introduction
Chapter 2: Installation
Chapter 3: Quick Start

Part 2: Core Concepts
Chapter 4: Components
Chapter 5: Routing
Chapter 6: Data Fetching

Part 3: Advanced Topics
Chapter 7: Optimization
Chapter 8: Deployment

The generated book must preserve the original parent-child relationships and page sequence.

Automatically generate a matching table of contents.

### E. Manual and Automatic Modes

Manual Mode:

- Display the detected sidebar as a hierarchical tree.
- Let users select individual pages or entire sections.
- Preserve the original order by default.
- Allow custom ordering when needed.

Automatic Mode:

- Automatically follow the entire relevant documentation sidebar.
- Visit all discovered documentation pages.
- Preserve the complete navigation hierarchy.
- Generate a complete book without requiring individual page selection.

### F. Important Rules

- Never randomly sort documentation URLs alphabetically.
- Never use discovery order as the final reading order.
- Never crawl every website link indiscriminately.
- Always prioritize the documentation sidebar order.
- Avoid duplicate pages.
- Avoid infinite crawling loops.
- Respect website access policies and crawl limits.
- Show the user how many pages were discovered and collected.
- Report pages that could not be accessed.
- Never silently claim that an incomplete crawl is a complete book.

## B. Optional Code Theme & Font Customization

Code theme and typography customization must be completely optional. The default behavior must preserve the original documentation website's appearance as closely as possible.

### Default Mode: Original Documentation Style

When users do not customize anything:

- Preserve the original code block background.
- Preserve original syntax highlighting colors.
- Preserve the original code font where possible.
- Preserve original code font size and styling where practical.
- Preserve inline code appearance.
- Preserve the original documentation's light or dark code presentation.

The generated PDF should look as close to the original documentation as possible while maintaining professional book formatting.

### Custom Code Theme

Allow users to override the original code theme if they want. Provide optional VS Code-inspired themes such as:

- Dark+
- Light+
- Monokai
- Dracula
- GitHub Dark
- GitHub Light
- Nord
- One Dark Pro
- Tokyo Night
- Solarized Dark

Users can select a custom theme or keep the original documentation theme.

### Custom Code Font

Allow users to:

- Keep the original documentation code font.
- Choose a custom code font.
- Customize code font size.
- Customize code line height.
- Customize font weight.

Suggested fonts:

- JetBrains Mono
- Fira Code
- Cascadia Code
- Source Code Pro
- IBM Plex Mono

### Separate Text Typography

Normal text and programming code must have independent font settings.

**Text customization:**

- Original documentation font (default).
- Custom font selection.
- Font size.
- Font weight.
- Line height.
- Paragraph spacing.

**Code customization:**

- Original documentation font (default).
- Custom font selection.
- Font size.
- Font weight.
- Line height.
- Line numbers.

### Important Rules

- Never force a custom theme by default.
- Never force a custom font by default.
- Original documentation styling must remain the default.
- Custom settings should override only the properties the user changes.
- Changing the code font must not change the normal text font.
- Changing the normal text font must not change the code font.
- Preserve accurate syntax token coloring.
- If the original theme cannot be detected reliably, use a sensible fallback and inform the user.
- Ensure all selected fonts are properly embedded in the final PDF when licensing permits.

The user should always have complete control over whether to preserve the original documentation appearance or customize it.

## C. Content Emphasis & Interview Preparation

### Bold Definitions & Theories

- Format all **definitions**, **theories**, and core conceptual statements in **bold** within the main text so key concepts stand out during reading and revision.
- Apply bold emphasis only to normal prose; never alter inline code, code blocks, or syntax highlighting.
- Use true bold weights from the active text font (original or custom) where available so typography remains clean and consistent.

### End-of-Document Interview Questions & Topics List

- Include a dedicated **Interview Questions & Frequently Asked Topics** section at the very end of the generated PDF, separated cleanly from the main documentation chapters.
- Provide a structured list covering:
- Common questions interviewers ask about the documented concepts, definitions, and theories.
- Key topics, edge cases, and practical scenarios that frequently appear in technical interviews.

- Organize the list clearly (for example, by topic or as a numbered checklist) for quick final review.

### Final Requirement

DocuBook should behave like a smart documentation reader that follows the original website's documentation index and transforms the entire structured documentation into one beautifully formatted, downloadable technical book.
