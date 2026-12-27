import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, type Firestore } from "firebase/firestore";
import { getBytes, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FirestoreLocationStore } from "../lib/location/firestoreStore";
import type { SharedPosition } from "../lib/location/types";
import { PEOPLE_LIMIT } from "../lib/plans";
import { sharedView } from "../lib/shareLink";
import { fetchShared, sharedUrl } from "../lib/shareView";
import type { Trip } from "../lib/types";

/** What each person may read and change, checked against the real rules files. Run with `npm run test:rules`. */

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-orbit",
    firestore: { rules: readFileSync("firebase/firestore.rules", "utf8") },
    storage: { rules: readFileSync("firebase/storage.rules", "utf8") },
  });
});
afterAll(() => env?.cleanup());

const db = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const files = (uid: string) => env.authenticatedContext(uid).storage() as unknown as FirebaseStorage;
const T = (uid: string) => doc(db(uid), "trips/t");

const trip = (over: object = {}) => ({
  id: "t",
  name: "Goa",
  code: "ORB-GOA7K2M",
  ownerId: "owner",
  memberUserIds: ["owner", "asha", "ravi"],
  members: [
    { id: "m1", userId: "owner" },
    { id: "m2", userId: "asha" },
    { id: "m3", userId: "ravi" },
  ],
  days: [],
  plan: "free",
  joinPolicy: "open",
  updatedAt: 1,
  ...over,
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore() as unknown as Firestore;
    await setDoc(doc(f, "trips/t"), trip());
    await setDoc(doc(f, "trips/a"), trip({ id: "a", agency: { ownerId: "owner", name: "Sahyadri", leaders: ["ravi"] }, pay: { price: 100, currency: "INR", paid: {} } }));
    await setDoc(doc(f, "trips/a/tickets/d1"), { id: "d1", tripId: "a", forMemberId: "m2", forUid: "asha" });
    await setDoc(doc(f, "trips/a/tickets/d2"), { id: "d2", tripId: "a", forMemberId: "m9", forUid: null });
  });
});

describe("a trip", () => {
  it("is read by its members only", async () => {
    await assertSucceeds(getDoc(T("asha")));
    await assertFails(getDoc(T("stranger")));
  });
  it("any member edits the plan and the travellers", async () => {
    await assertSucceeds(updateDoc(T("asha"), { days: [{ title: "One", stops: [] }], name: "Goa 2027", updatedAt: 2 }));
    await assertFails(updateDoc(T("stranger"), { name: "Mine" }));
  });
  it("a member can leave, but can't take anyone else away or bring someone in", async () => {
    await assertFails(updateDoc(T("asha"), { memberUserIds: ["asha", "ravi"] })); // the owner
    await assertFails(updateDoc(T("asha"), { memberUserIds: ["owner", "asha"] })); // a friend
    await assertFails(updateDoc(T("asha"), { memberUserIds: ["owner", "asha", "ravi", "extra"] }));
    await assertSucceeds(updateDoc(T("asha"), { memberUserIds: ["owner", "ravi"], updatedAt: 2 }));
  });
  it("the owner can remove someone", async () => {
    await assertSucceeds(updateDoc(T("owner"), { memberUserIds: ["owner", "ravi"], updatedAt: 2 }));
  });
  it("nobody changes ownership, the invite code or the plan from a phone", async () => {
    for (const patch of [{ ownerId: "asha" }, { code: "ORB-X" }, { plan: "pro" }, { proUntil: 9e15 }, { proBy: "asha" }]) {
      await assertFails(updateDoc(T("asha"), patch));
      await assertFails(updateDoc(T("owner"), patch));
    }
  });
  it("who may join is the owner's choice", async () => {
    await assertFails(updateDoc(T("asha"), { joinPolicy: "approval" }));
    await assertSucceeds(updateDoc(T("owner"), { joinPolicy: "approval" }));
  });
  it("only the owner deletes it", async () => {
    await assertFails(deleteDoc(T("asha")));
    await assertSucceeds(deleteDoc(T("owner")));
  });
});

