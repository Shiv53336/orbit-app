import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, type Firestore } from "firebase/firestore";
import { getBytes, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FirestoreLocationStore } from "../lib/location/firestoreStore";
import type { SharedPosition } from "../lib/location/types";
import { CloudSafety } from "../lib/safetyFile/cloud";
import { ANSWERS, FORM, INK } from "../lib/safetyFile/fixtures";
import { newIncident } from "../lib/safetyFile/incidents";
import { keepRoll } from "../lib/safetyFile/rolls";
import { signForm } from "../lib/safetyFile/signed";
import { PEOPLE_LIMIT } from "../lib/plans";
import { staffLineId } from "../lib/repo/staffLines";
import type { SafetyData } from "../lib/safetyFile/types";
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
  it("a member changes their own row and names nobody joined as, never another person's row or UPI ID", async () => {
    const [m1, m2, m3] = trip().members;
    // Ravi's UPI ID, his row, his account: not Asha's to change (settle-up pays whoever's UPI ID is on the row)
    await assertFails(updateDoc(T("asha"), { members: [m1, m2, { ...m3, upiId: "asha@upi" }], updatedAt: 2 }));
    await assertFails(updateDoc(T("asha"), { members: [m1, m2], updatedAt: 2 }));
    await assertFails(updateDoc(T("asha"), { members: [m1, m2, { ...m3, userId: null }], updatedAt: 2 }));
    // Her own name and UPI ID
    const mine = { ...m2, name: "Asha K", upiId: "asha@upi" };
    await assertSucceeds(updateDoc(T("asha"), { members: [m1, mine, m3], updatedAt: 2 }));
    // A new name on the list, and renaming it; but no UPI ID of her choosing on a name with no account
    const meera = { id: "m9", name: "Meera", userId: null };
    await assertSucceeds(updateDoc(T("asha"), { members: [m1, mine, m3, meera], updatedAt: 3 }));
    await assertSucceeds(updateDoc(T("asha"), { members: [m1, mine, m3, { ...meera, name: "Meera S" }], updatedAt: 4 }));
    await assertFails(updateDoc(T("asha"), { members: [m1, mine, m3, { ...meera, name: "Meera S", upiId: "asha@upi" }], updatedAt: 5 }));
    await assertFails(updateDoc(T("asha"), { members: [m1, mine, m3, { ...meera, name: "Meera S" }, { id: "m10", name: "Ravi", userId: "ravi", upiId: "asha@upi" }], updatedAt: 5 }));
    // Leaving clears her own row
    await assertSucceeds(updateDoc(T("asha"), { members: [m1, { ...mine, userId: null, upiId: null }, m3, { ...meera, name: "Meera S" }], memberUserIds: ["owner", "ravi"], updatedAt: 6 }));
    // The owner still manages everyone
    await assertSucceeds(updateDoc(T("owner"), { members: [m1, { ...m3, name: "Ravi P" }], updatedAt: 7 }));
  });
  it("who was removed is the owner's list: a member can't clear it to let someone back in", async () => {
    await assertSucceeds(updateDoc(T("owner"), { memberUserIds: ["owner", "asha"], removed: ["ravi"], updatedAt: 2 }));
    await assertFails(updateDoc(T("asha"), { removed: [], updatedAt: 3 }));
    await assertFails(updateDoc(T("asha"), { removed: ["ravi", "owner"], updatedAt: 3 }));
  });
  it("nobody reads or writes the count of invite codes someone has tried", async () => {
    await assertFails(getDoc(doc(db("asha"), "rateLimits/lookup_x")));
    await assertFails(setDoc(doc(db("asha"), "rateLimits/lookup_x"), { start: 0, count: 0 }));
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

describe("someone who may only look at a friends' trip", () => {
  it("is named by the organiser alone", async () => {
    await assertFails(updateDoc(T("asha"), { lookers: ["ravi"], updatedAt: 2 }));
    await assertSucceeds(updateDoc(T("owner"), { lookers: ["asha"], updatedAt: 2 }));
    // and can't take themselves off
    await assertFails(updateDoc(T("asha"), { lookers: [], updatedAt: 3 }));
  });
  it("can't change the plan, can change their own row and leave, and the others go on as before", async () => {
    await updateDoc(T("owner"), { lookers: ["asha"], updatedAt: 2 });
    await assertSucceeds(getDoc(T("asha")));
    await assertFails(updateDoc(T("asha"), { days: [{ title: "Mine", stops: [] }], updatedAt: 3 }));
    await assertFails(updateDoc(T("asha"), { name: "Mine", updatedAt: 3 }));
    await assertSucceeds(updateDoc(T("ravi"), { days: [{ title: "One", stops: [] }], updatedAt: 3 }));
    await assertSucceeds(setDoc(doc(db("asha"), "trips/t/expenses/e1"), { id: "e1" }));
    await assertSucceeds(updateDoc(T("asha"), { members: [{ id: "m1", userId: "owner" }, { id: "m2", userId: null }, { id: "m3", userId: "ravi" }], memberUserIds: ["owner", "ravi"], updatedAt: 4 }));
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
    await assertSucceeds(updateDoc(A("asha"), { members: [{ id: "m1", userId: "owner" }, { id: "m2", userId: "asha", name: "Asha" }, { id: "m3", userId: "ravi" }], updatedAt: 4 }));
    await assertSucceeds(updateDoc(A("asha"), { memberUserIds: ["owner", "ravi"], updatedAt: 5 }));
  });
  it("only the people who run it set the meeting point; every traveller reads it", async () => {
    const meetingPoints = [{ id: "p1", day: 1, name: "Gate 2 parking", coords: { lat: 26.98, lng: 75.85 }, leavesAt: "17:30", by: "ravi", at: 1 }];
    await assertFails(updateDoc(A("asha"), { meetingPoints, updatedAt: 2 }));
    await assertFails(updateDoc(A("stranger"), { meetingPoints }));
    await assertSucceeds(updateDoc(A("ravi"), { meetingPoints, updatedAt: 2 })); // a tour leader
    await assertSucceeds(updateDoc(A("owner"), { meetingPoints: [], updatedAt: 3 }));
    await assertSucceeds(getDoc(A("asha")));
    await assertFails(updateDoc(A("asha"), { meetingPoints: deleteField() }));
    // Friends plan together: on their trip anyone on it may set one
    await assertSucceeds(updateDoc(T("asha"), { meetingPoints, updatedAt: 2 }));
    await assertFails(updateDoc(T("stranger"), { meetingPoints }));
  });
  it("a traveller changes only their own row on the list: not a name, a place or an account of anyone else's", async () => {
    const big = Array.from({ length: 147 }, (_, i) => ({ id: `x${i}`, name: `Traveller ${i}`, color: "indigo", userId: null, role: "member" }));
    const rows = [{ id: "m1", name: "Office", userId: "owner", role: "owner" }, ...big, { id: "m2", name: "Asha", userId: "asha", role: "member" }, { id: "m3", name: "Ravi", userId: "ravi", role: "member" }];
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore() as unknown as Firestore, "trips/a"), { members: rows }));
    const to = (fn: (r: (typeof rows)[number]) => object) => ({ members: rows.map((r) => ({ ...r, ...fn(r) })), updatedAt: 9 });
    await assertFails(updateDoc(A("asha"), to((r) => (r.id === "x5" ? { name: "Someone Else" } : {}))));
    await assertFails(updateDoc(A("asha"), { members: rows.filter((r) => r.id !== "x5"), updatedAt: 9 }));
    await assertFails(updateDoc(A("asha"), { members: [...rows, { id: "x999", name: "Extra", color: "indigo", userId: null, role: "member" }], updatedAt: 9 }));
    // Standing on another person's row would bring that person's payments to this phone
    await assertFails(updateDoc(A("asha"), to((r) => (r.id === "x5" ? { userId: "asha" } : r.id === "m2" ? { userId: null } : {}))));
    await assertFails(updateDoc(A("asha"), to((r) => (r.id === "x5" ? { userId: "asha" } : {}))));
    await assertFails(updateDoc(A("asha"), to((r) => (r.id === "m2" ? { id: "x5" } : r.id === "x5" ? { id: "m2" } : {}))));
    await assertFails(updateDoc(A("asha"), to((r) => (r.id === "m2" ? { role: "owner" } : {}))));
    await assertFails(updateDoc(A("asha"), to((r) => (r.id === "m2" ? { userId: "ravi" } : {}))));
    // `was` says which forms signed for a name are theirs: the organiser sets it when linking
    await assertFails(updateDoc(A("asha"), to((r) => (r.id === "m2" ? { was: ["x5"] } : {}))));
    // Their own name and UPI ID, whatever order the phone sends the list in; and leaving
    await assertSucceeds(updateDoc(A("asha"), to((r) => (r.id === "m2" ? { name: "Asha Kulkarni", upiId: "asha@upi" } : {}))));
    await assertSucceeds(updateDoc(A("asha"), { members: [...rows].reverse(), updatedAt: 9 }));
    await assertSucceeds(updateDoc(A("asha"), { ...to((r) => (r.id === "m2" ? { userId: null } : {})), memberUserIds: ["owner", "ravi"] }));
    // The people who run the trip keep the whole list
    await assertSucceeds(updateDoc(A("ravi"), { members: rows.slice(0, 20), updatedAt: 9 }));
    // Friends go on editing the list together on their own trip
    await assertSucceeds(updateDoc(T("asha"), { members: [{ id: "m1", userId: "owner" }, { id: "m2", userId: "asha" }, { id: "m3", userId: "ravi" }, { id: "m4", name: "Tara", userId: null }] }));
  });
  it("a tour leader can't take over the agency's trip or name other leaders, but can step down", async () => {
    await assertFails(updateDoc(A("ravi"), { "agency.ownerId": "ravi" }));
    await assertFails(updateDoc(A("ravi"), { agency: null }));
    await assertFails(updateDoc(A("ravi"), { "agency.leaders": ["ravi", "asha"] }));
    await assertSucceeds(updateDoc(A("owner"), { "agency.leaders": ["ravi", "asha"] }));
    // Leaving takes their standing with it (lib/members.ts withoutMemberAccess)
    await assertSucceeds(updateDoc(A("ravi"), { "agency.leaders": ["asha"], members: [{ id: "m1", userId: "owner" }, { id: "m2", userId: "asha" }, { id: "m3", userId: null }], memberUserIds: ["owner", "asha"] }));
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
  it("a list line for the agency's own people is kept where travellers can't read it", async () => {
    const line = { id: "x1", tripId: "a", group: "Before leaving", text: "Print rooming list", done: false, staff: true, createdAt: 1, createdBy: "ravi" };
    const own = (uid: string) => doc(db(uid), "trips/a/private", staffLineId("x1"));
    const lines = (uid: string) => getDocs(query(collection(db(uid), "trips/a/private"), where("staff", "==", true)));
    await assertSucceeds(setDoc(own("ravi"), line));
    expect((await assertSucceeds(lines("owner"))).docs.map((d) => d.data().text)).toEqual(["Print rooming list"]);
    await assertSucceeds(updateDoc(own("owner"), { done: true }));
    await assertFails(getDoc(own("asha")));
    await assertFails(lines("asha"));
    await assertFails(setDoc(own("asha"), line));
    await assertFails(lines("stranger"));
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

describe("deleting what someone else added", () => {
  const admin = (fn: (f: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async (c) => void (await fn(c.firestore() as unknown as Firestore)));
  beforeEach(() =>
    admin(async (f) => {
      await setDoc(doc(f, "trips/t"), trip({ terms: 2 }));
      await setDoc(doc(f, "trips/t/meta/photos"), { count: 3 });
      for (const id of ["p1", "p2", "p3"]) await setDoc(doc(f, `trips/t/photos/${id}`), { id, v: 2, uploaderMemberId: "m2", uploaderUid: "asha" });
      await setDoc(doc(f, "trips/t/photos/old"), { id: "old", uploaderMemberId: "m2" });
      for (const id of ["d1", "d2", "d3"]) await setDoc(doc(f, `trips/t/docs/${id}`), { id, tripId: "t", title: "Train ticket", createdBy: "asha" });
      await setDoc(doc(f, "trips/a/docs/d1"), { id: "d1", tripId: "a", title: "Voucher", createdBy: "asha" });
    }),
  );

  it("a photo: its uploader and the trip's owner can, another member can't", async () => {
    await assertFails(deleteDoc(doc(db("ravi"), "trips/t/photos/p1")));
    await assertSucceeds(deleteDoc(doc(db("asha"), "trips/t/photos/p1")));
    await assertSucceeds(deleteDoc(doc(db("owner"), "trips/t/photos/p2")));
    await assertFails(deleteDoc(doc(db("stranger"), "trips/t/photos/p3")));
  });

  it("nobody can make a photo theirs, or add one under another person's account; likes still work", async () => {
    await assertFails(updateDoc(doc(db("ravi"), "trips/t/photos/p1"), { uploaderUid: "ravi" }));
    await assertFails(updateDoc(doc(db("ravi"), "trips/t/photos/old"), { uploaderUid: "ravi" }));
    await assertSucceeds(updateDoc(doc(db("ravi"), "trips/t/photos/p1"), { favBy: ["ravi"], caption: "Sunset" }));
    await assertFails(setDoc(doc(db("ravi"), "trips/t/photos/new1"), { id: "new1", v: 2, uploaderUid: "asha" }));
    await assertSucceeds(setDoc(doc(db("ravi"), "trips/t/photos/new2"), { id: "new2", v: 2, uploaderUid: "ravi" }));
    // The owner removed asha's photo and taps Undo: it goes back as hers
    await assertSucceeds(deleteDoc(doc(db("owner"), "trips/t/photos/p3")));
    await assertSucceeds(setDoc(doc(db("owner"), "trips/t/photos/p3"), { id: "p3", v: 2, uploaderUid: "asha" }));
  });

  it("a document: the person who added it and the trip's owner can, another member can't, and can't take it over", async () => {
    await assertFails(deleteDoc(doc(db("ravi"), "trips/t/docs/d1")));
    await assertFails(updateDoc(doc(db("ravi"), "trips/t/docs/d1"), { createdBy: "ravi" }));
    await assertSucceeds(updateDoc(doc(db("ravi"), "trips/t/docs/d1"), { title: "Train ticket, coach B2" }));
    await assertSucceeds(getDoc(doc(db("ravi"), "trips/t/docs/d1")));
    await assertSucceeds(setDoc(doc(db("ravi"), "trips/t/docs/mine"), { id: "mine", tripId: "t", title: "Hotel", createdBy: "ravi" }));
    await assertSucceeds(deleteDoc(doc(db("asha"), "trips/t/docs/d1")));
    await assertSucceeds(deleteDoc(doc(db("owner"), "trips/t/docs/d2")));
    await assertFails(deleteDoc(doc(db("stranger"), "trips/t/docs/d3")));
  });

  it("on an agency trip a tour leader can remove a client's document", async () => {
    await assertSucceeds(deleteDoc(doc(db("ravi"), "trips/a/docs/d1")));
  });

  it("on an agency trip a client can't change the agency's bookings or someone else's ticket", async () => {
    await admin(async (f) => {
      await setDoc(doc(f, "trips/a/bookings/b1"), { id: "b1", tripId: "a", title: "Book hotel", status: "open" });
      await setDoc(doc(f, "trips/a/docs/agencys"), { id: "agencys", tripId: "a", title: "Bus pass", createdBy: "owner" });
      await setDoc(doc(f, "trips/t/bookings/b1"), { id: "b1", tripId: "t", title: "Book hotel", status: "open" });
    });
    // asha is a client on trip a; ravi is its tour leader
    await assertFails(updateDoc(doc(db("asha"), "trips/a/bookings/b1"), { status: "booked" }));
    await assertFails(deleteDoc(doc(db("asha"), "trips/a/bookings/b1")));
    await assertFails(setDoc(doc(db("asha"), "trips/a/bookings/b2"), { id: "b2", tripId: "a", title: "Mine" }));
    await assertSucceeds(updateDoc(doc(db("ravi"), "trips/a/bookings/b1"), { status: "booked" }));
    await assertSucceeds(updateDoc(doc(db("owner"), "trips/a/bookings/b1"), { status: "open" }));
    await assertFails(updateDoc(doc(db("asha"), "trips/a/docs/agencys"), { title: "Changed" }));
    await assertSucceeds(updateDoc(doc(db("asha"), "trips/a/docs/d1"), { title: "My voucher" }));
    await assertSucceeds(updateDoc(doc(db("ravi"), "trips/a/docs/agencys"), { title: "Bus pass, seat 4" }));
    // Friends plan together: on their trip anyone moves a booking on
    await assertSucceeds(updateDoc(doc(db("asha"), "trips/t/bookings/b1"), { status: "booked" }));
  });
});

describe("the list of people on a trip", () => {
  it("can't be padded with the same person again, and padding would not block photos anyway", async () => {
    const padded = ["owner", "asha", "ravi", ...Array(20).fill("asha")];
    await assertFails(updateDoc(T("asha"), { memberUserIds: padded }));
    await assertFails(updateDoc(T("owner"), { memberUserIds: padded }));
    // Leaving still works
    await assertSucceeds(updateDoc(T("ravi"), { memberUserIds: ["owner", "asha"], updatedAt: 2 }));
    // A list already padded (written before this rule) counts each person once for the photo limit
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore() as unknown as Firestore;
      await setDoc(doc(f, "trips/t"), trip({ terms: 2, memberUserIds: padded }));
      await setDoc(doc(f, "trips/t/meta/photos"), { count: 1 });
    });
    await assertSucceeds(setDoc(doc(db("asha"), "trips/t/photos/px"), { id: "px", v: 2, uploaderUid: "asha" }));
  });
});

describe("the record of money taken out", () => {
  const entry = (by: string, over: object = {}) => ({ id: "l1", tripId: "t", at: 1, by, kind: "expense_deleted", itemId: "e1", title: "Dinner", amountPaise: 50000, ...over });
  it("a member writes an entry under their own name, and nobody can change or delete it", async () => {
    await assertFails(setDoc(doc(db("asha"), "trips/t/moneyLog/l1"), entry("ravi")));
    await assertFails(setDoc(doc(db("asha"), "trips/t/moneyLog/l1"), entry("asha", { tripId: "a" })));
    await assertFails(setDoc(doc(db("stranger"), "trips/t/moneyLog/l1"), entry("stranger")));
    await assertSucceeds(setDoc(doc(db("asha"), "trips/t/moneyLog/l1"), entry("asha")));
    await assertSucceeds(getDoc(doc(db("ravi"), "trips/t/moneyLog/l1")));
    await assertFails(getDoc(doc(db("stranger"), "trips/t/moneyLog/l1")));
    await assertFails(updateDoc(doc(db("asha"), "trips/t/moneyLog/l1"), { title: "Nothing" }));
    await assertFails(deleteDoc(doc(db("asha"), "trips/t/moneyLog/l1")));
    await assertFails(deleteDoc(doc(db("owner"), "trips/t/moneyLog/l1")));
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

describe("the safety file of an agency trip", () => {
  // owner: the agency. ravi: its tour leader. asha, meera: travellers with the app. A child travels with no phone.
  const at = (uid: string, path: string) => doc(db(uid), `trips/a/${path}`);
  const signed = (id: string, by: string, over: object = {}) => ({
    id,
    tripId: "a",
    memberId: "m2",
    memberName: "Asha",
    forUid: by,
    filledByUid: by,
    filledByName: "Asha",
    filledAs: "self",
    form: { title: "Risk form", parts: [{ id: "h", kind: "yesno", text: "Any heart condition?" }] },
    answers: { h: { yes: true, text: "Asthma inhaler" } },
    signature: { kind: "drawn", path: "M0 0 L300 100" },
    signerName: "Asha",
    signedAt: 5,
    receivedAt: serverTimestamp(),
    ...over,
  });
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore() as unknown as Firestore;
      await updateDoc(doc(f, "trips/a"), { memberUserIds: ["owner", "asha", "ravi", "meera"] });
      await setDoc(doc(f, "trips/a/safety/form"), { v: 1, title: "Risk form", parts: [] });
      await setDoc(doc(f, "trips/a/signed/s-asha"), { ...signed("s-asha", "asha"), receivedAt: 6 });
      await setDoc(doc(f, "trips/a/signed/s-kid"), { ...signed("s-kid", "asha", { memberId: "m9", forUid: null, filledAs: "other" }), receivedAt: 7 });
      await setDoc(doc(f, "trips/a/rollCalls/r1"), { id: "r1", label: "Base", here: ["m2"], missing: [], at: 1 });
      await setDoc(doc(f, "trips/a/incidents/i1"), { id: "i1", kind: "incident", what: "A slip", by: "ravi", savedAt: 1 });
    });
  });

  it("every traveller reads the form; only the people who run the trip change it", async () => {
    await assertSucceeds(getDoc(at("asha", "safety/form")));
    await assertFails(getDoc(at("stranger", "safety/form")));
    await assertFails(setDoc(at("asha", "safety/form"), { v: 1, title: "Mine", parts: [] }));
    await assertSucceeds(setDoc(at("ravi", "safety/form"), { v: 1, title: "Risk form", parts: [] }));
    await assertSucceeds(setDoc(at("owner", "safety/form"), { v: 1, title: "Risk form", parts: [] }));
  });

  it("health answers are read by that traveller and the people who run the trip, and by no other traveller", async () => {
    await assertSucceeds(getDoc(at("asha", "signed/s-asha")));
    await assertSucceeds(getDoc(at("ravi", "signed/s-asha")));
    await assertSucceeds(getDoc(at("owner", "signed/s-asha")));
    await assertFails(getDoc(at("meera", "signed/s-asha")));
    await assertFails(getDoc(at("stranger", "signed/s-asha")));
    // Someone who left the trip no longer reads even their own copy
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore() as unknown as Firestore, "trips/a"), { memberUserIds: ["owner", "ravi", "meera"] }));
    await assertFails(getDoc(at("asha", "signed/s-asha")));
  });

  it("a traveller can list only their own forms", async () => {
    const all = (uid: string) => collection(db(uid), "trips/a/signed");
    await assertFails(getDocs(all("asha")));
    await assertFails(getDocs(all("meera")));
    await assertFails(getDocs(query(all("meera"), where("forUid", "==", "asha"))));
    expect((await assertSucceeds(getDocs(query(all("asha"), where("forUid", "==", "asha"))))).size).toBe(1);
    // Having typed someone's answers in (as an earlier version let a traveller, or as a leader who no longer is one) is no key to them
    await assertFails(getDocs(query(all("asha"), where("filledByUid", "==", "asha"))));
    await assertFails(getDoc(at("asha", "signed/s-kid")));
    expect((await assertSucceeds(getDocs(query(all("meera"), where("forUid", "==", "meera"))))).size).toBe(0);
    expect((await assertSucceeds(getDocs(all("ravi")))).size).toBe(2);
    expect((await assertSucceeds(getDocs(all("owner")))).size).toBe(2);
  });

  it("a traveller signs their own form, under their own account and with the server's time", async () => {
    await assertSucceeds(setDoc(at("meera", "signed/s1"), signed("s1", "meera")));
    await assertFails(setDoc(at("meera", "signed/s2"), signed("s2", "meera", { receivedAt: 123 }))); // a time of their choosing
    await assertFails(setDoc(at("meera", "signed/s3"), signed("s3", "meera", { filledByUid: "asha" }))); // in someone else's name
    await assertFails(setDoc(at("meera", "signed/s4"), signed("s4", "meera", { forUid: "asha" }))); // for someone with their own account
    await assertFails(setDoc(at("meera", "signed/s5"), signed("s5x", "meera"))); // under another id
    await assertFails(setDoc(at("meera", "signed/s6"), signed("s6", "meera", { tripId: "t" })));
    await assertFails(setDoc(at("meera", "signed/s7"), signed("s7", "meera", { extra: "anything" })));
    await assertFails(setDoc(at("stranger", "signed/s8"), signed("s8", "stranger")));
  });

  it("only the people who run the trip fill in for someone else, and the record says they did", async () => {
    const kid = { memberId: "m9", forUid: null };
    await assertFails(setDoc(at("meera", "signed/k1"), signed("k1", "meera", { ...kid, filledAs: "other" })));
    await assertFails(setDoc(at("meera", "signed/k1"), signed("k1", "meera", { ...kid, filledAs: "staff" })));
    await assertFails(setDoc(at("meera", "signed/k1"), signed("k1", "meera", { ...kid, filledAs: "self" })));
    await assertFails(setDoc(at("meera", "signed/k1"), signed("k1", "meera", { filledAs: "staff" })));
    await assertSucceeds(setDoc(at("ravi", "signed/k2"), signed("k2", "ravi", { forUid: "asha", filledAs: "staff" })));
    await assertSucceeds(setDoc(at("owner", "signed/k3"), signed("k3", "owner", { ...kid, filledAs: "staff" })));
    // A leader's phone can't pass a form off as signed on the traveller's own account
    await assertFails(setDoc(at("ravi", "signed/k4"), signed("k4", "ravi", { forUid: "asha", filledAs: "self" })));
    // The traveller it is about reads it back; other travellers do not
    await assertSucceeds(getDoc(at("asha", "signed/k2")));
    await assertFails(getDoc(at("meera", "signed/k2")));
    // A leader who is no longer one can't go back to the answers they typed in
    await assertSucceeds(updateDoc(doc(db("owner"), "trips/a"), { "agency.leaders": [] }));
    await assertFails(getDoc(at("ravi", "signed/k2")));
  });

  it("nobody changes or deletes a signed form: not the traveller, a leader or the agency", async () => {
    for (const uid of ["asha", "ravi", "owner", "meera"]) {
      await assertFails(updateDoc(at(uid, "signed/s-asha"), { "answers.h": { yes: false } }));
      await assertFails(setDoc(at(uid, "signed/s-asha"), signed("s-asha", uid)));
      await assertFails(deleteDoc(at(uid, "signed/s-asha")));
    }
    // A change is a new version beside the old one
    await assertSucceeds(setDoc(at("asha", "signed/s-asha-2"), signed("s-asha-2", "asha", { replaces: "s-asha", answers: { h: { yes: false } } })));
    expect((await assertSucceeds(getDoc(at("owner", "signed/s-asha")))).data()?.answers.h.yes).toBe(true);
  });

  it("roll calls are kept by the people who run the trip, and travellers never read them", async () => {
    await assertSucceeds(setDoc(at("ravi", "rollCalls/r2"), { id: "r2", label: "Summit", here: [], missing: ["m2"], at: 2 }));
    await assertSucceeds(updateDoc(at("owner", "rollCalls/r2"), { here: ["m2"], missing: [] }));
    await assertSucceeds(getDocs(collection(db("ravi"), "trips/a/rollCalls")));
    await assertFails(getDoc(at("asha", "rollCalls/r1")));
    await assertFails(getDocs(collection(db("asha"), "trips/a/rollCalls")));
    await assertFails(setDoc(at("asha", "rollCalls/r3"), { id: "r3", label: "Mine", here: [], missing: [], at: 3 }));
    for (const uid of ["ravi", "owner"]) await assertFails(deleteDoc(at(uid, "rollCalls/r1")));
  });

  it("the incident log is added to by the people who run the trip and never edited; travellers never read it", async () => {
    await assertSucceeds(setDoc(at("ravi", "incidents/i2"), { id: "i2", kind: "incident", what: "A fall", by: "ravi", savedAt: 2 }));
    await assertSucceeds(setDoc(at("owner", "incidents/n1"), { id: "n1", kind: "note", incidentId: "i1", text: "No fracture", by: "owner", savedAt: 3 }));
    await assertFails(setDoc(at("ravi", "incidents/i3"), { id: "i3", kind: "incident", what: "In another name", by: "owner", savedAt: 2 }));
    await assertFails(setDoc(at("asha", "incidents/i4"), { id: "i4", kind: "incident", what: "Mine", by: "asha", savedAt: 2 }));
    await assertFails(getDoc(at("asha", "incidents/i1")));
    await assertFails(getDocs(collection(db("asha"), "trips/a/incidents")));
    expect((await assertSucceeds(getDocs(collection(db("owner"), "trips/a/incidents")))).size).toBe(3);
    for (const uid of ["ravi", "owner"]) {
      await assertFails(updateDoc(at(uid, "incidents/i1"), { what: "Nothing happened" }));
      await assertFails(setDoc(at(uid, "incidents/i1"), { id: "i1", kind: "incident", what: "Nothing happened", by: uid, savedAt: 9 }));
      await assertFails(deleteDoc(at(uid, "incidents/i1")));
    }
  });

  it("none of it is on the trip record or behind the view-only link", async () => {
    const trip = (await assertSucceeds(getDoc(doc(db("meera"), "trips/a")))).data() ?? {};
    expect(JSON.stringify(trip)).not.toContain("Asthma");
    for (const key of ["safety", "signed", "rollCalls", "incidents"]) expect(Object.keys(trip)).not.toContain(key);
    const copy = JSON.stringify(sharedView({ ...trip, startDate: "2027-02-06", days: [], theme: "forest", createdAt: 1 } as unknown as Trip));
    for (const leak of ["Asthma", "Risk form", "M0 0", "Base"]) expect(copy).not.toContain(leak);
  });
});

describe("the app's own safety store, run against the rules", () => {
  // The same code the app runs (lib/safetyFile/cloud.ts), pointed at the emulator as each person in turn
  const people = [
    { id: "m1", name: "Office", userId: "owner" },
    { id: "m3", name: "Ravi", userId: "ravi" },
    { id: "m2", name: "Asha", userId: "asha" },
    { id: "m4", name: "Meera", userId: "meera" },
    { id: "m9", name: "Arjun", userId: null },
  ].map((m) => ({ ...m, color: "indigo" as const, role: "member" as const }));
  const tripA = { id: "a", members: people, memberUserIds: ["owner", "ravi", "asha", "meera"], agency: { ownerId: "owner", name: "Sahyadri", leaders: ["ravi"] }, ownerId: "owner" };
  const as = (uid: string) => new CloudSafety(() => db(uid));
  const runs = (uid: string) => uid === "owner" || uid === "ravi";
  /** What this person's phone ends up showing, once `until` is true */
  const sees = (uid: string, until: (d: SafetyData) => boolean) =>
    new Promise<SafetyData>((resolve, reject) => {
      let stop = () => {};
      const timer = setTimeout(() => {
        stop();
        reject(new Error(`${uid} never saw it`));
      }, 8000);
      stop = as(uid).watch("a", { uid, runs: runs(uid) }, (d) => {
        if (!d.loaded || !until(d)) return;
        clearTimeout(timer);
        setTimeout(stop, 0);
        resolve(d);
      });
    });
  const signedBy = (id: string, memberId: string, by: string, answers = ANSWERS) => {
    const r = signForm({ id, trip: tripA, form: FORM, member: people.find((m) => m.id === memberId)!, by: { uid: by, name: people.find((m) => m.userId === by)!.name }, answers, signature: { kind: "drawn", path: INK }, signerName: "Signer", now: 1_800_000_000_000 });
    if (!r.ok) throw new Error(r.why);
    return r.signed;
  };

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const f = c.firestore() as unknown as Firestore;
      await updateDoc(doc(f, "trips/a"), { memberUserIds: tripA.memberUserIds, members: people });
    });
  });

  it("the agency saves the form and every traveller's phone shows it", async () => {
    await as("owner").saveForm("a", FORM);
    expect((await sees("asha", (d) => !!d.form)).form).toEqual(FORM);
    await expect(as("asha").saveForm("a", { ...FORM, title: "Mine" })).rejects.toThrow();
  });

  it("a signed form reaches the leader with the server's time on it, and never another traveller", async () => {
    await as("owner").saveForm("a", FORM);
    await as("asha").addSigned(signedBy("s1", "m2", "asha", { ...ANSWERS, heart: { yes: true, text: "Asthma inhaler" } }));
    await as("ravi").addSigned(signedBy("s2", "m9", "ravi")); // Arjun has no phone: the leader fills it in with him

    const leader = await sees("ravi", (d) => d.signed.length === 2 && d.signed.every((s) => typeof s.receivedAt === "number"));
    expect(leader.signed.map((s) => [s.id, s.filledByUid, s.forUid]).sort()).toEqual([
      ["s1", "asha", "asha"],
      ["s2", "ravi", null],
    ]);
    expect(leader.signed.find((s) => s.id === "s1")?.answers.heart).toEqual({ yes: true, text: "Asthma inhaler" });
    expect(Math.abs(leader.signed[0].receivedAt! - Date.now())).toBeLessThan(120_000);

    // Asha reads her own; Meera, another traveller, gets the form and nothing else
    expect((await sees("asha", (d) => d.signed.length > 0)).signed.map((s) => s.id)).toEqual(["s1"]);
    const meera = await sees("meera", (d) => !!d.form);
    expect(meera).toMatchObject({ signed: [], rolls: [], incidents: [], loaded: true });
  });

  it("signing over a signed form is refused; a new version sits beside the old one", async () => {
    await as("asha").addSigned(signedBy("s1", "m2", "asha"));
    await expect(as("asha").addSigned(signedBy("s1", "m2", "asha", { ...ANSWERS, heart: { yes: true, text: "changed quietly" } }))).rejects.toThrow();
    await expect(as("ravi").addSigned(signedBy("s1", "m2", "ravi"))).rejects.toThrow();
    await as("asha").addSigned({ ...signedBy("s1b", "m2", "asha", { ...ANSWERS, heart: { yes: true, text: "High blood pressure" } }), replaces: "s1" });
    const d = await sees("owner", (x) => x.signed.length === 2);
    expect(d.signed.find((s) => s.id === "s1")?.answers.heart).toEqual({ yes: false });
    expect(d.signed.find((s) => s.id === "s1b")).toMatchObject({ replaces: "s1", answers: { heart: { yes: true } } });
    // A traveller can't sign in someone else's name
    await expect(as("meera").addSigned({ ...signedBy("s9", "m2", "asha"), filledByUid: "asha" })).rejects.toThrow();
  });

  it("roll calls and incidents are kept by the leader, seen by the office, and never reach a traveller", async () => {
    const roll = keepRoll([], { label: "Base village", here: ["m2", "m9"], at: 1_800_000_000_000, by: "ravi" }, tripA, () => "r1")!;
    await as("ravi").saveRoll("a", roll);
    await as("ravi").saveRoll("a", keepRoll([roll], { label: "Base village", here: ["m2", "m9", "m4"], at: 1_800_000_060_000, by: "ravi" }, tripA, () => "x")!);
    const inc = newIncident({ id: "i1", trip: tripA, by: "ravi", at: 1_800_000_000_000, place: "Second ladder", what: "Asha slipped on wet rock.", people: ["m2"], others: "", done: "Strapped the ankle.", now: 1_800_000_100_000 });
    if (!inc.ok) throw new Error(inc.why);
    await as("ravi").addIncident("a", inc.item);
    await expect(as("ravi").addIncident("a", { ...inc.item, what: "Nothing happened." })).rejects.toThrow();

    const office = await sees("owner", (d) => d.rolls.length === 1 && d.incidents.length === 1);
    expect(office.rolls[0]).toMatchObject({ id: "r1", label: "Base village", here: ["m2", "m4", "m9"], missing: [], counted: [{ uid: "ravi", name: "Ravi" }] });
    expect(office.incidents[0]).toEqual(inc.item);

    const asha = await sees("asha", () => true);
    expect(asha).toMatchObject({ rolls: [], incidents: [], loaded: true });
    await expect(as("asha").saveRoll("a", roll)).rejects.toThrow();
    await expect(as("asha").addIncident("a", { ...inc.item, id: "i2", by: "asha" })).rejects.toThrow();
  });
});
