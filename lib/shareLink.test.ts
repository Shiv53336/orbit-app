import { describe, expect, it, vi } from "vitest";
import {
  canShareLink,
  firstShare,
  fromRestFields,
  newShareId,
  parseShared,
  readShareLink,
  sameShared,
  SHARE_ID,
  SHARED_FIELDS,
  sharedBy,
  sharedDates,
  sharedView,
  shareLink,
  shareMessage,
  withPlanLink,
  type RestValue,
  type SharedTrip,
  type ShareState,
} from "./shareLink";
import type { Trip } from "./types";

const LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";

/**
 * A trip with something in every field. Whatever must stay private carries the word SECRET,
 * so one search of the shared copy shows whether any of it got out.
 */
function fullTrip(over: Partial<Trip> = {}): Trip {
  return {
    id: "SECRETtripid",
    name: "Everest Base Camp trek",
    code: "ORB-SECRET7",
    startDate: "2027-03-14",
    days: [
      {
        title: "Kathmandu to Phakding",
        stay: "Night in Phakding, 2,610 m",
        titleEn: "To Phakding",
        stayEn: "Night in Phakding",
        stops: [
          {
            id: "SECRETstop1",
            time: "06:15",
            place: "Flight Kathmandu to Lukla",
            note: "SECRET note: seat 4A, booked under Asha's passport",
            docId: "SECRETdoc",
            chips: [{ text: "SECRET chip", tone: "amber" }],
            closesAt: "23:59",
            done: true,
            coords: { lat: 27.6869, lng: 86.7314 },
            legOverride: { km: 987, minutes: 654, toStopId: "SECRETstop2" },
            road: { key: "SECRETroadkey", km: 9, minutes: 30, line: "SECRETpolyline" },
            placeEn: "Fly to Lukla",
            noteEn: "SECRET note in English",
          },
          { id: "SECRETstop2", time: "09:00", place: "Trek to Phakding, 3 hours", note: "", coords: { lat: 27.7401, lng: 86.7128 }, placeEn: "Trek to Phakding, 3 hours", chips: [{ text: "🥾 Walk", tone: "amber" }] },
          { id: "SECRETstop4", time: "", place: "Tea house", note: "", coords: { lat: 27.7411, lng: 86.7125 } },
        ],
      },
      { title: "Phakding to Namche Bazaar", stops: [{ id: "SECRETstop3", time: "07:30", place: "Trek to Namche Bazaar, 6 hours", note: "SECRET" }] },
    ],
    theme: "forest",
    badge: { kind: "photo", blobKey: "badge-SECRET", bytes: 12345, credit: { text: "SECRET credit", url: "https://example.org/SECRET" } },
    ownerId: "SECRETowneruid",
    memberUserIds: ["SECRETowneruid", "SECRETleaderuid", "SECRETashauid"],
    members: [
      { id: "SECRETm1", name: "Pemba SECRETsurname", color: "indigo", userId: "SECRETowneruid", role: "owner", upiId: "SECRET@upi" },
      { id: "SECRETm2", name: "SECRETAsha Rao", color: "rose", userId: "SECRETashauid", role: "member", upiId: "SECRETasha@upi" },
      { id: "SECRETm3", name: "SECRETRavi", color: "sky", userId: null, role: "member" },
    ],
    joinPolicy: "approval",
    joinRequests: [{ userId: "SECRETreq", name: "SECRETMeera", email: "SECRET@example.com", upiId: "SECRET@upi", requestedAt: 5 }],
    plan: "pro",
    proUntil: 1893456000000,
    terms: 2,
    big: true,
    keepUntil: 1893456000001,
    photosGone: 1893456000002,
    planLanguage: "Nepali",
    lastShift: { by: "SECRETowneruid", day: 1, minutes: 30, stops: 2, at: 6 },
    destinations: [{ id: "SECRETdest", name: "SECRET destination", coords: { lat: 1.2345, lng: 2.3456 }, fromDay: 1, toDay: 2 }],
    agency: { ownerId: "SECRETowneruid", name: "Sample Himal Treks", city: "SECRETcity", phone: "+977 SECRET 5550100", logo: LOGO, leaders: ["SECRETleaderuid"] },
    updates: [{ id: "SECRETu", kind: "late", text: "SECRET update", by: "SECRETowneruid", at: 7 }],
    rollCall: { label: "SECRET roll call", here: ["SECRETm2"], at: 8, by: "SECRETowneruid" },
    stays: [{ id: "SECRETstay", hotel: "SECRET hotel", when: "SECRET nights", rooms: [{ id: "SECRETroom", no: "SECRET 204", kind: "Twin", members: ["SECRETm2"] }] }],
    contacts: [{ id: "SECRETc", name: "SECRET driver", note: "SECRET van", phone: "+91 SECRET 5550101", urgent: true }],
    info: [{ id: "SECRETi", title: "SECRET good to know", text: "SECRET text" }],
    pay: { price: 7777700, currency: "NPR", due: "2027-02-01", paid: { SECRETm2: 3333300 } },
    people: { SECRETm2: { phone: "+91 SECRET 5550102", food: "SECRET veg", emergency: "SECRET mother +91 5550103", idReceived: true } },
    feedback: { SECRETm2: { overall: 5, stay: 4, food: 3, leader: 5, text: "SECRET feedback", at: 9 } },
    createdAt: 1111111111111,
    updatedAt: 2222222222222,
    ...over,
  };
}

