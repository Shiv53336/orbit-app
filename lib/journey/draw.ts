import { placeLabels, projector, type Journey } from "./model";

/** The picture's size: 4:5, the tallest a WhatsApp or Instagram post shows whole. */
export const JOURNEY_W = 1080;
export const JOURNEY_H = 1350;

type Ctx = CanvasRenderingContext2D;
const NAVY = "#14213D";
const PAPER = "#F7F5EF";
const MUTED = "#565D6B";
const GOLD = "#E9C46A";

/** The largest size, down to `min`, at which the text fits `max` wide; past that it is cut with "…". */
function fitted(ctx: Ctx, text: string, max: number, size: number, min: number, weight: number, font: string): string {
  let s = size;
  for (; s > min; s -= 2) {
    ctx.font = `${weight} ${s}px ${font}`;
    if (ctx.measureText(text).width <= max) return text;
  }
  ctx.font = `${weight} ${min}px ${font}`;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return t === text ? t : `${t.trimEnd()}…`;
}

export function drawJourney(ctx: Ctx, j: Journey, font: string, opts: { mark: boolean }): void {
  const W = JOURNEY_W;
  const H = JOURNEY_H;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  ctx.fillStyle = NAVY;
  ctx.fillText(fitted(ctx, j.title, W - 144, 68, 40, 800, font), 72, 136);
  ctx.fillStyle = MUTED;
  ctx.fillText(fitted(ctx, [j.when, j.by].filter(Boolean).join(" · "), W - 144, 34, 24, 600, font), 72, 190);

  const map = { x: 72, y: 250, w: W - 144, h: 800 };
  const inner = { x: map.x + 90, y: map.y + 60, w: map.w - 180, h: map.h - 120 };
  const at = projector([...j.days.flatMap((d) => d.lines.flatMap((l) => l.line)), ...j.places.map((p) => p.at)], inner);
  // The route as points close together, for keeping the names off it
  const route = j.days.flatMap((d) => d.lines.flatMap((l) => l.line.map(at).flatMap((p, i, all): [number, number][] => (i ? Array.from({ length: 12 }, (_, k): [number, number] => [all[i - 1][0] + ((p[0] - all[i - 1][0]) * k) / 12, all[i - 1][1] + ((p[1] - all[i - 1][1]) * k) / 12]) : [p]))));
  const stroke = (line: [number, number][]) => {
    ctx.beginPath();
    line.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const pass of ["edge", "line"] as const)
    for (const d of j.days)
      for (const l of d.lines) {
        ctx.setLineDash(l.dashed ? [4, 22] : []);
        ctx.lineWidth = pass === "edge" ? 18 : 10;
        ctx.strokeStyle = pass === "edge" ? "#FFFFFF" : d.color;
        stroke(l.line.map(at));
      }
  ctx.setLineDash([]);

  const dots = j.places.map((p) => ({ name: p.name, x: at(p.at)[0], y: at(p.at)[1], color: j.days[p.day - 1]?.color ?? NAVY }));
  dots.forEach((d, i) => {
    const end = i === 0 || i === dots.length - 1;
    ctx.beginPath();
    ctx.arc(d.x, d.y, end ? 19 : 14, 0, Math.PI * 2);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(d.x, d.y, end ? 13 : 9, 0, Math.PI * 2);
    ctx.fillStyle = end ? GOLD : d.color;
    ctx.fill();
  });
  ctx.font = `700 32px ${font}`;
  ctx.textBaseline = "middle";
  for (const l of placeLabels(dots, (s) => ctx.measureText(s).width, 34, map, route)) {
    ctx.textAlign = l.align;
    ctx.lineWidth = 9;
    ctx.strokeStyle = PAPER;
    ctx.strokeText(l.name, l.x, l.y);
    ctx.fillStyle = NAVY;
    ctx.fillText(l.name, l.x, l.y);
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.roundRect(72, 1090, W - 144, 150, 36);
  ctx.fill();
  const col = (W - 144) / Math.max(1, j.stats.length);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  j.stats.forEach((s, i) => {
    const x = 72 + col * (i + 0.5);
    ctx.fillStyle = NAVY;
    ctx.fillText(fitted(ctx, s.value, col - 32, 48, 28, 800, font), x, 1162);
    ctx.fillStyle = MUTED;
    ctx.font = `600 28px ${font}`;
    ctx.fillText(s.label, x, 1206);
  });

  ctx.font = `600 24px ${font}`;
  ctx.fillStyle = MUTED;
  if (j.osm) {
    ctx.textAlign = "left";
    ctx.fillText("Route data © OpenStreetMap", 72, 1300);
  }
  if (opts.mark) {
    ctx.textAlign = "right";
    ctx.fillText("Made with Orbit", W - 72, 1300);
  }
  ctx.textAlign = "left";
}
