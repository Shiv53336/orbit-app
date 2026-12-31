import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildMarkers, type MapDay } from "./mapMarkers";
import { addPlaces, arrangePlaces, nearestOrder, slotTime } from "./arrange";
import { MAX_SIGHTS, cachedPlace, fetchPlace, fetchSights, findPlace, halfName, isEvent, forgetPlaces, pickPage, placeKey, placeQueries, plainText, rankSights, rememberPlace, type WikiPlace } from "./wikiPlaces";

const VARANASI = { lat: 25.3176, lng: 82.9739 };
const page = (title: string, lat: number | null, lon: number | null, index = 1) => ({ title, index, ...(lat === null ? {} : { coordinates: [{ lat, lon: lon! }] }) });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ghat: WikiPlace = { title: "Assi Ghat", at: { lat: 25.2886, lng: 83.0061 } };
/** No request may ask Wikipedia for a picture, or who made it */
const askedForPictures = (calls: unknown[][]) => calls.some(([url]) => /pageimages|imageinfo|pithumb|pilicense|commons|upload\.wikimedia/.test(String(url)));

describe("what to search for", () => {
  it("tries the name as written, then its parts without activity words", () => {
    expect(placeQueries("Kashi Vishwanath Darshan (Gate 4)")).toEqual(["Kashi Vishwanath Darshan", "Kashi Vishwanath"]);
    expect(placeQueries("Night stay · Asifabad")).toEqual(["Night stay · Asifabad", "Asifabad"]);
    expect(placeQueries("Goa with friends 2027")).toEqual(["Goa with friends 2027", "Goa"]);
    expect(placeQueries("Tirupati → Pandharpur")).toEqual(["Tirupati → Pandharpur", "Tirupati", "Pandharpur"]);
    expect(placeQueries("Varanasi")).toEqual(["Varanasi"]);
  });

  it("has nothing to search for when the name is only an activity", () => {
    expect(placeQueries("Lunch")).toEqual(["Lunch"]);
    expect(placeQueries("  ")).toEqual([]);
    expect(placeQueries("Go")).toEqual([]);
  });
});

describe("choosing the article", () => {
  it("takes the best-ranked article that is a place", () => {
    const pages = [page("Lunch", null, null, 1), page("Varanasi", 25.31, 82.97, 3), page("Kashi Vishwanath Temple", 25.3109, 83.0107, 2)];
    expect(pickPage(pages)?.title).toBe("Kashi Vishwanath Temple");
  });

  it("skips articles with no coordinates", () => {
    expect(pickPage([page("Lunch", null, null)])).toBeNull();
    expect(pickPage([])).toBeNull();
  });

  it("for a stop, only accepts a place near the stop's pin", () => {
    // "Hanuman Temple" matched a temple in another city: not this one
    const far = page("Hanuman Temple, Connaught Place", 28.63, 77.21, 1);
    const near = page("Sankat Mochan Hanuman Temple", 25.2816, 82.9996, 2);
    expect(pickPage([far, near], VARANASI)?.title).toBe("Sankat Mochan Hanuman Temple");
    expect(pickPage([far], VARANASI)).toBeNull();
    expect(pickPage([far])?.title).toBe("Hanuman Temple, Connaught Place");
  });
});