/** Every key in the copy, by level, against the written list. */
function keysByLevel(v: SharedTrip) {
  const uniq = (rows: object[]) => [...new Set(rows.flatMap((r) => Object.keys(r)))].sort();
  return {
    trip: Object.keys(v).sort(),
    agency: v.agency ? Object.keys(v.agency).sort() : [],
    day: uniq(v.days),
    stop: uniq(v.days.flatMap((d) => d.stops)),
  };
}

describe("what a view-only link shares", () => {
  it("is the plan: name, dates, cover, who shared it, the agency, and each day's stops, times and night stay", () => {
    expect(sharedView(fullTrip(), 42)).toEqual({
      v: 1,
      name: "Everest Base Camp trek",
      startDate: "2027-03-14",
      cover: "snow",
      by: "Sample Himal Treks",
      agency: { name: "Sample Himal Treks", logo: LOGO },
      lang: "Nepali",
      days: [
        {
          title: "Kathmandu to Phakding",
          stay: "Night in Phakding, 2,610 m",
          titleEn: "To Phakding",
          stayEn: "Night in Phakding",
          stops: [
            { time: "06:15", place: "Flight Kathmandu to Lukla", placeEn: "Fly to Lukla" },
            { time: "09:00", place: "Trek to Phakding, 3 hours", km: 987 },
            { time: "", place: "Tea house", km: 0, about: true },
          ],
        },
        { title: "Phakding to Namche Bazaar", stops: [{ time: "07:30", place: "Trek to Namche Bazaar, 6 hours" }] },
      ],
      updatedAt: 42,
    });
  });

  it("has only the fields on the written list", () => {
    const keys = keysByLevel(sharedView(fullTrip()));
    expect(keys.trip).toEqual([...SHARED_FIELDS.trip].sort());
    expect(keys.agency).toEqual([...SHARED_FIELDS.agency].sort());
    expect(keys.day).toEqual([...SHARED_FIELDS.day].sort());
    // "to" stands only on a drive with stops on the way
    expect(keys.stop).toEqual(SHARED_FIELDS.stop.filter((k) => k !== "to").sort());
  });

  it("lets nothing else out: no names, numbers, money, notes, pins, ids or codes", () => {
    const out = JSON.stringify(sharedView(fullTrip()));
    expect(out).not.toContain("SECRET");
    for (const leak of ["5550", "@upi", "@example", "7777700", "3333300", "27.6869", "86.7314", "27.74", "86.71", "1.2345", "ORB-", "badge-", "Asha", "Ravi", "Meera", "Rao", "Twin", "1893456", "1111111111111", "2222222222222"]) {
      expect(out, leak).not.toContain(leak);
    }
  });

  it("names the organiser by first name only on a trip among friends, and no agency", () => {
    const v = sharedView(fullTrip({ agency: null }));
    expect(v.by).toBe("Pemba");
    expect(v.agency).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain("SECRET");
    expect(sharedBy({ agency: null, ownerId: "x", members: [] })).toBe("the organiser");
  });

  it("leaves out a logo that isn't a small picture, and stops with no name", () => {
    const bad = ["https://example.com/logo.png", "data:image/svg+xml;base64,PHN2Zz4=", `data:image/png;base64,${"A".repeat(70_000)}`, "javascript:alert(1)"];
    for (const logo of bad) expect(sharedView(fullTrip({ agency: { ownerId: "o", name: "A", logo } })).agency).toEqual({ name: "A" });
    const days = [{ title: "One", stops: [{ id: "a", time: "nope", place: "  ", note: "" }, { id: "b", time: "7:05", place: " Lake  walk ", note: "" }] }];
    expect(sharedView(fullTrip({ days })).days).toEqual([{ title: "One", stops: [{ time: "7:05", place: "Lake walk" }] }]);
  });

  it("opens an old trip that has no agency, badge or stays", () => {
    const old = { id: "t", name: "Goa", code: "ORB-GOA", startDate: "2026-12-20", days: [{ title: "Arrive", stops: [] }], theme: "orbit", ownerId: "o", memberUserIds: ["o"], members: [], createdAt: 1, updatedAt: 1 } as Trip;
    expect(sharedView(old, 1)).toEqual({ v: 1, name: "Goa", startDate: "2026-12-20", cover: "coast", by: "the organiser", days: [{ title: "Arrive", stops: [] }], updatedAt: 1 });
  });

  it("has no English names on a plan that is in English, whatever is left on its stops", () => {
    const v = sharedView(fullTrip({ planLanguage: undefined }));
    expect(v.lang).toBeUndefined();
    expect(JSON.stringify(v)).not.toMatch(/titleEn|stayEn|placeEn/);
  });

  it("only changes when something shared changes", () => {
    const a = sharedView(fullTrip(), 1);
    const ticked = fullTrip();
    ticked.days[0].stops[1].done = true;
    ticked.days[0].stops[1].note = "SECRET new note";
    ticked.members[1].name = "SECRET renamed";
    expect(sameShared(a, sharedView(ticked, 99))).toBe(true);
    const moved = fullTrip();
    moved.days[0].stops[1].time = "09:30";
    expect(sameShared(a, sharedView(moved, 1))).toBe(false);
  });
});

