"use client";

import { VH, VW, VideoRenderer } from "./draw";
import type { Story } from "./story";

/**
 * Turns a storyboard into an MP4 on the phone: every frame is drawn on a canvas
 * and encoded with WebCodecs (H.264 where available) through Mediabunny, so it
 * runs faster than real time and needs no server. Loaded only when used.
 */

export const OUT_W = VW * 2;
export const OUT_H = VH * 2;
export const FPS = 30;

type Img = ImageBitmap;

/** The files of the photos a story shows, the small copy beside each */
export const storyPhotos = (story: Story): { key: string; thumb: string }[] => {
  const all = new Map(story.days.flatMap((d) => d.photos.flatMap((g) => g.photos.map((p) => [p.blobKey, p.thumbKey] as const))));
  return [...all].map(([key, thumb]) => ({ key, thumb }));
};

/** The trip's drawing, behind the first and the last card; navy alone when it can't be had */
export async function loadCover(url: string): Promise<Img | null> {
  try {
    return await createImageBitmap(await (await fetch(url)).blob());
  } catch {
    return null;
  }
}

/** A small copy this wide or more can stand in the film for a photo that isn't on the phone */
const GOOD_ENOUGH = 700;
/** With a small copy in hand, a full photo that takes longer than this is not waited for */
const WAIT_MS = 20_000;

/**
 * One photo, decoded and scaled for a 1080p card. `soon` gets the small copy first, so the preview has something to show.
 * Null when the photo can't be had: the film is then made without it, and never with a grey box in its place.
 */
export async function loadPhoto({ key, thumb }: { key: string; thumb: string }, getBlob: (key: string) => Promise<Blob | undefined>, soon: (img: Img) => void): Promise<Img | null> {
  const open = async (k: string, resize?: ImageBitmapOptions) => {
    try {
      const blob = await getBlob(k);
      return blob ? await createImageBitmap(blob, resize) : null;
    } catch {
      return null;
    }
  };
  const small = open(thumb).then((img) => {
    if (img) soon(img);
    return img;
  });
  const big = open(key, { resizeWidth: 960, resizeQuality: "high" });
  const standIn = async () => {
    const img = await small;
    return img && Math.max(img.width, img.height) >= GOOD_ENOUGH ? img : null;
  };
  const late = new Promise<null>((done) => setTimeout(() => done(null), WAIT_MS)).then(async () => (await standIn()) ?? big);
  return (await Promise.race([big, late])) ?? (await standIn());
}

export function appFont(): string {
  if (typeof document === "undefined") return '"Plus Jakarta Sans Variable", system-ui, sans-serif';
  return getComputedStyle(document.body).fontFamily || '"Plus Jakarta Sans Variable", system-ui, sans-serif';
}

export async function fontsReady(font: string) {
  try {
    await Promise.all([document.fonts.load(`800 16px ${font}`), document.fonts.load(`900 40px ${font}`), document.fonts.load(`600 12px ${font}`)]);
  } catch {
    /* system font it is */
  }
}

export class VideoUnsupportedError extends Error {}
const CANT = "This phone can't make video files.";

/** Can this phone make the film at all, in the size it would be made in? */
export async function canMakeVideo(hd: boolean): Promise<boolean> {
  if (typeof VideoEncoder === "undefined") return false;
  try {
    const mb = await import("mediabunny");
    const [width, height] = frameSize(hd);
    return !!(await mb.getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width, height }));
  } catch {
    return false;
  }
}
const frameSize = (hd: boolean): [number, number] => (hd ? [OUT_W, OUT_H] : [Math.round((VW * 4) / 3), Math.round((VH * 4) / 3)]);

export async function encodeVideo(
  story: Story,
  images: Map<string, Img>,
  opts: {
    onProgress?: (done: number, total: number, frame: CanvasImageSource) => void;
    signal?: AbortSignal;
    font?: string;
    /** 1080p (Pro features) or 720p (free trips). Default 1080p. */
    hd?: boolean;
    /** "Made with Orbit" on the video (free trips). Default true. */
    mark?: boolean;
  } = {},
): Promise<Blob> {
  if (typeof VideoEncoder === "undefined") throw new VideoUnsupportedError(CANT);
  const mb = await import("mediabunny");
  const hd = opts.hd ?? true;
  const [W, H] = frameSize(hd);
  const codec = await mb.getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: W, height: H });
  if (!codec) throw new VideoUnsupportedError(CANT);
  const canvas: OffscreenCanvas | HTMLCanvasElement = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new VideoUnsupportedError(CANT);
  const font = opts.font ?? appFont();
  await fontsReady(font);
  const renderer = new VideoRenderer(story, images, font, { mark: opts.mark ?? true });

  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
  const source = new mb.CanvasSource(canvas, { codec, bitrate: hd ? 7_000_000 : 4_000_000, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  await output.start();
  const total = Math.ceil(story.duration * FPS);
  try {
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      renderer.draw(ctx, i / FPS, W / VW);
      await source.add(i / FPS, 1 / FPS);
      if (i % 5 === 0) {
        opts.onProgress?.(i, total, canvas);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  opts.onProgress?.(total, total, canvas);
  const buf = output.target.buffer;
  if (!buf) throw new Error("The video came out empty. Try again.");
  return new Blob([buf], { type: "video/mp4" });
}