describe("half a name", () => {
  const maarten = page("Sint Maarten", 18.03, -63.05, 1);
  it("pins nothing: Sint is not Sint Maarten, nor a town on it", () => {
    expect(pickPage([maarten, page("Philipsburg, Sint Maarten", 18.02, -63.04, 2)], null, undefined, "Sint")).toBeNull();
    expect(pickPage([page("Philipsburg, Sint Maarten", 18.02, -63.04)], null, undefined, "sint")).toBeNull();
    expect(pickPage([page("Sintra", 38.8, -9.38)], null, undefined, "Sint")).toBeNull();
    // The whole name still finds it, and so does a pin beside it
    expect(pickPage([maarten], null, undefined, "Sint Maarten")?.title).toBe("Sint Maarten");
    expect(pickPage([maarten], { lat: 18, lng: -63 }, undefined, "Sint")?.title).toBe("Sint Maarten");
    expect(pickPage([page("Goa Velha", 15.4, 73.9, 1), page("Goa", 15.3, 74, 2)], null, undefined, "Goa")?.title).toBe("Goa");
  });
  it("is not the short name of a place, nor its other name", () => {
    for (const [typed, title] of [["Phi Phi", "Phi Phi Islands"], ["New York", "New York City"], ["Himachal", "Himachal Pradesh"], ["Rio", "Rio de Janeiro"], ["Kashi Vishwanath", "Kashi Vishwanath Temple"], ["Cork", "Cork (city)"], ["Manali", "Manali, Himachal Pradesh"], ["Washington", "Washington, D.C."], ["Malaga", "Málaga"], ["Bombay", "Mumbai"], ["Vegas", "Las Vegas"], ["Goa with friends", "Goa"], ["Tara's farm", "Mumbai"]]) expect([typed, halfName(typed, title)]).toEqual([typed, false]);
    for (const [typed, title] of [["Sint", "Sintra"], ["Sri", "Sri Lanka"], ["Port", "Port of Spain"], ["Nor", "Norwich"]]) expect([typed, halfName(typed, title)]).toEqual([typed, true]);
  });
  it("finds no far away place when it is looked up", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ query: { pages: [maarten] } })));
    expect(await fetchPlace("Sint")).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("the line about a place", () => {
  it("is plain text, however it was written", () => {
    expect(plainText('<a href="//x" title="y">Hindu&nbsp;temple</a>')).toBe("Hindu temple");
    expect(plainText("<script>alert(1)</script>Fort &amp; museum")).toBe("Fort & museum");
    expect(plainText(undefined)).toBe("");
    expect(plainText("x".repeat(200)).length).toBe(80);
  });
});

describe("looking a place up", () => {
  it("asks Wikipedia where it is, and never for a picture", async () => {
    const f = vi.fn().mockResolvedValueOnce(reply({ query: { pages: [page("Kashi Vishwanath Temple", 25.3109, 83.0107)] } }));
    vi.stubGlobal("fetch", f);
    expect(await fetchPlace("Kashi Vishwanath Darshan", VARANASI)).toEqual({ title: "Kashi Vishwanath Temple", at: { lat: 25.3109, lng: 83.0107 } });
    expect(f).toHaveBeenCalledTimes(1);
    const first = new URL(f.mock.calls[0][0] as string);
    expect(first.origin + first.pathname).toBe("https://en.wikipedia.org/w/api.php");
    expect(Object.fromEntries(first.searchParams)).toMatchObject({ origin: "*", generator: "search", gsrsearch: "Kashi Vishwanath Darshan", prop: "coordinates" });
    expect(askedForPictures(f.mock.calls)).toBe(false);
  });

  it("tries the simpler name when the full one finds no place", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(reply({ query: { pages: [page("Darshan (film)", null, null)] } }))
      .mockResolvedValueOnce(reply({ query: { pages: [page("Kashi Vishwanath Temple", 25.3109, 83.0107)] } }));
    vi.stubGlobal("fetch", f);
    expect((await fetchPlace("Kashi Vishwanath Darshan", VARANASI))?.title).toBe("Kashi Vishwanath Temple");
    expect(new URL(f.mock.calls[1][0] as string).searchParams.get("gsrsearch")).toBe("Kashi Vishwanath");
  });

  it("returns nothing when no article fits", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ batchcomplete: true })));
    expect(await fetchPlace("Lunch", VARANASI)).toBeNull();
  });

  it("fails when Wikipedia can't be reached, so the miss isn't remembered", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({}, 503)));
    await expect(fetchPlace("Assi Ghat", VARANASI)).rejects.toThrow("Wikipedia 503");
  });
});

