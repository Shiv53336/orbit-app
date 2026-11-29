export const MAX_DIMENSION = 2048;
export const THUMB_DIMENSION = 480;
const JPEG_QUALITY = 0.82;
const THUMB_QUALITY = 0.72;

/** EXIF capture time in ms, or null when the file carries none. */
export async function readTakenAt(file: Blob): Promise<number | null> {
  try {
    // Loaded on first upload only — keeps it out of the initial bundle and off the server.
    const { default: exifr } = await import("exifr");
    const tags = await exifr.parse(file, ["DateTimeOriginal", "CreateDate", "DateTimeDigitized"]);
    const value: unknown = tags?.DateTimeOriginal ?? tags?.CreateDate ?? tags?.DateTimeDigitized;
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value.getTime();
    if (typeof value === "string") {
      // "2026:11:29 11:20:00"
      const m = value.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
      if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
    }
  } catch {
    /* no EXIF block */
  }
  return null;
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
    throw err;
  }
}

function render(source: Drawable, w: number, h: number, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas unavailable"));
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
 * On-device compression: longest side 2048px, JPEG ~0.82 (≈300–600 KB for a phone photo).
 * Keeps the original when compression is off or wouldn't save anything.
 */
export async function processImage(file: Blob, compress: boolean): Promise<ProcessedImage> {
  const { source, width, height, release } = await decode(file);
  try {
    const [tw, th] = fit(width, height, THUMB_DIMENSION);
    const thumb = await render(source, tw, th, THUMB_QUALITY);

    if (!compress) return { main: file, thumb, width, height, compressed: false };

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
