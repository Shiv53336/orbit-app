/**
 * A picture that has been on the screen is not taken away while the next screen fetches the same one again
 * (components/paper/Picture.tsx, components/ui/leave.ts). Only the parts of an image that this needs, so it can be tested.
 */
export interface Drawn {
  readonly complete: boolean;
  readonly naturalWidth: number;
  readonly isConnected: boolean;
  remove(): void;
}

/** It is loaded and is not a broken one */
export const isDrawn = (img: Drawn | null | undefined): boolean => !!img && img.complete && img.naturalWidth > 0;

/** How long the pictures of a screen that has gone are kept for the one that takes its place, in ms */
export const SPARE_MS = 3000;
const spare = new Map<string, Drawn>();
let clear: ReturnType<typeof setTimeout> | undefined;

/** The screen with this picture on it is going. Call it while the page still has it. */
export function leavePicture(src: string, img: Drawn) {
  if (!isDrawn(img)) return;
  spare.set(src, img);
  clearTimeout(clear);
  clear = setTimeout(() => spare.clear(), SPARE_MS);
  // On its own, or it would hold on to the whole screen it stood in. Not at once: the page is still being changed
  queueMicrotask(() => {
    if (!img.isConnected) img.remove();
  });
}

/** Whether the screen before had this picture */
export const hasSpare = (src: string): boolean => spare.has(src);

/** The same picture from the screen before, drawn and ready, or null. Whoever takes it has it alone. */
export function takePicture(src: string): Drawn | null {
  const img = spare.get(src);
  if (!img || img.isConnected) return null;
  spare.delete(src);
  return img;
}

/**
 * How a picture comes in that was not there with its page.
 *   "keep"  the same one from the screen before stands in its place until it can be drawn
 *   "fade"  it is new here: nothing of it is seen until it is whole, then it fades in
 *   "plain" it is there, or has been seen before, or less motion is on: it simply shows, never fading a second time
 */
export function comesIn({ drawn, stood, eager, seen, reduced }: { drawn: boolean; stood: boolean; eager: boolean; seen: boolean; reduced: boolean }): "keep" | "fade" | "plain" {
  if (drawn) return "plain";
  if (stood) return "keep";
  return eager && !seen && !reduced ? "fade" : "plain";
}

/**
 * A copied page fetches its pictures again and is empty until they come. The page it was copied from has gone, so its own
 * pictures, which are drawn, take their places in the copy. Not one that is already in use somewhere else.
 */
export function handOver<T extends Drawn>(pairs: [own: T, copy: { replaceWith(own: NoInfer<T>): void }][]) {
  for (const [own, copy] of pairs) if (isDrawn(own) && !own.isConnected) copy.replaceWith(own);
}
