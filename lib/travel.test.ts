import { describe, expect, it } from "vitest";
import { dayRoute, fmtLeg, fmtRoute, legBetween, mapsDayLink, mapsDayUrl, mapsDirectionsUrl, mapsTravelMode, MAX_WAYPOINTS, tripRoute } from "./geo";
import { TRANSPORT_MODES } from "./import/draft";
import { chainUrl, dayLegs, dayLine, encodePolyline, missingChains, roadKey, routerFrom, DEFAULT_ROUTER } from "./roads";
import { arcLine, arrivalMode, isRoadMode, legMode, legWay, travelChip } from "./travel";
import type { Day, Stop } from "./types";

const KTM = { lat: 27.7172, lng: 85.324 };
const LUKLA = { lat: 27.6869, lng: 86.7298 };
const PHAKDING = { lat: 27.7402, lng: 86.7128 };
const NAMCHE = { lat: 27.8069, lng: 86.714 };

const stop = (id: string, time: string, place: string, coords: Stop["coords"], extra: Partial<Stop> = {}): Stop => ({ id, time, place, note: "", coords, ...extra });
const chip = (text: string) => ({ text, tone: "slate" as const });
const day = (stops: Stop[]): Day => ({ title: "", stops });

describe("how the group travels a leg, read from the plan's own words", () => {
  it("reads a travel chip, with or without an emoji or 'by'", () => {
    expect(travelChip([chip("Entry ticket"), chip("🚗 Car")])?.mode).toBe("drive");
    expect(travelChip([chip("By cab")])).toMatchObject({ mode: "drive", word: "By cab" });
    expect(travelChip([chip("✈️ Flight")])?.mode).toBe("flight");
    expect(travelChip([chip("Train")])?.mode).toBe("train");
    expect(travelChip([chip("🚤 Boat")])?.mode).toBe("boat");
    expect(travelChip([chip("🥾 Walk")])?.mode).toBe("walk");
    expect(travelChip([chip("Trek")])?.mode).toBe("walk");
    expect(travelChip([chip("Dress code")])).toBeNull();
    expect(travelChip(undefined)).toBeNull();
  });

  it("reads how a stop is reached from its name", () => {
    expect(arrivalMode({ place: "Fly to Lukla (2,860m)" })).toBe("flight");
    expect(arrivalMode({ place: "Morning flight to Leh" })).toBe("flight");
    expect(arrivalMode({ place: "Trek to Phakding (2,610m) – 3 to 4 hr" })).toBe("walk");
    expect(arrivalMode({ place: "Trek from Phakding to Namche Bazaar" })).toBe("walk");
    expect(arrivalMode({ place: "Overnight train to Agra" })).toBe("train");
    expect(arrivalMode({ place: "Take the ferry to Elephanta" })).toBe("boat");
    expect(arrivalMode({ place: "Drive to Munnar" })).toBe("drive");
    // Names that only mention a way of travelling say nothing about the leg
    expect(arrivalMode({ place: "Boat ride on the Ganges" })).toBeNull();
    expect(arrivalMode({ place: "Train station pickup, transfer to the hotel" })).toBeNull();
    expect(arrivalMode({ place: "Namche Bazaar" })).toBeNull();
    // A plan in another language is read from its English copy
    expect(arrivalMode({ place: "लुक्ला के लिए उड़ान", placeEn: "Fly to Lukla" })).toBe("flight");
  });

  it("an imported trek: the flight leg is the one into 'Fly to Lukla', the walk the one into 'Trek to Phakding'", () => {
    const hotel = stop("h", "06:00", "Hotel Yak Garden, Thamel", KTM);
    const fly = stop("f", "08:00", "Fly to Lukla (2,860m)", LUKLA, { chips: [chip("✈️ Flight")] });
    const trek = stop("t", "10:00", "Trek to Phakding (2,610m)", PHAKDING, { chips: [chip("🥾 Walk")] });
    const lodge = stop("l", "14:00", "Lodge in Phakding", PHAKDING);
    expect(legMode(hotel, fly)).toBe("flight");
    expect(legMode(fly, trek)).toBe("walk");
    // The Walk chip on "Trek to Phakding" says how that stop was reached, not how the group leaves it
    expect(legMode(trek, lodge)).toBeNull();
  });

  it("an imported flight pinned where it leaves from: the cab before it is a drive, the hop after it the flight", () => {
    const PUNE_HOTEL = { lat: 18.5204, lng: 73.8567 };
    const PUNE_AIRPORT = { lat: 18.5793, lng: 73.9089 };
    const VARANASI_HOTEL = { lat: 25.3069, lng: 83.0107 };
    const cab = stop("c", "07:00", "Cab to Pune airport", PUNE_HOTEL, { chips: [chip("🚕 Cab")] });
    const fly = stop("f", "09:30", "Flight to Varanasi", PUNE_AIRPORT, { chips: [chip("✈️ Flight")], leg: { mode: "flight", at: "from" } });
    const hotel = stop("h", "13:00", "BrijRama Palace", VARANASI_HOTEL);
    // Read by name alone the cab became the flight, and the flight a 1,500 km drive on roads
    expect(isRoadMode(legMode(cab, fly))).toBe(true);
    expect(legWay(fly, hotel)).toMatchObject({ mode: "flight", word: "Flight" });
    expect(isRoadMode(legMode(fly, hotel))).toBe(false);
    // The same plan pinned at the far end: the hop into the stop is the flight, whatever its name
    const landed = stop("f", "09:30", "IndiGo 6E-412 Pune → Varanasi", VARANASI_HOTEL, { chips: [chip("✈️ Flight")], leg: { mode: "flight", at: "to" } });
    expect(legMode(cab, landed)).toBe("flight");
    expect(legMode(landed, hotel)).toBeNull();
  });

  it("a chip typed on a stop says how the group goes on from it", () => {
    const a = stop("a", "09:00", "Delhi airport", KTM, { chips: [chip("Flight")] });
    const b = stop("b", "12:00", "Leh", LUKLA);
    expect(legWay(a, b)).toMatchObject({ mode: "flight", word: "Flight", chip: a.chips![0] });
    expect(legMode(stop("c", "09:00", "Hotel", KTM, { chips: [chip("Car")] }), b)).toBe("drive");
  });

  it("only a drive, or a leg nobody described, follows the road", () => {
    expect(isRoadMode(null)).toBe(true);
    expect(isRoadMode("drive")).toBe(true);
    for (const m of ["walk", "train", "flight", "boat"] as const) expect(isRoadMode(m)).toBe(false);
  });

  it("the import's list of travel modes has a walk", () => {
    expect(TRANSPORT_MODES).toContain("walk");
  });
});

