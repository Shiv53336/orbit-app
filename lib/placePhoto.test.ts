import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildMarkers, pickPhotoMarkers, type MapDay } from "./mapMarkers";
import { cachedPhoto, creditLine, fetchPlacePhoto, forgetPlacePhotos, photoKey, photoQueries, pickPage, placePhoto, plainText, rememberPhoto, type PlacePhoto } from "./placePhoto";

const VARANASI = { lat: 25.3176, lng: 82.9739 };
const page = (title: string, lat: number | null, lon: number | null, index = 1, image = true) => ({
  title,
  index,
  ...(image ? { thumbnail: { source: `https://upload.wikimedia.org/thumb/${title}.jpg` }, pageimage: `${title}.jpg` } : {}),
  ...(lat === null ? {} : { coordinates: [{ lat, lon: lon! }] }),
});
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const info = (artist: string, license: string, url = "https://commons.wikimedia.org/wiki/File:Kashi.jpg") => ({ query: { pages: [{ imageinfo: [{ descriptionurl: url, extmetadata: { Artist: { value: artist }, LicenseShortName: { value: license } } }] }] } });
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
    expect(got).toEqual({ title: "Kashi Vishwanath Temple", thumb: "https://upload.wikimedia.org/thumb/Kashi Vishwanath Temple.jpg", author: "Jane Doe", license: "CC BY-SA 4.0", source: "https://commons.wikimedia.org/wiki/File:Kashi.jpg" });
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
      .mockResolvedValueOnce(reply(info("Jane", "CC BY 2.0")));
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
    { day: 1, color: "#111", points: [{ name: "Assi Ghat", coords: { lat: 25.2886, lng: 83.0061 }, photo }, { name: "Hotel", coords: VARANASI }] },
    { day: 2, color: "#222", points: [{ name: "Sarnath", coords: { lat: 25.3811, lng: 83.0214 } }, { name: "Hotel", coords: VARANASI, photo: { ...photo, title: "Varanasi" } }] },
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
