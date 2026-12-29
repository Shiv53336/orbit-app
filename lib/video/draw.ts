import { fmtDuration, minutesOf } from "../dates";
import { clockTime } from "../photoDay";
import type { TravelMode } from "../travel";
import type { LatLng } from "../types";
import { fmtDistance, fmtWhole, getDistanceUnit } from "../units";
import type { Segment, Story, VideoDay, VideoPhoto } from "./story";

/**
 * Paints one frame of a trip video for any time t (seconds). Pure drawing on a
 * 2D canvas: the same input always gives the same frame, so encode.ts can step
 * through it as fast as the phone allows. Everything is laid out on a 540×960
 * design grid; the canvas is that × SCALE. On a small phone (360 px wide) the
 * grid is shown at two thirds, so nothing is written smaller than SMALL.
 */

export const VW = 540;
export const VH = 960;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Img = CanvasImageSource & { width: number; height: number };

interface Cam {
  x: number;
  y: number;
  s: number;
}

interface DayGeo {
  day: VideoDay;
  pts: [number, number][];
  cum: number[];
  /** screen-independent bbox of the day */
  box: [number, number, number, number] | null;
  /** When the vehicle gets to each stop, in seconds of the film; Infinity for one it never does */
  reach: number[];
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const prog = (t: number, a: number, b: number) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** When ease() has come as far as f */
const uneased = (f: number) => (f < 0.5 ? Math.cbrt(f / 4) : 1 - Math.cbrt(2 * (1 - f)) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const back = (t: number) => {
  const c1 = 1.70158;
  return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

const CX = VW / 2;
/** The middle of the map between the card at the top and the one at the bottom */
const CY = 470;
const BLEND = 0.8;
const MAX_S = 26; // px per km, closest zoom
/** The smallest writing: 12 px on a phone 360 px wide */
const SMALL = 18;

/** The clock as this phone writes it: "4:30 PM", "16:30" */
function fmtClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return clockTime(new Date(2026, 0, 1, Math.floor(m / 60), m % 60));
}

function hash(i: number, j: number, k: number): number {
  const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/** The app's own colours (app/globals.css) and the ones its approved map picture is drawn in */
const NAVY = "#14213D";
const LINE = "#1F3A68";
const GOLD = "#E9C46A";
const CAR = "#E9B03C";
const DOTS = "#A79F8B";
const GREY = "#5B6479";
const LAND = "#F0EAD9";
const PAPER = "#FFFEFA";
/** The trip's own picture among the images: behind the first and the last card */
export const COVER_KEY = "trip-cover";

/** Where a name can stand beside its pin */
type Side = "right" | "left" | "below" | "above";

export class VideoRenderer {
  readonly story: Story;
  private images: Map<string, Img>;
  private font: string;
  private proj: (c: LatLng) => [number, number];
  private geo: DayGeo[];
  private tripBox: [number, number, number, number] | null;
  private ends: Cam[] = [];
  private sides = new Map<number, Map<number, Side>>();
  /** Free trips: "Made with Orbit" at the bottom and on the end card. Pro trips: neither (lib/plans.ts). */
  private mark: boolean;

  /** km or miles, as this device shows distances everywhere else (lib/units.ts) */
  private readonly unit = getDistanceUnit();

  constructor(story: Story, images: Map<string, Img>, font = '"Plus Jakarta Sans Variable", system-ui, sans-serif', opts: { mark?: boolean } = {}) {
    this.story = story;
    this.images = images;
    this.font = font;
    this.mark = opts.mark ?? true;
    const all = story.days.flatMap((d) => d.line);
    const lat0 = all.length ? all.reduce((a, c) => a + c.lat, 0) / all.length : 20;
    const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180);
    this.proj = (c) => [c.lng * kx, -c.lat * 110.57];
    this.geo = story.days.map((day) => {
      const pts = day.line.map(this.proj);
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      return { day, pts, cum, box: bbox(pts), reach: this.reached(day, cum) };
    });
    this.tripBox = bbox(this.geo.flatMap((g) => g.pts));
    // camera at the end of each segment, for smooth hand-offs
    this.story.segments.forEach((s, k) => this.ends.push(this.camAt(k, s.t1 - s.t0)));
  }

  /** When each stop is reached: on arriving there, or as the drive goes past it */
  private reached(day: VideoDay, cum: number[]): number[] {
    const out = day.stops.map(() => Infinity);
    for (const s of this.story.segments) {
      if (s.kind === "arrive" && s.day === day.n) out[s.stop] = s.t0;
      if (s.kind !== "drive" || s.day !== day.n) continue;
      const a = cum[day.at[s.from]] ?? 0;
      const b = cum[day.at[s.to]] ?? a;
      const past = day.stops.flatMap((_, i) => (i > s.from && i < s.to && day.at[i] >= 0 ? [i] : []));
      past.forEach((i, n) => (out[i] = s.t0 + (s.t1 - s.t0) * (b > a ? uneased((cum[day.at[i]] - a) / (b - a)) : (n + 1) / (past.length + 1))));
    }
    return out;
  }

  // ---------- camera ----------

  private fit(box: [number, number, number, number] | null, fallback: Cam): Cam {
    if (!box) return fallback;
    const w = Math.max(box[2] - box[0], 0.5);
    const h = Math.max(box[3] - box[1], 0.5);
    const s = Math.min((VW - 130) / w, (VH - 440) / h, MAX_S * 0.6);
    return { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, s };
  }

  private g(day: number): DayGeo | undefined {
    return this.geo.find((x) => x.day.n === day);
  }

  private stopPt(g: DayGeo, i: number): [number, number] | null {
    const at = g.day.at[i];
    return at >= 0 ? g.pts[at] : null;
  }

  /** Distance along the day's line where the vehicle is, inside a drive segment. */
  private carAt(g: DayGeo, seg: Extract<Segment, { kind: "drive" }>, u: number): number {
    const a = g.cum[g.day.at[seg.from]] ?? 0;
    const b = g.cum[g.day.at[seg.to]] ?? a;
    return lerp(a, b, ease(prog(u, 0, seg.t1 - seg.t0)));
  }

  private pointAt(g: DayGeo, d: number): { p: [number, number]; ang: number } {
    const { pts, cum } = g;
    if (pts.length < 2) return { p: pts[0] ?? [0, 0], ang: 0 };
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const a = pts[i - 1];
    const b = pts[i];
    const seg = cum[i] - cum[i - 1] || 1;
    const t = clamp((d - cum[i - 1]) / seg);
    return { p: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)], ang: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }

  private camFn(k: number, u: number): Cam {
    const seg = this.story.segments[k];
    const tripCam = this.fit(this.tripBox, { x: 0, y: 0, s: 1 });
    if (seg.kind === "title" || seg.kind === "end") return this.story.scope === "trip" ? tripCam : this.fit(this.geo[0]?.box ?? null, tripCam);
    const g = this.g(seg.day);
    if (!g) return tripCam;
    const dayCam = this.fit(g.box, tripCam);
    const close = Math.min(MAX_S, Math.max(dayCam.s * 2.2, 1.2));
    if (seg.kind === "day") return dayCam;
    if (seg.kind === "photos") return k > 0 ? this.ends[k - 1] ?? dayCam : dayCam;
    if (seg.kind === "arrive") {
      const p = this.stopPt(g, seg.stop);
      if (!p) return k > 0 ? this.ends[k - 1] ?? dayCam : dayCam;
      const prev = this.story.segments[k - 1];
      const base = prev?.kind === "drive" ? this.legCam(g, prev).s : close;
      return { x: p[0], y: p[1], s: Math.min(MAX_S, base * lerp(1, 1.25, ease(prog(u, 0, seg.t1 - seg.t0)))) };
    }
    // drive: frame the leg, lean toward the vehicle
    const legCam = this.legCam(g, seg);
    const { p } = this.pointAt(g, this.carAt(g, seg, u));
    return { x: lerp(legCam.x, p[0], 0.55), y: lerp(legCam.y, p[1], 0.55), s: legCam.s };
  }

  private legCam(g: DayGeo, seg: Extract<Segment, { kind: "drive" }>): Cam {
    const a = g.day.at[seg.from];
    const b = g.day.at[seg.to];
    const box = bbox(g.pts.slice(Math.min(a, b), Math.max(a, b) + 1));
    const c = this.fit(box, { x: 0, y: 0, s: 1 });
    return { ...c, s: Math.min(MAX_S * 0.8, c.s * 0.92) };
  }

  private camAt(k: number, u: number): Cam {
    const cur = this.camFn(k, u);
    if (k === 0 || u >= BLEND) return cur;
    const prev = this.ends[k - 1] ?? cur;
    const p = ease(u / BLEND);
    return { x: lerp(prev.x, cur.x, p), y: lerp(prev.y, cur.y, p), s: Math.exp(lerp(Math.log(prev.s), Math.log(cur.s), p)) };
  }

  // ---------- frame ----------

  draw(ctx: Ctx, t: number, scale = 2) {
    const segs = this.story.segments;
    let k = segs.findIndex((s) => t < s.t1);
    if (k < 0) k = segs.length - 1;
    const seg = segs[k];
    const u = t - seg.t0;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    if (seg.kind === "end") {
      // the last map frame under the fade-in
      if (u < 0.55 && k > 0) this.drawMapFrame(ctx, k - 1, segs[k - 1].t1 - segs[k - 1].t0 - 0.001);
      this.drawEnd(ctx, u, easeOut(prog(u, 0, 0.55)));
    } else this.drawScene(ctx, seg, k, u);
    if (this.mark) this.drawMark(ctx);
  }

  private drawScene(ctx: Ctx, seg: Story["segments"][number], k: number, u: number) {
    const segs = this.story.segments;
    const mapK = seg.kind === "title" ? Math.min(1, segs.length - 1) : k;
    const mapU = seg.kind === "title" ? 0 : u;
    if (seg.kind !== "title" || u > seg.t1 - seg.t0 - 0.6) this.drawMapFrame(ctx, mapK, mapU);
    if (seg.kind === "title") this.drawTitle(ctx, u, 1 - prog(u, seg.t1 - seg.t0 - 0.5, seg.t1 - seg.t0));
    if (seg.kind === "day") this.drawDayCard(ctx, seg, u);
    if (seg.kind === "photos") this.drawPhotos(ctx, seg, u);
  }

  /** "Made with Orbit" with the app's own mark, on a white slip at the bottom */
  private drawMark(ctx: Ctx) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.font = `800 ${SMALL}px ${this.font}`;
    const text = "Made with Orbit";
    const w = ctx.measureText(text).width + 60;
    const x = CX - w / 2;
    roundRect(ctx, x, VH - 56, w, 38, 19);
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.fill();
    orbitMark(ctx, x + 15, VH - 49, 24, NAVY);
    ctx.fillStyle = NAVY;
    ctx.textAlign = "left";
    ctx.fillText(text, x + 46, VH - 30.5);
    ctx.restore();
  }