describe("flights, trains, boats and walks are kept away from the car router", () => {
  const hotel = stop("h", "06:00", "Hotel Yak Garden, Thamel", KTM);
  const fly = stop("f", "08:00", "Fly to Lukla", LUKLA);
  const trek = stop("t", "10:00", "Trek to Phakding", PHAKDING);
  const lodge = stop("l", "14:00", "Lodge", { lat: 27.75, lng: 86.71 });
  const cafe = stop("c", "16:00", "Bakery", { lat: 27.76, lng: 86.712 });

  it("asks the router only for the drives", () => {
    // hotel -(flight)- Lukla -(walk)- Phakding - lodge - bakery: one chain, from Phakding on
    const chains = missingChains([day([hotel, fly, trek, lodge, cafe])]);
    expect(chains.map((c) => c.stops.map((s) => s.id))).toEqual([["t", "l", "c"]]);
    // a day of only a flight and a walk asks for nothing
    expect(missingChains([day([hotel, fly, trek])])).toEqual([]);
  });

  it("the request holds no stop reached by flight or on foot", () => {
    const [chain] = missingChains([day([hotel, fly, trek, lodge])]);
    const url = chainUrl(chain.stops);
    expect(url).toContain("/route/v1/driving/86.712800,27.740200;86.710000,27.750000?");
    expect(url).not.toContain("85.324");
  });

  it("draws them dashed: a flight as a curve, a walk as a straight line, a drive solid", () => {
    const legs = dayLegs([hotel, fly, trek, lodge]);
    expect(legs.map((l) => [l.mode, l.dashed, l.line.length])).toEqual([
      ["flight", true, 25],
      ["walk", true, 2],
      [null, false, 2],
    ]);
    expect(legs[0].line[0]).toEqual(KTM);
    expect(legs[0].line.at(-1)).toEqual(LUKLA);
  });

  it("a road saved before the leg became a walk is no longer used", () => {
    const a = stop("a", "08:00", "Lukla", LUKLA);
    const b = stop("b", "10:00", "Phakding", PHAKDING);
    a.road = { key: roadKey(a, b), km: 40, minutes: 90, line: encodePolyline([LUKLA, NAMCHE, PHAKDING]) };
    expect(legBetween(a, b)).toMatchObject({ km: 40, road: true });
    expect(dayLine([a, b])).toHaveLength(3);
    const walk = { ...a, chips: [chip("Walk")] };
    const leg = legBetween(walk, b)!;
    expect(leg).toMatchObject({ mode: "walk", estimated: true });
    expect(leg.road).toBeUndefined();
    expect(dayLine([walk, b])).toHaveLength(2);
    expect(dayLegs([walk, b])[0]).toMatchObject({ dashed: true, line: [LUKLA, PHAKDING] });
  });

  it("a trek gets the walking rule's time, not a car's, marked as about", () => {
    const a = stop("a", "08:00", "Phakding", PHAKDING);
    const b = stop("b", "15:00", "Trek to Namche Bazaar", NAMCHE);
    const leg = legBetween(a, b)!;
    // 7.4 km in a straight line: about 10 km on foot at 4 km/h, not "10 km, 15 minutes by car"
    expect(leg.km).toBeGreaterThan(8);
    expect(leg.km).toBeLessThan(11);
    expect(leg.minutes).toBeGreaterThan(120);
    expect(leg.rule).toBe(true);
    expect(fmtLeg(leg, "km")).toMatch(/^≈\u00a0\d+(\.\d)?\u00a0km · about \dh( \d\dm)?$/);
    // It is not a known time, so nothing that needs one uses it; on screen the day's total says "about" too
    expect(dayRoute([a, b]).travelMinutes).toBe(0);
    expect(dayRoute([a, b]).aboutMinutes).toBe(leg.minutes);
    expect(fmtRoute(dayRoute([a, b]), "km")).toMatch(/^≈\u00a0\d+\u00a0km · about \dh( \d\dm)?$/);
  });

  it("a guessed walk in town still shows only its distance", () => {
    const a = stop("a", "08:00", "Phakding", PHAKDING, { chips: [chip("Walk")] });
    const b = stop("b", "15:00", "Namche Bazaar", NAMCHE);
    const leg = legBetween(a, b)!;
    expect(leg.rule).toBeUndefined();
    expect(fmtLeg(leg, "km")).toMatch(/^≈\u00a0\d+(\.\d)?\u00a0km$/);
    expect(dayRoute([a, b]).aboutMinutes).toBeUndefined();
  });

  it("the organiser's own '6 hrs, 11 km' wins, and its time is shown", () => {
    const a = stop("a", "08:00", "Phakding", PHAKDING, { legOverride: { km: 11, minutes: 360 } });
    const b = stop("b", "15:00", "Trek to Namche Bazaar", NAMCHE);
    const leg = legBetween(a, b)!;
    expect(leg).toMatchObject({ km: 11, minutes: 360, estimated: false, mode: "walk" });
    expect(fmtLeg(leg, "km")).toBe("11\u00a0km · 6h");
    expect(fmtRoute(dayRoute([a, b]), "km")).toBe("11\u00a0km · 6h");
  });

  it("a flight is never taken for a wrong pin", () => {
    const a = stop("a", "08:00", "Hotel", KTM);
    const b = stop("b", "08:40", "Fly to Lukla", LUKLA);
    expect(legBetween(a, b)).toMatchObject({ mode: "flight", estimated: true });
    expect(legBetween(a, b)!.suspect).toBeUndefined();
  });

  it("a curve starts and ends on its two pins and leaves the straight line between", () => {
    const arc = arcLine(KTM, LUKLA, 10);
    expect(arc).toHaveLength(11);
    expect(arc[0]).toEqual(KTM);
    expect(arc[10]).toEqual(LUKLA);
    const mid = arc[5];
    const straightLat = (KTM.lat + LUKLA.lat) / 2;
    expect(Math.abs(mid.lat - straightLat)).toBeGreaterThan(0.05);
  });
});

