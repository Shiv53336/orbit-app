import { beforeEach, describe, expect, it } from "vitest";
import { mergeDays } from "../merge";
import type { Day, Stop } from "../types";
import { CITY_PALACE, OVERPASS_ANSWER, OVERPASS_EMPTY } from "./fixtures";
import {
  cachedNearby,
  cachedNearbyForTrip,
  countByKind,
  fetchNearby,
  forgetNearby,
  hoursLine,
  hoursOn,
  hoursText,
  isStale,
  kindOf,
  nearbyMessage,
  nearbyQuery,
  ofKind,
  parseHours,
  placesFromOverpass,
  restoreNearby,
  saveNearby,
  walkMinutes,
  walkText,
  withOwnPlace,
  withoutOwnPlace,
  MESSAGE_MAX,
  NearbyError,
  type NearbyResult,
} from "./index";

const stop = (id: string, at: { lat: number; lng: number } | null = CITY_PALACE): Stop => ({ id, time: "10:00", place: "City Palace", note: "", coords: at });

describe("the query", () => {
  it("asks once for everything around the stop, with a server time limit and a cap on the answer", () => {
    const q = nearbyQuery(CITY_PALACE);
    expect(q.startsWith("[out:json][timeout:20];(")).toBe(true);
    expect(q).toContain('nwr(around:1000,26.92580,75.82370)["amenity"~"^(toilets|drinking_water|water_point|atm|pharmacy|place_of_worship)$"];');
    expect(q).toContain('nwr(around:3000,26.92580,75.82370)["amenity"~"^(hospital|clinic|doctors|fuel)$"];');
    expect(q).toContain('["diet:vegetarian"~"^(yes|only)$"]');
    expect(q.endsWith("out center tags 250;")).toBe(true);
    // What is close by is asked for first, on its own: the server cuts a long list by record number
    expect(q.indexOf("around:300,")).toBeLessThan(q.indexOf("around:1000,"));
    expect(q.match(/out center tags 250;/g)).toHaveLength(2);
  });
});

describe("reading the answer", () => {
  const { places, mapDate } = placesFromOverpass(OVERPASS_ANSWER, CITY_PALACE);
  const names = (kind: Parameters<typeof ofKind>[1]) => ofKind(places, kind).map((p) => p.name);

  it("sorts each kind nearest first, with straight-line metres", () => {
    expect(names("toilets")).toEqual(["Toilets", "Sulabh Complex", "Toilets"]);
    const t = ofKind(places, "toilets");
    expect(t[0].metres).toBeLessThan(t[1].metres);
    expect(t[1].metres).toBeGreaterThan(130);
    expect(t[1].metres).toBeLessThan(160);
    expect(t[0].unnamed).toBe(true);
    expect(t[1].unnamed).toBeUndefined();
    expect(mapDate).toBe("2026-12-26T09:14:02Z");
  });
  it("leaves out private, disused and positionless places, other things, and places outside the circle", () => {
    expect(places.find((p) => p.id === "node/104")).toBeUndefined();
    expect(places.find((p) => p.id === "node/105")).toBeUndefined();
    expect(places.find((p) => p.id === "node/901")).toBeUndefined();
    expect(places.find((p) => p.id === "node/902")).toBeUndefined();
    expect(names("medical")).toEqual(["City Clinic", "SMS Hospital"]);
    expect(names("cash")).toEqual(["Cash machine", "Bank of Baroda"]);
  });
  it("reads only what the tags say outright", () => {
    const byId = Object.fromEntries(places.map((p) => [p.id, p]));
    expect(byId["node/101"].facts).toEqual(["Paid, 5 INR", "Step-free"]);
    expect(byId["node/102"].facts).toEqual(["For customers"]);
    expect(byId["node/103"].facts).toEqual(["Free"]);
    expect(byId["node/301"].facts).toEqual(["State Bank of India"]);
    expect(byId["node/302"].facts).toEqual(["Bank with a cash machine"]);
    expect(byId["way/501"].facts).toEqual(["Hospital with emergency care"]);
    expect(byId["node/601"].facts).toEqual(["Vegetarian only"]);
    expect(byId["node/602"].facts).toEqual(["Name says veg"]);
    expect(byId["node/604"].facts).toEqual(["Has vegetarian food", "Vegan food"]);
    expect(byId["way/701"]).toMatchObject({ name: "Jama Masjid", facts: ["Mosque"] });
    expect(byId["relation/702"].facts).toEqual(["Hindu temple"]);
    expect(byId["node/502"].hours).toBe("by appointment");
    expect(byId["node/102"].hours).toBeUndefined();
  });
  it("does not call a place vegetarian because its name says non-veg", () => {
    expect(names("veg")).not.toContain("Royal Veg & Non-Veg Dhaba");
    expect(kindOf({ amenity: "restaurant", name: "Veg Treat" })).toBe("veg");
    expect(kindOf({ amenity: "restaurant", name: "Vegas Grill" })).toBeNull();
    expect(kindOf({ amenity: "restaurant", name: "Pure Veg", "diet:vegetarian": "no" })).toBeNull();
    expect(kindOf({ amenity: "bank" })).toBeNull();
  });
  it("keeps at most eight of a kind, counts by kind, and refuses what is not an answer", () => {
    const many = { elements: Array.from({ length: 30 }, (_, i) => ({ type: "node", id: i, lat: CITY_PALACE.lat + i * 0.0001, lon: CITY_PALACE.lng, tags: { amenity: "atm" } })) };
    expect(placesFromOverpass(many, CITY_PALACE).places).toHaveLength(8);
    expect(countByKind(places)).toMatchObject({ toilets: 3, water: 1, cash: 2, pharmacy: 1, medical: 2, veg: 3, prayer: 2, fuel: 1 });
    expect(placesFromOverpass(OVERPASS_EMPTY, CITY_PALACE).places).toEqual([]);
    expect(() => placesFromOverpass({ error: "x" }, CITY_PALACE)).toThrow();
  });
});