describe("reading a copy", () => {
  it("takes only the shared fields, whatever the record holds", () => {
    const stored = { ...sharedView(fullTrip(), 7), code: "ORB-LEAK", members: [{ name: "Asha" }], agency: { name: "Sample Himal Treks", phone: "+977 5550100", logo: LOGO } };
    (stored.days[0] as unknown as Record<string, unknown>).note = "leak";
    (stored.days[0].stops[0] as unknown as Record<string, unknown>).coords = { lat: 1, lng: 2 };
    const read = parseShared(stored)!;
    expect(read).toEqual(sharedView(fullTrip(), 7));
    expect(JSON.stringify(read)).not.toMatch(/LEAK|leak|Asha|5550|coords/);
  });

  it("refuses what it can't show", () => {
    expect(parseShared(null)).toBeNull();
    expect(parseShared("x")).toBeNull();
    expect(parseShared({ v: 2, name: "Later version", days: [] })).toBeNull();
    expect(parseShared({ v: 1, name: "", days: [] })).toBeNull();
    expect(parseShared({ v: 1, name: "No days" })).toBeNull();
    expect(parseShared({ v: 1, name: "Odd", days: [null, { stops: "x" }], cover: "volcano", startDate: "soon" })).toEqual({
      v: 1,
      name: "Odd",
      startDate: "",
      cover: "hills",
      by: "",
      days: [
        { title: "", stops: [] },
        { title: "", stops: [] },
      ],
      updatedAt: 0,
    });
  });

  it("still reads the covers of copies made when there were eight drawings", () => {
    const cover = (v: string, name = "Trip") => parseShared({ v: 1, name, days: [], cover: v })?.cover;
    expect(["beach", "hills", "temple", "ruins", "river", "road", "city"].map((v) => cover(v))).toEqual(["coast", "hills", "temple", "ruins", "river", "road", "city"]);
    // "orbit" was a trip nothing was known about: its name may say more now
    expect([cover("orbit"), cover("orbit", "Kyoto in spring"), cover("mosque")]).toEqual(["hills", "pagoda", "mosque"]);
  });

  it("reads Firestore's REST answer", () => {
    const fields: Record<string, RestValue> = {
      v: { integerValue: "1" },
      name: { stringValue: "Goa" },
      startDate: { stringValue: "2026-12-20" },
      cover: { stringValue: "beach" },
      by: { stringValue: "Shiv" },
      updatedAt: { integerValue: "1766800000000" },
      days: {
        arrayValue: {
          values: [
            { mapValue: { fields: { title: { stringValue: "Arrive" }, stay: { stringValue: "Palolem" }, stops: { arrayValue: { values: [{ mapValue: { fields: { time: { stringValue: "10:00" }, place: { stringValue: "Airport" } } } }] } } } } },
            { mapValue: { fields: { title: { stringValue: "Beach" }, stops: { arrayValue: {} } } } },
          ],
        },
      },
    };
    expect(parseShared(fromRestFields(fields))).toEqual({
      v: 1,
      name: "Goa",
      startDate: "2026-12-20",
      cover: "coast",
      by: "Shiv",
      days: [
        { title: "Arrive", stay: "Palolem", stops: [{ time: "10:00", place: "Airport" }] },
        { title: "Beach", stops: [] },
      ],
      updatedAt: 1766800000000,
    });
    expect(fromRestFields(undefined)).toEqual({});
  });
});

