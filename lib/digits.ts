/** The zero of every script whose figures people type instead of 0-9: Arabic, Persian, Hindi, Bengali, Tamil, Thai, Lao, Burmese, Khmer… and full-width */
const ZEROS = [
  0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0de6, 0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x1090, 0x17e0, 0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620,
  0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10,
];

/** "١٢٣" / "१२३" / "৫০০" → figures 0 to 9, so amounts, times and day numbers typed in another script still read. */
export function asciiDigits(s: string): string {
  return s.replace(/[\u0660-\uff19]/g, (c) => {
    const code = c.charCodeAt(0);
    const zero = ZEROS.find((z) => code >= z && code <= z + 9);
    return zero === undefined ? c : String(code - zero);
  });
}

/** The first `max` figures of what was typed in a box for a whole number, whatever script they are in. */
export const digitsOnly = (s: string, max: number): string => asciiDigits(s).replace(/\D/g, "").slice(0, max);
