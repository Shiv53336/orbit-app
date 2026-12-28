import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildMarkers, pickPhotoMarkers, type MapDay } from "./mapMarkers";
import { addPlaces, arrangePlaces, nearestOrder, slotTime } from "./arrange";
import { MAX_SIGHTS, cachedPhoto, creditLine, fetchPlacePhoto, fetchSights, forgetPlacePhotos, photoKey, photoQueries, pickPage, placePhoto, plainText, rankSights, rememberPhoto, showsThePlace, type PlacePhoto } from "./placePhoto";

const VARANASI = { lat: 25.3176, lng: 82.9739 };
const page = (title: string, lat: number | null, lon: number | null, index = 1, image = true) => ({
  title,
  index,
  ...(image ? { thumbnail: { source: `https://upload.wikimedia.org/thumb/${title}.jpg` }, pageimage: `${title}.jpg` } : {}),
  ...(lat === null ? {} : { coordinates: [{ lat, lon: lon! }] }),
});
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** The file-credits reply. Wikipedia sends titles with spaces even when asked with underscores. */
const info = (artist: string, license: string, file = "File:Kashi Vishwanath Temple.jpg", url = "https://commons.wikimedia.org/wiki/File:Kashi.jpg") => ({
  query: { pages: [{ title: file.replace(/_/g, " "), imageinfo: [{ descriptionurl: url, extmetadata: { Artist: { value: artist }, LicenseShortName: { value: license } } }] }] },
});
const photo: PlacePhoto = { title: "Assi Ghat", thumb: "https://upload.wikimedia.org/a.jpg", author: "Jane Doe", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:A.jpg" };

describe("what to search for", () => {
  it("tries the name as written, then its parts without activity words", () => {
    expect(photoQueries("Kashi Vishwanath Darshan (Gate 4)")).toEqual(["Kashi Vishwanath Darshan", "Kashi Vishwanath"]);
    expect(photoQueries("Night stay · Mahanandi")).toEqual(["Night stay · Mahanandi", "Mahanandi"]);
    expect(photoQueries("Goa with friends 2027")).toEqual(["Goa with friends 2027", "Goa"]);
    expect(photoQueries("Tirupati → Srirangam")).toEqual(["Tirupati → Srirangam", "Tirupati", "Srirangam"]);
    expect(photoQueries("Varanasi")).toEqual(["Varanasi"]);
  });

  it("has nothing to search for when the name is only an activity", () => {
    expect(photoQueries("Lunch")).toEqual(["Lunch"]);
    expect(photoQueries("  ")).toEqual([]);
    expect(photoQueries("Go")).toEqual([]);
  });
});

describe("choosing the article", () => {
  it("takes the best-ranked place that has a free photo", () => {
    const pages = [page("Lunch", null, null, 1), page("Varanasi", 25.31, 82.97, 3), page("Kashi Vishwanath Temple", 25.3109, 83.0107, 2)];
    expect(pickPage(pages)?.title).toBe("Kashi Vishwanath Temple");
  });

  it("skips articles with no coordinates or no photo", () => {
    expect(pickPage([page("Lunch", null, null)])).toBeNull();
    expect(pickPage([page("Sarnath", 25.38, 83.02, 1, false)])).toBeNull();
    expect(pickPage([])).toBeNull();
  });

  it("for a stop, only accepts a place near the stop's pin", () => {
    // "Hanuman Temple" matched a temple in another city: not this stop's photo
    const far = page("Hanuman Temple, Connaught Place", 28.63, 77.21, 1);
    const near = page("Sankat Mochan Hanuman Temple", 25.2816, 82.9996, 2);
    expect(pickPage([far, near], VARANASI)?.title).toBe("Sankat Mochan Hanuman Temple");
    expect(pickPage([far], VARANASI)).toBeNull();
    expect(pickPage([far])?.title).toBe("Hanuman Temple, Connaught Place");
  });
});

describe("credits", () => {
  it("turns Commons metadata into plain text", () => {
    expect(plainText('<a href="//commons.wikimedia.org/wiki/User:Jane" title="User:Jane">Jane&nbsp;Doe</a>')).toBe("Jane Doe");
    expect(plainText("<script>alert(1)</script>Ravi &amp; Co")).toBe("Ravi & Co");
    expect(plainText(undefined)).toBe("");
    expect(plainText("x".repeat(200)).length).toBe(80);
  });

  it("writes the credit line", () => {
    expect(creditLine(photo)).toBe("Photo: Jane Doe · CC BY-SA 4.0 · Wikimedia Commons");
    expect(creditLine({ author: "", license: "Public domain" })).toBe("Photo: Wikimedia Commons · Public domain");
    expect(creditLine({ author: "", license: "" })).toBe("Photo: Wikimedia Commons");
  });
});

describe("looking a place up", () => {
  it("searches Wikipedia for free lead images and returns the photo with its credit", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(reply({ query: { pages: [page("Kashi Vishwanath Temple", 25.3109, 83.0107)] } }))
      .mockResolvedValueOnce(reply(info('<a href="x">Jane Doe</a>', "CC BY-SA 4.0")));
    vi.stubGlobal("fetch", f);
    const got = await fetchPlacePhoto("Kashi Vishwanath Darshan", VARANASI);
    expect(got).toEqual({ title: "Kashi Vishwanath Temple", thumb: "https://upload.wikimedia.org/thumb/Kashi Vishwanath Temple.jpg", author: "Jane Doe", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Kashi.jpg", at: { lat: 25.3109, lng: 83.0107 } });
    const first = new URL(f.mock.calls[0][0] as string);
    expect(first.origin + first.pathname).toBe("https://en.wikipedia.org/w/api.php");
    expect(Object.fromEntries(first.searchParams)).toMatchObject({ origin: "*", generator: "search", gsrsearch: "Kashi Vishwanath Darshan", prop: "pageimages|coordinates", pilicense: "free", pithumbsize: "320" });
    const second = new URL(f.mock.calls[1][0] as string);
    expect(second.searchParams.get("titles")).toBe("File:Kashi Vishwanath Temple.jpg");
    expect(second.searchParams.get("iiprop")).toBe("extmetadata|url");
  });

  it("tries the simpler name when the full one finds no place", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(reply({ query: { pages: [page("Darshan (film)", null, null)] } }))
      .mockResolvedValueOnce(reply({ query: { pages: [page("Kashi Vishwanath Temple", 25.3109, 83.0107)] } }))
      .mockResolvedValueOnce(reply(info("Jane", "CC BY 2.0")));
    vi.stubGlobal("fetch", f);
    expect((await fetchPlacePhoto("Kashi Vishwanath Darshan", VARANASI))?.title).toBe("Kashi Vishwanath Temple");
    expect(new URL(f.mock.calls[1][0] as string).searchParams.get("gsrsearch")).toBe("Kashi Vishwanath");
  });

  it("returns nothing when no article fits", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ batchcomplete: true })));
    expect(await fetchPlacePhoto("Lunch", VARANASI)).toBeNull();
  });

  it("still shows the photo when its credit can't be read, linking to the file page", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(reply({ query: { pages: [page("Assi Ghat", 25.2886, 83.0061)] } }))
      .mockResolvedValueOnce(reply({}, 500));
    vi.stubGlobal("fetch", f);
    expect(await fetchPlacePhoto("Assi Ghat", VARANASI)).toMatchObject({ title: "Assi Ghat", author: "", license: "", source: "https://commons.wikimedia.org/wiki/File%3AAssi_Ghat.jpg" });
  });

  it("fails when Wikipedia can't be reached, so the miss isn't remembered", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({}, 503)));
    await expect(fetchPlacePhoto("Assi Ghat", VARANASI)).rejects.toThrow("Wikipedia 503");
  });
});