describe("an agency trip", () => {
  const A = (uid: string) => doc(db(uid), "trips/a");
  it("payments, messages and contacts belong to the people who run it", async () => {
    await assertFails(updateDoc(A("asha"), { pay: { price: 100, currency: "INR", paid: { m2: 100 } } }));
    await assertFails(updateDoc(A("asha"), { "agency.leaders": ["asha"] }));
    await assertFails(updateDoc(A("asha"), { updates: [] }));
    await assertSucceeds(updateDoc(A("ravi"), { pay: { price: 100, currency: "INR", paid: { m2: 100 } } }));
    await assertSucceeds(updateDoc(A("owner"), { "agency.leaders": [] }));
  });
  it("only the people who run it change the plan; a traveller can still fix their name and leave", async () => {
    const days = [{ title: "One", stops: [] }];
    await assertFails(updateDoc(A("asha"), { days, updatedAt: 2 }));
    await assertFails(updateDoc(A("asha"), { name: "Mine" }));
    await assertFails(updateDoc(A("asha"), { startDate: "2027-01-01" }));
    await assertSucceeds(updateDoc(A("ravi"), { days, updatedAt: 2 }));
    await assertSucceeds(updateDoc(A("owner"), { days: [], updatedAt: 3 }));
    await assertSucceeds(updateDoc(A("asha"), { members: [{ id: "m1", userId: "owner" }, { id: "m2", userId: "asha", name: "Asha" }], updatedAt: 4 }));
    await assertSucceeds(updateDoc(A("asha"), { memberUserIds: ["owner", "ravi"], updatedAt: 5 }));
  });
  it("buses and the head count are for the people who run it: a traveller can't tick anyone or move a bus", async () => {
    const groups = [{ id: "g1", name: "Bus A", kind: "bus", leader: "ravi", members: ["m2"] }];
    const rollCall = { label: "Hotel lobby", here: ["m2"], at: 2, by: "ravi", started: 2, counted: { g1: { by: "ravi", at: 2 } } };
    await assertFails(updateDoc(A("asha"), { groups, updatedAt: 2 }));
    await assertFails(updateDoc(A("asha"), { rollCall, updatedAt: 2 }));
    await assertSucceeds(updateDoc(A("owner"), { groups, updatedAt: 2 }));
    await assertSucceeds(updateDoc(A("ravi"), { rollCall, updatedAt: 3 }));
    await assertFails(updateDoc(A("asha"), { rollCall: { ...rollCall, here: [] }, updatedAt: 4 }));
  });
  it("travellers never read what others have paid", async () => {
    const pay = (uid: string) => doc(db(uid), "trips/a/private/pay");
    await assertSucceeds(setDoc(pay("owner"), { price: 100, currency: "INR", paid: { m2: 50 } }));
    await assertSucceeds(getDoc(pay("ravi")));
    await assertFails(getDoc(pay("asha")));
    await assertFails(getDocs(collection(db("asha"), "trips/a/private")));
    await assertFails(setDoc(pay("asha"), { price: 1 }));
    await assertFails(getDoc(pay("stranger")));
  });
  it("a traveller reads their own part of the payments and nobody else's; only the people who run the trip write it", async () => {
    const own = (uid: string, whose = "asha") => doc(db(uid), `trips/a/statements/${whose}`);
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore() as unknown as Firestore, "trips/a"), { memberUserIds: ["owner", "asha", "ravi", "meera"] }));
    const copy = { price: 100, currency: "INR", due: null, paid: { m2: 50 }, records: { r1: { id: "r1", memberId: "m2", amount: 50, date: "2027-01-05", method: "cash", at: 1 } }, how: { upi: "", link: "https://pay.example/x", bank: "" } };
    await assertSucceeds(setDoc(own("owner"), copy));
    await assertSucceeds(setDoc(own("ravi", "meera"), { ...copy, paid: {} }));
    await assertSucceeds(getDoc(own("asha")));
    await assertSucceeds(getDocs(collection(db("ravi"), "trips/a/statements")));
    await assertFails(getDoc(own("asha", "meera")));
    await assertFails(getDoc(own("meera")));
    await assertFails(getDocs(collection(db("asha"), "trips/a/statements")));
    await assertFails(setDoc(own("asha"), { ...copy, paid: { m2: 100 } }));
    await assertFails(updateDoc(own("asha"), { price: 1 }));
    await assertFails(deleteDoc(own("asha")));
    await assertFails(getDoc(own("stranger")));
    await assertSucceeds(deleteDoc(own("owner", "meera")));
  });
  it("a traveller's answers are read by them and the people who run the trip, and changed only by them", async () => {
    const f = (uid: string, whose = "asha") => doc(db(uid), `trips/a/feedback/${whose}`);
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore() as unknown as Firestore, "trips/a"), { memberUserIds: ["owner", "asha", "ravi", "meera"] }));
    await assertSucceeds(setDoc(f("asha"), { overall: 2 }));
    await assertSucceeds(getDoc(f("asha")));
    await assertSucceeds(getDocs(collection(db("ravi"), "trips/a/feedback")));
    await assertFails(getDoc(f("meera")));
    await assertFails(getDocs(collection(db("meera"), "trips/a/feedback")));
    await assertFails(setDoc(f("meera"), { overall: 5 }));
    await assertFails(setDoc(f("owner"), { overall: 5 }));
    await assertSucceeds(deleteDoc(f("owner")));
  });
  it("the people who run it move old records off the trip", async () => {
    await assertSucceeds(updateDoc(A("owner"), { pay: deleteField(), feedback: deleteField() }));
  });
  it("a ticket for one traveller is read by them and the people who run the trip", async () => {
    await assertSucceeds(getDoc(doc(db("asha"), "trips/a/tickets/d1")));
    await assertFails(getDoc(doc(db("asha"), "trips/a/tickets/d2")));
    await assertFails(getDocs(collection(db("asha"), "trips/a/tickets")));
    await assertSucceeds(getDocs(query(collection(db("asha"), "trips/a/tickets"), where("forUid", "==", "asha"))));
    await assertSucceeds(getDocs(collection(db("owner"), "trips/a/tickets")));
    await assertSucceeds(getDocs(collection(db("ravi"), "trips/a/tickets")));
    await assertFails(getDoc(doc(db("stranger"), "trips/a/tickets/d1")));
  });
  it("only the people who run the trip add tickets", async () => {
    await assertFails(setDoc(doc(db("asha"), "trips/a/tickets/d3"), { forUid: "asha" }));
    await assertSucceeds(setDoc(doc(db("ravi"), "trips/a/tickets/d3"), { forUid: "asha" }));
  });
  it("the ticket's file follows the same rule", async () => {
    const path = "trips/a/tickets/d1/doc-a-d1-x";
    await assertFails(uploadBytes(ref(files("asha"), path), new Uint8Array([1])));
    await assertSucceeds(uploadBytes(ref(files("owner"), path), new Uint8Array([1])));
    await assertSucceeds(getBytes(ref(files("asha"), path)));
    await assertSucceeds(getBytes(ref(files("ravi"), path)));
    await assertFails(getBytes(ref(files("stranger"), path)));
    const other = "trips/a/tickets/d2/doc-a-d2-x";
    await assertSucceeds(uploadBytes(ref(files("owner"), other), new Uint8Array([1])));
    await assertFails(getBytes(ref(files("asha"), other)));
  });
});

