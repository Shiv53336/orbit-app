"use client";

/** The "Groups and buses" line on the Manage tab: what the trip is split into, when it is. */
import { groupsOf } from "@/lib/groups/groups";
import { useTripData } from "../../trip/TripContext";
import { Line, many } from "../manage/bits";

export { GroupsSheet } from "./GroupsSheet";

export function GroupsRow({ onClick }: { onClick: () => void }) {
  const { trip } = useTripData();
  const groups = groupsOf(trip);
  const n = (kind: "bus" | "family" | "list") => groups.filter((g) => g.kind === kind).length;
  const note = [n("bus") ? many(n("bus"), "bus", "buses") : "", n("family") ? many(n("family"), "family", "families") : "", n("list") ? many(n("list"), "list") : ""].filter(Boolean).join(", ");
  return <Line glyph="bus" title="Groups and buses" note={note || undefined} onClick={onClick} />;
}