  // ---------- names beside the pins ----------

  /** The stops whose names stand on the map in this part of the film. The one it is at, or going to, is on the card at the bottom. */
  private named(k: number): { g: DayGeo; near: number[] } | null {
    const seg = this.story.segments[k];
    if (seg.kind !== "arrive" && seg.kind !== "drive") return null;
    const g = this.g(seg.day);
    if (!g) return null;
    const end = seg.kind === "arrive" ? seg.stop : seg.to;
    const near: number[] = [];
    for (let i = end - 1; i >= 0 && near.length < 6; i--) if (g.day.at[i] >= 0) near.push(i);
    return { g, near };
  }

  /**
   * On which side of its pin each name stands, for the whole of one part: a name that would touch another name, a pin,
   * the edge or a card at any moment of it is left out. The latest stop goes first.
   */
  private placeNames(ctx: Ctx, k: number): Map<number, Side> {
    const known = this.sides.get(k);
    if (known) return known;
    const out = new Map<number, Side>();
    this.sides.set(k, out);
    const at = this.named(k);
    if (!at) return out;
    const { g, near } = at;
    const len = this.story.segments[k].t1 - this.story.segments[k].t0;
    const cams = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((f) => this.camAt(k, f * len));
    ctx.font = `800 ${SMALL}px ${this.font}`;
    const pins = g.day.stops.flatMap((_, i) => (g.day.at[i] >= 0 ? [i] : []));
    const taken: { i: number; side: Side; w: number }[] = [];
    const seen = new Set<string>();
    for (const i of near) {
      const name = g.day.stops[i].name;
      // Two stops at one place: its name once
      if (seen.has(name)) continue;
      const w = ctx.measureText(ellipsize(ctx, name, 230)).width + 20;
      const side = (["right", "left", "below", "above"] as const).find((side) =>
        cams.every((cam) => {
          const box = nameBox(this.onScreen(this.stopPt(g, i)!, cam), side, w);
          if (box[0] < 10 || box[2] > VW - 10 || box[1] < 176 || box[3] > 768) return false;
          if (pins.some((j) => j !== i && touches(box, around(this.onScreen(this.stopPt(g, j)!, cam), 17)))) return false;
          return !taken.some((x) => touches(box, nameBox(this.onScreen(this.stopPt(g, x.i)!, cam), x.side, x.w)));
        }),
      );
      if (!side) continue;
      seen.add(name);
      taken.push({ i, side, w });
      out.set(i, side);
    }
    return out;
  }

  private onScreen(p: [number, number], cam: Cam): [number, number] {
    return [CX + (p[0] - cam.x) * cam.s, CY + (p[1] - cam.y) * cam.s];
  }

