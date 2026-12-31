import { describe, expect, it } from "vitest";
import { onTheWay, photoPlace } from "../components/trip/placeName";
import { albumDays, photosNow, photoSays } from "./album";
import { dayForTimestamp } from "./dates";
import { photosForNewDates, placedAt, stopForPhoto, takenWall, takenWords, turnOf, wallText } from "./photoDay";
import { savedNote, type TakenOut } from "./photoSave";
import { photoMatches } from "./photoSearch";
import { setZoneLookup } from "./tripClock";
import type { Photo, Stop, Trip } from "./types";
import { freeName, safeName, Stopped, zipOneByOne } from "./zipStream";

const stop = (id: string, time: string, over: Partial<Stop> = {}): Stop => ({ id, time, place: id, note: "", coords: null, ...over }) as Stop;
const trip = (start = "2026-12-28", stops: Stop[][] = [[], [], [], []]) => ({ startDate: start, days: stops.map((s) => ({ title: "", stops: s })) }) as unknown as Trip;
const photo = (over: Partial<Photo>) => ({ id: "p", tripId: "t", day: 1, stopId: null, takenAt: null, uploadedAt: 0, uploaderMemberId: "m1", ...over }) as Photo;
const wall = (d: string, t: string) => new Date(`${d}T${t}:00`);

describe("the time a photo was taken (PHO-2, 47)", () => {
  it("is the clock where it was taken, whatever this phone's zone", () => {
    const p = photo({ takenAt: Date.parse("2020-01-01T00:00:00Z"), takenLocal: "2026-12-28T05:34:10" });
    expect(wallText(takenWall(p, trip())!)).toBe("2026-12-28T05:34:10");
  });
  it("is read on the trip's own clock for photos from before that was kept", () => {
    setZoneLookup(() => "Asia/Kolkata");
    const t = trip("2026-12-28", [[stop("a", "05:00", { coords: { lat: 17, lng: 78 } })]]);
    expect(wallText(takenWall(photo({ takenAt: Date.parse("2026-12-28T05:34:00+05:30") }), t)!)).toBe("2026-12-28T05:34:00");
    setZoneLookup(null);
  });
  it("says the year when it isn't the trip's", () => {
    expect(takenWords(wall("2019-08-05", "17:20"), trip())).toContain("2019");
    expect(takenWords(wall("2026-12-28", "17:20"), trip())).not.toContain("2026");
  });
});

describe("the day and the stop (PHO-29, 33, 34, 59)", () => {
  it("keeps a photo after midnight with its evening, on the last night too", () => {
    expect(dayForTimestamp(trip(), wall("2027-01-01", "00:20"))).toBe(4);
    expect(dayForTimestamp(trip(), wall("2026-12-30", "01:10"))).toBe(2);
    expect(dayForTimestamp(trip(), wall("2027-01-01", "04:30"))).toBeNull();
    // The new day has begun already
    expect(dayForTimestamp(trip("2026-12-28", [[], [stop("early", "03:00")]]), wall("2026-12-29", "03:20"))).toBe(2);
  });
  it("puts a photo with no date beside its stop, and photos after midnight last", () => {
    const t = trip("2026-12-28", [[stop("dawn", "04:00"), stop("dinner", "21:00")]]);
    const list = [
      photo({ id: "noon", takenAt: 1, takenLocal: "2026-12-28T12:20:00" }),
      photo({ id: "late", takenAt: 1, takenLocal: "2026-12-29T00:30:00" }),
      photo({ id: "leaving", stopId: "dawn", uploadedAt: Date.parse("2027-02-01") }),
      photo({ id: "nowhere", uploadedAt: 5 }),
    ];
    expect(albumDays(list, (p) => placedAt(p, t))[0].items.map((p) => p.id)).toEqual(["leaving", "noon", "nowhere", "late"]);
  });
  it("doesn't give the day's only pinned stop every photo with a location", () => {
    const at = (lat: number) => ({ lat, lng: 78.47 });
    const t = trip("2026-12-28", [[stop("hotel", "09:00", { coords: at(17.4) }), stop("mandir", "11:00"), stop("fort", "16:00")]]);
    expect(stopForPhoto(t, 1, wall("2026-12-28", "16:30"), at(17.6))).toBe("fort");
    expect(stopForPhoto(t, 1, wall("2026-12-28", "16:30"), at(17.401))).toBe("hotel");
    const twice = trip("2026-12-28", [[stop("in", "09:00", { coords: at(17.4) }), stop("fort", "12:00", { coords: at(17.6) }), stop("back", "20:00", { coords: at(17.4) })]]);
    expect(stopForPhoto(twice, 1, wall("2026-12-28", "21:00"), at(17.4))).toBe("back");
    expect(stopForPhoto(twice, 1, wall("2026-12-29", "00:20"), null)).toBe("back");
  });
  it("sorts photos again when the trip's dates move, but not those put on a day by hand", () => {
    const auto = photo({ id: "auto", takenAt: 1, takenLocal: "2026-12-28T09:00:00" });
    const byHand = photo({ id: "hand", day: 3, takenAt: 1, takenLocal: "2026-12-28T09:00:00" });
    const outside = photo({ id: "out", day: null, takenAt: 1, takenLocal: "2026-12-27T09:00:00" });
    expect(photosForNewDates(trip(), trip("2026-12-27"), [auto, byHand, outside, photo({ id: "undated" })])).toEqual([
      { id: "auto", day: 2, stopId: null },
      { id: "out", day: 1, stopId: null },
    ]);
    expect(photosForNewDates(trip(), trip("2027-01-10"), [auto])).toEqual([{ id: "auto", day: null, stopId: null }]);
    expect(photosForNewDates(trip(), trip(), [auto])).toEqual([]);
  });
});