describe("creating a trip", () => {
  const fresh = (over: object = {}) => ({ ...trip({ id: "n", ownerId: "asha", memberUserIds: ["asha"], members: [] }), ...over });
  const slot = (data: object) => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, "tripSlots/n"), data));
  const N = (uid = "asha") => doc(db(uid), "trips/n");
  it("needs the slot the server reserved, with the plan it gave", async () => {
    await assertFails(setDoc(N(), fresh()));
    await slot({ uid: "asha", plan: "free" });
    await assertFails(setDoc(N(), fresh({ plan: "pro" })));
    await assertFails(setDoc(N("ravi"), fresh({ ownerId: "ravi", memberUserIds: ["ravi"] })));
    await assertSucceeds(setDoc(N(), fresh()));
  });
  it("a Pro trip carries exactly the end date the server gave", async () => {
    await slot({ uid: "asha", plan: "pro", proUntil: 100 });
    await assertFails(setDoc(N(), fresh({ plan: "pro" })));
    await assertFails(setDoc(N(), fresh({ plan: "pro", proUntil: 999 })));
    await assertSucceeds(setDoc(N(), fresh({ plan: "pro", proUntil: 100 })));
  });
  it("a client trip can't be made on an ordinary slot, nor the other way round", async () => {
    const agency = { ownerId: "asha", name: "Sahyadri" };
    await slot({ uid: "asha", plan: "free", terms: 2, agency: false });
    await assertFails(setDoc(N(), fresh())); // the terms have to come along
    await assertFails(setDoc(N(), fresh({ terms: 2, agency })));
    await assertFails(setDoc(N(), fresh({ terms: 2, big: true })));
    await assertSucceeds(setDoc(N(), fresh({ terms: 2 })));
    await env.withSecurityRulesDisabled((c) => deleteDoc(doc(c.firestore() as unknown as Firestore, "trips/n")));
    await slot({ uid: "asha", plan: "pass", big: true, terms: 2, agency: true });
    await assertSucceeds(setDoc(N(), fresh({ plan: "pass", big: true, terms: 2, agency })));
  });
  it("an app from before paid plans can still create one for now", async () => {
    const { plan: _plan, ...old } = fresh();
    await assertSucceeds(setDoc(N(), old));
  });
});