  private drawMapFrame(ctx: Ctx, k: number, u: number) {
    const seg = this.story.segments[k];
    const cam = this.camAt(k, u);
    const tr = (p: [number, number]) => this.onScreen(p, cam);
    this.drawBackground(ctx, cam);

    const dayN = seg.kind === "title" || seg.kind === "end" ? this.story.days[0]?.n : seg.day;
    const g = dayN !== undefined ? this.g(dayN) : undefined;
    const t = seg.t0 + u;

    // other days, faint
    for (const og of this.geo) {
      if (og === g || og.pts.length < 2) continue;
      strokePath(ctx, og.pts.map(tr), "rgba(31,58,104,0.18)", 4);
    }
    if (!g) return;

    // where the group is on this day
    let driven = 0;
    for (const s of this.story.segments) if (s.kind === "drive" && s.day === g.day.n && s.t0 <= t) driven = this.carAt(g, s, Math.min(t, s.t1) - s.t0);
    const pinned = g.day.stops.flatMap((_, i) => (g.day.at[i] >= 0 ? [i] : []));
    let here = pinned[0] ?? -1;
    for (const i of pinned) if (t >= g.reach[i]) here = i;
    const next = pinned[pinned.indexOf(here) + 1];
    let km = pinned.reduce((a, i) => a + (i <= here ? (g.day.legs[i]?.km ?? 0) : 0), 0);
    let clock = minutesOf(g.day.stops[here]?.time ?? g.day.stops[0]?.time ?? "09:00");
    const leg = next !== undefined && seg.kind === "drive" ? g.day.legs[next] : null;
    if (leg) {
      const a = g.cum[g.day.at[here]];
      const b = g.cum[g.day.at[next!]];
      const f = b > a ? clamp((driven - a) / (b - a)) : prog(t, g.reach[here], g.reach[next!]);
      km += leg.km * f;
      clock = lerp(clock, Math.max(clock, minutesOf(g.day.stops[next!].time)), f);
    }

    // the way ahead (dotted) and the way so far
    const scr = g.pts.map(tr);
    if (scr.length >= 2) {
      ctx.save();
      ctx.setLineDash([0.5, 12]);
      strokePath(ctx, scr, DOTS, 5);
      ctx.restore();
      const part = cutPath(g.pts, g.cum, driven).map(tr);
      if (part.length >= 2) {
        strokePath(ctx, part, "rgba(255,254,250,0.95)", 13);
        strokePath(ctx, part, LINE, 7);
      }
    }

    // pins, the latest on top
    pinned.forEach((i, n) => {
      const [x, y] = tr(this.stopPt(g, i)!);
      const r0 = g.reach[i];
      if (t < r0) return dot(ctx, x, y, 6, "#FFFFFF", DOTS, 3);
      const pop = back(prog(t, r0, r0 + 0.5));
      if (pop <= 0.02) return;
      dot(ctx, x, y, 15 * pop, NAVY, "#FFFFFF", 3.5);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 ${Math.max(1, Math.round((n > 8 ? 14 : 16) * pop))}px ${this.font}`;
      ctx.textAlign = "center";
      ctx.fillText(String(n + 1), x, y + 5.5 * pop);
    });
    const before = k > 0 ? this.placeNames(ctx, k - 1) : null;
    for (const [i, side] of this.placeNames(ctx, k)) {
      if (t < g.reach[i]) continue;
      ctx.save();
      ctx.globalAlpha = before?.get(i) === side ? 1 : prog(t, Math.max(seg.t0, g.reach[i]) + 0.1, Math.max(seg.t0, g.reach[i]) + 0.4);
      ctx.font = `800 ${SMALL}px ${this.font}`;
      const text = ellipsize(ctx, g.day.stops[i].name, 230);
      const [x0, y0, x1, y1] = nameBox(tr(this.stopPt(g, i)!), side, ctx.measureText(text).width + 20);
      roundRect(ctx, x0, y0, x1 - x0, y1 - y0, 9);
      ctx.fillStyle = "rgba(255,254,250,0.96)";
      ctx.fill();
      ctx.fillStyle = NAVY;
      ctx.textAlign = "left";
      ctx.fillText(text, x0 + 10, y0 + 21);
      ctx.restore();
    }

    // the car, plane, train, boat or walker
    if (seg.kind === "drive" && leg) {
      const { p, ang } = this.pointAt(g, driven);
      vehicle(ctx, leg.mode, tr(p), ang, prog(u, 0, 0.25) * (1 - prog(u, seg.t1 - seg.t0 - 0.2, seg.t1 - seg.t0)));
    }

    // the card at the bottom: where the group is, or where it is going
    if (seg.kind === "arrive") {
      const s = g.day.stops[seg.stop];
      this.stopCard(ctx, s.name, [g.day.date, fmtClock(minutesOf(s.time))].join(", "), easeOut(prog(u, 0.1, 0.45)));
    } else if (seg.kind === "drive") {
      const s = g.day.stops[seg.to];
      const a = prog(u, 0.1, 0.4) * (1 - prog(u, seg.t1 - seg.t0 - 0.15, seg.t1 - seg.t0));
      this.stopCard(ctx, s.name, "On the way to", a, true);
    }
    // Under the photos the header goes, and is back once they have gone: its words never show behind the place's name
    const shown = seg.kind === "photos" ? Math.max(1 - prog(u, 0, 0.18), prog(u, seg.t1 - seg.t0 - 0.18, seg.t1 - seg.t0)) : 1;
    if (shown > 0) {
      ctx.save();
      ctx.globalAlpha = shown;
      this.hud(ctx, g, km, clock, leg?.mode ?? this.wayOf(g, seg), g.cum.length ? clamp(driven / (g.cum[g.cum.length - 1] || 1)) : 0);
      ctx.restore();
    }
  }

  /** The sign at the top while nobody is moving: how the group came here, or how it will leave */
  private wayOf(g: DayGeo, seg: Segment): TravelMode | null {
    const legs = g.day.legs;
    const to = seg.kind === "arrive" ? (legs[seg.stop] ?? legs.slice(seg.stop + 1).find(Boolean)) : legs.find(Boolean);
    return to?.mode ?? null;
  }

  private drawBackground(ctx: Ctx, cam: Cam) {
    ctx.fillStyle = LAND;
    ctx.fillRect(0, 0, VW, VH);
    const visW = VW / cam.s;
    const lv = Math.log(Math.max(visW, 0.5) / 7) / Math.log(4);
    const lo = Math.floor(lv);
    for (const [level, alpha] of [
      [lo, 1 - (lv - lo)],
      [lo + 1, lv - lo],
    ] as const) {
      if (alpha <= 0.02) continue;
      const L = Math.pow(4, level);
      const x0 = Math.floor((cam.x - CX / cam.s) / L) - 1;
      const x1 = Math.ceil((cam.x + (VW - CX) / cam.s) / L) + 1;
      const y0 = Math.floor((cam.y - CY / cam.s) / L) - 1;
      const y1 = Math.ceil((cam.y + (VH - CY) / cam.s) / L) + 1;
      if ((x1 - x0) * (y1 - y0) > 900) continue;
      ctx.globalAlpha = alpha;
      for (let i = x0; i <= x1; i++) {
        for (let j = y0; j <= y1; j++) {
          const h1 = hash(i, j, level);
          const h2 = hash(j, i, level + 7);
          const sx = CX + ((i + h1 * 0.6) * L - cam.x) * cam.s;
          const sy = CY + ((j + h2 * 0.6) * L - cam.y) * cam.s;
          const w = (0.25 + hash(i + 3, j, level) * 0.35) * L * cam.s;
          const hh = (0.18 + hash(i, j + 5, level) * 0.3) * L * cam.s;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate((h1 - 0.5) * 0.9);
          if (h2 > 0.93) {
            ctx.beginPath();
            ctx.ellipse(0, 0, w * 0.35, hh * 0.3, 0, 0, Math.PI * 2);
            ctx.fillStyle = "#BFDAE2";
            ctx.fill();
          } else if (h2 > 0.35) {
            roundRect(ctx, 0, 0, w, hh, Math.min(w, hh) * 0.2);
            ctx.fillStyle = h1 > 0.55 ? "#DCE5CC" : h1 > 0.25 ? "#E8DCC4" : "#D3E0C0";
            ctx.fill();
          }
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  /** The white card at the bottom: a stop's name and when, or the place the drive is going to (`lead`: the small line comes first) */
  private stopCard(ctx: Ctx, name: string, small: string, a: number, lead = false) {
    if (a <= 0) return;
    const x = 26;
    const w = VW - 52;
    const y = 782 + (1 - a) * 22;
    ctx.save();
    ctx.globalAlpha = a;
    shadowed(ctx, () => {
      roundRect(ctx, x, y, w, 94, 22);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    });
    ctx.textAlign = "left";
    const line = (text: string, at: number, size: number, weight: number, color: string, min = size) => {
      const s = fitSize(ctx, text, w - 52, size, weight, this.font, min);
      ctx.font = `${weight} ${s}px ${this.font}`;
      ctx.fillStyle = color;
      ctx.fillText(ellipsize(ctx, text, w - 52), x + 26, at);
    };
    line(name, lead ? y + 73 : y + 42, 29, 800, NAVY, 21);
    line(small, lead ? y + 36 : y + 73, 20, 600, GREY, SMALL);
    ctx.restore();
  }

  /** The day, how far and what time it is, on a card at the top */
  private hud(ctx: Ctx, g: DayGeo, km: number, clock: number, way: TravelMode | null, frac: number) {
    shadowed(ctx, () => {
      roundRect(ctx, 18, 22, VW - 36, 132, 22);
      ctx.fillStyle = "rgba(255,255,255,0.97)";
      ctx.fill();
    });
    ctx.font = `800 ${SMALL}px ${this.font}`;
    const pill = `Day ${g.day.n}`;
    const pw = ctx.measureText(pill).width + 26;
    roundRect(ctx, 34, 38, pw, 34, 17);
    ctx.fillStyle = NAVY;
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.fillText(pill, 47, 61.5);
    ctx.fillStyle = NAVY;
    const room = VW - 68 - pw - 12 - (way ? 52 : 0);
    if (g.day.title !== pill) {
      const size = fitSize(ctx, g.day.title, room, 21, 800, this.font, SMALL);
      ctx.font = `800 ${size}px ${this.font}`;
      ctx.fillText(ellipsize(ctx, g.day.title, room), 34 + pw + 12, 62);
    }
    if (way) sign(ctx, way, VW - 56, 55, NAVY);
    // how much of the day's way is behind
    roundRect(ctx, 34, 86, VW - 68, 7, 3.5);
    ctx.fillStyle = "#E8E2D3";
    ctx.fill();
    if (frac > 0) {
      roundRect(ctx, 34, 86, Math.max(7, (VW - 68) * frac), 7, 3.5);
      ctx.fillStyle = CAR;
      ctx.fill();
    }
    ctx.fillStyle = NAVY;
    ctx.textAlign = "right";
    ctx.font = `800 26px ${this.font}`;
    ctx.fillText(fmtClock(clock), VW - 34, 134);
    ctx.textAlign = "left";
    if (g.day.km < 1) return;
    ctx.fillText(this.far(km, g.day.estimated), 34, 134);
  }

  /** "≈ 212 km", with the sign the rest of the app puts before a guess */
  private far(km: number, estimated: boolean): string {
    return `${estimated ? "≈ " : ""}${fmtWhole(km, this.unit)}`;
  }

  private drawTitle(ctx: Ctx, u: number, alpha: number) {
    const st = this.story;
    ctx.globalAlpha = alpha;
    // The map under it leaves its own setting
    ctx.textAlign = "left";
    // The trip's own picture, drifting slowly, under the words
    this.backdrop(ctx, 660, 1.02 + u * 0.012, 0.1);
    this.logo(ctx, 34, 40, easeOut(prog(u, 0, 0.6)));
    const wide = VW - 68;
    const head = wrap(ctx, st.heading, wide, st.scope === "trip" ? 64 : 104, 900, this.font, 38, 3);
    const sub = st.subtitle ? wrap(ctx, st.subtitle, wide, 30, 700, this.font, 22, 2) : null;
    ctx.font = `700 20px ${this.font}`;
    const facts: [("pin" | "people" | TravelMode) | null, string][] = [
      [null, st.scope === "trip" ? `${st.totals.days} day${st.totals.days === 1 ? "" : "s"}` : st.days[0] && st.days[0].date !== st.heading ? st.days[0].date : ""],
      [this.mainWay(), st.totals.km >= 1 ? this.far(st.totals.km, st.totals.estimated) : ""],
      ["people", `${st.members.length} traveller${st.members.length === 1 ? "" : "s"}`],
    ];
    const chips = facts.flatMap(([icon, text]) => (text ? [{ icon, text, w: ctx.measureText(text).width + (icon ? 72 : 34) }] : []));
    const rows: (typeof chips)[] = [[]];
    for (const c of chips) {
      const row = rows[rows.length - 1];
      if (row.length && row.reduce((a, x) => a + x.w + 10, 0) + c.w > wide) rows.push([c]);
      else row.push(c);
    }
    // Set from the bottom up, clear of the slip under it
    const chipsH = rows.length * 52;
    const subH = sub ? sub.lines.length * sub.size * 1.25 + 12 : 0;
    const headH = head.lines.length * head.size * 1.06;
    let y = 872 - chipsH - subH - headH - 24;
    const items: [number, () => void][] = [];
    const headAt = y;
    items.push([
      0.1,
      () => {
        ctx.fillStyle = GOLD;
        ctx.font = `800 20px ${this.font}`;
        ctx.textAlign = "left";
        ctx.fillText(ellipsize(ctx, st.scope === "trip" ? "Trip video" : st.tripName, wide), 34, headAt - 14);
      },
    ]);
    items.push([
      0.25,
      () => {
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `900 ${head.size}px ${this.font}`;
        head.lines.forEach((l, i) => ctx.fillText(l, 34, headAt + head.size * (0.86 + i * 1.06)));
      },
    ]);
    y += headH;
    const subAt = y;
    if (sub)
      items.push([
        0.45,
        () => {
          ctx.fillStyle = "#E6ECF7";
          ctx.font = `700 ${sub.size}px ${this.font}`;
          sub.lines.forEach((l, i) => ctx.fillText(l, 34, subAt + 12 + sub.size * (0.9 + i * 1.25)));
        },
      ]);
    y += subH + 24;
    const chipsAt = y;
    items.push([
      0.65,
      () => {
        rows.forEach((row, r) => {
          let x = 34;
          for (const c of row) {
            roundRect(ctx, x, chipsAt + r * 52, c.w, 42, 21);
            ctx.fillStyle = "rgba(255,255,255,0.17)";
            ctx.fill();
            if (c.icon) sign(ctx, c.icon, x + 28, chipsAt + r * 52 + 21, "#FFFFFF", 0.8);
            ctx.fillStyle = "#FFFFFF";
            ctx.font = `700 20px ${this.font}`;
            ctx.fillText(c.text, x + (c.icon ? 55 : 17), chipsAt + r * 52 + 28);
            x += c.w + 10;
          }
        });
      },
    ]);
    for (const [d, f] of items) {
      const p = easeOut(prog(u, d, d + 0.7));
      ctx.save();
      ctx.globalAlpha = alpha * p;
      ctx.translate(0, (1 - p) * 26);
      f();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** How most of the trip's km are travelled, for the sign beside the number */
  private mainWay(): TravelMode {
    const by = new Map<TravelMode, number>();
    for (const d of this.story.days) for (const l of d.legs) if (l) by.set(l.mode, (by.get(l.mode) ?? 0) + l.km);
    return [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "drive";
  }

  /** The trip's picture over the top `h` of the frame, fading into navy; navy alone while there is none. `shade` darkens it for the words on it. */
  private backdrop(ctx: Ctx, h: number, zoom: number, shade: number) {
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, VW, VH);
    const img = this.images.get(COVER_KEY);
    if (!img) return;
    // Fading in or out, the picture and its shade are two more layers over the navy: as many under it, or a line shows where it ends
    for (let i = 0; i < 2; i++) ctx.fillRect(0, h, VW, VH - h);
    const s = Math.max(VW / img.width, h / img.height) * zoom;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VW, h);
    ctx.clip();
    ctx.drawImage(img, (VW - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
    ctx.fillStyle = `rgba(20,33,61,${shade})`;
    ctx.fillRect(0, 0, VW, h);
    const top = ctx.createLinearGradient(0, 0, 0, 130);
    top.addColorStop(0, "rgba(20,33,61,0.55)");
    top.addColorStop(1, "rgba(20,33,61,0)");
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, VW, 130);
    const g = ctx.createLinearGradient(0, h * 0.42, 0, h);
    g.addColorStop(0, "rgba(20,33,61,0)");
    g.addColorStop(0.45, "rgba(20,33,61,0.76)");
    g.addColorStop(1, NAVY);
    ctx.fillStyle = g;
    ctx.fillRect(0, h * 0.42, VW, h * 0.58 + 1);
    ctx.restore();
  }

  private logo(ctx: Ctx, x: number, y: number, a: number) {
    ctx.save();
    ctx.globalAlpha *= a;
    orbitMark(ctx, x, y, 38, "#FFFFFF");
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 26px ${this.font}`;
    ctx.textAlign = "left";
    ctx.fillText("Orbit", x + 48, y + 28);
    ctx.restore();
  }

  private drawDayCard(ctx: Ctx, seg: Extract<Segment, { kind: "day" }>, u: number) {
    const g = this.g(seg.day);
    if (!g) return;
    const len = seg.t1 - seg.t0;
    const a = easeOut(prog(u, 0, Math.min(0.35, len / 4))) * (1 - prog(u, len - Math.min(0.35, len / 4), len));
    const { day } = g;
    ctx.globalAlpha = a * 0.55;
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, VW, VH);
    ctx.globalAlpha = a;
    const wide = VW - 124;
    const undated = day.date === `Day ${day.n}`;
    const title = day.title === day.date && !undated ? null : wrap(ctx, day.title === day.date ? "" : day.title, wide, 34, 900, this.font, 25, 3);
    // A day the map can't show yet, as none of its stops has a pin: its places by name
    const names = g.pts.length ? [] : [...new Set(day.stops.map((s) => s.name))];
    const listed = names.slice(0, names.length > 5 ? 4 : 5);
    const lines = title?.lines.filter(Boolean) ?? [];
    const h = 26 + 40 + (lines.length ? 16 + lines.length * (title?.size ?? 0) * 1.16 : 0) + (listed.length ? 14 + listed.length * 34 + (names.length > listed.length ? 34 : 0) : 0) + (day.stops.length ? 52 : 6) + 16;
    let y = 480 - h / 2 + (1 - a) * 16;
    shadowed(ctx, () => {
      roundRect(ctx, 34, y, VW - 68, h, 26);
      ctx.fillStyle = PAPER;
      ctx.fill();
    });
    y += 26;
    ctx.font = `800 20px ${this.font}`;
    ctx.textAlign = "left";
    const pill = undated ? day.date : `Day ${day.n}, ${day.date}`;
    const pw = ctx.measureText(pill).width + 34;
    roundRect(ctx, 62, y, pw, 40, 20);
    ctx.fillStyle = NAVY;
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(pill, 79, y + 27);
    y += 40;
    if (title && lines.length) {
      y += 16;
      ctx.fillStyle = NAVY;
      ctx.font = `900 ${title.size}px ${this.font}`;
      lines.forEach((l, i) => ctx.fillText(l, 62, y + title.size * (0.88 + i * 1.16)));
      y += lines.length * title.size * 1.16;
    }
    if (listed.length) {
      y += 14;
      ctx.font = `600 22px ${this.font}`;
      for (const n of [...listed, ...(names.length > listed.length ? [`and ${names.length - listed.length} more`] : [])]) {
        const more = n.startsWith("and ") && !listed.includes(n);
        if (!more) dot(ctx, 68, y + 15, 4, CAR, CAR, 1);
        ctx.fillStyle = more ? GREY : NAVY;
        ctx.fillText(ellipsize(ctx, n, wide - 22), 84, y + 23);
        y += 34;
      }
    }
    const stops = day.stops.length;
    if (stops) {
      ctx.fillStyle = GREY;
      ctx.font = `700 20px ${this.font}`;
      let x = 62;
      const fact = (icon: "pin" | TravelMode, text: string) => {
        sign(ctx, icon, x + 13, y + 28, GREY, 0.8);
        ctx.fillStyle = GREY;
        ctx.fillText(text, x + 34, y + 35);
        x += 34 + ctx.measureText(text).width + 22;
      };
      if (day.km >= 1) fact(day.legs.reduce<VideoDay["legs"][number]>((a, l) => (l && l.km > (a?.km ?? -1) ? l : a), null)?.mode ?? "drive", this.far(day.km, day.estimated));
      fact("pin", `${stops} stop${stops === 1 ? "" : "s"}`);
    }
    ctx.globalAlpha = 1;
  }

  private drawPhotos(ctx: Ctx, seg: Extract<Segment, { kind: "photos" }>, u: number) {
    const day = this.g(seg.day)?.day;
    const group = day?.photos[seg.group];
    if (!day || !group) return;
    const len = seg.t1 - seg.t0;
    const a = easeOut(prog(u, 0, 0.35)) * (1 - prog(u, len - 0.35, len));
    const bg = ctx.createLinearGradient(0, 0, 0, VH);
    bg.addColorStop(0, "rgba(20,33,61,0.96)");
    bg.addColorStop(1, "rgba(11,18,32,0.97)");
    ctx.globalAlpha = a;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, VW, VH);
    // header: the place these were taken at, or only the day when none is known
    const hp = easeOut(prog(u, 0.2, 0.65)) * (1 - prog(u, len - 0.38, len - 0.18));
    ctx.save();
    ctx.globalAlpha = a * hp;
    ctx.translate(0, (1 - hp) * 18);
    ctx.font = `800 ${SMALL}px ${this.font}`;
    ctx.textAlign = "left";
    const undated = day.date === `Day ${day.n}`;
    const chip = undated ? day.date : `Day ${day.n}, ${day.date}`;
    const cw = ctx.measureText(chip).width + 30;
    roundRect(ctx, 34, 44, cw, 36, 18);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = NAVY;
    ctx.fillText(chip, 49, 68.5);
    if (group.name) {
      const name = wrap(ctx, group.name, VW - 68, 42, 900, this.font, 28, 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `900 ${name.size}px ${this.font}`;
      name.lines.forEach((l, i) => ctx.fillText(l, 34, 92 + name.size * (0.95 + i * 1.08)));
    }
    ctx.restore();

    // cards
    const n = group.photos.length;
    const per = (len - 0.5) / n;
    group.photos.forEach((ph, j) => {
      const a0 = 0.25 + j * per;
      const b0 = a0 + per;
      if (u < a0) return;
      const inP = easeOut(prog(u, a0, a0 + 0.45));
      const outP = j < n - 1 ? ease(prog(u, b0 - 0.1, b0 + 0.35)) : 0;
      if (outP >= 1) return;
      const dx = (1 - inP) * 560 - outP * 600;
      const rot = ((1 - inP) * 8 - outP * 8 + ((j % 3) - 1) * 1.3 - 0.4) * (Math.PI / 180);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(VW / 2 + dx, 520);
      ctx.rotate(rot);
      this.photoCard(ctx, ph, prog(u, a0, b0 + 0.3));
      ctx.restore();
    });
    // dots
    if (n > 1) {
      ctx.globalAlpha = a;
      const active = Math.min(n - 1, Math.max(0, Math.floor((u - 0.25) / per)));
      let x = VW / 2 - (n * 16 + 14) / 2;
      for (let j = 0; j < n; j++) {
        const w = j === active ? 22 : 8;
        roundRect(ctx, x, 876, w, 8, 4);
        ctx.fillStyle = j === active ? "#FFFFFF" : "rgba(255,255,255,0.35)";
        ctx.fill();
        x += w + 8;
      }
    }
    ctx.globalAlpha = 1;
  }

  /** A print with the whole photo on it, wide or tall, and under it what was written, whose it is and when */
  private photoCard(ctx: Ctx, ph: VideoPhoto, kb: number) {
    const img = this.images.get(ph.blobKey);
    const words = [ph.by?.name ?? "", ph.time].filter(Boolean).join(", ");
    const said = ph.caption ? wrap(ctx, ph.caption, 392, 24, 800, this.font, 21, 2) : null;
    const under = said || words ? 22 + (said ? said.lines.length * said.size * 1.24 : 0) + (words ? 34 : 0) + 12 : 14;
    // A strip nobody could see anything in is the only thing cut
    const ratio = img ? clamp(img.width / img.height, 0.5, 2.6) : 1;
    const maxH = 640 - under;
    const iw = Math.min(460, maxH * ratio);
    const ih = iw / ratio;
    const W = Math.max(iw, 300) + 28;
    const H = ih + 14 + under;
    const grow = 0.985 + kb * 0.03;
    ctx.scale(grow, grow);
    const x = -W / 2;
    const y = -H / 2;
    shadowed(ctx, () => {
      roundRect(ctx, x, y, W, H, 6);
      ctx.fillStyle = PAPER;
      ctx.fill();
    }, 40, 0.45);
    const ix = -iw / 2;
    const iy = y + 14;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix, iy, iw, ih);
    ctx.clip();
    if (img) {
      const s = Math.max(iw / img.width, ih / img.height);
      ctx.drawImage(img, ix + (iw - img.width * s) / 2, iy + (ih - img.height * s) / 2, img.width * s, img.height * s);
    } else {
      // Still being opened, in the preview only: a film is made once every photo is there (VideoSheet.tsx)
      ctx.fillStyle = "#ECE6D8";
      ctx.fillRect(ix, iy, iw, ih);
    }
    ctx.restore();
    let ty = iy + ih + 22;
    const left = x + 20;
    ctx.textAlign = "left";
    if (said) {
      ctx.fillStyle = NAVY;
      ctx.font = `800 ${said.size}px ${this.font}`;
      // Beside a narrow, tall photo the words have less room than a wide one gives them
      const room = W - 40;
      if (said.lines.some((l) => ctx.measureText(l).width > room)) {
        const again = wrap(ctx, ph.caption, room, 22, 800, this.font, SMALL, 2);
        ctx.font = `800 ${again.size}px ${this.font}`;
        again.lines.forEach((l, i) => ctx.fillText(l, left, ty + again.size * (0.8 + i * 1.24)));
      } else said.lines.forEach((l, i) => ctx.fillText(l, left, ty + said.size * (0.8 + i * 1.24)));
      ty += said.lines.length * said.size * 1.24;
    }
    if (!words) return;
    let tx = left;
    if (ph.by) {
      dot(ctx, left + 15, ty + 14, 15, ph.by.color, ph.by.color, 0.5);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 16px ${this.font}`;
      ctx.textAlign = "center";
      ctx.fillText(ph.by.initial, left + 15, ty + 19.5);
      ctx.textAlign = "left";
      tx += 40;
    }
    ctx.fillStyle = GREY;
    ctx.font = `600 19px ${this.font}`;
    ctx.fillText(ellipsize(ctx, words, W - 40 - (tx - left)), tx, ty + 20.5);
  }

  private drawEnd(ctx: Ctx, u: number, alpha: number) {
    const st = this.story;
    ctx.globalAlpha = alpha;
    this.backdrop(ctx, 560, 1.02, 0.5);
    // Once the picture has covered the map: the day's own label stands in the same corner
    this.logo(ctx, 34, 40, easeOut(prog(u, 0.35, 0.75)));
    const top = easeOut(prog(u, 0.2, 0.8));
    ctx.save();
    ctx.globalAlpha = alpha * top;
    ctx.translate(0, (1 - top) * 18);
    ctx.textAlign = "left";
    const head = wrap(ctx, st.scope === "trip" ? st.tripName : st.subtitle || st.heading, VW - 68, 40, 900, this.font, 28, 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `900 ${head.size}px ${this.font}`;
    head.lines.forEach((l, i) => ctx.fillText(l, 34, 108 + head.size * (0.95 + i * 1.08)));
    ctx.restore();
    const headEnd = 108 + head.lines.length * head.size * 1.08 + 20;

    // ---------- Numbers: only those that are known
    const c = ease(prog(u, 0.8, 2.0));
    const n = st.totals;
    // Counting up; the word follows the figure. With no pins at all, the days' cards named the places instead of a drive
    const count = (of: number, one: string) => [String(Math.round(of * c)), Math.round(of * c) === 1 ? one : `${one}s`];
    const stops = n.km < 1 && !this.tripBox ? n.planned : n.stops;
    const tiles = [
      ...(n.km >= 1 ? [[n.km < 10 ? fmtDistance(Math.max(1, n.km * c), n.estimated, this.unit) : this.far(n.km * c, n.estimated), "on the way"]] : []),
      ...(n.minutes > 0 ? [[fmtDuration(n.minutes * c), "on the road"]] : []),
      ...(stops > 0 ? [count(stops, "stop")] : []),
      ...(n.photos > 0 ? [count(n.photos, "photo")] : []),
      ...(n.km < 1 && n.minutes === 0 ? [[String(n.days), n.days === 1 ? "day" : "days"]] : []),
    ].slice(0, 4);
    const rows = Math.ceil(tiles.length / 2);
    const tilesAt = 806 - rows * 100;

    // ---------- The way, drawn small
    const mp = easeOut(prog(u, 0.3, 0.8));
    const box = this.tripBox;
    const mapH = tilesAt - 14 - headEnd;
    if (box && mapH > 120) {
      ctx.globalAlpha = alpha * mp;
      roundRect(ctx, 34, headEnd, VW - 68, mapH, 26);
      ctx.fillStyle = "rgba(255,255,255,0.09)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1;
      ctx.stroke();
      const w = Math.max(box[2] - box[0], 0.5);
      const h = Math.max(box[3] - box[1], 0.5);
      const s = Math.min((VW - 68 - 90) / w, (mapH - 70) / h);
      const ox = VW / 2 - ((box[0] + box[2]) / 2) * s;
      const oy = headEnd + mapH / 2 - ((box[1] + box[3]) / 2) * s;
      const drawn = ease(prog(u, 0.4, 1.8));
      const put = (p: [number, number]) => [ox + p[0] * s, oy + p[1] * s] as [number, number];
      for (const gg of this.geo) {
        if (gg.pts.length < 2) continue;
        const pts = cutPath(gg.pts, gg.cum, gg.cum[gg.cum.length - 1] * drawn).map(put);
        strokePath(ctx, gg.pts.map(put), "rgba(255,255,255,0.22)", 10);
        if (pts.length >= 2) strokePath(ctx, pts, "#FFFFFF", 4.5);
      }
      const first = this.geo.find((x) => x.pts.length)?.pts[0];
      const last = [...this.geo].reverse().find((x) => x.pts.length)?.pts.at(-1);
      for (const [p, color] of [
        [first, "#9FB3CF"],
        [last, GOLD],
      ] as const)
        if (p) dot(ctx, ...put(p), 8, color, "#FFFFFF", 3);
    }

    const sp = easeOut(prog(u, 0.7, 1.3));
    ctx.save();
    ctx.globalAlpha = alpha * sp;
    ctx.translate(0, (1 - sp) * 20);
    ctx.textAlign = "left";
    const half = (VW - 68 - 12) / 2;
    tiles.forEach(([value, label], i) => {
      const alone = i === tiles.length - 1 && i % 2 === 0;
      const x = 34 + (i % 2) * (half + 12);
      const y = tilesAt + Math.floor(i / 2) * 100;
      const w = alone ? VW - 68 : half;
      roundRect(ctx, x, y, w, 88, 22);
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      const size = fitSize(ctx, value, w - 36, 33, 900, this.font, 20);
      ctx.font = `900 ${size}px ${this.font}`;
      ctx.fillText(value, x + 18, y + 44);
      ctx.fillStyle = "#C3CDE0";
      ctx.font = `600 ${SMALL}px ${this.font}`;
      ctx.fillText(label, x + 18, y + 71);
    });
    ctx.restore();

    // ---------- The people: as many as fit, and how many more
    const fp = easeOut(prog(u, 1.6, 2.2));
    ctx.globalAlpha = alpha * fp;
    const fit = st.members.length <= 11 ? 11 : 9;
    const shown = st.members.slice(0, fit);
    const step = 40;
    shown.forEach((m, i) => {
      const x = 34 + 22 + i * step;
      dot(ctx, x, 846, 21, m.color, NAVY, 3.5);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 ${SMALL}px ${this.font}`;
      ctx.textAlign = "center";
      ctx.fillText(m.initial, x, 852.5);
    });
    if (st.members.length > fit) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `700 20px ${this.font}`;
      ctx.fillText(`+${st.members.length - fit}`, 34 + 22 + fit * step - 10, 853);
    }
    ctx.globalAlpha = 1;
  }
}