describe("remembering photos on the phone", () => {
  beforeEach(() => forgetPlacePhotos());
  afterEach(() => vi.unstubAllGlobals());
  const DAY = 86_400_000;

  it("keys a place by its name and roughly where it is", () => {
    expect(photoKey("  Assi  Ghat ", VARANASI)).toBe("assi ghat@25.32,82.97");
    expect(photoKey("Varanasi")).toBe("varanasi@");
  });

  it("keeps a photo for 30 days and a miss for 7", () => {
    rememberPhoto("a", photo, 0);
    rememberPhoto("b", null, 0);
    expect(cachedPhoto("a", 29 * DAY)).toEqual(photo);
    expect(cachedPhoto("a", 31 * DAY)).toBeUndefined();
    expect(cachedPhoto("b", 6 * DAY)).toBeNull();
    expect(cachedPhoto("b", 8 * DAY)).toBeUndefined();
    expect(cachedPhoto("never asked")).toBeUndefined();
  });

  it("asks Wikipedia once per place, and again only after a failure", async () => {
    const f = vi.fn(async () => reply({}, 503));
    vi.stubGlobal("fetch", f);
    await expect(placePhoto("Assi Ghat", VARANASI)).rejects.toThrow();
    expect(cachedPhoto(photoKey("Assi Ghat", VARANASI))).toBeUndefined();

    const ok = vi
      .fn()
      .mockResolvedValueOnce(reply({ query: { pages: [page("Assi Ghat", 25.2886, 83.0061)] } }))
      .mockResolvedValueOnce(reply(info("Jane", "CC BY 2.0", "File:Assi Ghat.jpg")));
    vi.stubGlobal("fetch", ok);
    const [a, b] = await Promise.all([placePhoto("Assi Ghat", VARANASI), placePhoto("assi ghat", VARANASI)]);
    expect(a?.title).toBe("Assi Ghat");
    expect(b).toBe(a);
    expect(ok).toHaveBeenCalledTimes(2);
    await placePhoto("Assi Ghat", VARANASI);
    expect(ok).toHaveBeenCalledTimes(2);
  });
});

