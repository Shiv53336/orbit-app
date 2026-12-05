/** Alphanumeric ids (safe in URL hashes, Firestore doc ids and Storage paths). */
export function newId(): string {
  const time = Date.now().toString(36);
  let rand = "";
  for (let i = 0; i < 8; i++) rand += Math.floor(Math.random() * 36).toString(36);
  return time + rand;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

/** ORB-<3 letters from the trip name><4 random chars>, e.g. ORB-GOA7K2M (older trips have 2) */
export function makeInviteCode(tripName: string): string {
  const letters = tripName.toUpperCase().replace(/[^A-Z]/g, "");
  const prefix = (letters + "ORB").slice(0, 3);
  let suffix = "";
  for (let i = 0; i < 4; i++) suffix += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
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
