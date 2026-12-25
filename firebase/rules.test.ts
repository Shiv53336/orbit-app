import { readFileSync } from "node:fs";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, setDoc, updateDoc, where, type Firestore } from "firebase/firestore";
import { getBytes, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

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
  it("travellers never read what others have paid", async () => {
    const pay = (uid: string) => doc(db(uid), "trips/a/private/pay");
    await assertSucceeds(setDoc(pay("owner"), { price: 100, currency: "INR", paid: { m2: 50 } }));
    await assertSucceeds(getDoc(pay("ravi")));
    await assertFails(getDoc(pay("asha")));
    await assertFails(getDocs(collection(db("asha"), "trips/a/private")));
    await assertFails(setDoc(pay("asha"), { price: 1 }));
    await assertFails(getDoc(pay("stranger")));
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
  it("an app from before paid plans can still create one for now", async () => {
    const { plan: _plan, ...old } = fresh();
    await assertSucceeds(setDoc(N(), old));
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
