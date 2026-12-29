/** The app's own font, for a picture that is drawn on a canvas (lib/journey/draw.ts) */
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