describe("remembering places on the phone", () => {
  beforeEach(() => forgetPlaces());
  afterEach(() => vi.unstubAllGlobals());
  const DAY = 86_400_000;

  it("keys a place by its name and roughly where it is", () => {
    expect(placeKey("  Assi  Ghat ", VARANASI)).toBe("assi ghat@25.32,82.97");
    expect(placeKey("Varanasi")).toBe("varanasi@");
  });

  it("keeps a place for 30 days and a miss for 7", () => {
    rememberPlace("a", ghat, 0);
    rememberPlace("b", null, 0);
    expect(cachedPlace("a", 29 * DAY)).toEqual(ghat);
    expect(cachedPlace("a", 31 * DAY)).toBeUndefined();
    expect(cachedPlace("b", 6 * DAY)).toBeNull();
    expect(cachedPlace("b", 8 * DAY)).toBeUndefined();
    expect(cachedPlace("never asked")).toBeUndefined();
  });

  it("asks Wikipedia once per place, and again only after a failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({}, 503)));
    await expect(findPlace("Assi Ghat", VARANASI)).rejects.toThrow();
    expect(cachedPlace(placeKey("Assi Ghat", VARANASI))).toBeUndefined();

    const ok = vi.fn().mockResolvedValueOnce(reply({ query: { pages: [page("Assi Ghat", 25.2886, 83.0061)] } }));
    vi.stubGlobal("fetch", ok);
    const [a, b] = await Promise.all([findPlace("Assi Ghat", VARANASI), findPlace("assi ghat", VARANASI)]);
    expect(a).toEqual(ghat);
    expect(b).toBe(a);
    await findPlace("Assi Ghat", VARANASI);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it("keeps where a place is from the answers saved with photos, and drops the photos", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    const now = Date.now();
    const old = { title: "Assi Ghat", thumb: "https://upload.wikimedia.org/a.jpg", author: "Jane", license: "CC BY 2.0", source: "https://commons.wikimedia.org/wiki/File:A.jpg" };
    kept.set("orbit.placePhotos.v2", JSON.stringify({ "assi ghat@": { p: { ...old, at: ghat.at }, at: now }, "nowhere@": { p: null, at: now }, "no pin@": { p: old, at: now } }));
    vi.resetModules();
    const fresh = await import("./wikiPlaces");
    expect(fresh.cachedPlace("assi ghat@")).toEqual(ghat);
    expect(fresh.cachedPlace("nowhere@")).toBeUndefined();
    expect(fresh.cachedPlace("no pin@")).toBeUndefined();
    expect([...kept.keys()]).toEqual(["orbit.places.v1"]);
    expect([...kept.values()].join()).not.toContain("wikimedia");
  });
});

describe("markers with a drawing on the map", () => {
  const days: MapDay[] = [
    { day: 1, color: "#111", points: [{ id: "a", name: "Assi Ghat", coords: { lat: 25.2886, lng: 83.0061 }, art: "/art/p-ghat.jpg" }, { id: "h1", name: "Hotel", coords: VARANASI }] },
    { day: 2, color: "#222", points: [{ id: "s", name: "Meet Ravi", coords: { lat: 25.3811, lng: 83.0214 } }, { id: "h2", name: "Hotel", coords: VARANASI, art: "/art/p-hotel.jpg" }] },
  ];

  it("carries each stop's drawing onto its pin or dot", () => {
    const { pins, dots } = buildMarkers(days);
    // Two nights in one place share a pin; it takes the drawing from whichever night has one
    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({ num: 1, days: [1, 2], art: "/art/p-hotel.jpg" });
    expect(dots.map((d) => [d.name, d.art])).toEqual([["Assi Ghat", "/art/p-ghat.jpg"], ["Meet Ravi", undefined]]);
  });
});

