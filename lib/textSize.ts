/**
 * How much larger than usual the phone's own text setting makes the words. Android multiplies every font size after
 * the style sheet has worked it out, so a title sized to fill the screen's width runs off it: such a size is divided
 * by --tz. And from half as large again, [data-big] on <html> lets a screen stand things under each other that are
 * beside each other at the usual size.
 */

/** From here on, the words are so large that two things rarely fit beside each other */
export const BIG_TEXT = 1.5;

/** What a line of 100 px and one of 1 rem came out as: how much larger words are drawn, and whether that is "big". */
export function textSize(px: number, rem: number): { tz: number; big: boolean } {
  const times = (n: number) => (Number.isFinite(n) ? Math.min(3, Math.max(1, Math.round(n * 100) / 100)) : 1);
  return { tz: times(px / 100), big: times(rem / 16) >= BIG_TEXT };
}

/** The same number where something is worked out in px beside words that grow */
export const textScale = (): number => (typeof document === "undefined" ? 1 : parseFloat(document.documentElement.style.getPropertyValue("--tz")) || 1);

/** Whether it is "big" now */
export const isBigText = (): boolean => typeof document !== "undefined" && document.documentElement.hasAttribute("data-big");

/** Measures it once. Android starts the app again when the setting changes, so it can't change under an open page. */
export function installTextSize(): void {
  const probe = document.createElement("div");
  // Styled in globals.css: a line's height is its font size, as it is drawn
  probe.className = "text-probe";
  probe.setAttribute("aria-hidden", "true");
  const line = (className: string) => {
    const p = probe.appendChild(document.createElement("div"));
    p.className = className;
    p.textContent = "M";
    return p;
  };
  const [px, rem] = [line("text-probe-px"), line("text-probe-rem")];
  document.body.appendChild(probe);
  const { tz, big } = textSize(px.offsetHeight, rem.offsetHeight);
  probe.remove();
  const root = document.documentElement;
  // Nothing at all is set at the usual size
  if (tz > 1) root.style.setProperty("--tz", String(tz));
  else root.style.removeProperty("--tz");
  root.toggleAttribute("data-big", big);
}
