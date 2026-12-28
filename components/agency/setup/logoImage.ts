import { LOGO_COLOURS, LOGO_MARKS, logoInitials, needsNoPicture, noteLogo, readLogo, type LogoPick } from "@/lib/agencySetup";

/** Each logo is saved at this size: small enough to travel with every trip */
const SIZE = 128;

/** The app's own typeface, for text drawn on a canvas */
export const appFont = (weight: number, px: number) => `${weight} ${px}px ${getComputedStyle(document.body).fontFamily}`;

let pen: CanvasRenderingContext2D | null = null;
/** How wide a text is at 1 px, in the headings' weight: names in other scripts are far wider or narrower than their letter count */
export function textWidth(text: string): number {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return text.length * 0.6;
  pen.font = appFont(800, 100);
  return pen.measureText(text).width / 100;
}

function square(fill: string): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return { canvas, ctx };
}

/** A ready-made logo as a picture: a drawing or the initials, on a tile of its colour. The corners are rounded where it is shown. */
function draw(kind: Exclude<LogoPick["kind"], "photo">, colour: number, name: string): string {
  const { bg, fg } = LOGO_COLOURS[colour] ?? LOGO_COLOURS[0];
  const { canvas, ctx } = square(bg);
  ctx.fillStyle = fg;
  if (kind === "initials") {
    const text = logoInitials(name);
    ctx.font = appFont(800, 46);
    ctx.font = appFont(800, Math.min(46, (46 * SIZE * 0.78) / Math.max(1, ctx.measureText(text).width)));
    ctx.textAlign = "center";
    const m = ctx.measureText(text);
    ctx.fillText(text, SIZE / 2, SIZE / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  } else {
    const side = SIZE * 0.58;
    ctx.translate((SIZE - side) / 2, (SIZE - side) / 2);
    ctx.scale(side / 24, side / 24);
    ctx.fill(new Path2D(LOGO_MARKS[kind].d), "evenodd");
  }
  return canvas.toDataURL("image/jpeg", 0.95);
}

/** What to save for a pick (Agency.logo). null: initials in navy, which every screen shows for an agency without a logo. */
export async function logoToSave(pick: LogoPick, name: string): Promise<string | null> {
  // Navy is noted too when the photo was saved with another colour before
  if (pick.kind === "photo") return readLogo(pick.src).colour === pick.colour ? pick.src : noteLogo(pick.src, pick);
  if (needsNoPicture(pick, name)) return null;
  // The typeface may still be on its way on a slow first start
  if (pick.kind === "initials") await document.fonts?.load(appFont(800, 46), logoInitials(name)).catch(() => undefined);
  return noteLogo(draw(pick.kind, pick.colour, name), pick);
}

/** A photo of the agency's own logo, cut to a small square from its middle. White behind it: many logos have no background. */
export async function photoLogo(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || SIZE;
    const h = img.naturalHeight || SIZE;
    const side = Math.min(w, h);
    const { canvas, ctx } = square("#ffffff");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, SIZE, SIZE);
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    URL.revokeObjectURL(url);
  }
}
