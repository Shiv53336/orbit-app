import { heicToJpeg } from "./native";

export const MAX_DIMENSION = 2048;
export const THUMB_DIMENSION = 480;
/** A wide photo's small copy: its print goes across the whole page, and on mobile data nothing bigger is fetched for it */
export const WIDE_THUMB_DIMENSION = 960;
const JPEG_QUALITY = 0.82;
const THUMB_QUALITY = 0.72;

export interface ExifInfo {
  /** capture time in ms, null when the file carries none */
  takenAt: number | null;
  gps: { lat: number; lng: number } | null;
}

/** EXIF capture time + GPS. Missing tags come back null (WhatsApp forwards, screenshots). */
export async function readExif(file: Blob): Promise<ExifInfo> {
  const out: ExifInfo = { takenAt: null, gps: null };
  try {
    // Loaded on first upload only — keeps it out of the initial bundle and off the server.
    const { default: exifr } = await import("exifr");
    const tags = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate", "DateTimeDigitized", "GPSLatitude", "GPSLongitude", "GPSLatitudeRef", "GPSLongitudeRef"], gps: true });
    const value: unknown = tags?.DateTimeOriginal ?? tags?.CreateDate ?? tags?.DateTimeDigitized;
    if (value instanceof Date && !Number.isNaN(value.getTime())) out.takenAt = value.getTime();
    else if (typeof value === "string") {
      // "2026:11:29 11:20:00"
      const m = value.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
      if (m) out.takenAt = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
    }
    const dms = (v: unknown, ref: unknown, neg: string) => {
      if (typeof v === "number") return v;
      if (!Array.isArray(v) || v.length < 1) return NaN;
      const [d, m = 0, s = 0] = v.map(Number);
      const deg = d + m / 60 + s / 3600;
      return String(ref).toUpperCase() === neg ? -deg : deg;
    };
    const lat = Number(tags?.latitude ?? dms(tags?.GPSLatitude, tags?.GPSLatitudeRef, "S"));
    const lng = Number(tags?.longitude ?? dms(tags?.GPSLongitude, tags?.GPSLongitudeRef, "W"));
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) out.gps = { lat, lng };
  } catch {
    /* no EXIF block */
  }
  return out;
}

export async function readTakenAt(file: Blob): Promise<number | null> {
  return (await readExif(file)).takenAt;
}

/** By its first bytes: the name and the type are often missing */
export async function isHeic(file: Blob): Promise<boolean> {
  const head = String.fromCharCode(...new Uint8Array(await file.slice(4, 12).arrayBuffer()));
  return /^ftyp(hei|hev|mif1|msf1)/.test(head);
}

type Drawable = ImageBitmap | HTMLImageElement;

async function decode(file: Blob): Promise<{ source: Drawable; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch {
      /* fall through to <img> (older Safari, unsupported options) */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch (err) {
    URL.revokeObjectURL(url);
    // Samsung and other phones can save photos as HEIC, which a WebView can't read but the phone can
    const jpeg = (await isHeic(file)) ? await heicToJpeg(file).catch(() => null) : null;
    if (jpeg) return decode(jpeg);
    throw err;
  }
}

function render(source: Drawable, w: number, h: number, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas unavailable"));
  // A JPEG has no see-through parts: without this they came out black
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (blob) resolve(blob);
        else reject(new Error("Encoding failed"));
      },
      "image/jpeg",
      quality,
    );
  });
}

function fit(w: number, h: number, max: number): [number, number] {
  const scale = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

export interface ProcessedImage {
  main: Blob;
  thumb: Blob;
  width: number;
  height: number;
  compressed: boolean;
}

/**
 * The copy everyone browses: longest side 2048px, JPEG ~0.82 (≈300–600 KB for a phone photo).
 * It's the file itself when a copy wouldn't be smaller. The original is kept apart (lib/photos.ts).
 */
export async function processImage(file: Blob): Promise<ProcessedImage> {
  const { source, width, height, release } = await decode(file);
  try {
    const [tw, th] = fit(width, height, width > height * 1.2 ? WIDE_THUMB_DIMENSION : THUMB_DIMENSION);
    const thumb = await render(source, tw, th, THUMB_QUALITY);

    const [mw, mh] = fit(width, height, MAX_DIMENSION);
    const main = await render(source, mw, mh, JPEG_QUALITY);
    if (main.size >= file.size && file.type === "image/jpeg") {
      return { main: file, thumb, width, height, compressed: false };
    }
    return { main, thumb, width: mw, height: mh, compressed: true };
  } finally {
    release();
  }
}

/** Covers are kept where anyone with an invite can load them, up to 1 MB (firebase/storage.rules) */
const COVER_BYTES = 900_000;

/**
 * Trip cover: the photo in its own shape, up to 1600 px. Each place it shows cuts what it needs. It used to be cut to its
 * middle square first, and the wide header then cut that again: the people at the sides were gone.
 */
export async function coverPicture(file: Blob): Promise<Blob> {
  const { source, width, height, release } = await decode(file);
  try {
    for (const [max, quality] of [[1600, 0.82], [1440, 0.72], [1080, 0.7]] as const) {
      const blob = await render(source, ...fit(width, height, max), quality);
      if (blob.size <= COVER_BYTES || max === 1080) return blob;
    }
    throw new Error("unreachable");
  } finally {
    release();
  }
}

/** The narrowest a receipt's photo is kept, as long as it was that wide: below it the small print of a long bill can't be read */
const RECEIPT_WIDTH = 900;
const RECEIPT_LONGEST = 5200;

/** Receipt photo: readable text at a fraction of the size (longest side 1280 px; a long bill keeps its width instead). */
export async function compressReceipt(file: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  const { source, width, height, release } = await decode(file);
  try {
    const short = Math.min(width, height);
    const small = 1280 / Math.max(width, height);
    const scale = Math.min(1, Math.max(small, Math.min(RECEIPT_WIDTH / short, RECEIPT_LONGEST / Math.max(width, height))));
    const [w, h] = [Math.round(width * scale), Math.round(height * scale)];
    const blob = await render(source, w, h, 0.72);
    return { blob: blob.size < file.size || file.type !== "image/jpeg" ? blob : file, width: w, height: h };
  } finally {
    release();
  }
}