describe("walking time", () => {
  it("is the straight line times 1.3 at 4 km an hour, rounded up, and turns into a distance when far", () => {
    expect(walkMinutes(250)).toBe(5);
    expect(walkMinutes(51)).toBe(1);
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(1000)).toBe(20);
    expect(walkText(250)).toBe("about 5 min");
    expect(walkText(1000)).toBe("about 20 min");
    expect(walkText(1900, "km")).toBe("about 2.5\u00a0km");
    expect(walkText(2540, "mi")).toBe("about 2.1\u00a0mi");
  });
});

describe("opening hours", () => {
  it("reads the common forms", () => {
    expect(hoursText(parseHours("24/7"))).toBe("Open 24 hours");
    expect(hoursText(parseHours("09:00-18:00"))).toBe("Every day 9:00 AM to 6:00 PM");
    expect(hoursText(parseHours("Mo-Su 06:00-22:00"))).toBe("Every day 6:00 AM to 10:00 PM");
    expect(hoursText(parseHours("Mo-Sa 09:00-21:00"))).toBe("Mon to Sat 9:00 AM to 9:00 PM, Sun closed");
    expect(hoursText(parseHours("Mo-Fr 10:00-16:00; Sa 10:00-13:00; Su off; PH off"))).toBe("Mon to Fri 10:00 AM to 4:00 PM, Sat 10:00 AM to 1:00 PM, Sun closed (public holidays differ)");
    expect(hoursText(parseHours("Mo-Fr 10:00-16:00, Sa 10:00-13:00"))).toBe("Mon to Fri 10:00 AM to 4:00 PM, Sat 10:00 AM to 1:00 PM, Sun closed");
    expect(hoursText(parseHours("Mo,We,Fr 09:00-13:00,14:00-18:30"))).toBe("Mon 9:00 AM to 1:00 PM and 2:00 PM to 6:30 PM, Tue closed, Wed 9:00 AM to 1:00 PM and 2:00 PM to 6:30 PM, Thu closed, Fri 9:00 AM to 1:00 PM and 2:00 PM to 6:30 PM, Sat and Sun closed");
    expect(hoursText(parseHours("04:30-12:00,17:00-21:00"))).toBe("Every day 4:30 AM to 12:00 PM and 5:00 PM to 9:00 PM");
    expect(hoursText(parseHours("18:00-02:00"))).toBe("Every day 6:00 PM to 2:00 AM");
    expect(hoursText(parseHours("Sa-Mo 00:00-24:00"))).toBe("Mon 24 hours, Tue to Fri closed, Sat and Sun 24 hours");
    expect(hoursText(parseHours("sunrise-sunset"))).toBe("Sunrise to sunset");
    expect(hoursText(parseHours("Mo-Su 09:00-17:00; Tu off"))).toBe("Mon 9:00 AM to 5:00 PM, Tue closed, Wed to Sun 9:00 AM to 5:00 PM");
  });
  it("gives one day's listed hours", () => {
    const h = parseHours("Mo-Fr 10:00-16:00; Sa 10:00-13:00; Su off");
    expect(hoursOn(h, 1)).toBe("Tue 10:00 AM to 4:00 PM");
    expect(hoursOn(h, 5)).toBe("Sat 10:00 AM to 1:00 PM");
    expect(hoursOn(h, 6)).toBe("Closed on Sun");
    expect(hoursLine("24/7", 3)).toBe("Open 24 hours");
  });
  it("says open 24 hours however the map writes it", () => {
    expect(hoursLine("24/7; PH off", 3)).toBe("Open 24 hours");
    expect(hoursLine("24/7; PH off")).toBe("Open 24 hours (public holidays differ)");
    expect(hoursLine("00:00-24:00", 2)).toBe("Open 24 hours");
    expect(hoursLine("00:00-24:00")).toBe("Open 24 hours");
  });
  it("says hours unknown rather than guess", () => {
    for (const raw of ["by appointment", "Apr-Oct: Mo-Su 09:00-18:00", "09:00+", "Mo-Fr 09:00-17:00 open \"ring the bell\"", "week 1-53/2 Mo 09:00-12:00", "Mo-Fr 9-17", "25:00-26:00", "Mo-Xx 09:00-10:00", "dawn-dusk", "", undefined, "Mo-Fr 09:00-17:00 || on request", "sunrise-sunset; Mo 09:00-12:00"]) {
      expect(parseHours(raw), String(raw)).toBeNull();
      expect(hoursLine(raw)).toBe("Hours unknown");
    }
  });
});