describe("photo markers on the map", () => {
  const days: MapDay[] = [
    { day: 1, color: "#111", points: [{ id: "a", name: "Assi Ghat", coords: { lat: 25.2886, lng: 83.0061 }, photo }, { id: "h1", name: "Hotel", coords: VARANASI }] },
    { day: 2, color: "#222", points: [{ id: "s", name: "Sarnath", coords: { lat: 25.3811, lng: 83.0214 } }, { id: "h2", name: "Hotel", coords: VARANASI, photo: { ...photo, title: "Varanasi" } }] },
  ];

  it("carries each place's photo onto its pin or dot", () => {
    const { pins, dots } = buildMarkers(days);
    // Two nights in one place share a pin; it takes the photo from whichever night has one
    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({ num: 1, days: [1, 2], photo: { title: "Varanasi" } });
    expect(dots.map((d) => [d.name, d.photo?.title])).toEqual([["Assi Ghat", "Assi Ghat"], ["Sarnath", undefined]]);
  });

  it("shows only one photo where several would overlap, most important first", () => {
    const at = (x: number, y: number) => ({ x, y });
    expect(pickPhotoMarkers([at(100, 100), at(120, 110), at(300, 100), at(310, 140), at(100, 60)])).toEqual([true, false, true, false, false]);
    expect(pickPhotoMarkers([at(0, 0), at(46, 0)])).toEqual([true, true]);
    expect(pickPhotoMarkers([])).toEqual([]);
  });
});

