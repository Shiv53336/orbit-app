/**
 * Places where people suffered or lie buried: a concentration camp, a killing field, a war cemetery, the memorial of a
 * disaster. A word in their names must not make a holiday of them: "camp" is a tent and a fire, "Beach" a parasol, and
 * no one spends the night there. Pure, and used wherever a name is read for its words (silhouette, nightStop, planWords, todo).
 */

/** What such a place is called. In small letters, without accents, with single spaces. */
const WHAT = [
  // Camps, but never the one people sleep in: base camp, desert camp, "transit camp" of pilgrims
  "(?:(?:nazi|german|japanese|soviet|former|old) )*(?:concentration|extermination|death|(?:forced |slave )?labou?r|internment|prison|prisoners? of war|pow|refugee|nazi) camps?(?: site)?",
  "konzentrationslager|vernichtungslager|gedenkstatte|camps? de concentration|campos? de concentracion|campo di concentramento|gulag",
  "killing fields?|killing tree|(?:mass|war) graves?|gas chambers?|holocaust|shoah|genocide|massacres?|death (?:railway|march)",
  // Not the graveyards of ships and planes, which are sights of another sort
  "(?<!\\b(?:ship|boat|train|tank|car|plane|airplane|aeroplane|aircraft|elephant|dinosaur) )grave ?yards?|burial grounds?|war cemeter(?:y|ies)|crematori(?:um|ums|a)|cremation (?:grounds?|site|place)|(?:cremation|burning)(?= ghats?)",
  "battlefields?|battleground",
  "(?:war|peace|holocaust|martyrs?|victims?|tsunami|earthquake|bombing|slavery|deportation|famine) memorials?|(?:hiroshima|nagasaki) peace park|(?:a|atomic) bomb dome|genbaku dome",
  "(?:gas |nuclear )?(?:disaster|tragedy|accident) (?:site|memorial|zone)|gas tragedy|(?:chernobyl|nuclear) exclusion zone",
  "(?:9 11|september 11) memorial pools?|(?:9 11|(?:september 11|11 september)(?: attacks?)?)(?= (?:\\p{L}+ )?(?:memorial|museum|site|tribute))|ground zero",
  "slave (?:forts?|castles?|dungeons?|lodge|house|quarters|markets?|trade|route)|(?:house|castle) of slaves|door of no return",
  // Known by name
  "auschwitz|birkenau|treblinka|sobibor|majdanek|buchenwald|bergen belsen|ravensbruck|belzec|theresienstadt|terezin|(?:warsaw|lodz|krakow) ghetto|bab[iy]n? yar|yad vashem|oradour sur glane|lidice|katyn|srebrenica|wounded knee",
  "choeung ek|tuol sleng|my lai|jallianwala bagh|cellular jail|robben island|chernobyl|pripyat|fukushima daiichi",
  "elmina castle|cape coast castle|goree island|ile de goree|bunce island",
  "anzac cove|omaha beach|utah beach|pointe du hoc|(?:d day|normandy) landing(?: beach| site)?(?:e?s)?|d day beach(?:es)?|pearl harbou?r|hellfire pass",
].join("|");
const RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${WHAT})(?![\\p{L}\\p{N}])`, "gu");
/** A prison is one only when that is what the name ends with: "Hoa Lo Prison", and not "Jail Road", "Prison Island" or an escape room */
const PRISON = /(?<![\p{L}\p{N}])(?:prison|jail|gaol|penitentiary)$/u;

const plain = (s: string): string =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * The name without the words of mourning, in small letters: "hotel near dachau" for "Hotel near Dachau concentration
 * camp", "" for "Killing Fields". Null for every other place, so what is said of those doesn't change.
 */
export function besideMourning(name: string): string | null {
  const t = plain(name);
  const rest = t.replace(RE, " ").replace(PRISON, " ").replace(/\s+/g, " ").trim();
  return rest === t ? null : rest;
}

/** Whether a name is, or has in it, a place of mourning */
export const isMourning = (name: string): boolean => besideMourning(name) !== null;
