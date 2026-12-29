/**
 * The size of a first name under a small face, as a share of the text around it. A long word such as "Radhakrishnan"
 * is written a little smaller, so that it stays in one piece; what still does not fit ends in dots (CSS), and is never
 * broken in the middle. Undefined: the usual size.
 */
export function nameFit(name: string): { fontSize: string } | undefined {
  // Only scripts that are written with spaces have words that cannot be broken
  const longest = Math.max(0, ...name.split(/[\s-]+/).filter((w) => !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(w)).map((w) => [...w.replace(/\p{M}/gu, "")].length));
  return longest > 9 ? { fontSize: `${Math.max(0.8, Math.round((950 / longest)) / 100)}em` } : undefined;
}
