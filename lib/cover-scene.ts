import type { BadgeIcon, Trip } from "./types";

export type CoverScene =
  "beach" | "hills" | "temple" | "ruins" | "river" | "road" | "city" | "orbit";

const BY_ICON: Partial<Record<BadgeIcon, CoverScene>> = {
  temple: "temple",
  mountain: "hills",
  tent: "hills",
  waves: "beach",
  car: "road",
  plane: "city",
};

const KEYWORDS: [RegExp, CoverScene][] = [
  [
    /goa|beach|coast|kerala|varkala|gokarna|andaman|island|sea|pondicherry|puducherry|alibaug/i,
    "beach",
  ],
  [
    /manali|himachal|ladakh|leh|kashmir|hill|mountain|trek|shimla|munnar|ooty|coorg|darjeeling|sikkim|spiti|kasol|mahabaleshwar|lonavala/i,
    "hills",
  ],
  [
    /tirupati|darshan|temple|jyotirlinga|varanasi|kashi|rameshwaram|madurai|shirdi|pandharpur|balaji|yatra|srirangam|tirumala/i,
    "temple",
  ],
  [/hampi|fort|heritage|ruins|jaipur|udaipur|rajasthan|agra/i, "ruins"],
  [/srisailam|river|dam|ganga|lake|backwater/i, "river"],
  [/road ?trip|drive|ride|circuit/i, "road"],
  [
    /mumbai|delhi|bangalore|bengaluru|hyderabad|pune|city|singapore|dubai|bangkok/i,
    "city",
  ],
];

/** Picks a drawn scene for a trip: its badge icon first, then words in its name and day titles. */
export function sceneFor(
  trip: Pick<Trip, "name" | "days" | "badge">,
): CoverScene {
  if (trip.badge?.kind === "icon" && BY_ICON[trip.badge.icon])
    return BY_ICON[trip.badge.icon]!;
  const text = `${trip.name} ${trip.days.map((d) => d.title).join(" ")}`;
  return KEYWORDS.find(([re]) => re.test(text))?.[1] ?? "orbit";
}