describe("drive time, per leg and per day", () => {
  const a = stop("a", "06:00", "Hyderabad", { lat: 17.385, lng: 78.4867 });
  const b = stop("b", "09:00", "Kalwakurthy", { lat: 16.665, lng: 78.497 });
  const c = stop("c", "12:00", "Srisailam", { lat: 16.0726, lng: 78.8686 });

  it("a leg measured on the road shows km and time", () => {
    const from = { ...a, road: { key: roadKey(a, b), km: 212, minutes: 270, line: encodePolyline([a.coords!, b.coords!]) } };
    expect(fmtLeg(legBetween(from, b)!, "km")).toBe("212\u00a0km · 4h 30m");
  });

  it("a guessed drive keeps its ≈ in front of both", () => {
    expect(fmtLeg(legBetween(a, b)!, "km")).toMatch(/^≈\u00a0\d+\u00a0km · \dh( \d\dm)?$/);
  });

  it("a day adds its legs up", () => {
    const from = { ...a, road: { key: roadKey(a, b), km: 90, minutes: 120, line: encodePolyline([a.coords!, b.coords!]) } };
    const mid = { ...b, legOverride: { km: 110, minutes: 150, toStopId: "c" } };
    const r = dayRoute([from, mid, c]);
    expect(r.travelMinutes).toBe(270);
    expect(fmtRoute(r, "km")).toBe("200\u00a0km · 4h 30m");
    expect(fmtRoute(r, "mi")).toBe("124\u00a0mi · 4h 30m");
  });

  it("a day with a guessed flight or walk in it shows its km without a time: part of a day's time would mislead", () => {
    const hotel = stop("h", "06:00", "Hotel", KTM);
    const fly = stop("f", "08:00", "Fly to Lukla", LUKLA);
    const tea = stop("t", "09:00", "Tea house", { lat: 27.69, lng: 86.74 });
    const r = dayRoute([hotel, fly, tea]);
    expect(r.legs[1]).toMatchObject({ estimated: true });
    expect(r.travelMinutes).toBe(0);
    expect(fmtRoute(r, "km")).toMatch(/^≈\u00a0\d+\u00a0km$/);
    // and so does the whole trip
    expect(tripRoute({ days: [day([a, { ...b, legOverride: null }]), day([hotel, fly, tea])] }, (s) => s).travelMinutes).toBe(0);
    expect(tripRoute({ days: [day([a, b])] }, (s) => s).travelMinutes).toBeGreaterThan(0);
  });

  it("stops next to each other show no time", () => {
    const near = stop("n", "07:00", "Next door", { lat: 17.3851, lng: 78.4868 });
    expect(fmtLeg(legBetween(a, near)!, "km")).toBe("under 1\u00a0km");
  });
});