describe("the words on a print (PHO-4, 38)", () => {
  it("names a place, or nothing", () => {
    for (const none of ["Leave for Asifabad", "Leave after breakfast", "Sleep early", "Check-in", "To Nashik", "Lunch", "Back to hotel", "Tea stop on the way", "Dinner, rest", "Lunch, check-out"]) expect(photoPlace(none), none).toBe("");
    expect(photoPlace("Leave Nagpur")).toBe("Nagpur");
    expect(photoPlace("Asifabad, check-in")).toBe("Asifabad");
    expect(photoPlace("Lunch at Varad Vinayak")).toBe("Varad Vinayak");
    expect(photoPlace("Temple of the Golden Pavilion")).toBe("Temple of the Golden Pavilion");
    expect(photoPlace("Train museum")).toBe("Train museum");
    expect(onTheWay("Leave for Asifabad")).toBe(true);
    expect(onTheWay("Goa")).toBe(false);
  });
});

describe("finding a photo (PHO-8, 36, 40)", () => {
  const t = { startDate: "2026-12-28", days: Array.from({ length: 12 }, (_, i) => ({ title: i ? "" : "Nagpur → Chandrapur" })) };
  const hit = (q: string, over: Partial<Parameters<typeof photoMatches>[1]> = {}) => photoMatches(q, { day: 1, texts: ["At the ghat", "José"], mine: false, ...over }, t);
  it("by weekday, date and day title", () => {
    for (const q of ["Monday", "mon", "28 Dec", "Dec 28", "28 december", "mon 28 dec", "28th December", "chandrapur", "Jose", "JOSÉ", "ghat"]) expect(hit(q), q).toBe(true);
    for (const q of ["Tuesday", "27 Dec", "28 Nov", "zzz"]) expect(hit(q), q).toBe(false);
  });
  it("day 1 is day 1 only, and you are you", () => {
    expect(hit("day 1")).toBe(true);
    expect(hit("day 1", { day: 11 })).toBe(false);
    expect(hit("you")).toBe(false);
    expect(hit("You", { mine: true })).toBe(true);
  });
});

