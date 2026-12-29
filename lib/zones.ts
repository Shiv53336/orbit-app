import { setZoneLookup } from "./tripClock";

/**
 * Loads the table that says which time zone a place is in (tz-lookup) and hands it to lib/tripClock.ts.
 * Called once when the app starts; the table is its own small download, kept out of the first screen.
 */
let loading: Promise<void> | null = null;

export function loadZones(): Promise<void> {
  loading ??= import("tz-lookup")
    .then((m) => {
      const find = (m as { default?: (lat: number, lng: number) => string }).default ?? (m as unknown as (lat: number, lng: number) => string);
      setZoneLookup((c) => {
        try {
          return find(c.lat, c.lng) || null;
        } catch {
          return null; // coordinates off the map
        }
      });
    })
    .catch(() => {
      loading = null; // no signal on a web visit: tried again next time
    });
  return loading;
}