describe("Google Maps links", () => {
  const a = stop("a", "08:00", "Phakding", PHAKDING);
  const b = stop("b", "15:00", "Namche Bazaar", NAMCHE);

  it("asks for the way the group travels", () => {
    expect(mapsTravelMode(null)).toBe("driving");
    expect(mapsTravelMode("drive")).toBe("driving");
    expect(mapsTravelMode("walk")).toBe("walking");
    expect(mapsTravelMode("train")).toBe("transit");
    expect(mapsTravelMode("boat")).toBe("transit");
    expect(mapsTravelMode("flight")).toBeNull();
    expect(mapsDirectionsUrl(a, b)).toContain("&travelmode=driving");
    expect(mapsDirectionsUrl(a, b, "walk")).toContain("&travelmode=walking");
    expect(mapsDirectionsUrl(a, b, "train")).toContain("&travelmode=transit");
    expect(mapsDirectionsUrl(a, b, "flight")).not.toContain("travelmode");
  });

  it("one link for a day: first stop to last, the others in order between", () => {
    const stops = [stop("1", "08:00", "One", { lat: 1, lng: 1 }), stop("2", "09:00", "Two", { lat: 2, lng: 2 }), stop("x", "09:30", "No pin", null), stop("3", "10:00", "Three", { lat: 3, lng: 3 }), stop("4", "11:00", "Four", { lat: 4, lng: 4 })];
    const url = new URL(mapsDayUrl(stops)!);
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("origin")).toBe("1,1");
    expect(url.searchParams.get("destination")).toBe("4,4");
    expect(url.searchParams.get("waypoints")).toBe("2,2|3,3");
    expect(url.searchParams.get("travelmode")).toBe("driving");
  });

  it("starts from the day's first stop: nothing in the link comes from the phone", () => {
    const url = mapsDayUrl([a, b])!;
    expect(url).toContain(`origin=${encodeURIComponent(`${PHAKDING.lat},${PHAKDING.lng}`)}`);
    expect(url).not.toContain("waypoints");
  });

  it("a day on foot opens as a walk; a mixed day with a drive as a drive", () => {
    const walk = [a, stop("b", "15:00", "Trek to Namche Bazaar", NAMCHE)];
    expect(mapsDayUrl(walk)).toContain("travelmode=walking");
    const mixed = [stop("h", "06:00", "Hotel", KTM), stop("m", "08:00", "Museum", LUKLA), stop("l", "09:00", "Trek to Phakding", PHAKDING)];
    expect(mapsDayUrl(mixed)).toContain("travelmode=driving");
  });

  it("Google can't draw a flight: the link covers the stretch on the ground and says it is not the whole day", () => {
    const day = [stop("h", "06:00", "Hotel", KTM), stop("f", "08:00", "Fly to Lukla", LUKLA), stop("p", "12:00", "Trek to Phakding", PHAKDING), stop("n", "16:00", "Trek to Namche Bazaar", NAMCHE)];
    const link = mapsDayLink(day)!;
    const url = new URL(link.url);
    expect(link.whole).toBe(false);
    expect(url.searchParams.get("origin")).toBe(`${LUKLA.lat},${LUKLA.lng}`);
    expect(url.searchParams.get("destination")).toBe(`${NAMCHE.lat},${NAMCHE.lng}`);
    expect(url.searchParams.get("travelmode")).toBe("walking");
    expect(link.url).not.toContain(String(KTM.lat));
    expect(mapsDayLink(day.slice(0, 2))).toBeNull(); // only the flight: nothing Google can show
    expect(mapsDayLink(day.slice(1))!.whole).toBe(true);
  });

  it("needs two pinned stops", () => {
    expect(mapsDayUrl([a])).toBeNull();
    expect(mapsDayUrl([a, stop("x", "09:00", "No pin", null)])).toBeNull();
  });

  it("a very long day keeps the first, the last and as many between as Google takes", () => {
    const many = Array.from({ length: 20 }, (_, i) => stop(String(i), `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`, `Stop ${i}`, { lat: i, lng: i }));
    const url = new URL(mapsDayUrl(many)!);
    const via = url.searchParams.get("waypoints")!.split("|");
    expect(via).toHaveLength(MAX_WAYPOINTS);
    expect(url.searchParams.get("origin")).toBe("0,0");
    expect(url.searchParams.get("destination")).toBe("19,19");
    expect(via.map((v) => Number(v.split(",")[0]))).toEqual([...via.map((v) => Number(v.split(",")[0]))].sort((x, y) => x - y));
  });
});

