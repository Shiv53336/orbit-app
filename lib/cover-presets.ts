/**
 * Ready-made trip covers (Create Orbit → Upload Photo → Quick Presets): a
 * gradient with a line icon, drawn on the device into a 256×256 JPEG so it's
 * stored and synced exactly like an uploaded photo badge.
 */
export interface CoverPreset {
  id: "ghats" | "hills" | "coast";
  label: string;
  /** Tailwind classes for the picker tile (same look as the rendered JPEG) */
  css: string;
  /** Gradient stops, top-left → bottom-right */
  colors: [string, string, string];
  stroke: string;
  /** 24×24 SVG path data */
  paths: string[];
}

export const COVER_PRESETS: CoverPreset[] = [
  {
    id: "ghats",
    label: "Ghats",
    css: "bg-linear-to-br from-amber-500 via-orange-600 to-indigo-900 text-amber-200/90",
    colors: ["#f59e0b", "#ea580c", "#312e81"],
    stroke: "rgba(253, 230, 138, 0.92)",
    paths: ["M12 2L8 7h8l-4-5z", "M4 21h16", "M6 21V11h12v10"],
  },
  {
    id: "hills",
    label: "Hills",
    css: "bg-linear-to-br from-indigo-500 via-violet-600 to-slate-900 text-indigo-100/90",
    colors: ["#6366f1", "#7c3aed", "#0f172a"],
    stroke: "rgba(224, 231, 255, 0.92)",
    paths: ["m8 3 4 8 5-5 5 15H2L8 3z"],
  },
  {
    id: "coast",
    label: "Coast",
    css: "bg-linear-to-br from-sky-400 via-teal-500 to-emerald-800 text-sky-100/90",
    colors: ["#38bdf8", "#14b8a6", "#065f46"],
    stroke: "rgba(224, 242, 254, 0.92)",
    paths: ["M2 14c2-2 4-2 6 0s4 2 6 0 4-2 6 0", "M14.5 7a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0"],
  },
];

const SIZE = 256;

export function renderCoverPreset(p: CoverPreset): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas isn't available"));
  const g = ctx.createLinearGradient(0, 0, SIZE, SIZE);
  g.addColorStop(0, p.colors[0]);
  g.addColorStop(0.5, p.colors[1]);
  g.addColorStop(1, p.colors[2]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SIZE, SIZE);
  const scale = 4.5;
  ctx.translate(SIZE / 2 - 12 * scale, SIZE / 2 - 12 * scale);
  ctx.scale(scale, scale);
  ctx.strokeStyle = p.stroke;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const d of p.paths) ctx.stroke(new Path2D(d));
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't draw the cover"))), "image/jpeg", 0.86));
}
