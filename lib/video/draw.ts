import { dayColor } from "../theme";
import type { LatLng } from "../types";
import { fmtWhole, getDistanceUnit, inUnit } from "../units";
import type { Segment, Story, VideoDay, VideoPhoto } from "./story";

/**
 * Paints one frame of a trip video for any time t (seconds). Pure drawing on a
 * 2D canvas — the same input always gives the same frame, so encode.ts can step
 * through it as fast as the phone allows. Everything is laid out on a 540×960
 * design grid; the canvas is that × SCALE.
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
  color: string;
  pts: [number, number][];
  cum: number[];
  /** screen-independent bbox of the day */
  box: [number, number, number, number] | null;
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const prog = (t: number, a: number, b: number) => (b <= a ? (t >= b ? 1 : 0) : clamp((t - a) / (b - a)));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const back = (t: number) => {
  const c1 = 1.70158;
  return 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

const CX = VW / 2;
const CY = 520;
const BLEND = 0.8;
const MAX_S = 26; // px per km, closest zoom

function fmtClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

function hash(i: number, j: number, k: number): number {
  const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

/** The app's navy and gold (components/paper) */
const NAVY = "#14213D";
const GOLD = "#E9C46A";
/** The trip's own picture among the images: behind the first and the last card */
export const COVER_KEY = "trip-cover";

export class VideoRenderer {
  readonly story: Story;
  private images: Map<string, Img>;
  private font: string;
  private proj: (c: LatLng) => [number, number];
  private geo: DayGeo[];
  private tripBox: [number, number, number, number] | null;
  private ends: Cam[] = [];
  /** Free trips: "Made with Orbit" in the corner and on the end card. Pro trips: neither (lib/plans.ts). */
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
      return { day, color: dayColor(day.n), pts, cum, box: bbox(pts) };
    });
    this.tripBox = bbox(this.geo.flatMap((g) => g.pts));
    // camera at the end of each segment, for smooth hand-offs
    this.story.segments.forEach((s, k) => this.ends.push(this.camAt(k, s.t1 - s.t0)));
  }

  // ---------- camera ----------

  private fit(box: [number, number, number, number] | null, fallback: Cam): Cam {
    if (!box) return fallback;
    const w = Math.max(box[2] - box[0], 0.5);
    const h = Math.max(box[3] - box[1], 0.5);
    const s = Math.min((VW - 110) / w, (VH - 330) / h, MAX_S * 0.6);
    return { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, s };
  }

  private g(day: number): DayGeo | undefined {
    return this.geo.find((x) => x.day.n === day);
  }

  private stopPt(g: DayGeo, i: number): [number, number] | null {
    const at = g.day.at[i];
    return at >= 0 ? g.pts[at] : null;
  }

  /** Distance along the day's line where the car is, inside a drive segment. */
  private carAt(g: DayGeo, seg: Extract<Segment, { kind: "drive" }>, u: number): { d: number; f: number } {
    const f = ease(prog(u, 0, seg.t1 - seg.t0));
    const a = g.cum[g.day.at[seg.from]] ?? 0;
    const b = g.cum[g.day.at[seg.to]] ?? a;
    return { d: lerp(a, b, f), f };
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
    // drive: frame the leg, lean toward the car
    const legCam = this.legCam(g, seg);
    const { p } = this.pointAt(g, this.carAt(g, seg, u).d);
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
    ctx.textBaseline = "alphabetic";

    if (seg.kind === "end") {
      // the last map frame under the fade-in
      if (u < 0.6 && k > 0) this.drawMapFrame(ctx, k - 1, segs[k - 1].t1 - segs[k - 1].t0 - 0.001);
      this.drawEnd(ctx, u, easeOut(prog(u, 0, 0.55)));
      return;
    }
    this.drawScene(ctx, seg, k, u);
    if (this.mark) this.drawCornerMark(ctx);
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

  private drawCornerMark(ctx: Ctx) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.font = `800 12px ${this.font}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
    const text = "Made with Orbit";
    const w = ctx.measureText(text).width + 18;
    roundRect(ctx, VW - 16 - w, VH - 44, w, 24, 12);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(text, VW - 25, VH - 27);
    ctx.restore();
  }

  private drawMapFrame(ctx: Ctx, k: number, u: number) {
    const seg = this.story.segments[k];
    const cam = this.camAt(k, u);
    const tr = (p: [number, number]): [number, number] => [CX + (p[0] - cam.x) * cam.s, CY + (p[1] - cam.y) * cam.s];
    this.drawBackground(ctx, cam);

    const dayN = seg.kind === "title" || seg.kind === "end" ? this.story.days[0]?.n : seg.day;
    const g = dayN !== undefined ? this.g(dayN) : undefined;
    const t = seg.t0 + u;

    // other days, faint
    for (const og of this.geo) {
      if (og === g || og.pts.length < 2) continue;
      strokePath(ctx, og.pts.map(tr), "rgba(100,116,139,0.35)", 3);
    }
    if (!g) return;

    // where the car is on this day
    const segs = this.story.segments;
    let driven = 0;
    let car: { p: [number, number]; ang: number } | null = null;
    let carAlpha = 0;
    let legKm = 0;
    let doneKm = 0;
    let clock = minutesOf(g.day.stops.find((s) => s.coords)?.time ?? g.day.stops[0]?.time ?? "09:00");
    let status = "";
    for (const s of segs) {
      if (s.kind !== "drive" || s.day !== g.day.n || s.t0 > t) continue;
      const uu = t - s.t0;
      const { d, f } = this.carAt(g, s, Math.min(uu, s.t1 - s.t0));
      driven = d;
      const from = g.day.stops[s.from];
      const to = g.day.stops[s.to];
      doneKm += t >= s.t1 ? s.km : 0;
      if (t < s.t1) {
        legKm = s.km * f;
        car = this.pointAt(g, d);
        carAlpha = prog(uu, 0, 0.25) * (1 - prog(uu, s.t1 - s.t0 - 0.2, s.t1 - s.t0));
        status = `${from.name} → ${to.name}`;
      } else status = `Arrived ✓`;
      const ta = minutesOf(from.time);
      const tb = minutesOf(to.time);
      clock = t >= s.t1 ? tb : lerp(ta, tb > ta ? tb : ta, f);
    }
    const kmNow = doneKm + legKm;

    // planned route (dotted) and the drive so far
    const scr = g.pts.map(tr);
    if (scr.length >= 2) {
      ctx.save();
      ctx.setLineDash([0.5, 8]);
      strokePath(ctx, scr, "#94A3B8", 3.5);
      ctx.restore();
      const part = cutPath(g.pts, g.cum, driven).map(tr);
      if (part.length >= 2) {
        strokePath(ctx, part, "#FFFFFF", 11);
        strokePath(ctx, part, "#2563EB", 6.5);
      }
    }

    // pins
    const reachedAt = (i: number) => segs.find((s) => s.kind === "arrive" && s.day === g.day.n && s.stop === i)?.t0 ?? Infinity;
    let num = 0;
    const labels: { x: number; y: number; text: string; a: number }[] = [];
    g.day.stops.forEach((s, i) => {
      const p = this.stopPt(g, i);
      if (!p) return;
      num++;
      const [x, y] = tr(p);
      const r0 = reachedAt(i);
      if (t < r0) {
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#94A3B8";
        ctx.stroke();
        return;
      }
      const pop = back(prog(t, r0, r0 + 0.5));
      const r = 12 * Math.max(0.01, pop);
      ctx.beginPath();
      ctx.arc(x, y, r + 3, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = g.color;
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 ${Math.round(11 * pop)}px ${this.font}`;
      ctx.textAlign = "center";
      ctx.fillText(String(num), x, y + 4 * pop);
      labels.push({ x: x + 17, y, text: s.name, a: prog(t, r0 + 0.1, r0 + 0.4) });
    });
    for (const l of labels) {
      ctx.globalAlpha = l.a;
      ctx.font = `800 11px ${this.font}`;
      const w = ctx.measureText(l.text).width;
      roundRect(ctx, l.x, l.y - 10, w + 14, 20, 7);
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.fill();
      ctx.fillStyle = "#1E293B";
      ctx.textAlign = "left";
      ctx.fillText(l.text, l.x + 7, l.y + 4);
      ctx.globalAlpha = 1;
    }

    // car
    if (car && carAlpha > 0) drawCar(ctx, tr(car.p), car.ang, carAlpha);

    // arrival card
    if (seg.kind === "arrive" || (seg.kind === "photos" && u < 0.3)) {
      const i = seg.kind === "arrive" ? seg.stop : -1;
      if (i >= 0) {
        const s = g.day.stops[i];
        const p = this.stopPt(g, i);
        const first = this.story.segments[k - 1]?.kind !== "drive";
        if (p && s) {
          const [x, y] = tr(p);
          const a = easeOut(prog(u, 0.2, 0.6));
          this.card(ctx, clamp(x - 110, 14, VW - 236), y + 26 + (1 - a) * 10, a, first ? `START • ${fmtClock(minutesOf(s.time))}` : `ARRIVED • ${fmtClock(minutesOf(s.time))}`, s.name, first ? "#1F3B73" : "#8A5A0B");
          if (!first) status = "Arrived ✓";
        }
      }
    }

    // HUD
    this.hud(ctx, g, kmNow, clock, status || (g.day.stops.length ? `Leaving ${g.day.stops.find((s) => s.coords)?.name ?? ""}` : ""), g.cum.length ? clamp(driven / (g.cum[g.cum.length - 1] || 1)) : 0);
  }

  private drawBackground(ctx: Ctx, cam: Cam) {
    ctx.fillStyle = "#EFEADF";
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
            ctx.fillStyle = "#BBD5F2";
            ctx.fill();
          } else if (h2 > 0.35) {
            roundRect(ctx, 0, 0, w, hh, Math.min(w, hh) * 0.2);
            ctx.fillStyle = h1 > 0.55 ? "#DFE7CB" : h1 > 0.25 ? "#E8E1C9" : "#D4E4C4";
            ctx.fill();
          }
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  private card(ctx: Ctx, x: number, y: number, a: number, k: string, v: string, kColor: string) {
    if (a <= 0) return;
    ctx.globalAlpha = a;
    ctx.font = `800 16px ${this.font}`;
    const w = Math.min(Math.max(ctx.measureText(v).width, 120) + 30, VW - 28);
    shadowed(ctx, () => {
      roundRect(ctx, x, y, w, 58, 16);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    });
    ctx.textAlign = "left";
    ctx.fillStyle = kColor;
    ctx.font = `800 9.5px ${this.font}`;
    ctx.fillText(k, x + 15, y + 22);
    ctx.fillStyle = "#0F172A";
    ctx.font = `800 16px ${this.font}`;
    ctx.fillText(ellipsize(ctx, v, w - 30), x + 15, y + 43);
    ctx.globalAlpha = 1;
  }

  private hud(ctx: Ctx, g: DayGeo, km: number, clock: number, status: string, frac: number) {
    shadowed(ctx, () => {
      roundRect(ctx, 18, 22, VW - 36, 100, 22);
      ctx.fillStyle = "rgba(255,255,255,0.97)";
      ctx.fill();
    });
    // day pill
    ctx.font = `800 11px ${this.font}`;
    const pill = `DAY ${g.day.n}`;
    const pw = ctx.measureText(pill).width + 20;
    roundRect(ctx, 34, 36, pw, 22, 11);
    ctx.fillStyle = g.color;
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.fillText(pill, 44, 51);
    ctx.fillStyle = "#0F172A";
    ctx.font = `800 15px ${this.font}`;
    ctx.fillText(ellipsize(ctx, g.day.title, VW - 36 - pw - 70), 34 + pw + 10, 52);
    ctx.font = `20px ${this.font}`;
    ctx.textAlign = "right";
    ctx.fillText("🚗", VW - 34, 54);
    // progress
    roundRect(ctx, 34, 70, VW - 68, 6, 3);
    ctx.fillStyle = "#E2E8F0";
    ctx.fill();
    if (frac > 0) {
      roundRect(ctx, 34, 70, Math.max(6, (VW - 68) * frac), 6, 3);
      ctx.fillStyle = "#2563EB";
      ctx.fill();
    }
    // numbers
    ctx.textAlign = "left";
    ctx.fillStyle = "#0F172A";
    ctx.font = `800 19px ${this.font}`;
    const [kmText, word] = fmtWhole(km, this.unit).split(" ");
    ctx.fillText(kmText, 34, 106);
    const kw = ctx.measureText(kmText).width;
    ctx.font = `700 13px ${this.font}`;
    ctx.fillStyle = "#334155";
    ctx.fillText(` ${word}`, 34 + kw, 106);
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748B";
    ctx.font = `700 12.5px ${this.font}`;
    ctx.fillText(ellipsize(ctx, status, 220), VW / 2, 105);
    ctx.textAlign = "right";
    ctx.fillStyle = "#0F172A";
    ctx.font = `800 19px ${this.font}`;
    ctx.fillText(fmtClock(clock), VW - 34, 106);
  }

  private drawTitle(ctx: Ctx, u: number, alpha: number) {
    const st = this.story;
    ctx.globalAlpha = alpha;
    // The trip's own picture, drifting slowly, under the words
    this.backdrop(ctx, 640, 1.02 + u * 0.012, 0.12);
    this.logo(ctx, 36, 46, easeOut(prog(u, 0, 0.6)));
    const items: [number, () => void][] = [
      [
        0.1,
        () => {
          ctx.fillStyle = GOLD;
          ctx.font = `800 13px ${this.font}`;
          ctx.textAlign = "left";
          spaced(ctx, (st.scope === "trip" ? "TRIP VIDEO" : st.tripName).toUpperCase(), 36, 344, 2);
        },
      ],
      [
        0.25,
        () => {
          ctx.fillStyle = "#FFFFFF";
          const size = fitSize(ctx, st.heading, VW - 72, st.scope === "trip" ? 64 : 104, 900, this.font, 34);
          ctx.font = `900 ${size}px ${this.font}`;
          ctx.fillText(ellipsize(ctx, st.heading, VW - 72), 36, 344 + 14 + size * 0.9);
        },
      ],
      [
        0.45,
        () => {
          ctx.fillStyle = "#FFFFFF";
          const size = fitSize(ctx, st.subtitle, VW - 72, 30, 800, this.font, 18);
          ctx.font = `800 ${size}px ${this.font}`;
          ctx.fillText(ellipsize(ctx, st.subtitle, VW - 72), 36, 520);
        },
      ],
      [
        0.65,
        () => {
          const chips = [st.scope === "trip" ? `${st.totals.days} day${st.totals.days === 1 ? "" : "s"}` : st.days[0]?.date ?? "", st.totals.km >= 1 ? `🚗 ${fmtWhole(st.totals.km, this.unit, "en-IN")}` : "", `👥 ${st.members.length} traveller${st.members.length === 1 ? "" : "s"}`].filter(Boolean);
          let x = 36;
          ctx.font = `700 13px ${this.font}`;
          for (const c of chips) {
            const w = ctx.measureText(c).width + 24;
            roundRect(ctx, x, 548, w, 30, 15);
            ctx.fillStyle = "rgba(255,255,255,0.16)";
            ctx.fill();
            ctx.fillStyle = "#FFFFFF";
            ctx.fillText(c, x + 12, 568);
            x += w + 8;
          }
        },
      ],
    ];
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

  /** The trip's picture over the top `h` of the frame, fading into navy; navy alone while there is none. `shade` darkens it for the words on it. */
  private backdrop(ctx: Ctx, h: number, zoom: number, shade: number) {
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, VW, VH);
    const img = this.images.get(COVER_KEY);
    if (!img) return;
    const s = Math.max(VW / img.width, h / img.height) * zoom;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VW, h);
    ctx.clip();
    ctx.drawImage(img, (VW - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
    ctx.fillStyle = `rgba(20,33,61,${shade})`;
    ctx.fillRect(0, 0, VW, h);
    const g = ctx.createLinearGradient(0, h * 0.25, 0, h);
    g.addColorStop(0, "rgba(20,33,61,0)");
    g.addColorStop(0.45, "rgba(20,33,61,0.72)");
    g.addColorStop(1, NAVY);
    ctx.fillStyle = g;
    ctx.fillRect(0, h * 0.25, VW, h * 0.75 + 1);
    ctx.restore();
  }

  private logo(ctx: Ctx, x: number, y: number, a: number) {
    ctx.save();
    ctx.globalAlpha *= a;
    roundRect(ctx, x, y, 26, 26, 9);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.fillStyle = NAVY;
    ctx.font = `900 15px ${this.font}`;
    ctx.textAlign = "center";
    ctx.fillText("O", x + 13, y + 18.5);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 17px ${this.font}`;
    ctx.textAlign = "left";
    ctx.fillText("orbit", x + 34, y + 19);
    ctx.restore();
  }

  private drawDayCard(ctx: Ctx, seg: Extract<Segment, { kind: "day" }>, u: number) {
    const g = this.g(seg.day);
    if (!g) return;
    const len = seg.t1 - seg.t0;
    const a = easeOut(prog(u, 0, 0.35)) * (1 - prog(u, len - 0.35, len));
    ctx.globalAlpha = a * 0.55;
    ctx.fillStyle = "#0F172A";
    ctx.fillRect(0, 0, VW, VH);
    ctx.globalAlpha = a;
    const y = 360 + (1 - a) * 16;
    shadowed(ctx, () => {
      roundRect(ctx, 40, y, VW - 80, 170, 26);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    });
    ctx.font = `800 12px ${this.font}`;
    const pill = `DAY ${g.day.n} • ${g.day.date.toUpperCase()}`;
    const pw = ctx.measureText(pill).width + 22;
    roundRect(ctx, 64, y + 24, pw, 26, 13);
    ctx.fillStyle = g.color;
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.fillText(pill, 75, y + 41.5);
    ctx.fillStyle = "#0F172A";
    const size = fitSize(ctx, g.day.title, VW - 128, 28, 900, this.font, 17);
    ctx.font = `900 ${size}px ${this.font}`;
    ctx.fillText(ellipsize(ctx, g.day.title, VW - 128), 64, y + 92);
    ctx.fillStyle = "#64748B";
    ctx.font = `700 14px ${this.font}`;
    const stops = g.day.stops.length;
    ctx.fillText(`${g.day.km ? `🚗 ${fmtWhole(g.day.km, this.unit)} • ` : ""}📍 ${stops} stop${stops === 1 ? "" : "s"}`, 64, y + 130);
    ctx.globalAlpha = 1;
  }

  private drawPhotos(ctx: Ctx, seg: Extract<Segment, { kind: "photos" }>, u: number) {
    const g = this.g(seg.day);
    const stop = g?.day.stops[seg.stop];
    if (!g || !stop) return;
    const len = seg.t1 - seg.t0;
    const a = easeOut(prog(u, 0, 0.35)) * (1 - prog(u, len - 0.35, len));
    const bg = ctx.createLinearGradient(0, 0, 0, VH);
    bg.addColorStop(0, "rgba(20,33,61,0.96)");
    bg.addColorStop(1, "rgba(11,19,40,0.97)");
    ctx.globalAlpha = a;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, VW, VH);
    // header
    const hp = easeOut(prog(u, 0.1, 0.6));
    ctx.save();
    ctx.globalAlpha = a * hp;
    ctx.translate(0, (1 - hp) * 18);
    const idx = g.day.stops.filter((s, i) => i <= seg.stop && s.coords).length;
    const chip = `📍 ${idx ? `STOP ${idx} • ` : ""}${fmtClock(minutesOf(stop.time))}`;
    ctx.font = `800 12px ${this.font}`;
    const cw = ctx.measureText(chip).width + 24;
    roundRect(ctx, 36, 62, cw, 28, 14);
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = NAVY;
    ctx.textAlign = "left";
    ctx.fillText(chip, 48, 81);
    ctx.fillStyle = "#FFFFFF";
    const size = fitSize(ctx, stop.name, VW - 72, 44, 900, this.font, 24);
    ctx.font = `900 ${size}px ${this.font}`;
    ctx.fillText(ellipsize(ctx, stop.name, VW - 72), 36, 140);
    ctx.fillStyle = GOLD;
    ctx.font = `600 15px ${this.font}`;
    ctx.fillText(`Day ${g.day.n} • ${stop.photos.length} photo${stop.photos.length === 1 ? "" : "s"}`, 36, 168);
    ctx.restore();

    // cards
    const n = stop.photos.length;
    const per = (len - 0.5) / n;
    stop.photos.forEach((ph, j) => {
      const a0 = 0.25 + j * per;
      const b0 = a0 + per;
      if (u < a0) return;
      const inP = easeOut(prog(u, a0, a0 + 0.45));
      const outP = j < n - 1 ? ease(prog(u, b0 - 0.1, b0 + 0.35)) : 0;
      if (outP >= 1) return;
      const dx = (1 - inP) * 520 - outP * 560;
      const rot = ((1 - inP) * 8 - outP * 8 + (j % 3 - 1) * 1.6) * (Math.PI / 180);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(VW / 2 + dx, 470);
      ctx.rotate(rot);
      this.photoCard(ctx, ph, prog(u, a0, b0 + 0.3));
      ctx.restore();
    });
    // dots
    ctx.globalAlpha = a;
    const active = Math.min(n - 1, Math.max(0, Math.floor((u - 0.25) / per)));
    let x = VW / 2 - (n * 16 + 14) / 2;
    for (let j = 0; j < n; j++) {
      const w = j === active ? 22 : 8;
      roundRect(ctx, x, 860, w, 8, 4);
      ctx.fillStyle = j === active ? "#FFFFFF" : "rgba(255,255,255,0.35)";
      ctx.fill();
      x += w + 8;
    }
    ctx.globalAlpha = 1;
  }

  private photoCard(ctx: Ctx, ph: VideoPhoto, kb: number) {
    const W = 440;
    const H = 520;
    const x = -W / 2;
    const y = -H / 2;
    shadowed(ctx, () => {
      roundRect(ctx, x, y, W, H, 26);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
    }, 40, 0.45);
    const ix = x + 14;
    const iy = y + 14;
    const iw = W - 28;
    const ih = 420;
    ctx.save();
    roundRect(ctx, ix, iy, iw, ih, 16);
    ctx.clip();
    const img = this.images.get(ph.blobKey);
    if (img) {
      const zoom = 1.02 + kb * 0.12;
      const s = Math.max(iw / img.width, ih / img.height) * zoom;
      const w = img.width * s;
      const h = img.height * s;
      ctx.drawImage(img, ix + (iw - w) / 2 - kb * 8, iy + (ih - h) / 2 - kb * 6, w, h);
    } else {
      ctx.fillStyle = "#E2E8F0";
      ctx.fillRect(ix, iy, iw, ih);
    }
    ctx.restore();
    // caption
    const cy = iy + ih + 44;
    ctx.beginPath();
    ctx.arc(ix + 20, cy - 4, 17, 0, Math.PI * 2);
    ctx.fillStyle = ph.by.color;
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 14px ${this.font}`;
    ctx.textAlign = "center";
    ctx.fillText(ph.by.initial, ix + 20, cy + 1);
    ctx.textAlign = "left";
    ctx.fillStyle = "#0F172A";
    ctx.font = `800 16px ${this.font}`;
    ctx.fillText(ellipsize(ctx, ph.caption || "A moment from the trip", iw - 56), ix + 48, cy - 8);
    ctx.fillStyle = "#64748B";
    ctx.font = `600 12px ${this.font}`;
    ctx.fillText(`${ph.by.name}${ph.time ? ` • ${ph.time}` : ""}`, ix + 48, cy + 10);
  }

  private drawEnd(ctx: Ctx, u: number, alpha: number) {
    const st = this.story;
    ctx.globalAlpha = alpha;
    this.backdrop(ctx, 560, 1.02, 0.5);
    this.logo(ctx, 36, 46, 1);
    const top = easeOut(prog(u, 0.2, 0.8));
    ctx.save();
    ctx.globalAlpha = alpha * top;
    ctx.translate(0, (1 - top) * 18);
    ctx.fillStyle = GOLD;
    ctx.font = `800 13px ${this.font}`;
    ctx.textAlign = "left";
    spaced(ctx, st.scope === "trip" ? "TRIP RECAP" : `DAY ${st.days[0]?.n ?? ""} RECAP`, 36, 132, 2);
    ctx.fillStyle = "#FFFFFF";
    const head = st.scope === "trip" ? st.tripName : st.subtitle;
    const size = fitSize(ctx, head, VW - 72, 34, 900, this.font, 20);
    ctx.font = `900 ${size}px ${this.font}`;
    ctx.fillText(ellipsize(ctx, head, VW - 72), 36, 174);
    ctx.restore();

    // mini route
    const mp = easeOut(prog(u, 0.3, 0.8));
    ctx.globalAlpha = alpha * mp;
    roundRect(ctx, 36, 212, VW - 72, 300, 26);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 1;
    ctx.stroke();
    const box = this.tripBox;
    if (box) {
      const w = Math.max(box[2] - box[0], 0.5);
      const h = Math.max(box[3] - box[1], 0.5);
      const s = Math.min((VW - 72 - 90) / w, (300 - 70) / h);
      const ox = 36 + (VW - 72) / 2 - ((box[0] + box[2]) / 2) * s;
      const oy = 212 + 150 - ((box[1] + box[3]) / 2) * s;
      const draw = ease(prog(u, 0.4, 1.8));
      for (const gg of this.geo) {
        if (gg.pts.length < 2) continue;
        const pts = cutPath(gg.pts, gg.cum, gg.cum[gg.cum.length - 1] * draw).map((p) => [ox + p[0] * s, oy + p[1] * s] as [number, number]);
        strokePath(ctx, gg.pts.map((p) => [ox + p[0] * s, oy + p[1] * s] as [number, number]), "rgba(255,255,255,0.22)", 10);
        if (pts.length >= 2) strokePath(ctx, pts, "#FFFFFF", 4.5);
      }
      const first = this.geo.find((x) => x.pts.length)?.pts[0];
      const lastG = [...this.geo].reverse().find((x) => x.pts.length);
      const last = lastG?.pts[lastG.pts.length - 1];
      for (const [p, c] of [
        [first, "#60A5FA"],
        [last, GOLD],
      ] as const) {
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(ox + p[0] * s, oy + p[1] * s, 8, 0, Math.PI * 2);
        ctx.fillStyle = c;
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#FFFFFF";
        ctx.stroke();
      }
    }

    // stats
    const sp = easeOut(prog(u, 0.7, 1.3));
    const c = ease(prog(u, 0.8, 2.0));
    const hours = st.totals.minutes / 60;
    const tiles = [
      [st.totals.km < 10 ? `${inUnit(st.totals.km * c, this.unit)} ${this.unit}` : fmtWhole(st.totals.km * c, this.unit), "DISTANCE"],
      [hours < 1 ? `${Math.round(st.totals.minutes * c)} min` : `${(hours * c).toFixed(hours * c >= 10 ? 0 : 1).replace(/\.0$/, "")} h`, "ON THE ROAD"],
      [String(Math.round(st.totals.stops * c)), "STOPS"],
      [String(Math.round(st.totals.photos * c)), "PHOTOS"],
    ];
    ctx.save();
    ctx.globalAlpha = alpha * sp;
    ctx.translate(0, (1 - sp) * 20);
    tiles.forEach(([n, l], i) => {
      const x = 36 + (i % 2) * ((VW - 72) / 2 + 6);
      const y = 540 + Math.floor(i / 2) * 98;
      const w = (VW - 72) / 2 - 6;
      roundRect(ctx, x, y, w, 86, 22);
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "left";
      ctx.font = `900 30px ${this.font}`;
      ctx.fillText(n, x + 16, y + 44);
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.font = `700 11px ${this.font}`;
      spaced(ctx, l, x + 16, y + 66, 1);
    });
    ctx.restore();

    // people
    const fp = easeOut(prog(u, 1.6, 2.2));
    ctx.globalAlpha = alpha * fp;
    st.members.slice(0, 7).forEach((m, i) => {
      const x = 36 + 17 + i * 26;
      ctx.beginPath();
      ctx.arc(x, 830, 18, 0, Math.PI * 2);
      ctx.fillStyle = NAVY;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, 830, 16, 0, Math.PI * 2);
      ctx.fillStyle = m.color;
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 13px ${this.font}`;
      ctx.textAlign = "center";
      ctx.fillText(m.initial, x, 835);
    });
    ctx.fillStyle = GOLD;
    ctx.font = `700 13px ${this.font}`;
    ctx.textAlign = "right";
    if (this.mark) ctx.fillText("Made with Orbit", VW - 36, 835);
    ctx.globalAlpha = 1;
  }
}

// ---------- drawing helpers ----------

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

function shadowed(ctx: Ctx, fn: () => void, blur = 24, alpha = 0.22) {
  ctx.save();
  ctx.shadowColor = `rgba(15,23,42,${alpha})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetY = blur / 3;
  fn();
  ctx.restore();
}

function drawCar(ctx: Ctx, [x, y]: [number, number], ang: number, alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.ellipse(2, 3, 22, 12, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(15,23,42,0.22)";
  ctx.fill();
  roundRect(ctx, -20, -11, 40, 22, 9);
  ctx.fillStyle = "#EF4444";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#FFFFFF";
  ctx.stroke();
  roundRect(ctx, -4, -8, 12, 16, 3);
  ctx.fillStyle = "rgba(30,41,59,0.85)";
  ctx.fill();
  roundRect(ctx, -14, -8, 7, 16, 2.5);
  ctx.fillStyle = "rgba(30,41,59,0.6)";
  ctx.fill();
  ctx.fillStyle = "#FDE047";
  ctx.beginPath();
  ctx.arc(18, -6.5, 2.2, 0, Math.PI * 2);
  ctx.arc(18, 6.5, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function ellipsize(ctx: Ctx, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > max) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}

function fitSize(ctx: Ctx, text: string, max: number, size: number, weight: number, font: string, min: number): number {
  let s = size;
  for (; s > min; s -= 2) {
    ctx.font = `${weight} ${s}px ${font}`;
    if (ctx.measureText(text).width <= max) break;
  }
  return s;
}

function spaced(ctx: Ctx, text: string, x: number, y: number, gap: number) {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + gap;
  }
}