describe("places to see near a destination", () => {
  afterEach(() => vi.unstubAllGlobals());
  const sight = (pageid: number, title: string, description: string, views: number | null, index: number) => ({
    pageid,
    ...page(title, 25.3 + pageid / 1000, 83, index),
    description,
    ...(views === null ? {} : { pageviews: { "2026-12-06": views, "2026-12-07": null } }),
  });

  it("puts the best-known sights first and leaves out everyday places", () => {
    const pages = [
      sight(1, "Varanasi", "City in Uttar Pradesh, India", 9000, 1),
      sight(2, "Assi Ghat", "Ghat in Varanasi", 300, 2),
      sight(3, "Kashi Vishwanath Temple", "Hindu temple in Varanasi", 5000, 3),
      sight(4, "Varanasi Junction railway station", "Railway station in Uttar Pradesh", 4000, 4),
      sight(5, "Banaras Hindu University", "Public university in Varanasi", 8000, 5),
      sight(6, "Varanasi district", "District of Uttar Pradesh", 2000, 6),
      sight(7, "Ramnagar Fort", "Fort in Varanasi", 700, 7),
      sight(8, "Bharat Mata Mandir", "Temple", 50, 8),
      sight(9, "List of ghats in Varanasi", "Wikimedia list article", 900, 9),
      sight(10, "2010 Varanasi bombing", "Terrorist attack in India", 950, 10),
    ];
    expect(rankSights(pages, "Varanasi").map((p) => p.title)).toEqual(["Kashi Vishwanath Temple", "Ramnagar Fort", "Assi Ghat", "Bharat Mata Mandir"]);
  });

  it("leaves out areas and names that say nothing, and keeps a temple in a mandal", () => {
    const at = [{ lat: 13.6, lon: 79.4 }];
    const page = (title: string, description?: string) => ({ title, description, coordinates: at });
    const list = [page("India", "Country in South Asia"), page("Tirupati Urban mandal", "Mandal in Andhra Pradesh, India"), page("Andhra Pradesh", "State in southern India"), page("Jhangirpur"), page("Padmavathi Temple", "Temple in Tirupati Rural mandal, India"), page("Chandragiri Fort"), page("Point Lobos", "State park in California")];
    expect(rankSights(list, "Tirupati").map((p) => p.title)).toEqual(["Padmavathi Temple", "Chandragiri Fort", "Point Lobos"]);
  });

  it("never offers something that happened, by its name or by the line about it", () => {
    const events: [string, string][] = [
      ["Pan Am Flight 812", "1974 aviation accident"],
      ["Garuda Indonesia Flight 200", ""],
      ["2002 Bali bombings", "Terrorist attack in Indonesia"],
      ["2022 G20 Bali summit", "17th meeting of the G20"],
      ["Merpati 6715", "Aircraft that crashed in 1995"],
      ["Bhopal disaster", "Industrial disaster in India"],
      ["Attack on Pearl Harbor", "1941 surprise attack by Japan"],
      ["Akshardham Temple attack", "2002 attack in Gandhinagar, India"],
      ["Al-Askari", "Series of bombings in Iraq"],
      ["Jallianwala Bagh massacre", "1919 massacre in Amritsar"],
      ["Battle of Gettysburg", "1863 battle of the American Civil War"],
      ["Siege of Lucknow", ""],
      ["Fall of Saigon", "End of the Vietnam War"],
      ["Murder of a banker", "Unsolved murder in Rome"],
      ["Great Fire", "1666 fire in London, England"],
      ["Station nightclub fire", ""],
      ["Lombok quake", "Earthquake in Indonesia"],
      ["Krakatoa 1883", "Volcanic eruption and tsunami"],
      ["Bank job", "Robbery in Glasgow"],
      ["Ubud Writers Festival", "Annual literary festival in Bali"],
      ["Island Grand Prix", "Motorcycle race"],
      ["Beach Games", "Multi-sport event"],
    ];
    expect(events.filter(([t, d]) => !isEvent(t, d))).toEqual([]);
    const pages = events.map(([title, description], i) => sight(i + 1, title, description, 9000, i));
    expect(rankSights([...pages, sight(99, "Uluwatu Temple", "Hindu temple in Bali, Indonesia", 10, 99)], "Bali").map((p) => p.title)).toEqual(["Uluwatu Temple"]);
  });

  it("keeps what people go to see where it happened, and every other sight", () => {
    const sights: [string, string][] = [
      ["Bali Bombing Memorial", "Memorial in Kuta for the victims of the 2002 bombings"],
      ["Hiroshima Peace Memorial", "Memorial to the atomic bombing in Hiroshima, Japan"],
      ["National September 11 Memorial & Museum", "Memorial and museum in New York City"],
      ["Gettysburg Battlefield", "Area of the July 1863 military engagements"],
      ["Little Bighorn Battlefield National Monument", "National monument in Montana"],
      ["Battle of Britain Bunker", "Underground operations room in Uxbridge"],
      ["Battle Abbey", "Ruined abbey in East Sussex"],
      ["1971 War Museum", ""],
      ["Jallianwala Bagh", "Historic garden and memorial in Amritsar, India"],
      ["USS Arizona Memorial", "Memorial at Pearl Harbor"],
      ["USAT Liberty", "Cargo ship and dive site in Bali, wreck that sank in 1963"],
      ["Kanchanaburi War Cemetery", "War cemetery in Thailand"],
      ["Tuol Sleng Genocide Museum", "Museum of the genocide in Phnom Penh"],
      ["Gateway of India", "Monument in Mumbai built to mark a royal visit"],
      ["Yanar Dag", "Natural gas fire which blazes on a hillside"],
      ["Ateshgah", "Fire temple in Baku"],
      ["Royal Festival Hall", "Concert hall in London"],
      ["Mount Batur", "Active volcano known for the eruption of 1963"],
      ["India Gate", "War memorial in New Delhi, India"],
      ["Plaza de la Revolución", "Square in Havana, Cuba"],
      ["Crash Boat Beach", "Beach in Aguadilla"],
      ["Checkpoint Charlie", "Cold War crossing point in Berlin"],
      ["Tanah Lot", "Rock formation and Hindu temple in Bali"],
    ];
    expect(sights.filter(([t, d]) => isEvent(t, d))).toEqual([]);
  });

  it("keeps the nearest first when Wikipedia sends no read counts, and caps the list", () => {
    const pages = Array.from({ length: 40 }, (_, i) => sight(i + 1, `Temple ${i + 1}`, "Hindu temple", null, 40 - i));
    const got = rankSights(pages, "Varanasi");
    expect(got).toHaveLength(MAX_SIGHTS);
    expect(got[0].title).toBe("Temple 40");
  });

  it("merges the nearest places with the well-known ones further out, each with a line about it", async () => {
    const calls: Record<string, string>[] = [];
    const f = vi.fn(async (url: string) => {
      const q = Object.fromEntries(new URL(url).searchParams);
      calls.push(q);
      if (q.generator === "search") return reply({ query: { pages: [{ ...sight(7, "Ramnagar Fort", "Fort in Varanasi", null, 1), pageviews: { d: 900 } }, { ...sight(3, "Kashi Vishwanath Temple", "Hindu temple in Varanasi", null, 2), pageviews: { d: 5000 } }] } });
      // Nearest: names and coordinates first, read counts in a second part
      if (q.pvipcontinue) return reply({ query: { pages: [{ pageid: 2, pageviews: { d: 300 } }, { pageid: 3, pageviews: { d: 5000 } }] } });
      return reply({ continue: { pvipcontinue: "x", continue: "||" }, query: { pages: [sight(2, "Assi Ghat", "Ghat in Varanasi", null, 2), sight(3, "Kashi Vishwanath Temple", "Hindu temple in Varanasi", null, 3)] } });
    });
    vi.stubGlobal("fetch", f);
    const got = await fetchSights(VARANASI, "Varanasi");
    expect(got.map((s) => s.title)).toEqual(["Kashi Vishwanath Temple", "Ramnagar Fort", "Assi Ghat"]);
    expect(got[2]).toEqual({ title: "Assi Ghat", about: "Ghat in Varanasi", at: { lat: 25.302, lng: 83 } });
    expect(calls.find((q) => q.generator === "geosearch")).toMatchObject({ ggscoord: "25.3176|82.9739", ggsradius: "10000" });
    expect(calls.find((q) => q.generator === "search")).toMatchObject({ gsrsearch: "nearcoord:20km,25.3176,82.9739", gsrsort: "incoming_links_desc" });
    expect(askedForPictures(f.mock.calls)).toBe(false);
  });

  it("still lists what is close by when the wider search fails", async () => {
    const f = vi.fn(async (url: string) => {
      const q = Object.fromEntries(new URL(url).searchParams);
      if (q.generator === "search") return reply({ error: { code: "internal" } }, 500);
      return reply({ query: { pages: [sight(2, "Assi Ghat", "Ghat in Varanasi", 300, 2)] } });
    });
    vi.stubGlobal("fetch", f);
    expect((await fetchSights(VARANASI, "Varanasi")).map((s) => s.title)).toEqual(["Assi Ghat"]);
  });
});

