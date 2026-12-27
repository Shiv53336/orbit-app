import type { Member, Trip } from "../types";
import type { Answers, SafetyForm, SignedForm } from "./types";
import { signForm } from "./signed";

/** A made-up trek for the tests in this folder: an agency, one tour leader, and travellers with and without a phone. */
const m = (id: string, name: string, userId: string | null): Member => ({ id, name, color: "indigo", userId, role: "member" });

export const AGENCY = { ownerId: "agent", name: "Sample Himal Treks", city: "Pune", phone: "+91 98220 00000", leaders: ["u-ravi"] };

export function trek(over: Partial<Trip> = {}): Trip {
  return {
    id: "t1",
    name: "Harishchandragad trek",
    code: "ORB-HAR7K2M",
    startDate: "2027-02-06",
    days: [{ title: "Base to summit", stops: [] }, { title: "Descent", stops: [] }],
    theme: "forest",
    ownerId: "agent",
    memberUserIds: ["agent", "u-ravi", "u-asha", "u-james"],
    members: [m("m0", "Office", "agent"), m("m-ravi", "Ravi Deshmukh", "u-ravi"), m("m-asha", "Asha Kulkarni", "u-asha"), m("m-james", "James Whitfield", "u-james"), m("m-meera", "Meera Joshi", null), m("m-kid", "Arjun Kulkarni", null)],
    agency: AGENCY,
    people: { "m-asha": { phone: "+919822011111", food: "Veg", emergency: "Sunil Kulkarni, +91 98220 22222", idReceived: true } },
    createdAt: 1,
    updatedAt: 1,
    ...over,
  };
}

export const FORM: SafetyForm = {
  v: 1,
  title: "Risk form",
  parts: [
    { id: "terms", kind: "text", title: "Terms", text: "No refund after 1 February." },
    { id: "risk", kind: "agree", text: "I know this trek is steep and that weather can change fast." },
    { id: "heart", kind: "yesno", text: "Any heart, lung or blood pressure condition?" },
    { id: "meds", kind: "short", text: "Medicines you take", optional: true },
    { id: "ec", kind: "contact", text: "Emergency contact" },
  ],
  updatedAt: 10,
  updatedBy: "agent",
};

export const ANSWERS: Answers = { risk: { ticked: true }, heart: { yes: false }, ec: { text: "Sarah Whitfield", phone: "+44 7700 900123" } };
export const INK = "M10 100 L200 40 L400 160 L590 90";

/** A signed version, as the app would make it */
export function sign(memberId: string, by: string, over: { id?: string; now?: number; answers?: Answers; form?: SafetyForm; trip?: Trip; replaces?: string } = {}): SignedForm {
  const trip = over.trip ?? trek();
  const member = trip.members.find((x) => x.id === memberId)!;
  const r = signForm({ id: over.id ?? `s-${memberId}-${over.now ?? 100}`, trip, form: over.form ?? FORM, member, by: { uid: by, name: trip.members.find((x) => x.userId === by)?.name ?? by }, answers: over.answers ?? ANSWERS, signature: { kind: "drawn", path: INK }, signerName: member.name, now: over.now ?? 100, replaces: over.replaces });
  if (!r.ok) throw new Error(r.why);
  return r.signed;
}
