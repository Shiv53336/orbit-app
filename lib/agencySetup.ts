/**
 * Setting up an agency: the pure parts of components/agency/AgencySetup.tsx.
 *
 * An agency's logo is saved as a small square picture (Agency.logo, a data URL), whatever it was made from, so
 * every version of the app and every traveller's phone can show it. A logo picked here (initials or a drawing,
 * in one of six colours) is drawn into the same kind of picture. What it was picked from is noted inside the
 * file itself, as a JPEG comment, which every image reader skips: the details page can then show the pick again
 * on any device, paint the shop front in its colour, and redraw initials when the name changes.
 */
import { agencyInitials } from "./agency";
import { tidyHow } from "./pay/remind";
import { abroadNumber, countryOfNumber, hasCountryCode, intlNumber } from "./phone";
import type { PayHow } from "./types";

export interface LogoColour {
  /** The tile, and the shop's sign and awning */
  bg: string;
  /** What is drawn on it */
  fg: string;
  name: string;
}

/** The order is saved with a logo (readLogo): add new colours at the end. */
export const LOGO_COLOURS: LogoColour[] = [
  { bg: "#14213d", fg: "#e9c46a", name: "Navy" },
  { bg: "#a8321f", fg: "#fff3d6", name: "Red" },
  { bg: "#1d6b4a", fg: "#ffffff", name: "Green" },
  { bg: "#5b3f73", fg: "#ffffff", name: "Purple" },
  { bg: "#1f6b75", fg: "#ffffff", name: "Teal" },
  { bg: "#a9521a", fg: "#ffffff", name: "Orange" },
];

/** The drawings, on a 24 by 24 square, filled "evenodd" */
export const LOGO_MARKS = {
  temple: { name: "Temple", d: "M12 1.5l1.2 2.6 1.1 3.4 1.2 4 1 4.5h1.5v6h-4.5v-3.2a1.5 1.5 0 0 0-3 0V22H6v-6h1.5l1-4.5 1.2-4 1.1-3.4z" },
  hills: { name: "Hills", d: "M1.5 20l7.2-12.5 4.1 6.3 2.2-3.2L22.5 20zM17.5 3.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6z" },
  lotus: { name: "Lotus", d: "M12 3.5c3.2 3.6 3.4 8 0 13.2-3.4-5.2-3.2-9.6 0-13.2zM2.5 8.5c4.4.2 7.2 3 8.2 8.7-5.4.1-8.5-3-8.2-8.7zM21.5 8.5c.3 5.7-2.8 8.8-8.2 8.7 1-5.7 3.8-8.5 8.2-8.7zM6 19h12v1.8H6z" },
  plane: { name: "Plane", d: "M21.8 2.2L2.2 10.6l6.8 2.9zM21.8 2.2L10.3 14.7l2.7 7.1z" },
  star: { name: "Star", d: "M12 1.8l2.5 7.7 7.7 2.5-7.7 2.5L12 22.2l-2.5-7.7L1.8 12l7.7-2.5z" },
} as const;
export type LogoMark = keyof typeof LOGO_MARKS;
export const LOGO_KINDS = ["initials", ...(Object.keys(LOGO_MARKS) as LogoMark[])] as const;

/** What a logo is made from. `colour` is an index into LOGO_COLOURS; with a photo it colours only the shop front. */
export type LogoPick = { kind: "initials" | LogoMark; colour: number } | { kind: "photo"; colour: number; src: string };

// ---------------------------------------------------------------------------
// The note inside the picture
// ---------------------------------------------------------------------------

const NOTE = "orbit-logo:";
const JPEG = "data:image/jpeg;base64,";

/** The parts at the front of a JPEG: where each starts, its kind and where it ends. Stops at the first that is not a header. */
function headers(bytes: string): { at: number; end: number; kind: number }[] {
  const out: { at: number; end: number; kind: number }[] = [];
  if (bytes.charCodeAt(0) !== 0xff || bytes.charCodeAt(1) !== 0xd8) return out;
  for (let at = 2; at + 4 <= bytes.length && bytes.charCodeAt(at) === 0xff; ) {
    const kind = bytes.charCodeAt(at + 1);
    // APP0 to APP15, and comments
    if (!((kind >= 0xe0 && kind <= 0xef) || kind === 0xfe)) break;
    const end = at + 2 + (bytes.charCodeAt(at + 2) << 8) + bytes.charCodeAt(at + 3);
    if (end > bytes.length || end <= at + 2) break;
    out.push({ at, end, kind });
    at = end;
  }
  return out;
}

function open(logo: string): string | null {
  if (!logo.startsWith(JPEG)) return null;
  try {
    return atob(logo.slice(JPEG.length));
  } catch {
    return null;
  }
}

const noteIn = (bytes: string) => headers(bytes).find((h) => h.kind === 0xfe && bytes.startsWith(NOTE, h.at + 4));

