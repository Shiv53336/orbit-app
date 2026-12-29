/**
 * The zero of every set of figures people type instead of 0 to 9: Arabic, Persian, N'Ko, Devanagari, Bengali, Gurmukhi,
 * Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam, Sinhala, Thai, Lao, Tibetan, Burmese, Khmer, Mongolian, full width.
 */
const ZEROS = [0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0de6, 0x0e50, 0x0ed0, 0x0f20, 0x1040, 0x17e0, 0x1810, 0xff10];

/** "١٢٣" / "१२३" → "123", so amounts, times, distances, phone and day numbers typed in another script still read. */
export function asciiDigits(s: string): string {
  return s.replace(/[^\x00-\x7f]/g, (c) => {
    const code = c.charCodeAt(0);
    const zero = ZEROS.find((z) => code >= z && code <= z + 9);
    return zero === undefined ? c : String(code - zero);
  });
}

/** The first `max` figures of what was typed in a box for a whole number, whatever script they are in. */
export const digitsOnly = (s: string, max: number): string => asciiDigits(s).replace(/\D/g, "").slice(0, max);