describe("photo limits", () => {
  const admin = (fn: (f: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async (c) => void (await fn(c.firestore() as unknown as Firestore)));
  const set = (over: object, count: number) =>
    admin(async (f) => {
      await setDoc(doc(f, "trips/t"), trip({ terms: 2, ...over }));
      await setDoc(doc(f, "trips/t/meta/photos"), { count });
    });
  const add = (id = "p1", over: object = { v: 2 }) => setDoc(doc(db("asha"), `trips/t/photos/${id}`), { id, ...over });
  it("a free trip takes 30, an unlocked one 200, Pro 1,500", async () => {
    for (const [over, limit] of [[{}, 30], [{ plan: "pass" }, 200], [{ plan: "pro", proUntil: 9e15 }, 1500], [{ plan: "pro", proUntil: 5 }, 30]] as const) {
      await set(over, limit - 1);
      await assertSucceeds(add(`ok${limit}`));
      await set(over, limit);
      await assertFails(add(`no${limit}`));
    }
  });
  it("Pro counts all of the person's trips together", async () => {
    await set({ plan: "pro", proUntil: 9e15 }, 10);
    await admin((f) => setDoc(doc(f, "entitlements/owner"), { proPhotos: 1500 }));
    await assertFails(add());
  });
  it("more people than a trip covers need a Big Group Pass to share more, and that pass has its own limit", async () => {
    const group = (n: number) => ["owner", "asha", ...Array.from({ length: n - 2 }, (_, i) => `p${i}`)];
    await set({ memberUserIds: group(PEOPLE_LIMIT.normal), plan: "pass" }, 0);
    await assertSucceeds(add("at"));
    await set({ memberUserIds: group(PEOPLE_LIMIT.normal + 1), plan: "pass" }, 0);
    await assertFails(add());
    await set({ memberUserIds: group(PEOPLE_LIMIT.normal + 1), plan: "pass", big: true }, 0);
    await assertSucceeds(add());
    await set({ memberUserIds: group(PEOPLE_LIMIT.big), plan: "pass", big: true }, 0);
    await assertSucceeds(add("full"));
    await set({ memberUserIds: group(PEOPLE_LIMIT.big + 1), plan: "pass", big: true }, 0);
    await assertFails(add("over"));
  });
  it("earlier trips have no limit, and older apps still send for now", async () => {
    await admin((f) => setDoc(doc(f, "trips/t/meta/photos"), { count: 900 }));
    await assertSucceeds(add());
    await set({}, 30);
    await assertSucceeds(add("old", {}));
  });
  it("likes and captions work on a full trip; the count and the terms are the server's", async () => {
    await set({}, 30);
    await admin((f) => setDoc(doc(f, "trips/t/photos/p"), { id: "p" }));
    await assertSucceeds(updateDoc(doc(db("ravi"), "trips/t/photos/p"), { favBy: ["ravi"] }));
    await assertFails(setDoc(doc(db("asha"), "trips/t/meta/photos"), { count: 0 }));
    for (const patch of [{ terms: 1 }, { big: true }, { keepUntil: 9e15 }, { agency: { ownerId: "owner", name: "X" } }]) await assertFails(updateDoc(T("owner"), patch));
  });
  it("downloads only count up", async () => {
    const d = doc(db("asha"), "trips/t/meta/downloads");
    await assertSucceeds(setDoc(d, { count: 2, bytes: 100 }));
    await assertSucceeds(setDoc(d, { count: 3, bytes: 150 }));
    await assertFails(setDoc(d, { count: 1, bytes: 0 }));
  });
  it("a photo file is at most 15 MB", async () => {
    await assertFails(uploadBytes(ref(files("asha"), "trips/t/files/photo-t-p1-o"), new Uint8Array(15 * 1024 * 1024)));
    await assertSucceeds(uploadBytes(ref(files("asha"), "trips/t/files/photo-t-p1-o"), new Uint8Array([1])));
  });
});

describe("after the date older apps stop working", () => {
  let late: RulesTestEnvironment;
  beforeAll(async () => {
    const past = (f: string) => readFileSync(f, "utf8").replaceAll("timestamp.date(2027, 2, 15)", "timestamp.date(2020, 1, 1)");
    late = await initializeTestEnvironment({ projectId: "demo-orbit", firestore: { rules: past("firebase/firestore.rules") }, storage: { rules: past("firebase/storage.rules") } });
  });
  afterAll(async () => {
    await late?.cleanup();
    // The emulator keeps the last rules it was given
    env = await initializeTestEnvironment({ projectId: "demo-orbit", firestore: { rules: readFileSync("firebase/firestore.rules", "utf8") }, storage: { rules: readFileSync("firebase/storage.rules", "utf8") } });
  });
  it("limits hold for every photo, and a file needs its photo's record", async () => {
    const f = late.authenticatedContext("asha").firestore() as unknown as Firestore;
    const s = late.authenticatedContext("asha").storage() as unknown as FirebaseStorage;
    await late.withSecurityRulesDisabled(async (c) => {
      const a = c.firestore() as unknown as Firestore;
      await setDoc(doc(a, "trips/t"), trip({ terms: 2 }));
      await setDoc(doc(a, "trips/t/meta/photos"), { count: 30 });
      await setDoc(doc(a, "trips/t/photos/p1"), { id: "p1" });
    });
    await assertFails(setDoc(doc(f, "trips/t/photos/p2"), { id: "p2" }));
    await assertFails(uploadBytes(ref(s, "trips/t/files/photo-t-p2"), new Uint8Array([1])));
    await assertSucceeds(uploadBytes(ref(s, "trips/t/files/photo-t-p1-t"), new Uint8Array([1])));
    await assertSucceeds(uploadBytes(ref(s, "trips/t/files/doc-t-x-1"), new Uint8Array([1])));
    await assertFails(updateDoc(doc(f, "trips/a"), { pay: { price: 1 } }));
  });
});

describe("phone location", () => {
  const HOUR = 3_600_000;
  const spot = (uid: string, over: object = {}) => ({ uid, lat: 26.9239, lng: 75.8267, acc: 12, age: 2000, at: serverTimestamp(), until: Timestamp.fromMillis(Date.now() + 6 * HOUR), day: "2027-01-12", ...over });
  const P = (as: string, whose = as, tripId = "a") => doc(db(as), `trips/${tripId}/positions/${whose}`);
  const B = (as: string, whose = as, tripId = "a") => doc(db(as), `trips/${tripId}/beacons/${whose}`);
  const soon = () => Timestamp.fromMillis(Date.now() + 5 * 60_000);
  const put = (path: string, data: object) => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, path), data));

  it("a traveller writes only their own position", async () => {
    await assertSucceeds(setDoc(P("asha"), spot("asha")));
    await assertFails(setDoc(P("asha", "meera"), spot("meera")));
    await assertFails(setDoc(P("asha", "meera"), spot("asha")));
    await assertFails(setDoc(P("ravi", "asha"), spot("asha"))); // not even the leader writes it for them
    await assertFails(setDoc(P("stranger"), spot("stranger")));
    await assertFails(updateDoc(P("owner", "asha"), { lat: 1, at: serverTimestamp() }));
  });
  it("only the people who run the trip read it: never another traveller", async () => {
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore() as unknown as Firestore, "trips/a"), { memberUserIds: ["owner", "asha", "ravi", "meera"] }));
    await assertSucceeds(setDoc(P("asha"), spot("asha")));
    await assertSucceeds(getDoc(P("ravi", "asha"))); // tour leader
    await assertSucceeds(getDoc(P("owner", "asha"))); // the agency
    await assertSucceeds(getDoc(P("asha"))); // their own
    await assertFails(getDoc(P("meera", "asha")));
    await assertFails(getDoc(P("stranger", "asha")));
    const live = (uid: string) => query(collection(db(uid), "trips/a/positions"), where("until", ">", soon()));
    expect((await assertSucceeds(getDocs(live("ravi")))).size).toBe(1);
    await assertFails(getDocs(live("meera")));
    await assertFails(getDocs(live("asha")));
    await assertFails(getDocs(live("stranger")));
    // On a friends' trip the organiser is the owner
    await assertSucceeds(setDoc(P("asha", "asha", "t"), spot("asha")));
    await assertSucceeds(getDoc(P("owner", "asha", "t")));
    await assertFails(getDoc(P("ravi", "asha", "t")));
  });
  it("only the latest position is kept: a new one replaces the old, and nothing else can be stored with it", async () => {
    await assertSucceeds(setDoc(P("asha"), spot("asha")));
    await assertSucceeds(updateDoc(P("asha"), { lat: 26.93, lng: 75.83, acc: 8, age: 0, at: serverTimestamp() }));
    const now = await assertSucceeds(getDoc(P("ravi", "asha")));
    expect(now.data()?.lat).toBe(26.93);
    expect((await assertSucceeds(getDocs(query(collection(db("ravi"), "trips/a/positions"), where("until", ">", soon()))))).size).toBe(1);
    await assertFails(setDoc(P("asha"), spot("asha", { trail: [{ lat: 1, lng: 1 }] })));
    await assertFails(setDoc(P("asha"), spot("asha", { kind: "leader" })));
    await assertFails(setDoc(doc(db("asha"), "trips/a/positions/asha/history/1"), spot("asha")));
  });
  it("a position needs its accuracy, the server's time and an end within a day", async () => {
    const { acc: _acc, ...noAccuracy } = spot("asha");
    await assertFails(setDoc(P("asha"), noAccuracy));
    await assertFails(setDoc(P("asha"), spot("asha", { acc: 0 })));
    await assertFails(setDoc(P("asha"), spot("asha", { lat: 200 })));
    await assertFails(setDoc(P("asha"), spot("asha", { at: Timestamp.fromMillis(Date.now() - HOUR) }))); // a made-up time
    await assertFails(setDoc(P("asha"), spot("asha", { until: Timestamp.fromMillis(Date.now() + 48 * HOUR) })));
    await assertFails(setDoc(P("asha"), spot("asha", { until: Timestamp.fromMillis(Date.now() - 1000) })));
    await assertFails(setDoc(P("asha"), spot("asha", { until: Date.now() + HOUR })));
  });
  it("after the day ends nobody reads it", async () => {
    const old = { ...spot("asha"), at: Timestamp.fromMillis(Date.now() - 10 * HOUR), until: Timestamp.fromMillis(Date.now() - 1000) };
    await put("trips/a/positions/asha", old);
    await assertFails(getDoc(P("ravi", "asha")));
    await assertFails(getDoc(P("owner", "asha")));
    // A list must ask only for positions still in their day, so an ended one can't come back with it
    await assertFails(getDocs(collection(db("ravi"), "trips/a/positions")));
    await assertFails(getDocs(query(collection(db("ravi"), "trips/a/positions"), where("until", ">", Timestamp.fromMillis(Date.now() - HOUR)))));
    expect((await assertSucceeds(getDocs(query(collection(db("ravi"), "trips/a/positions"), where("until", ">", soon()))))).size).toBe(0);
  });
  it("is deleted by its owner at any time, and by the people who run the trip when they end the day", async () => {
    await assertSucceeds(setDoc(P("asha"), spot("asha")));
    await assertFails(deleteDoc(P("stranger", "asha")));
    await assertSucceeds(deleteDoc(P("asha")));
    await assertSucceeds(setDoc(P("asha"), spot("asha")));
    await assertSucceeds(deleteDoc(P("ravi", "asha")));
    // Once it is gone an update fails, which is how the traveller's phone learns the day was ended
    await assertFails(updateDoc(P("asha"), { lat: 26.93, at: serverTimestamp() }));
    // …by looking: their own missing record reads as "nothing here"; anyone else's is refused
    expect((await assertSucceeds(getDoc(P("asha")))).exists()).toBe(false);
    await assertFails(getDoc(P("stranger", "asha")));
    // Someone who has left the trip can still take theirs away
    await put("trips/a/positions/gone", spot("gone", { at: Timestamp.now() }));
    await assertSucceeds(deleteDoc(P("gone")));
  });
  it("the leader's or the bus's position is written by the people who run the trip and read by everyone on it", async () => {
    await assertSucceeds(setDoc(B("ravi"), spot("ravi", { kind: "bus" })));
    await assertSucceeds(setDoc(B("owner"), spot("owner", { kind: "leader" })));
    await assertFails(setDoc(B("asha"), spot("asha", { kind: "leader" }))); // a traveller
    await assertFails(setDoc(B("owner", "ravi"), spot("ravi", { kind: "leader" }))); // someone else's
    await assertFails(setDoc(B("ravi"), spot("ravi"))); // must say whose it is
    await assertSucceeds(getDoc(B("asha", "ravi")));
    expect((await assertSucceeds(getDocs(query(collection(db("asha"), "trips/a/beacons"), where("until", ">", soon()))))).size).toBe(2);
    await assertFails(getDoc(B("stranger", "ravi")));
    await assertFails(getDocs(query(collection(db("stranger"), "trips/a/beacons"), where("until", ">", soon()))));
    await put("trips/a/beacons/ravi", { ...spot("ravi", { kind: "bus" }), at: Timestamp.now(), until: Timestamp.fromMillis(Date.now() - 1000) });
    await assertFails(getDoc(B("asha", "ravi")));
    await assertSucceeds(deleteDoc(B("ravi")));
  });
});

