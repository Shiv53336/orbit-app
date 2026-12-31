/** Who pulls in behind sign-in: a van loaded for a trip, or an agency's coach (components/login/VanScene.tsx) */
export type Rider = "trip" | "agency";
export const RIDERS: Rider[] = ["trip", "agency"];
export type Spot = "out" | "here" | "gone";

/** What the picture can do, each done when its promise is */
export interface Road {
  /** Where each one stands, or is on its way to */
  spots: Record<Rider, Spot>;
  /** Their party stands beside it, waving */
  isOut: (id: Rider) => boolean;
  party: (id: Rider, out: boolean) => void;
  /** Its paintings are in */
  painted: (id: Rider) => Promise<void>;
  drive: (id: Rider, to: "here" | "gone") => Promise<void>;
  wait: (ms: number) => Promise<void>;
}

/**
 * The one on the road drives off and `who` pulls in; near the end its party gets out. `current` turns false when another is
 * chosen meanwhile. It is asked again after every wait: what is moving finishes its drive, and nothing new begins for a
 * choice that no longer counts, so its party stays in and it drives straight on.
 */
export async function changeOver(road: Road, who: Rider, current: () => boolean): Promise<void> {
  for (const id of RIDERS) {
    if (!current()) return;
    if (id === who || road.spots[id] !== "here") continue;
    if (road.isOut(id)) {
      road.party(id, false);
      await road.wait(260);
      if (!current()) return;
    }
    await road.drive(id, "gone");
  }
  if (!current()) return;
  // Chosen again before it had left
  if (road.spots[who] === "here") return road.party(who, true);
  await road.painted(who);
  if (!current()) return;
  const there = road.drive(who, "here");
  await road.wait(1150);
  if (current()) road.party(who, true);
  await there;
}