describe("turning picked places into a plan", () => {
  const at = (lat: number, lng: number) => ({ lat, lng });
  // Two clusters: the ghats in town, and Sarnath to the north
  const places = [
    { title: "Kashi Vishwanath Temple", at: at(25.3109, 83.0107) },
    { title: "Sarnath", at: at(25.3811, 83.0214) },
    { title: "Dashashwamedh Ghat", at: at(25.3072, 83.0104) },
    { title: "Chaukhandi Stupa", at: at(25.3737, 83.0226) },
    { title: "Assi Ghat", at: at(25.2886, 83.0061) },
  ];
  const empty = (n: number) => Array.from({ length: n }, () => ({ title: "", stops: [] }));

  it("visits each place after its nearest neighbour", () => {
    expect(nearestOrder(places).map((p) => p.title)).toEqual(["Kashi Vishwanath Temple", "Dashashwamedh Ghat", "Assi Ghat", "Chaukhandi Stupa", "Sarnath"]);
  });

  it("spreads places over the days, nearby ones together", () => {
    const plan = arrangePlaces(places, 2, "spread").map((x) => `${x.day} ${x.time} ${x.place.title}`);
    expect(plan).toEqual(["1 09:00 Kashi Vishwanath Temple", "1 11:00 Dashashwamedh Ghat", "1 13:30 Assi Ghat", "2 09:00 Chaukhandi Stupa", "2 11:00 Sarnath"]);
    // More days than places: one a day, and the last days stay free
    expect(arrangePlaces(places.slice(0, 2), 4, "spread").map((x) => x.day)).toEqual([1, 2]);
    // 7 places over 3 days → 3, 2, 2
    const seven = Array.from({ length: 7 }, (_, i) => ({ title: `P${i}`, at: at(25 + i / 100, 83) }));
    expect(arrangePlaces(seven, 3, "spread").map((x) => x.day)).toEqual([1, 1, 1, 2, 2, 3, 3]);
  });

  it("puts everything on Day 1, in the order picked, when the person wants to arrange it", () => {
    expect(arrangePlaces(places, 3, "day1").map((x) => `${x.day} ${x.time} ${x.place.title}`).slice(0, 3)).toEqual(["1 09:00 Kashi Vishwanath Temple", "1 11:00 Sarnath", "1 13:30 Dashashwamedh Ghat"]);
    expect([5, 6, 9].map(slotTime)).toEqual(["19:00", "20:00", "22:00"]);
  });

  it("adds the places as stops with their pins, and not twice", () => {
    const first = addPlaces(empty(2), places, "spread");
    expect(first.added).toBe(5);
    expect(first.days[1].stops.map((s) => [s.time, s.place, s.coords])).toEqual([["09:00", "Chaukhandi Stupa", at(25.3737, 83.0226)], ["11:00", "Sarnath", at(25.3811, 83.0214)]]);
    expect(new Set(first.days.flatMap((d) => d.stops.map((s) => s.id))).size).toBe(5);
    const again = addPlaces(first.days, places, "spread");
    expect(again.added).toBe(0);
    expect(again.days[0].stops).toHaveLength(3);
  });
});

describe("a place of the same name somewhere else", () => {
  it("is left out when it is known roughly where to look, and has its own answer", () => {
    const pages = [page("Mall Road, Shimla", 31.1, 77.17, 1), page("Mall Road, Pune", 18.5, 73.88, 2)];
    const PUNE = { lat: 18.52, lng: 73.85 };
    // By name alone the first result wins, wherever it is
    expect(pickPage(pages)?.title).toBe("Mall Road, Shimla");
    expect(pickPage(pages, PUNE, 150)?.title).toBe("Mall Road, Pune");
    expect(pickPage([pages[0]], PUNE, 150)).toBeNull();
    expect(placeKey("Mall Road", PUNE, 150)).not.toBe(placeKey("Mall Road", PUNE));
    expect(placeKey("Mall Road", PUNE)).toBe("mall road@18.52,73.85");
  });
});