describe("phone location, through the app's own store", () => {
  const store = (uid: string) => {
    const mine = db(uid);
    return new FirestoreLocationStore(() => mine);
  };
  const key = (uid: string, audience: "leader" | "group" = "leader") => ({ tripId: "a", uid, audience });
  const pos = (over: object = {}) => ({ lat: 26.9239, lng: 75.8267, accuracy: 12.4, fixAge: 1500, until: Date.now() + 6 * 3_600_000, day: "2027-01-12", ...over });
  /** The first list a listener gets that satisfies `ok`, or the error it got instead */
  const first = (listen: (cb: (l: SharedPosition[]) => void, err: (e: unknown) => void) => () => void, ok: (l: SharedPosition[]) => boolean = () => true) =>
    new Promise<SharedPosition[]>((resolve, reject) => {
      const off = listen(
        (l) => ok(l) && (setTimeout(() => off(), 0), resolve(l)),
        (e) => reject(e),
      );
    });

  it("a traveller starts, moves and stops; the leader sees one position with the server's time", async () => {
    const asha = store("asha");
    expect(await asha.send(key("asha"), pos())).toBe("gone"); // nothing to update before starting
    expect(await asha.start(key("asha"), pos())).toBe("ok");
    expect(await asha.send(key("asha"), pos({ lat: 26.93, accuracy: 8, fixAge: 0 }))).toBe("ok");
    const seen = await first((cb, err) => store("ravi").listenPositions("a", cb, err), (l) => l.length > 0);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ uid: "asha", lat: 26.93, accuracy: 8, fixAge: 0, day: "2027-01-12" });
    expect(Math.abs(seen[0].sentAt - Date.now())).toBeLessThan(60_000);
    await asha.stop(key("asha"));
    expect((await first((cb, err) => store("ravi").listenPositions("a", cb, err))).length).toBe(0);
  });
  it("another traveller's list is refused, not empty", async () => {
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore() as unknown as Firestore, "trips/a"), { memberUserIds: ["owner", "asha", "ravi", "meera"] }));
    await store("asha").start(key("asha"), pos());
    await expect(first((cb, err) => store("meera").listenPositions("a", cb, err))).rejects.toMatchObject({ code: "permission-denied" });
  });
  it("the leader ends the day: positions are deleted and the traveller's next update says so", async () => {
    await store("asha").start(key("asha"), pos());
    await store("ravi").clearPositions("a");
    expect(await store("asha").send(key("asha"), pos())).toBe("gone");
  });
  it("after the day's end the server refuses the update", async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore() as unknown as Firestore, "trips/a/positions/asha"), { uid: "asha", lat: 1, lng: 1, acc: 5, age: 0, at: Timestamp.now(), until: Timestamp.fromMillis(Date.now() - 1000), day: "2027-01-11" }));
    expect(await store("asha").send(key("asha"), pos())).toBe("refused");
    expect(await store("asha").start(key("asha"), pos({ until: Date.now() + 72 * 3_600_000 }))).toBe("refused");
  });
  it("a traveller can't show a position to the group; the leader can, as the leader or the bus", async () => {
    expect(await store("asha").start(key("asha", "group"), pos({ kind: "leader" }))).toBe("refused");
    expect(await store("ravi").start(key("ravi", "group"), pos({ kind: "bus" }))).toBe("ok");
    const seen = await first((cb, err) => store("asha").listenBeacons("a", cb, err), (l) => l.length > 0);
    expect(seen[0]).toMatchObject({ uid: "ravi", kind: "bus" });
  });
});