describe("asking the server", () => {
  const ok = (body: unknown, status = 200) => (async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;
  const fast = { wait: async () => undefined };

  it("posts the query to the one address and gives back places with where and when", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(OVERPASS_ANSWER));
    }) as unknown as typeof fetch;
    const r = await fetchNearby(CITY_PALACE, { fetcher, url: "https://maps.example.org/api/interpreter", now: () => 5_000_000, ...fast });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://maps.example.org/api/interpreter");
    expect(calls[0].init.method).toBe("POST");
    expect(decodeURIComponent(String(calls[0].init.body).replace(/^data=/, ""))).toBe(nearbyQuery(CITY_PALACE));
    expect(r.at).toEqual(CITY_PALACE);
    expect(r.fetchedAt).toBe(5_000_000);
    expect(r.mapDate).toBe("2026-12-26T09:14:02Z");
    expect(r.places.length).toBe(15);
  });
  it("spaces look-ups out, one at a time", async () => {
    let clockNow = 10_000_000;
    const waits: number[] = [];
    const opts = { fetcher: ok(OVERPASS_EMPTY), now: () => clockNow, wait: async (ms: number) => void (waits.push(ms), (clockNow += ms)) };
    await Promise.all([fetchNearby(CITY_PALACE, opts), fetchNearby(CITY_PALACE, opts), fetchNearby(CITY_PALACE, opts)]);
    expect(waits.length).toBeGreaterThanOrEqual(2);
    expect(waits.every((ms) => ms > 0 && ms <= 2500)).toBe(true);
  });
  it("says the open map is busy on 429, 504, a timeout remark or an HTML error page, and never invents places", async () => {
    for (const fetcher of [ok({}, 429), ok({}, 504), ok({ elements: [], remark: "runtime error: Query timed out in \"query\" at line 1 after 21 seconds." }), ok("<html><body>The server is probably too busy to handle your request.</body></html>")]) {
      const err = await fetchNearby(CITY_PALACE, { fetcher, ...fast }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(NearbyError);
      expect((err as NearbyError).why).toBe("busy");
      expect((err as NearbyError).message).toBe("The open map is busy. Try again in a minute.");
    }
    const down = await fetchNearby(CITY_PALACE, { fetcher: (async () => Promise.reject(new TypeError("Failed to fetch"))) as unknown as typeof fetch, ...fast }).catch((e: unknown) => e);
    expect(down).toBeInstanceOf(NearbyError);
    const bad = await fetchNearby(CITY_PALACE, { fetcher: ok({}, 400), ...fast }).catch((e: unknown) => e);
    expect((bad as NearbyError).why).toBe("other");
  });
});

