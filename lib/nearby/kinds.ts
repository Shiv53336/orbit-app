import type { NearbyKind } from "./types";

/**
 * The kinds of place a group asks about, and how OpenStreetMap tags them.
 * Tag names are OpenStreetMap's own (wiki.openstreetmap.org/wiki/Map_features).
 */

export interface KindInfo {
  /** On the filter chip */
  label: string;
  /** In a sentence: "3 toilets", "1 cash machine" */
  one: string;
  many: string;
  /** What an unnamed one is called in the list */
  unnamed: string;
  /** How far to look, in metres. Help that is worth a longer walk or a short ride gets a wider circle. */
  radius: number;
}

export const WALK_RADIUS_M = 1000;
export const WIDE_RADIUS_M = 3000;

export const KINDS: Record<NearbyKind, KindInfo> = {
  toilets: { label: "Toilets", one: "toilet", many: "toilets", unnamed: "Toilets", radius: WALK_RADIUS_M },
  water: { label: "Drinking water", one: "drinking water point", many: "drinking water points", unnamed: "Drinking water", radius: WALK_RADIUS_M },
  cash: { label: "Cash machine", one: "cash machine", many: "cash machines", unnamed: "Cash machine", radius: WALK_RADIUS_M },
  pharmacy: { label: "Pharmacy", one: "pharmacy", many: "pharmacies", unnamed: "Pharmacy", radius: WALK_RADIUS_M },
  medical: { label: "Hospital or clinic", one: "hospital or clinic", many: "hospitals and clinics", unnamed: "Clinic", radius: WIDE_RADIUS_M },
  veg: { label: "Veg food", one: "place with vegetarian food", many: "places with vegetarian food", unnamed: "Vegetarian food", radius: WALK_RADIUS_M },
  prayer: { label: "Prayer", one: "place to pray", many: "places to pray", unnamed: "Place of worship", radius: WALK_RADIUS_M },
  fuel: { label: "Fuel", one: "fuel station", many: "fuel stations", unnamed: "Fuel station", radius: WIDE_RADIUS_M },
};

type Tags = Record<string, string | undefined>;

const EATING = /^(restaurant|cafe|fast_food|food_court)$/;
/** "Pure Veg", "Veg Restaurant", "Vegetarian": but not "Non-Veg" or "Veg & Non Veg" */
const VEG_NAME = /(^|[^a-z])(pure[\s-]*veg|veg|vegetarian|shakahari)([^a-z]|$)/i;
const NON_VEG_NAME = /non[\s./-]*veg/i;

const WORSHIP: Record<string, string> = {
  muslim: "Mosque",
  hindu: "Hindu temple",
  sikh: "Gurdwara",
  christian: "Church",
  buddhist: "Buddhist temple or monastery",
  jain: "Jain temple",
  jewish: "Synagogue",
};

/** Which kind a place is, from its tags; null when it is none of them */
export function kindOf(tags: Tags): NearbyKind | null {
  const a = tags.amenity;
  if (a === "toilets") return "toilets";
  if (a === "drinking_water" || a === "water_point") return "water";
  if (a === "atm" || (a === "bank" && tags.atm === "yes")) return "cash";
  if (a === "pharmacy") return "pharmacy";
  if (a === "hospital" || a === "clinic" || a === "doctors") return "medical";
  if (a === "fuel") return "fuel";
  if (a === "place_of_worship") return "prayer";
  if (a && EATING.test(a)) {
    const diet = tags["diet:vegetarian"];
    if (diet === "only" || diet === "yes") return "veg";
    if (diet === "no") return null;
    const name = `${tags.name ?? ""} ${tags["name:en"] ?? ""}`;
    if (VEG_NAME.test(name) && !NON_VEG_NAME.test(name)) return "veg";
  }
  return null;
}

/** Short facts worth a line under the name. Only what the tags say outright. */
export function factsOf(kind: NearbyKind, tags: Tags): string[] {
  const out: string[] = [];
  const fee = tags.fee;
  if (kind === "toilets" || kind === "water") {
    if (fee === "no") out.push("Free");
    else if (fee === "yes") out.push(tags.charge ? `Paid, ${tags.charge}` : "Paid");
    if (tags.access === "customers") out.push("For customers");
    if (tags.access === "private" || tags.access === "no") out.push("Not open to the public");
    if (kind === "toilets" && tags.wheelchair === "yes") out.push("Step-free");
    if (kind === "water" && tags.amenity === "water_point") out.push("Large tap");
  }
  if (kind === "cash") {
    if (tags.amenity === "bank") out.push("Bank with a cash machine");
    const who = tags.operator ?? tags.brand;
    if (who && who !== tags.name) out.push(who);
  }
  if (kind === "medical") out.push(tags.amenity === "hospital" ? (tags.emergency === "yes" ? "Hospital with emergency care" : "Hospital") : tags.amenity === "doctors" ? "Doctor" : "Clinic");
  if (kind === "veg") {
    const diet = tags["diet:vegetarian"];
    out.push(diet === "only" ? "Vegetarian only" : diet === "yes" ? "Has vegetarian food" : "Name says veg");
    if (tags["diet:vegan"] === "only" || tags["diet:vegan"] === "yes") out.push("Vegan food");
    if (tags["diet:jain"] === "yes" || tags["diet:jain"] === "only") out.push("Jain food");
  }
  if (kind === "prayer") {
    const what = tags.religion ? WORSHIP[tags.religion] : undefined;
    if (what) out.push(what);
  }
  if (kind === "fuel" && tags.brand && tags.brand !== tags.name) out.push(tags.brand);
  return out;
}
