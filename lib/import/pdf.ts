"use client";

import { pageLines, type Item } from "./layout";

type PdfJs = typeof import("pdfjs-dist");
type LoadingTask = ReturnType<PdfJs["getDocument"]>;
type PdfDoc = Awaited<LoadingTask["promise"]>;

/**
 * Reads itinerary PDFs on the phone with pdf.js. It's served from /vendor (see
 * scripts/copy-vendor.mjs) and loaded only when someone imports a PDF.
 */

let lib: Promise<PdfJs> | null = null;

function base(): string {
  return new URL("vendor/pdfjs/", document.baseURI).href;
}

function loadPdfJs(): Promise<PdfJs> {
  if (!lib) {
    lib = import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${base()}pdf.js`).then((m: PdfJs) => {
      m.GlobalWorkerOptions.workerSrc = `${base()}pdf.worker.js`;
      return m;
    });
    lib.catch(() => (lib = null));
  }
  return lib;
}

export class PdfReadError extends Error {
  constructor(
    message: string,
    readonly code: "password" | "invalid" | "load",
  ) {
    super(message);
  }
}

/** Opens a PDF; call `close()` when done (frees the worker's memory). */
async function open(file: Blob): Promise<{ doc: PdfDoc; close: () => void }> {
  const pdfjs = await loadPdfJs().catch(() => {
    throw new PdfReadError("Couldn't load the PDF reader", "load");
  });
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, wasmUrl: `${base()}wasm/`, enableXfa: false });
  try {
    const doc = await task.promise;
    return { doc, close: () => void task.destroy() };
  } catch (e) {
    void task.destroy();
    const name = (e as Error)?.name;
    if (name === "PasswordException") throw new PdfReadError("This PDF is password-protected — remove the password and try again", "password");
    throw new PdfReadError("That file isn't a readable PDF", "invalid");
  }
}

export interface PdfText {
  text: string;
  pages: number;
  /** Pages that were read; fewer than `pages` only in a book of a plan */
  read: number;
  /** Has a real text layer (not a scan) */
  hasText: boolean;
}

/** More pages than any trip's plan has. Past this the rest is not read, and the check page says so. */
const MAX_PAGES = 150;

export async function readPdfText(file: Blob, maxPages = MAX_PAGES): Promise<PdfText> {
  const { doc, close } = await open(file);
  try {
    const out: string[] = [];
    for (let p = 1; p <= Math.min(doc.numPages, maxPages); p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      const items: Item[] = [];
      for (const raw of content.items) {
        if (!("str" in raw)) continue;
        items.push({ str: raw.str, x: raw.transform[4], y: raw.transform[5], h: raw.height || Math.abs(raw.transform[3]) || 10, w: raw.width || undefined, eol: raw.hasEOL });
      }
      out.push(pageLines(items).join("\n"));
      page.cleanup();
    }
    const text = out.join("\n\n").trim();
    return { text, pages: doc.numPages, read: Math.min(doc.numPages, maxPages), hasText: text.replace(/\s/g, "").length >= 80 };
  } finally {
    close();
  }
}

/**
 * Indian scripts (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu,
 * Kannada, Malayalam, Sinhala). Their PDF text layers are often broken — vowel
 * signs dropped, words split ("दिवस" → "द वस") — so the AI also gets the pages.
 */
export function needsPageImages(text: string): boolean {
  return /[\u0900-\u0DFF]/.test(text);
}

/** The first pages as JPEGs (base64, no prefix) for the AI to read, up to `maxTotal` characters in all. */
export async function renderPdfPages(file: Blob, maxPages = 6, width = 1100, maxTotal = Infinity, onPage?: (page: number, of: number) => void): Promise<string[]> {
  const { doc, close } = await open(file);
  try {
    const pages: string[] = [];
    let total = 0;
    const count = Math.min(doc.numPages, maxPages);
    for (let p = 1; p <= count; p++) {
      onPage?.(p, count);
      const page = await doc.getPage(p);
      const vp1 = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2.5, width / vp1.width) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport }).promise;
      const jpeg = await canvasJpeg(canvas);
      page.cleanup();
      if (total + jpeg.length > maxTotal) break;
      total += jpeg.length;
      pages.push(jpeg);
    }
    return pages;
  } finally {
    close();
  }
}

/** Screenshots: downscaled to ≤ 1400 px and re-encoded as JPEG (base64, no prefix). */
export async function imageToJpeg(file: Blob, max = 1400): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => {
    // The browser's own words for it ("The source image could not be decoded.") help nobody
    const iphone = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test((file as File).name ?? "");
    throw new PdfReadError(iphone ? "This phone can't open iPhone photos (HEIC). Send a screenshot of the page, or save the photo as a JPG first." : "This phone can't open that photo. Send a screenshot of the page, or another photo of it.", "invalid");
  });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvasJpeg(canvas);
}

async function canvasJpeg(canvas: HTMLCanvasElement, quality = 0.72): Promise<string> {
  let q = quality;
  for (;;) {
    const url = canvas.toDataURL("image/jpeg", q);
    const b64 = url.slice(url.indexOf(",") + 1);
    if (b64.length <= 650_000 || q <= 0.4) return b64;
    q -= 0.12;
  }
}
