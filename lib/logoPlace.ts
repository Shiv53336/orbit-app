/**
 * How a photo of a logo sits on its square tile: from the whole logo with room around it to a part of it that
 * fills the tile. Pure sums, so what is saved is what the preview shows (components/agency/setup/logoImage.ts draws it).
 */

export interface LogoPlace {
  /** 0: the whole logo. 1: the closest. fillAt() says where the tile is just filled. */
  size: number;
  /** Which part shows when it is larger than the tile. 0: the left or top end, 1: the right or bottom end */
  x: number;
  y: number;
}

/** The closest one can go, past the point where the tile is filled */
const CLOSER = 2;
/** A logo this much longer than it is high (or the other way round) loses letters when it fills the square */
const LONG = 1.2;

const shape = (w: number, h: number) => Math.max(w, h, 1) / Math.max(1, Math.min(w, h));
/** The size at which the logo just fills the tile */
export const fillAt = (w: number, h: number): number => Math.log(shape(w, h)) / Math.log(shape(w, h) * CLOSER);

/** Where a new photo starts: a long logo whole, so no letter is cut off; one that is nearly square fills the tile. */
export const startPlace = (w: number, h: number): LogoPlace => ({ size: shape(w, h) > LONG ? 0 : fillAt(w, h), x: 0.5, y: 0.5 });

const within = (n: number) => Math.min(1, Math.max(0, n));

/** Where the picture is drawn on a tile of this side, and which ways there is more of it to show. */
export function placeLogo(w: number, h: number, place: LogoPlace, side: number): { x: number; y: number; w: number; h: number; wide: boolean; high: boolean } {
  const scale = (side / Math.max(w, h, 1)) * Math.pow(shape(w, h) * CLOSER, within(place.size));
  const [dw, dh] = [w * scale, h * scale];
  // Less than a pixel over is not worth a slider
  const [wide, high] = [dw - side > 1, dh - side > 1];
  return { x: (side - dw) * (wide ? within(place.x) : 0.5), y: (side - dh) * (high ? within(place.y) : 0.5), w: dw, h: dh, wide, high };
}

/**
 * The colour to put around a whole logo: its own, where all four corners are the same solid colour, so a logo on
 * green gets a green tile. Otherwise white. `corners` holds red, green, blue and alpha for each corner.
 */
export function edgeColour(corners: ArrayLike<number>): string {
  const white = "rgb(255, 255, 255)";
  if (corners.length < 16) return white;
  const mean = [0, 1, 2].map((c) => (corners[c] + corners[4 + c] + corners[8 + c] + corners[12 + c]) / 4);
  for (let i = 0; i < 4; i++) {
    if (corners[i * 4 + 3] < 250) return white;
    if (mean.some((m, c) => Math.abs(corners[i * 4 + c] - m) > 12)) return white;
  }
  return `rgb(${mean.map(Math.round).join(", ")})`;
}
