import type { Signature } from "./types";

/**
 * A signature drawn with a finger, kept as a line drawing (an SVG path) and not as a picture: a few
 * hundred bytes, sharp at any size on screen and in print. Pure: the pad hands over the points.
 */

/** Every signature is kept inside this box, whatever the size of the pad it was drawn on */
export const SIG_W = 600;
export const SIG_H = 200;
/** The longest path kept: far more than a signature needs, well inside one small record */
export const SIG_MAX = 12_000;
const MAX_POINTS = 900;
/** Shorter than this (in box units) is a slip of the finger, not a signature */
const MIN_INK = 60;

export interface Point {
  x: number;
  y: number;
}
export type Stroke = Point[];

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n)));

/** The strokes as one path inside the box. `pad` is the size of the area they were drawn on. */
export function strokesToPath(strokes: Stroke[], pad: { w: number; h: number }): string {
  if (!(pad.w > 0) || !(pad.h > 0)) return "";
  const scaled = strokes
    .map((s) => {
      const out: Point[] = [];
      for (const p of s) {
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
        const q = { x: clamp((p.x / pad.w) * SIG_W, SIG_W), y: clamp((p.y / pad.h) * SIG_H, SIG_H) };
        const last = out[out.length - 1];
        // A finger held still sends the same point many times
        if (!last || Math.abs(last.x - q.x) + Math.abs(last.y - q.y) >= 2) out.push(q);
      }
      return out;
    })
    .filter((s) => s.length > 0);
  let total = scaled.reduce((n, s) => n + s.length, 0);
  // A very long scrawl: keep every second point until it fits
  while (total > MAX_POINTS) {
    for (let i = 0; i < scaled.length; i++) scaled[i] = scaled[i].filter((_, k, all) => k % 2 === 0 || k === all.length - 1);
    const next = scaled.reduce((n, s) => n + s.length, 0);
    if (next === total) break;
    total = next;
  }
  return scaled.map((s) => (s.length === 1 ? `M${s[0].x} ${s[0].y} L${s[0].x} ${s[0].y}` : s.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" "))).join(" ");
}

/** The other way round: a kept drawing back into its strokes, in box units, so signing can go on where it stopped. */
export function pathToStrokes(path: string): Stroke[] {
  if (!isSignaturePath(path)) return [];
  const out: Stroke[] = [];
  for (const m of path.matchAll(/([ML])(\d+) (\d+)/g)) {
    const p = { x: Number(m[2]), y: Number(m[3]) };
    if (m[1] === "M") out.push([p]);
    else out[out.length - 1].push(p);
  }
  return out;
}

const PATH = /^M\d{1,3} \d{1,3}(?: [ML]\d{1,3} \d{1,3})*$/;

/** Only moves and lines with whole numbers: safe to put in a page as it is. */
export function isSignaturePath(v: unknown): v is string {
  return typeof v === "string" && v.length <= SIG_MAX && PATH.test(v);
}

/** How much was drawn, in box units */
export function inkLength(path: string): number {
  if (!isSignaturePath(path)) return 0;
  let len = 0;
  let last: Point | null = null;
  for (const m of path.matchAll(/([ML])(\d+) (\d+)/g)) {
    const p = { x: Number(m[2]), y: Number(m[3]) };
    if (m[1] === "L" && last) len += Math.hypot(p.x - last.x, p.y - last.y);
    last = p;
  }
  return len;
}

export const TYPED_MAX = 100;

/** Whether this can stand as a signature: enough of a drawing, or a typed name of two letters or more. */
export function signatureOk(sig: Signature | null | undefined): sig is Signature {
  if (!sig) return false;
  if (sig.kind === "drawn") return isSignaturePath(sig.path) && inkLength(sig.path) >= MIN_INK;
  return typeof sig.name === "string" && sig.name.trim().length >= 2 && sig.name.length <= TYPED_MAX;
}

/** Reads a signature out of storage. null: not one this app can show. */
export function parseSignature(raw: unknown): Signature | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { kind?: unknown; path?: unknown; name?: unknown };
  if (r.kind === "drawn" && isSignaturePath(r.path)) return { kind: "drawn", path: r.path };
  if (r.kind === "typed" && typeof r.name === "string" && r.name.trim()) return { kind: "typed", name: r.name.trim().slice(0, TYPED_MAX) };
  return null;
}
