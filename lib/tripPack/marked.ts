import { sortStops } from "../dates";
import { walkText } from "../nearby/walk";
import type { NearbyKind, NearbyResult, NearPlace } from "../nearby/types";
import type { Stop, Trip } from "../types";
import type { MarkedPlace } from "./types";

/**
 * "Marked near your stops" in the trip pack: what the leader added near a stop, and the nearest cash machine
 * and hospital or clinic from what this phone already looked up. Nothing is looked up for it and nothing is
 * guessed: a stop nobody looked near adds nothing.
 */

const KIND: Record<NearbyKind, MarkedPlace["kind"]> = { toilets: "toilet", water: "water", cash: "cash", pharmacy: "other", medical: "clinic", veg: "other", prayer: "other", fuel: "fuel" };

const nearest = (places: NearPlace[], kind: NearbyKind) => places.filter((p) => p.kind === kind).reduce<NearPlace | null>((a, b) => (a && a.metres <= b.metres ? a : b), null);

export function markedPlaces(trip: Pick<Trip, "days">, nearby: Record<string, NearbyResult>, name: (s: Stop) => string): MarkedPlace[] {
  const out: MarkedPlace[] = [];
  const seen = new Set<string>();
  const add = (p: MarkedPlace) => {
    if (seen.has(p.id)) return;
    seen.add(p.id);
    out.push(p);
  };
  trip.days.forEach((d, i) => {
    const day = i + 1;
    for (const s of sortStops(d.stops)) {
      if (!s.coords) continue;
      const by = `Near ${name(s)}, Day ${day}`;
      // The leader wrote words, not a pin: the stop is where it is near
      for (const o of s.near ?? []) add({ id: o.id, kind: KIND[o.kind], title: o.text, sub: `${by} · from your leader`, coords: s.coords, day });
      for (const kind of ["cash", "medical"] as const) {
        const p = nearest(nearby[s.id]?.places ?? [], kind);
        if (p) add({ id: p.id, kind: KIND[kind], title: p.name, sub: `${by} · ${walkText(p.metres)} walk`, coords: { lat: p.lat, lng: p.lng }, day });
      }
    }
  });
  return out;
}