describe("places to see near a destination", () => {
  afterEach(() => vi.unstubAllGlobals());
  const sight = (pageid: number, title: string, description: string, views: number | null, index: number, image = true) => ({
    pageid,
    ...page(title, 25.3 + pageid / 1000, 83, index, image),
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
      sight(8, "Bharat Mata Mandir", "Temple", 50, 8, false),
      sight(9, "List of ghats in Varanasi", "Wikimedia list article", 900, 9),
    ];
    expect(rankSights(pages, "Varanasi").map((p) => p.title)).toEqual(["Kashi Vishwanath Temple", "Ramnagar Fort", "Assi Ghat"]);
  });

  it("keeps the nearest first when Wikipedia sends no read counts, and caps the list", () => {
    const pages = Array.from({ length: 40 }, (_, i) => sight(i + 1, `Temple ${i + 1}`, "Hindu temple", null, 40 - i));
    const got = rankSights(pages, "Varanasi");
    expect(got).toHaveLength(MAX_SIGHTS);
    expect(got[0].title).toBe("Temple 40");
  });

  it("merges the nearest places with the well-known ones further out, and credits every photo in one request", async () => {
    const calls: Record<string, string>[] = [];
    const f = vi.fn(async (url: string) => {
      const q = Object.fromEntries(new URL(url).searchParams);
      calls.push(q);
      if (q.titles) return reply({ query: { pages: [{ title: "File:Assi Ghat.jpg", imageinfo: [{ descriptionurl: "https://commons.wikimedia.org/wiki/File:Assi_Ghat.jpg", extmetadata: { Artist: { value: "<b>Ravi</b>" }, LicenseShortName: { value: "CC BY 2.0" } } }] }] } });
      if (q.generator === "search") return reply({ query: { pages: [{ ...sight(7, "Ramnagar Fort", "Fort in Varanasi", null, 1), pageviews: { d: 900 } }, { ...sight(3, "Kashi Vishwanath Temple", "Hindu temple in Varanasi", null, 2), pageviews: { d: 5000 } }] } });
      // Nearest: photos and coordinates first, read counts in a second part
      if (q.pvipcontinue) return reply({ query: { pages: [{ pageid: 2, pageviews: { d: 300 } }, { pageid: 3, pageviews: { d: 5000 } }] } });
      return reply({ continue: { pvipcontinue: "x", continue: "||" }, query: { pages: [sight(2, "Assi Ghat", "Ghat in Varanasi", null, 2), sight(3, "Kashi Vishwanath Temple", "Hindu temple in Varanasi", null, 3)] } });
    });
    vi.stubGlobal("fetch", f);
    const got = await fetchSights(VARANASI, "Varanasi");
    expect(got.map((s) => s.title)).toEqual(["Kashi Vishwanath Temple", "Ramnagar Fort", "Assi Ghat"]);
    expect(got[2]).toMatchObject({ about: "Ghat in Varanasi", at: { lat: 25.302, lng: 83 }, photo: { author: "Ravi", license: "CC BY 2.0", source: "https://commons.wikimedia.org/wiki/File:Assi_Ghat.jpg" } });
    // No credit came back for this one: its Commons page is the source
    expect(got[0].photo).toMatchObject({ author: "", source: "https://commons.wikimedia.org/wiki/File%3AKashi_Vishwanath_Temple.jpg" });
    expect(calls.find((q) => q.generator === "geosearch")).toMatchObject({ ggscoord: "25.3176|82.9739", ggsradius: "10000", pilicense: "free" });
    expect(calls.find((q) => q.generator === "search")).toMatchObject({ gsrsearch: "nearcoord:20km,25.3176,82.9739", gsrsort: "incoming_links_desc", pilicense: "free" });
    expect(calls.filter((q) => q.titles).map((q) => q.titles)).toEqual(["File:Kashi Vishwanath Temple.jpg|File:Ramnagar Fort.jpg|File:Assi Ghat.jpg"]);
  });

  it("still lists what is close by when the wider search fails", async () => {
    const f = vi.fn(async (url: string) => {
      const q = Object.fromEntries(new URL(url).searchParams);
      if (q.titles) return reply({ query: { pages: [] } });
      if (q.generator === "search") return reply({ error: { code: "internal" } }, 500);
      return reply({ query: { pages: [sight(2, "Assi Ghat", "Ghat in Varanasi", 300, 2)] } });
    });
    vi.stubGlobal("fetch", f);
    expect((await fetchSights(VARANASI, "Varanasi")).map((s) => s.title)).toEqual(["Assi Ghat"]);
  });

  it("leaves out places whose only picture is a map, a logo or a collage", () => {
    const pic = (id: number, title: string, file: string) => ({ ...sight(id, title, "Landmark", 100 - id, id), pageimage: file });
    const pages = [pic(1, "Charminar", "Charminar Hyderabad 1.jpg"), pic(2, "Old City", "Hyderabad montage 2.png"), pic(3, "Musi River", "India Telangana location map.svg"), pic(4, "Some Club", "Club logo.png"), pic(5, "Golconda", "Golconda Fort 005.jpg")];
    expect(rankSights(pages, "Hyderabad").map((p) => p.title)).toEqual(["Charminar", "Golconda"]);
    expect(showsThePlace("Flag of Telangana.png")).toBe(false);
    expect(showsThePlace("Map of Hyderabad.jpg")).toBe(false);
    expect(showsThePlace("Hussain Sagar lake.jpg")).toBe(true);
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

describe("a photo for a stop with no pin", () => {
  it("is taken only from a place near where the day is, and has its own cache entry", () => {
    const page = (title: string, lat: number, lon: number, index: number) => ({ title, index, pageimage: `${title}.jpg`, thumbnail: { source: `https://upload.wikimedia.org/${title}.jpg` }, coordinates: [{ lat, lon }] });
    const pages = [page("Mall Road, Shimla", 31.1, 77.17, 1), page("Mall Road, Pune", 18.5, 73.88, 2)];
    const PUNE = { lat: 18.52, lng: 73.85 };
    // By name alone the first result wins, wherever it is
    expect(pickPage(pages)?.title).toBe("Mall Road, Shimla");
    expect(pickPage(pages, PUNE, 150)?.title).toBe("Mall Road, Pune");
    expect(pickPage([pages[0]], PUNE, 150)).toBeNull();
    expect(photoKey("Mall Road", PUNE, 150)).not.toBe(photoKey("Mall Road", PUNE));
    expect(photoKey("Mall Road", PUNE)).toBe("mall road@18.52,73.85");
  });
});

