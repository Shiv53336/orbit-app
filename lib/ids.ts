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

export function normalizeCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = raw.startsWith("ORB") ? raw.slice(3) : raw;
  return `ORB-${body}`;
}

export function slugUserId(identifier: string): string {
  const slug = identifier
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `u_${slug || "guest"}`;
}