describe("the link", () => {
  it("has an id of 24 random letters and digits (142 bits) that nobody can guess", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newShareId()));
    expect(ids.size).toBe(500);
    for (const id of ids) {
      expect(id).toHaveLength(24);
      expect(id).toMatch(SHARE_ID);
    }
    expect(24 * Math.log2(62)).toBeGreaterThan(128);
    // All 62 letters and digits turn up, about equally often
    const counts = new Map<string, number>();
    for (const ch of [...ids].join("")) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    expect(counts.size).toBe(62);
    const mean = (500 * 24) / 62;
    for (const n of counts.values()) expect(Math.abs(n - mean)).toBeLessThan(mean * 0.5);
  });

  it("makes the id from the random source alone, and refuses a broken one", () => {
    expect(newShareId((b) => b.fill(0))).toBe("A".repeat(24));
    expect(newShareId((b) => b.fill(61))).toBe("9".repeat(24));
    // Bytes that would favour some letters are skipped, not folded in
    let calls = 0;
    expect(newShareId((b) => b.fill(calls++ === 0 ? 250 : 1))).toBe("B".repeat(24));
    expect(() => newShareId((b) => b.fill(255))).toThrow();
  });

  it("keeps the id after the #, where servers never see it", () => {
    const id = newShareId();
    const link = shareLink(id);
    expect(link).toBe(`https://orbit-7ae96.web.app/t#${id}`);
    expect(new URL(link).pathname).toBe("/t");
    expect(new URL(link).search).toBe("");
    expect(shareLink(id, "ORB-GOA7K2M")).toBe(`https://orbit-7ae96.web.app/t#${id}/ORB-GOA7K2M`);
    expect(shareLink(id, "not a code")).toBe(link);
    expect(shareMessage("Goa", link)).toContain(`\n${link}`);
  });

  it("is read back from the address, with an invite when the visitor has one", () => {
    const id = "abcDEF123xyabcDEF123xyab";
    const at = (url: string) => {
      const u = new URL(url);
      return readShareLink({ pathname: u.pathname, search: u.search, hash: u.hash });
    };
    expect(at(shareLink(id))).toEqual({ id, invite: null });
    expect(at(shareLink(id, "ORB-GOA7K2M"))).toEqual({ id, invite: "ORB-GOA7K2M" });
    expect(at(`https://x.test/t#${id}/orb-goa7k2m`)).toEqual({ id, invite: "ORB-GOA7K2M" });
    expect(at(`https://x.test/t#${id}/<script>`)).toEqual({ id, invite: null });
    expect(at(`https://x.test/t/${id}`)).toEqual({ id, invite: null });
    expect(at(`https://x.test/t?k=${id}&join=ORB-GOA7K2M`)).toEqual({ id, invite: "ORB-GOA7K2M" });
    expect(at("https://x.test/t")).toBeNull();
    expect(at("https://x.test/t#short")).toBeNull();
    expect(at("https://x.test/t#../../trips/abc")).toBeNull();
    expect(at(`https://x.test/t#${id}%`)).toBeNull();
  });

  it("is for the people who run the trip", () => {
    const t = fullTrip();
    expect(canShareLink(t, "SECRETowneruid")).toBe(true);
    expect(canShareLink(t, "SECRETleaderuid")).toBe(true);
    expect(canShareLink(t, "SECRETashauid")).toBe(false);
    expect(canShareLink(t, "stranger")).toBe(false);
    expect(canShareLink(t, null)).toBe(false);
    // Someone who was a leader and has left the trip
    expect(canShareLink({ ...t, memberUserIds: ["SECRETowneruid"] }, "SECRETleaderuid")).toBe(false);
    // Among friends only the owner
    const friends = fullTrip({ agency: null });
    expect(canShareLink(friends, "SECRETowneruid")).toBe(true);
    expect(canShareLink(friends, "SECRETashauid")).toBe(false);
  });
});

