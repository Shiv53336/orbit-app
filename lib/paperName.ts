/**
 * A name for a paper from the name of its file. "Asha ticket.pdf" is "Asha ticket"; the stamps that phones, scanners and
 * websites put in ("_261208_103135", "IMG-20261228-WA0004", "(1)") say nothing, so they go. "" when nothing is left.
 */
export function nameFromFile(file: string): string {
  const words = file
    .replace(/\.[^/.]{1,5}$/, "")
    .replace(/[_+]+|%20/g, " ")
    // "2026-12-28 at 10.31.03 AM" in a WhatsApp or Mac file name, before its dashes are taken for spaces
    .replace(/\b(?:19|20)\d{2}[-. ]?[01]\d[-. ]?[0-3]\d\b(?:[ -]*(?:at )?[0-2]?\d[.:-]?[0-5]\d(?:[.:-]?[0-5]\d)?(?: ?[ap]m\b)?)?/gi, " ")
    .replace(/(\p{L})-(?=\p{L})/gu, "$1 ")
    .replace(/\(\d+\)|\b(?:copy|final|v\d+)$/gi, " ")
    // Ids: long hex, and letters and digits mixed at length ("7f3a9c12d4", "WA0004")
    .replace(/\b(?=[a-z\d]*\d)(?=[a-z\d]*[a-z])[a-f\d]{10,}\b|\bwa\d{3,}\b/gi, " ")
    .split(/[\s-]+/)
    // Dates and times of the file in figures: 261208, 103135, 20261208
    .filter((w) => w && !/^\d{6,}$/.test(w))
    .join(" ")
    .trim();
  const plain = words.replace(/\b(?:img|image|photo|picture|pic|dsc|dscn|pxl|scan(?:ned)?|screen ?shot|screenshot|whatsapp|document|doc|file|download(?:ed)?|untitled|cam ?scanner|adobe scan|pdf|jpe?g|png|heic|new)\d*\b/gi, "");
  if (!/\p{L}{2}/u.test(plain)) return "";
  return words.charAt(0).toUpperCase() + words.slice(1, 80);
}

/**
 * Names for several files added at once. Each keeps its own; files with no name worth keeping share the one that was
 * typed, with a number each ("Train tickets 1/3"), and so do two files with the same name.
 */
export function namesFor(files: string[], typed: string): string[] {
  const own = files.map(nameFromFile);
  const title = typed.trim();
  if (files.length < 2) return own.map((n) => title || n);
  const count = (n: string) => own.filter((x) => x === n).length;
  const nth = new Map<string, number>();
  return own.map((n) => {
    const base = n || title;
    const of = count(n);
    if (!base) return "";
    if (of < 2) return base;
    const i = (nth.get(n) ?? 0) + 1;
    nth.set(n, i);
    const tail = ` ${i}/${of}`;
    return base.slice(0, 80 - tail.length) + tail;
  });
}

const PLAIN = /^(?:e|ers|eticket|tickets?|bookings?|confirmation|confirmed|vouchers?|boarding|pass|passes|train|flight|bus|hotel|reservation|receipt|itinerary|print|your|my|order|details?|invoice|\d+)$/i;
/** "Boarding pass" or "Ticket 2" names no ticket in particular: what the ticket itself says is better */
export const isPlainName = (name: string): boolean => name.split(/\s+/).every((w) => PLAIN.test(w));