// ---------- drawing helpers ----------

type Box = [x0: number, y0: number, x1: number, y1: number];
const touches = (a: Box, b: Box) => a[0] < b[2] + 3 && b[0] < a[2] + 3 && a[1] < b[3] + 3 && b[1] < a[3] + 3;
const around = ([x, y]: [number, number], r: number): Box => [x - r, y - r, x + r, y + r];
/** The slip a name stands on, beside its pin */
function nameBox([x, y]: [number, number], side: Side, w: number): Box {
  if (side === "right") return [x + 23, y - 15, x + 23 + w, y + 15];
  if (side === "left") return [x - 23 - w, y - 15, x - 23, y + 15];
  const top = side === "below" ? y + 23 : y - 53;
  return [x - w / 2, top, x + w / 2, top + 30];
}

function bbox(pts: [number, number][]): [number, number, number, number] | null {
  if (!pts.length) return null;
  let a = Infinity;
  let b = Infinity;
  let c = -Infinity;
  let d = -Infinity;
  for (const [x, y] of pts) {
    a = Math.min(a, x);
    b = Math.min(b, y);
    c = Math.max(c, x);
    d = Math.max(d, y);
  }
  return [a, b, c, d];
}

/** The path from its start up to distance d. */
function cutPath(pts: [number, number][], cum: number[], d: number): [number, number][] {
  if (d <= 0 || pts.length < 2) return [];
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (cum[i] <= d) out.push(pts[i]);
    else {
      const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      out.push([lerp(pts[i - 1][0], pts[i][0], t), lerp(pts[i - 1][1], pts[i][1], t)]);
      break;
    }
  }
  return out;
}