/** The same picture, with a note of what it was made from. A picture that is not a JPEG is given back as it is. */
export function noteLogo(logo: string, pick: Pick<LogoPick, "kind" | "colour">): string {
  let bytes = open(logo);
  if (!bytes || !headers(bytes).length) return logo;
  const was = noteIn(bytes);
  if (was) bytes = bytes.slice(0, was.at) + bytes.slice(was.end);
  const text = `${NOTE}${pick.kind}:${pick.colour}`;
  const size = text.length + 2;
  // After the first header (JFIF), which some readers want right at the start
  const at = headers(bytes)[0].end;
  return JPEG + btoa(`${bytes.slice(0, at)}\xff\xfe${String.fromCharCode(size >> 8, size & 255)}${text}${bytes.slice(at)}`);
}

/** What a saved logo was picked from. None is the agency's initials in navy; a picture without a note is a photo. */
export function readLogo(logo: string | null | undefined): LogoPick {
  if (!logo) return { kind: "initials", colour: 0 };
  const bytes = open(logo);
  const note = bytes ? noteIn(bytes) : undefined;
  const [kind, n] = note ? bytes!.slice(note.at + 4 + NOTE.length, note.end).split(":") : [];
  const colour = LOGO_COLOURS[Number(n)] ? Number(n) : 0;
  const known = LOGO_KINDS.find((k) => k === kind);
  // A drawing this version does not know (picked in a newer one) is shown as the picture it is
  return known ? { kind: known, colour } : { kind: "photo", colour, src: logo };
}

export function samePick(a: LogoPick, b: LogoPick): boolean {
  return a.kind === b.kind && a.colour === b.colour && (a.kind !== "photo" || b.kind !== "photo" || a.src === b.src);
}

/**
 * Whether a pick needs no picture of its own: initials in navy are what every screen shows for an agency without a
 * logo. Except where those screens can't write them, such as a name that starts with an emoji.
 */
export function needsNoPicture(pick: LogoPick, name: string): boolean {
  return pick.kind === "initials" && pick.colour === 0 && logoInitials(name) === agencyInitials(name || "?");
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** What a reader sees as single characters: "👨‍👩‍👧" is one, and so is "é" written as two. */
export function characters(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
  return Array.from(text);
}

/** The first thing in a word that can stand for it: a letter, a digit or an emoji. Brackets, dots and quotes can't. */
function lead(word: string, n = 1): string {
  return characters(word)
    .filter((c) => /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u.test(c))
    .slice(0, n)
    // A letter goes without the marks that hang on it: they do not fit a small tile
    .map((c) => (/^[\p{L}\p{N}]/u.test(c) ? String.fromCodePoint(c.normalize("NFC").codePointAt(0)!) : c))
    .join("");
}

/** Two letters for the logo, as agencyInitials gives, in any script: "Shree Yatra Travels" is "SY", "🚌 Bus Tours" is "🚌B". */
export function logoInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => lead(w));
  return (words.length > 1 ? lead(words[0]) + lead(words[1]) : lead(words[0] ?? "", 2) || "?").toUpperCase();
}

/**
 * The name as it goes on the shop's sign: as large as fits on one line, then smaller, and cut only when it would
 * get too small to read. `width` measures a text at 1 px.
 */
export function fitSign(name: string, width: (text: string) => number, room: number, most: number, least: number): { text: string; size: number } {
  const size = Math.min(most, room / Math.max(width(name), 0.01));
  if (size >= least) return { text: name, size };
  const all = characters(name);
  let n = all.length - 1;
  while (n > 1 && width(`${all.slice(0, n).join("").trimEnd()}…`) * least > room) n--;
  return { text: `${all.slice(0, n).join("").trimEnd()}…`, size: least };
}

/**
 * The same number with its country code, for one tap: as it is dialled in the country this phone is in ("90000 20001"
 * in India is "+91 90000 20001"), or a full number that only lost its plus. null when the code is there already or can't
 * be told.
 */
export function withCountryCode(phone: string, region: string | null): string | null {
  const typed = phone.trim();
  if (!typed || hasCountryCode(typed)) return null;
  const home = abroadNumber(typed, region);
  if (home) return home;
  const digits = typed.replace(/\D/g, "");
  // "8 495 123-45-67" is a Russian number at home, and Vietnam's code is 84: a first group that is no code says which
  const first = typed.match(/\d+/)?.[0] ?? "";
  if (first !== digits && !countryOfNumber(`+${first}`)) return null;
  return intlNumber(typed) === digits ? `+${typed.replace(/^\D+/, "")}` : null;
}

/** How travellers pay the agency, one short line for each way it has given. Empty when it has given none. */
export function payWays(how: PayHow | null | undefined): string[] {
  const h = tidyHow(how);
  return [h.upi ? `UPI, ${h.upi}` : "", h.link ? h.link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : "", h.bank ? "Bank details" : ""].filter(Boolean);
}
