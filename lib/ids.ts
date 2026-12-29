/** Alphanumeric ids (safe in URL hashes, Firestore doc ids and Storage paths). */
export function newId(): string {
  const time = Date.now().toString(36);
  let rand = "";
  for (let i = 0; i < 8; i++) rand += Math.floor(Math.random() * 36).toString(36);
  return time + rand;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

/** Random characters in a code. 32^8 is about a million million codes, so one can't be found by trying. */
export const CODE_RANDOM_CHARS = 8;

/** One of n, from the system's secure random source where there is one. n is 32 here, so the remainder has no bias. */
function pick(n: number): number {
  const c = globalThis.crypto;
  if (c?.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0] % n;
  return Math.floor(Math.random() * n);
}

/** ORB-<3 letters from the trip name><8 random chars>, e.g. ORB-GOA7K2MX9QP (older trips have 2 or 4) */
export function makeInviteCode(tripName: string): string {
  const letters = tripName.toUpperCase().replace(/[^A-Z]/g, "");
  const prefix = (letters + "ORB").slice(0, 3);
  let suffix = "";
  for (let i = 0; i < CODE_RANDOM_CHARS; i++) suffix += CODE_ALPHABET[pick(CODE_ALPHABET.length)];
  return `ORB-${prefix}${suffix}`;
}

/** How long the part after "ORB-" is: three letters of the name and 8 random ones, 4 or 2 on older trips */
const BODY = [3 + CODE_RANDOM_CHARS, 7, 5];

export function normalizeCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  // A trip named in Hindi or Chinese has no letters for its code, so that begins with ORB too: "ORB-ORBUC77C59X".
  // Typed without "ORB-" it is as long as the second part alone, and nothing is taken off it.
  const whole = raw.startsWith("ORB") && !/^\W*ORB[^A-Z0-9]/i.test(input) && BODY.includes(raw.length);
  return `ORB-${raw.startsWith("ORB") && !whole ? raw.slice(3) : raw}`;
}

/** A real code's shape, for an example: 3 letters of the trip's name and 8 more */
export const EXAMPLE_CODE = "ORB-GOA7K2MX9QP";

/**
 * The invite code in what someone typed or pasted: a whole message, "orb-goa7k2mx9qp", "GOA7K2MX9QP" or the same
 * with spaces in it. null when there is none: "Orbit" and ordinary words are not codes.
 */
export function findCode(input: string): string | null {
  // As the app writes it, anywhere in the text. A phone may turn the dash into a longer one
  const written = input.match(/(?<![A-Z0-9])ORB[-‐‑‒–—][A-Z0-9]{2,12}(?![A-Z0-9])/i);
  if (written) return normalizeCode(written[0].replace(/[‐‑‒–—]/, "-"));
  const spaced = input.match(/(?<![A-Z0-9])ORB\s+([A-Z0-9]+)(?![A-Z0-9])/i);
  if (spaced && BODY.includes(spaced[1].length) && (/\d/.test(spaced[1]) || spaced[1] === spaced[1].toUpperCase())) return normalizeCode(spaced[0]);
  const words = input.trim().split(/\s+/).filter(Boolean);
  const plain = (s: string) => s.replace(/[^A-Za-z0-9]/g, "");
  // One word: that is what they mean as the code
  if (words.length === 1) return /^[A-Z0-9]{2,15}$/i.test(plain(input)) && !/^orbit$/i.test(plain(input)) ? normalizeCode(input) : null;
  const long = (s: string) => BODY.includes(s.length) || (/^ORB/i.test(s) && BODY.includes(s.length - 3));
  // One word of a message that can only be a code: the right length, with figures between the letters
  const inside = words.map(plain).find((w) => long(w) && w.length > 5 && /\d/.test(w) && /[A-Z]/i.test(w) && w === w.toUpperCase());
  if (inside) return normalizeCode(inside);
  // Read out and typed in pieces: "GOA7 K2MX 9QP"
  const all = plain(input);
  return words.length <= 5 && long(all) && /\d/.test(all) && words.every((w) => /\d/.test(w) || w === w.toUpperCase()) ? normalizeCode(all) : null;
}

export function slugUserId(identifier: string): string {
  const slug = identifier
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `u_${slug || "guest"}`;
}