function strokePath(ctx: Ctx, pts: [number, number][], color: string, width: number) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function dot(ctx: Ctx, x: number, y: number, r: number, fill: string, ring: string, width: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = width;
  ctx.strokeStyle = ring;
  ctx.stroke();
}

function shadowed(ctx: Ctx, fn: () => void, blur = 24, alpha = 0.22) {
  ctx.save();
  ctx.shadowColor = `rgba(20,33,61,${alpha})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = blur / 3;
  fn();
  ctx.restore();
}

/** The app's mark (components/ui/Icon.tsx OrbitMark): a gold world inside an open orbit, its moon leading. `size` wide. */
function orbitMark(ctx: Ctx, x: number, y: number, size: number, moon: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 40, size / 40);
  ctx.beginPath();
  ctx.arc(20, 20, 18.08, (-28 * Math.PI) / 180, (268 * Math.PI) / 180);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3.84;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(20, 20, 10.17, 0, Math.PI * 2);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(29.04, 4.34, 3.39, 0, Math.PI * 2);
  ctx.fillStyle = moon;
  ctx.fill();
  ctx.restore();
}

/** Shapes about 80 wide, their middle at 0,0. The plane is seen from above and points right; the others from the side. */
const CAR_BODY = "M-40 12V0q0 -7 8 -8l10 -2 11 -14q4 -4 10 -4h12q7 0 11 5l10 13 10 2q8 2 8 9v11z";
const CAR_GLASS = "M-18 -10l8 -10q2 -3 6 -3h3v13zM4 -23h7q4 0 6 3l8 10H4z";
const PLANE = "M42 0C42 -5 34 -6.500 26 -6.500L9 -6.500L-9 -36L-18 -36L-9 -6.500L-24 -6.500L-32 -16L-39 -16L-34.500 0L-39 16L-32 16L-24 6.500L-9 6.500L-18 36L-9 36L9 6.500L26 6.500C34 6.500 42 5 42 0Z";
const TRAIN = "M-42 14V-14q0 -6 6 -6H18q14 0 22 16l3 9q2 9 -7 9z";
const TRAIN_GLASS = "M-35 -13h13v12h-13zM-17 -13h13v12h-13zM1 -13h13v12H1zM19 -13q9 1 14 12H19z";
const HULL = "M-42 2H42L31 19q-2 3 -6 3H-22q-5 0 -8 -4z";
const CABIN = "M-24 -1V-15h34l9 14zM-14 -17V-28h9v11z";
const CABIN_GLASS = "M-19 -11h9v7h-9zM-6 -11h9v7h-9z";

function fillPath(ctx: Ctx, d: string, color: string) {
  if (typeof Path2D === "undefined") return;
  ctx.fillStyle = color;
  ctx.fill(new Path2D(d));
}

/** Someone walking, `s` high */
function walker(ctx: Ctx, color: string, s: number) {
  ctx.save();
  ctx.scale(s / 24, s / 24);
  dot(ctx, 1.5, -9, 2.2, color, color, 0.4);
  for (const pts of [
    [[1, -5], [0, 2], [3.5, 5.5], [4, 10.5]],
    [[0, 2], [-2, 6], [-5, 10]],
    [[1, -4.5], [-3.5, -2.5], [-4.5, 1.5]],
    [[1, -4.5], [3.5, -1], [6.5, 0]],
  ] as [number, number][][])
    strokePath(ctx, pts, color, 2.5);
  ctx.restore();
}

/** What takes the group along the line. `ang`: which way the line goes. */
function vehicle(ctx: Ctx, mode: TravelMode, [x, y]: [number, number], ang: number, alpha: number) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  const left = Math.cos(ang) < 0;
  if (mode === "flight") {
    ctx.save();
    ctx.translate(5, 12);
    ctx.rotate(ang);
    fillPath(ctx, PLANE, "rgba(20,33,61,0.18)");
    ctx.restore();
    ctx.rotate(ang);
    outlined(ctx, PLANE);
    fillPath(ctx, PLANE, CAR);
    ctx.restore();
    return;
  }
  ctx.beginPath();
  ctx.ellipse(0, 5, 34, 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(20,33,61,0.22)";
  ctx.fill();
  if (mode === "walk") {
    dot(ctx, 0, -16, 21, CAR, "#FFFFFF", 3.5);
    ctx.translate(0, -16);
    if (left) ctx.scale(-1, 1);
    walker(ctx, NAVY, 26);
    ctx.restore();
    return;
  }
  ctx.translate(0, mode === "boat" ? -14 : -15);
  ctx.scale(left ? -0.95 : 0.95, 0.95);
  if (mode === "boat") {
    outlined(ctx, CABIN);
    outlined(ctx, HULL);
    fillPath(ctx, CABIN, "#FFFEFA");
    fillPath(ctx, CABIN_GLASS, LINE);
    fillPath(ctx, HULL, CAR);
  } else {
    const [body, glass] = mode === "train" ? [TRAIN, TRAIN_GLASS] : [CAR_BODY, CAR_GLASS];
    outlined(ctx, body);
    fillPath(ctx, body, CAR);
    fillPath(ctx, glass, "#DFF0FB");
    strokePath(ctx, [[-40, 5], [mode === "train" ? 42 : 40, 5]], NAVY, 3);
    for (const wx of mode === "train" ? [-29, -10, 9, 28] : [-21, 22]) dot(ctx, wx, 14, mode === "train" ? 5.5 : 7, "#D5DAE4", NAVY, mode === "train" ? 3.5 : 5.5);
  }
  ctx.restore();
}

/** A white edge, so it stands off the map */
function outlined(ctx: Ctx, d: string) {
  if (typeof Path2D === "undefined") return;
  ctx.lineJoin = "round";
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#FFFFFF";
  ctx.stroke(new Path2D(d));
}

/** A small sign in one colour, about 34 wide, its middle at x, y */
function sign(ctx: Ctx, what: TravelMode | "pin" | "people", x: number, y: number, color: string, size = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  if (what === "pin") {
    fillPath(ctx, "M0 16C-7 7 -11 2 -11 -4A11 11 0 0 1 11 -4C11 2 7 7 0 16ZM0 -8.500A4.500 4.500 0 1 0 0 .5A4.500 4.500 0 1 0 0 -8.500Z", color);
  } else if (what === "people") {
    fillPath(ctx, "M-6 -1A6 6 0 1 1 -6 -13A6 6 0 1 1 -6 -1ZM-17 13Q-17 2 -6 2T5 13ZM8 -1A5 5 0 1 1 8 -11A5 5 0 1 1 8 -1ZM8 13Q8 6 5 3Q17 0 17 13Z", color);
  } else if (what === "walk") walker(ctx, color, 32);
  else {
    ctx.scale(0.43, 0.43);
    if (what === "flight") {
      ctx.rotate(-Math.PI / 5);
      fillPath(ctx, PLANE, color);
    } else {
      fillPath(ctx, what === "train" ? TRAIN : what === "boat" ? HULL : CAR_BODY, color);
      if (what === "boat") fillPath(ctx, CABIN, color);
      else for (const wx of what === "train" ? [-26, 22] : [-21, 22]) dot(ctx, wx, 14, 8, color, color, 1);
    }
  }
  ctx.restore();
}

// ---------- words ----------

/** The letters as people see them: a Hindi vowel sign stays with its letter, a flag is one sign */
function letters(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) return Array.from(new Intl.Segmenter().segment(text), (s) => s.segment);
  return [...text];
}

function ellipsize(ctx: Ctx, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  const all = letters(text);
  while (all.length > 1 && ctx.measureText(`${all.join("").trimEnd()}…`).width > max) all.pop();
  return `${all.join("").trimEnd()}…`;
}

function fitSize(ctx: Ctx, text: string, max: number, size: number, weight: number, font: string, min: number): number {
  let s = size;
  for (; s > min; s -= 1) {
    ctx.font = `${weight} ${s}px ${font}`;
    if (ctx.measureText(text).width <= max) break;
  }
  return s;
}

/** The text over up to `most` lines, as large as it fits; only past that, at the smallest size, is its end cut. */
function wrap(ctx: Ctx, text: string, max: number, size: number, weight: number, font: string, min: number, most: number): { lines: string[]; size: number } {
  // Chinese, Japanese and Thai have no spaces: they break between letters
  const words = text.trim().split(/\s+/).flatMap((w) => (/[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]/.test(w) ? letters(w) : [w]));
  const spaced = /\s/.test(text.trim());
  let lines: string[] = [];
  for (let s = size; ; s -= 2) {
    ctx.font = `${weight} ${Math.max(s, min)}px ${font}`;
    lines = [];
    for (const w of words) {
      const last = lines[lines.length - 1];
      const joined = last === undefined ? w : `${last}${spaced && !(w.length === 1 && w > "\u0E00") ? " " : ""}${w}`;
      if (last !== undefined && ctx.measureText(joined).width <= max) lines[lines.length - 1] = joined;
      else lines.push(w);
    }
    if (lines.length <= most && lines.every((l) => ctx.measureText(l).width <= max)) return { lines, size: Math.max(s, min) };
    if (s <= min) break;
  }
  const kept = lines.slice(0, most);
  if (lines.length > most) kept[most - 1] = lines.slice(most - 1).join(" ");
  return { lines: kept.map((l) => ellipsize(ctx, l, max)), size: min };
}