describe("kept on the phone", () => {
  const result = (at = CITY_PALACE, fetchedAt = 1_000): NearbyResult => ({ at, fetchedAt, ...placesFromOverpass(OVERPASS_ANSWER, at) });
  beforeEach(() => {
    forgetNearby("t1");
    forgetNearby("t2");
  });

  it("shows again for the same stop, not for another trip, and not once the stop has moved", () => {
    expect(cachedNearby("t1", "s1", CITY_PALACE)).toBeNull();
    saveNearby("t1", "s1", result());
    expect(cachedNearby("t1", "s1", CITY_PALACE)?.places).toHaveLength(15);
    expect(cachedNearby("t1", "s1")?.fetchedAt).toBe(1_000);
    expect(cachedNearby("t2", "s1", CITY_PALACE)).toBeNull();
    expect(cachedNearby("t1", "s1", { lat: CITY_PALACE.lat + 0.001, lng: CITY_PALACE.lng })).not.toBeNull(); // 110 m: the same place
    expect(cachedNearby("t1", "s1", { lat: CITY_PALACE.lat + 0.01, lng: CITY_PALACE.lng })).toBeNull();
    expect(isStale(result(CITY_PALACE, 0), 31 * 86_400_000)).toBe(true);
    expect(isStale(result(CITY_PALACE, 0), 29 * 86_400_000)).toBe(false);
  });
  it("hands the trip pack everything kept for the trip's stops, and takes a pack back", () => {
    saveNearby("t1", "s1", result());
    saveNearby("t1", "s2", result({ lat: 27, lng: 76 }));
    saveNearby("t1", "gone", result());
    saveNearby("t1", "moved", result());
    expect(Object.keys(cachedNearbyForTrip("t1")).sort()).toEqual(["gone", "moved", "s1", "s2"]);
    const days: Day[] = [{ title: "D1", stops: [stop("s1"), stop("s2", { lat: 27, lng: 76 }), stop("moved", { lat: 28, lng: 77 }), stop("nopin", null)] }];
    const pack = cachedNearbyForTrip("t1", days);
    expect(Object.keys(pack).sort()).toEqual(["s1", "s2"]);
    expect(Object.keys(cachedNearbyForTrip("t1")).sort()).toEqual(["s1", "s2"]); // the leftovers were dropped
    expect(JSON.stringify(pack).length).toBeLessThan(8_000);
    // another phone: the pack goes in, and never overwrites something newer
    saveNearby("t2", "s1", result(CITY_PALACE, 9_999));
    restoreNearby("t2", pack);
    expect(cachedNearby("t2", "s1")?.fetchedAt).toBe(9_999);
    expect(cachedNearby("t2", "s2")?.fetchedAt).toBe(1_000);
  });
});

