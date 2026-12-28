"use client";

import { COVER_KEY, VH, VW, VideoRenderer } from "./draw";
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

/** The photos a story shows, decoded once and scaled for 1080p cards. */
export async function loadImages(story: Story, getBlob: (key: string) => Promise<Blob | undefined>, /** Address of the trip's drawing */ cover?: string): Promise<Map<string, Img>> {
  const out = new Map<string, Img>();
  const keys = [...new Set(story.days.flatMap((d) => d.stops.flatMap((s) => s.photos.map((p) => p.blobKey))))];
  if (cover)
    try {
      out.set(COVER_KEY, await createImageBitmap(await (await fetch(cover)).blob()));
    } catch {
      /* the cards are plain navy then */
    }
  await Promise.all(
    keys.map(async (key) => {
      try {
        const blob = await getBlob(key);
        if (blob) out.set(key, await createImageBitmap(blob, { resizeWidth: 900, resizeQuality: "high" }));
      } catch {
        /* a missing photo just shows as a blank card */
      }
    }),
  );
  return out;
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

/** Can this device encode a 1080×1920 video at all? */
export async function canMakeVideo(): Promise<boolean> {
  if (typeof VideoEncoder === "undefined") return false;
  try {
    const mb = await import("mediabunny");
    return !!(await mb.getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: OUT_W, height: OUT_H }));
  } catch {
    return false;
  }
}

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
  if (typeof VideoEncoder === "undefined") throw new VideoUnsupportedError("This phone can't make videos (no video encoder in its browser)");
  const mb = await import("mediabunny");
  const hd = opts.hd ?? true;
  const W = hd ? OUT_W : Math.round((VW * 4) / 3);
  const H = hd ? OUT_H : Math.round((VH * 4) / 3);
  const codec = await mb.getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: W, height: H });
  if (!codec) throw new VideoUnsupportedError("This phone can't encode HD video");
  const canvas: OffscreenCanvas | HTMLCanvasElement = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new VideoUnsupportedError("Couldn't draw the video");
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
  if (!buf) throw new Error("The video came out empty");
  return new Blob([buf], { type: "video/mp4" });
}
