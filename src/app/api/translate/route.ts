import { NextResponse } from "next/server";
import { translateBook } from "@/lib/google-translate";
import type { BookDocument, DocumentSection } from "@/lib/document";

export const maxDuration = 120;

const LANGUAGE_CODE = /^[A-Za-z]{2,3}(-[A-Za-z]{2,4})?$/;
const MAX_INPUT_CHARS = 5_000_000;

function isDocumentSection(value: unknown): value is DocumentSection {
  if (!value || typeof value !== "object") return false;
  const section = value as Record<string, unknown>;
  return (
    typeof section.id === "string" &&
    typeof section.title === "string" &&
    typeof section.level === "number" &&
    typeof section.html === "string"
  );
}

function isBookDocument(value: unknown): value is BookDocument {
  if (!value || typeof value !== "object") return false;
  const doc = value as Record<string, unknown>;
  const source = doc.source as Record<string, unknown> | undefined;
  return (
    typeof doc.title === "string" &&
    typeof doc.generatedAt === "string" &&
    typeof doc.bodyHtml === "string" &&
    typeof doc.wordCount === "number" &&
    !!source &&
    typeof source.kind === "string" &&
    typeof source.label === "string" &&
    Array.isArray(doc.sections) &&
    doc.sections.every(isDocumentSection)
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const payload = body as {
    doc?: unknown;
    target?: unknown;
    source?: unknown;
  };

  const target = typeof payload.target === "string" ? payload.target.trim() : "";
  const source = typeof payload.source === "string" ? payload.source.trim() : "";

  if (!LANGUAGE_CODE.test(target)) {
    return NextResponse.json({ error: "Choose a valid target language." }, { status: 400 });
  }
  if (source && !LANGUAGE_CODE.test(source)) {
    return NextResponse.json({ error: "Choose a valid source language." }, { status: 400 });
  }
  if (!isBookDocument(payload.doc)) {
    return NextResponse.json({ error: "A valid book document is required." }, { status: 400 });
  }

  if (JSON.stringify(payload.doc).length > MAX_INPUT_CHARS) {
    return NextResponse.json({ error: "This translation section is too large to process in one request." }, { status: 413 });
  }

  try {
    const doc = await translateBook(payload.doc, { target, source: source || undefined });
    return NextResponse.json({ ok: true, doc });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Translation failed." },
      { status: 502 },
    );
  }
}