describe("the leader's own places", () => {
  const days: Day[] = [{ title: "D1", stops: [stop("s1"), stop("s2")] }, { title: "D2", stops: [stop("s3")] }];

  it("adds one to the stop, trimmed and capped, and takes it away again", () => {
    const one = withOwnPlace(days, "s1", "toilets", "  Clean toilets at the   east gate, free ", "u1", 50, "n1");
    expect(one[0].stops[0].near).toEqual([{ id: "n1", kind: "toilets", text: "Clean toilets at the east gate, free", by: "u1", at: 50 }]);
    expect(one[0].stops[1]).toBe(days[0].stops[1]);
    expect(one[1]).toBe(days[1]);
    expect(withOwnPlace(days, "s1", "toilets", "   ", "u1", 50)).toBe(days);
    expect(withOwnPlace(days, "s1", "water", "x".repeat(300), "u1", 50)[0].stops[0].near![0].text).toHaveLength(120);
    let full = days;
    for (let i = 0; i < 25; i++) full = withOwnPlace(full, "s1", "water", `Tap ${i}`, "u1", i);
    expect(full[0].stops[0].near).toHaveLength(20);
    const none = withoutOwnPlace(one, "s1", "n1");
    expect("near" in none[0].stops[0]).toBe(false);
  });
  it("two leaders adding at the same stop both keep theirs", () => {
    const base = withOwnPlace(days, "s1", "toilets", "East gate", "u1", 1, "n1");
    const mine = withOwnPlace(base, "s1", "water", "Tap by the ticket office", "u1", 2, "n2");
    const theirs = withOwnPlace(base, "s1", "cash", "ATM inside the bank, 10 to 4", "u2", 3, "n3");
    expect(mergeDays(base, mine, theirs)[0].stops[0].near!.map((n) => n.id).sort()).toEqual(["n1", "n2", "n3"]);
    const removed = withoutOwnPlace(mine, "s1", "n1");
    expect(mergeDays(mine, removed, mergeDays(base, mine, theirs))[0].stops[0].near!.map((n) => n.id).sort()).toEqual(["n2", "n3"]);
  });
  it("writes a short list for the group, the leader's places first, and stays under the update limit", () => {
    const { places } = placesFromOverpass(OVERPASS_ANSWER, CITY_PALACE);
    const own = [{ id: "n1", kind: "toilets" as const, text: "Clean toilets at the east gate, free", by: "u1", at: 1 }, { id: "n2", kind: "water" as const, text: "Tap", by: "u1", at: 1 }];
    expect(nearbyMessage("City Palace", "toilets", own, places, { weekday: 1 })).toBe(
      ["Toilets near City Palace:", "1. Clean toilets at the east gate, free (from your leader)", "2. Toilets, about 2 min walk, free", "3. Sulabh Complex, about 3 min walk, paid, 5 INR, Tue 6:00 AM to 10:00 PM", "4. Toilets, about 6 min walk, for customers", "Map places are from OpenStreetMap. Walking times are estimates."].join("\n"),
    );
    const near = (kind: "cash" | "fuel" | "prayer", name: string, fact: string) => ({ id: name, kind, name, lat: 0, lng: 0, metres: 100, facts: [fact] });
    expect(nearbyMessage("X", "cash", [], [near("cash", "Cash machine", "HDFC Bank"), near("cash", "SBI", "Bank with a cash machine")])).toMatch(/walk, HDFC Bank\n.*walk, bank with/);
    expect(nearbyMessage("X", "fuel", [], [near("fuel", "Fuel station", "Indian Oil")])).toContain("walk, Indian Oil");
    expect(nearbyMessage("City Palace", "fuel", own, [])).toBe("Fuel near City Palace:");
    expect(nearbyMessage("", "water", own, [])).toBe("Drinking water near this stop:\n1. Tap (from your leader)");
    const long = Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, kind: "toilets" as const, text: "y".repeat(120), by: "u1", at: i }));
    const msg = nearbyMessage("A very long stop name ".repeat(3), "toilets", long, places, { max: 20 });
    expect(msg.length).toBeLessThanOrEqual(MESSAGE_MAX);
    expect(msg.split("\n").length).toBeGreaterThan(3);
  });
});
