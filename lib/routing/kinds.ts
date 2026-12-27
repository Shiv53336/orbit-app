import { legWay } from "../travel";
import type { Stop } from "../types";
import type { LegKind } from "./types";

/**
 * From the app's words for how a group travels to a leg kind.
 *
 * lib/travel.ts reads how a leg is travelled from the plan's own words (drive, walk, train, flight,
 * boat). The route server needs one thing more: a trek is not a town walk (it may use steep trails,
 * and its time comes from the climb), so "walk" is split into walk and hike here.
 */

const HIKE = /\b(trek|trekking|hike|hiking|climb|climbing|ascent|summit)\b/i;

const WORDS: [RegExp, LegKind][] = [
  [/^(flight|plane|aeroplane|airplane|fly|flying)$/, "flight"],
  [/^(train|rail|railway|metro)$/, "train"],
  [/^(boat|ferry|ship|cruise|houseboat)$/, "boat"],
  [/^(trek|trekking|hike|hiking|climb|climbing)$/, "hike"],
  [/^(walk|walking|on foot|foot)$/, "walk"],
  [/^(cycle|cycling|bicycle)$/, "cycle"],
  // A bus follows the road; "bike" and "scooter" are motorbikes here, as in lib/travel.ts
  [/^(car|cab|taxi|bus|coach|van|jeep|auto|auto[\s-]?rickshaw|drive|driving|bike|scooter)$/, "drive"],
];

/**
 * One travel word to a leg kind: the import modes (lib/import/draft.ts TRANSPORT_MODES: "flight",
 * "train", "bus", "car", "cab", "boat", "walk") and the words people type on chips ("Trek",
 * "By cab", "Ferry"). Null for "stop" and for anything that is not a way of travelling.
 */
export function legKindOfMode(mode: string | null | undefined): LegKind | null {
  const word = (mode ?? "")
    .toLowerCase()
    .replace(/^[^\p{L}]+/u, "")
    .replace(/[^\p{L}]+$/u, "")
    .replace(/^by\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!word) return null;
  for (const [re, kind] of WORDS) if (re.test(word) || re.test(word.replace(/s$/, ""))) return kind;
  return null;
}

type Named = Pick<Stop, "place" | "placeEn" | "chips">;

/**
 * The kind of the leg from stop a to the next stop b. It follows lib/travel.ts (the next stop's
 * name, then a travel chip on a, else a drive) and calls a walk a hike when those words say
 * trek, hike or climb.
 */
export function legKind(a: Named, b: Pick<Stop, "place" | "placeEn">): LegKind {
  const way = legWay(a, b);
  if (!way || way.mode === "drive") return "drive";
  if (way.mode !== "walk") return way.mode;
  return HIKE.test(way.chip ? way.chip.text : b.placeEn || b.place || "") ? "hike" : "walk";
}

/** How to say a leg's kind after a time: "35 min by road", "6 h on foot". */
export const KIND_PHRASE: Record<LegKind, string> = {
  drive: "by road",
  walk: "on foot",
  hike: "on foot",
  cycle: "by cycle",
  flight: "by air",
  train: "by train",
  boat: "by boat",
};