describe("private things", () => {
  it("the Vault's private documents stay with their owner", async () => {
    await assertSucceeds(setDoc(doc(db("asha"), "users/asha/tripDocs/p"), { tripId: "t" }));
    await assertFails(getDoc(doc(db("ravi"), "users/asha/tripDocs/p")));
  });
  it("nobody reads or writes plans, slots and purchases from a phone", async () => {
    await assertFails(setDoc(doc(db("asha"), "entitlements/asha"), { passCredits: 99 }));
    await assertFails(getDoc(doc(db("asha"), "tripSlots/t")));
    await assertSucceeds(getDoc(doc(db("asha"), "entitlements/asha")));
  });
});

describe("a view-only link", () => {
  const LINK = "Xk3mQ9vT2bLp7RzW4cYh8NdA";
  const OTHER = "Zz9mQ9vT2bLp7RzW4cYh8NdB";
  const plan = {
    id: "t",
    name: "Goa",
    code: "ORB-GOA7K2M",
    startDate: "2026-12-20",
    days: [{ title: "Arrive", stay: "Palolem", stops: [{ id: "s1", time: "10:00", place: "Airport", note: "Asha lands at 9, call 5550100" }] }],
    theme: "ocean",
    ownerId: "owner",
    memberUserIds: ["owner", "asha", "ravi"],
    members: [{ id: "m1", name: "Shiv Kumar", color: "indigo", userId: "owner", role: "owner", upiId: "shiv@upi" }],
    createdAt: 1,
    updatedAt: 1,
  } as Trip;
  const copy = sharedView(plan, 1766800000000);
  const anyone = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
  /** The address the public page reads, on the emulator: a plain request with no sign-in and no SDK. */
  const rest = () => {
    const { host, port } = env.emulators.firestore!;
    return `http://${host}:${port}/v1/projects/demo-orbit/databases/(default)/documents`;
  };

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore() as unknown as Firestore;
      await setDoc(doc(f, `sharedTrips/${LINK}`), copy);
      await setDoc(doc(f, `sharedTrips/${OTHER}`), { ...copy, name: "Someone else's trip" });
      await setDoc(doc(f, "tripShares/t"), { id: LINK, byUid: "owner", at: 1 });
      await setDoc(doc(f, "tripShares/a"), { id: OTHER, byUid: "ravi", at: 1 });
    });
  });

  it("opens for anyone who has it, signed in or not", async () => {
    const snap = await assertSucceeds(getDoc(doc(anyone(), `sharedTrips/${LINK}`)));
    expect(snap.data()).toEqual(copy);
    await assertSucceeds(getDoc(doc(db("stranger"), `sharedTrips/${LINK}`)));
  });
  it("can't be found without its id: nobody lists or searches the copies", async () => {
    for (const f of [anyone(), db("stranger"), db("owner")]) {
      await assertFails(getDocs(collection(f, "sharedTrips")));
      await assertFails(getDocs(query(collection(f, "sharedTrips"), where("name", "==", "Goa"))));
    }
    // A wrong id finds nothing, and says nothing about which ids exist
    const miss = await assertSucceeds(getDoc(doc(anyone(), "sharedTrips/Aa1mQ9vT2bLp7RzW4cYh8NdC")));
    expect(miss.exists()).toBe(false);
  });
  it("is written by the server only: not by the owner, a traveller or a visitor", async () => {
    for (const f of [anyone(), db("stranger"), db("asha"), db("owner")]) {
      await assertFails(setDoc(doc(f, `sharedTrips/${LINK}`), { ...copy, name: "Changed" }));
      await assertFails(updateDoc(doc(f, `sharedTrips/${LINK}`), { name: "Changed" }));
      await assertFails(deleteDoc(doc(f, `sharedTrips/${LINK}`)));
      await assertFails(setDoc(doc(f, "sharedTrips/Bb1mQ9vT2bLp7RzW4cYh8NdD"), copy));
    }
  });
  it("opens nothing else: the trip and everything in it stay closed to a visitor", async () => {
    await assertFails(getDoc(doc(anyone(), "trips/t")));
    await assertFails(getDocs(collection(anyone(), "trips")));
    for (const sub of ["photos", "expenses", "payments", "docs", "tickets", "private", "feedback", "statements", "meta"]) await assertFails(getDocs(collection(anyone(), `trips/t/${sub}`)));
    await assertFails(getDoc(doc(anyone(), "users/owner")));
    await assertFails(getDoc(doc(anyone(), "inviteCodes/ORB-GOA7K2M")));
    await assertFails(getDoc(doc(anyone(), "tripShares/t")));
  });
  it("which link is on is for the people who run the trip", async () => {
    await assertSucceeds(getDoc(doc(db("owner"), "tripShares/t")));
    await assertFails(getDoc(doc(db("asha"), "tripShares/t"))); // a friend on the trip
    await assertFails(getDoc(doc(db("stranger"), "tripShares/t")));
    // A client trip: the agency and its tour leader, not the travellers
    await assertSucceeds(getDoc(doc(db("owner"), "tripShares/a")));
    await assertSucceeds(getDoc(doc(db("ravi"), "tripShares/a")));
    await assertFails(getDoc(doc(db("asha"), "tripShares/a")));
    // A trip with no link: the owner hears "nothing here", everyone else is refused
    await env.withSecurityRulesDisabled((c) => deleteDoc(doc(c.firestore() as unknown as Firestore, "tripShares/t")));
    const none = await assertSucceeds(getDoc(doc(db("owner"), "tripShares/t")));
    expect(none.exists()).toBe(false);
    await assertFails(getDoc(doc(db("asha"), "tripShares/t")));
    for (const f of [db("owner"), db("ravi"), anyone()]) await assertFails(getDocs(collection(f, "tripShares")));
  });
  it("turning it on and off goes through the server, even for the owner", async () => {
    for (const uid of ["owner", "ravi", "asha", "stranger"]) {
      await assertFails(setDoc(doc(db(uid), "tripShares/t"), { id: OTHER, byUid: uid, at: 2 }));
      await assertFails(deleteDoc(doc(db(uid), "tripShares/t")));
      await assertFails(setDoc(doc(db(uid), "tripShares/n"), { id: OTHER, byUid: uid, at: 2 }));
    }
  });
  it("the public page's own request works with no sign-in, and gets only the copy", async () => {
    expect(await fetchShared(LINK, rest())).toEqual(copy);
    // What comes over the wire holds none of the trip's private parts
    const raw = await (await fetch(sharedUrl(LINK, rest()))).text();
    for (const leak of ["Asha", "5550100", "Kumar", "upi", "ORB-", "owner", "memberUserIds", "note"]) expect(raw, leak).not.toContain(leak);
    // Turned off (deleted): the page hears "no such link"
    await env.withSecurityRulesDisabled((c) => deleteDoc(doc(c.firestore() as unknown as Firestore, `sharedTrips/${LINK}`)));
    expect(await fetchShared(LINK, rest())).toBeNull();
    // The same plain request can't list the copies or read the trip
    expect((await fetch(`${rest()}/sharedTrips`)).status).toBe(403);
    expect((await fetch(`${rest()}/trips/t`)).status).toBe(403);
    expect((await fetch(`${rest()}/tripShares/t`)).status).toBe(403);
  });
});