describe("what is said after saving (PHO-3, 12, 17, 41, 42)", () => {
  const say = (over: Partial<TakenOut>, how: "save" | "share" = "save") => savedNote({ result: "downloaded", asked: 12, got: 12, small: 0, online: true, ...over }, how);
  it("counts what is in the file, and says what is missing until it is closed", () => {
    expect(say({})?.text).toBe("Saved 12 photos in one .zip file");
    const some = say({ got: 8, online: false })!;
    expect(some.text).toBe("Saved 8 of 12 photos in one .zip file. 4 are missing: they aren't on this phone, and there's no signal");
    expect(some.stays).toBe(true);
    expect(say({ result: "saved", asked: 1, got: 1 })?.text).toBe("Photo saved to your gallery");
  });
  it("blames the signal when that is the reason, and says nothing after a cancel", () => {
    expect(say({ asked: 1, got: 1, small: 1, online: false })?.text).toBe("Photo saved. It's a smaller copy: there's no signal to get the original");
    expect(say({ asked: 1, got: 1, small: 1 })?.text).toContain("hasn't been uploaded yet");
    expect(say({ result: "cancelled", small: 1 })).toBeNull();
    expect(say({ result: "stopped", got: 0 })?.text).toBe("Stopped. Nothing was saved");
  });
  it("says when some didn't go out with a share", () => {
    expect(say({ result: "shared" }, "share")).toBeNull();
    expect(say({ result: "shared", asked: 10, got: 6, online: false }, "share")?.text).toMatch(/^6 of 10 photos went out\. 4 are missing/);
    expect(say({ result: "failed", asked: 2, got: 0, online: false }, "share")?.text).toMatch(/^Couldn't share them\. These photos aren't on this phone/);
  });
});

describe("file names (PHO-7, 37)", () => {
  it("keeps every script, and gives two photos of one name a file each", () => {
    expect(safeName("कोकण सहल-photos.zip")).toBe("कोकण_सहल-photos.zip");
    expect(safeName("../a/b?.jpg")).not.toMatch(/[/?]|^\./);
    const used = new Set<string>();
    expect([freeName("IMG-WA0001.jpg", used), freeName("IMG-WA0001.jpg", used), freeName("照片.jpg", used), freeName("صورة.jpg", used)]).toEqual(["IMG-WA0001.jpg", "IMG-WA0001-2.jpg", "照片.jpg", "صورة.jpg"]);
  });
  it("can be stopped between two files", async () => {
    let done = 0;
    const file = { load: async () => ({ blob: new Blob(["x"]), name: "a.jpg" }) };
    await expect(zipOneByOne([file, file, file], { onStep: (n) => (done = n), stopped: () => done >= 2 })).rejects.toBeInstanceOf(Stopped);
    expect(done).toBe(2);
  });
});

describe("who took it (PHO-39, 53)", () => {
  const members = [{ id: "new", name: "Asha Rao", was: ["old"] }, { id: "m2", name: "Ravi" }];
  it("follows a traveller who was linked to an earlier name, and never reads a file name out", () => {
    const [a, b] = photosNow([photo({ uploaderMemberId: "old" }), photo({ uploaderMemberId: "m2" })], members);
    expect([a.uploaderMemberId, b.uploaderMemberId]).toEqual(["new", "m2"]);
    expect(photoSays(photo({ uploaderMemberId: "m2", fileName: "IMG_1.jpg" }), "Chandrapur", members, "new")).toBe("Photo at Chandrapur, by Ravi");
  });

  it("tells photos without a caption apart by their number and time", () => {
    const p = photo({ uploaderMemberId: "m2" });
    expect(photoSays(p, "", members, "new", { n: 3, of: 12, time: "9:40 AM" })).toBe("Photo 3 of 12, 9:40 AM, by Ravi");
    expect(photoSays(p, "Chandrapur", members, "new", { n: 4, of: 12 })).toBe("Photo 4 of 12 at Chandrapur, by Ravi");
    expect(photoSays(p, "", members, "new", { n: 1, of: 2, day: "Dec 29", time: "9:40 AM" })).toBe("Photo 1 of 2 on Dec 29, 9:40 AM, by Ravi");
    expect(photoSays(photo({ uploaderMemberId: "m2", caption: "Tea" }), "", members, "new", { n: 5, of: 12, time: "5:10 PM" })).toBe("Tea, 5:10 PM, by Ravi");
  });

  it("tells photos that still need a day apart too, with or without a date in them", () => {
    const none = photo({ uploaderMemberId: "m2", day: null, takenAt: null });
    const dated = photo({ uploaderMemberId: "m2", day: null, takenAt: Date.parse("2026-12-28T05:26:00"), takenLocal: "2026-12-28T05:26:00" });
    const says = [dated, none].map((p, i) => photoSays(p, "", members, "new", { ...turnOf(p, i, 2, trip()), noDay: true }));
    expect(says).toEqual([`Photo 1 of 2 without a day, ${takenWords(new Date(2026, 11, 28, 5, 26), trip())}, by Ravi`, "Photo 2 of 2 without a day, by Ravi"]);
  });
});