describe("words on the page", () => {
  it("shows the dates with the year", () => {
    expect(sharedDates({ startDate: "2027-03-14", days: Array.from({ length: 14 }, () => ({ title: "", stops: [] })) })).toBe("Mar 14 – Mar 27, 2027");
    expect(sharedDates({ startDate: "2027-03-14", days: [{ title: "", stops: [] }] })).toBe("Mar 14, 2027");
    expect(sharedDates({ startDate: "", days: [] })).toBe("");
  });
});

describe("the invite, when the view-only link is on", () => {
  const ID = "Ab3dEf6hIj9kLm2nOp5qRs8t";
  const INVITE = "Join our private trip circle “Goa” on Orbit:\nhttps://orbit-7ae96.web.app/join/ORB-GOA7\n\nInvite code: ORB-GOA7";

  it("carries the link, with the invite code in it, under the invite", () => {
    const text = withPlanLink(INVITE, ID, "ORB-GOA7");
    expect(text.startsWith(INVITE)).toBe(true);
    expect(text).toContain("See the plan first, no sign-in:");
    expect(text.endsWith(shareLink(ID, "ORB-GOA7"))).toBe(true);
    expect(readShareLink({ pathname: "/t", search: "", hash: new URL(text.split("\n").pop()!).hash })).toEqual({ id: ID, invite: "ORB-GOA7" });
  });

  it("is the plain invite when the link is off, unknown or not a link id", () => {
    for (const off of [null, undefined, "", "not a link"]) expect(withPlanLink(INVITE, off, "ORB-GOA7")).toBe(INVITE);
  });

  describe("asking once whether the link is on", () => {
    const on: ShareState = { id: ID, byUid: "u1", at: 1 };

    it("takes an answer that comes at once, and stops listening", async () => {
      const stop = vi.fn();
      expect(await firstShare((cb) => (cb(on), stop), 1000)).toEqual(on);
      expect(stop).toHaveBeenCalledTimes(1);
      expect(await firstShare((cb) => (cb(null), stop), 1000)).toBeNull();
    });

    it("waits past 'not known yet' for the real answer", async () => {
      const stop = vi.fn();
      const answer = firstShare((cb) => {
        cb(undefined);
        setTimeout(() => cb(on), 5);
        return stop;
      }, 1000);
      expect(await answer).toEqual(on);
      expect(stop).toHaveBeenCalledTimes(1);
    });

    it("gives up after the wait, so the invite still goes out, without the link", async () => {
      vi.useFakeTimers();
      try {
        const stop = vi.fn();
        let late: (s: ShareState | null | undefined) => void = () => {};
        const answer = firstShare((cb) => ((late = cb), stop), 1200);
        await vi.advanceTimersByTimeAsync(1200);
        expect(await answer).toBeNull();
        expect(stop).toHaveBeenCalledTimes(1);
        // An answer after that changes nothing
        late(on);
        expect(stop).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
