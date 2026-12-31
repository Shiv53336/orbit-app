/** Words inside a place's name that stay small: "Rio de Janeiro", "Isle of Man", "Stratford-upon-Avon" */
const SMALL = new Set("a am an and au aux da das de del della delle den der des di do dos du e en et i in la las le les of on sur the und upon van von y".split(" "));
/** A place typed in small letters gets its capitals: "new delhi" → "New Delhi". Anything with a capital of its own is left alone. */
export function placeCase(name: string): string {
  if (name !== name.toLowerCase()) return name;
  return name.replace(/(^|[\s-])([\p{L}\p{M}'’]+)/gu, (all, gap: string, word: string) => (gap && SMALL.has(word) ? all : gap + word[0].toUpperCase() + word.slice(1)));
}