describe("the router setting", () => {
  it("defaults to the public OSRM server", () => {
    expect(routerFrom(undefined)).toEqual(DEFAULT_ROUTER);
    expect(routerFrom("")).toEqual(DEFAULT_ROUTER);
    expect(DEFAULT_ROUTER).toEqual({ kind: "osrm", url: "https://router.project-osrm.org" });
  });

  it("takes an address, with or without its kind", () => {
    expect(routerFrom("https://routes.example.com/")).toEqual({ kind: "osrm", url: "https://routes.example.com" });
    expect(routerFrom("osrm+https://routes.example.com/car")).toEqual({ kind: "osrm", url: "https://routes.example.com/car" });
  });

  it("a kind Orbit can't talk to yet falls back to the default instead of breaking the map", () => {
    expect(routerFrom("graphhopper+https://routes.example.com")).toEqual(DEFAULT_ROUTER);
    expect(routerFrom("not an address")).toEqual(DEFAULT_ROUTER);
  });

  it("asks the server it was pointed at", () => {
    const chain = [stop("a", "08:00", "A", { lat: 1, lng: 2 }), stop("b", "09:00", "B", { lat: 3, lng: 4 })];
    expect(chainUrl(chain, routerFrom("https://routes.example.com"))).toBe("https://routes.example.com/route/v1/driving/2.000000,1.000000;4.000000,3.000000?overview=full&geometries=polyline&steps=false");
  });
});
