import { canManage, guests, signOff } from "../agency";
import { greetName, NAME_MAX } from "../names";
import type { Member, Trip, UserId } from "../types";
import { flagsOf, formKey, parseForm, problemsIn, tidyAnswers, type Flag } from "./form";
import { parseSignature, signatureOk } from "./signature";
import type { Answers, FilledAs, SafetyForm, Signature, SignedForm } from "./types";

/**
 * Signed forms: who may fill one in for whom, making a signed version, the versions of one traveller,
 * and the operator's list of who has signed. Pure: no storage and no browser APIs.
 *
 * A signed form is never changed. Changing an answer means signing again: that makes a new version,
 * and the earlier one stays in the file.
 */

type TripPeople = Pick<Trip, "members" | "memberUserIds" | "agency" | "ownerId">;

/**
 * Whether this person may fill in the form for this traveller, and as what.
 *   self   their own form
 *   staff  the agency or a tour leader, for anyone (a traveller with no phone signs on the leader's)
 * Another traveller can't: nothing in the app shows that they may answer health questions for that person.
 * The security rules say the same.
 */
export function mayFillFor(trip: TripPeople, uid: UserId, member: Pick<Member, "userId">): FilledAs | null {
  if (!trip.memberUserIds.includes(uid)) return null;
  if (member.userId === uid) return "self";
  return canManage(trip, uid) || trip.ownerId === uid ? "staff" : null;
}

export interface SignInput {
  id: string;
  trip: Pick<Trip, "id"> & TripPeople;
  form: SafetyForm;
  member: Member;
  /** The account pressing Sign */
  by: { uid: UserId; name: string };
  answers: Answers;
  signature: Signature | null;
  signerName: string;
  now: number;
  /** The version being replaced, when the traveller already signed */
  replaces?: string | null;
}

export type SignResult = { ok: true; signed: SignedForm } | { ok: false; why: string };

/** A new signed version, or why it can't be made. Checks everything again: the screens are not trusted to have. */
export function signForm(input: SignInput): SignResult {
  const { trip, form, member, by } = input;
  const as = mayFillFor(trip, by.uid, member);
  if (!as) return { ok: false, why: "You can fill in this form only for yourself. For someone with no phone, the tour leader fills it in with them." };
  if (!trip.members.some((m) => m.id === member.id)) return { ok: false, why: "That traveller is no longer on this trip." };
  const answers = tidyAnswers(form, input.answers);
  if (Object.keys(problemsIn(form.parts, answers)).length) return { ok: false, why: "Some answers are still missing." };
  if (!signatureOk(input.signature)) return { ok: false, why: "Sign with your finger, or type your name." };
  const signerName = input.signerName.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  if (signerName.length < 2) return { ok: false, why: "Type the name of the person signing." };
  return {
    ok: true,
    signed: {
      id: input.id,
      tripId: trip.id,
      memberId: member.id,
      memberName: member.name,
      forUid: member.userId,
      filledByUid: by.uid,
      filledByName: by.name.replace(/\s+/g, " ").trim().slice(0, NAME_MAX),
      filledAs: as,
      form: { title: form.title, parts: form.parts },
      answers,
      signature: input.signature.kind === "typed" ? { kind: "typed", name: input.signature.name.trim() } : input.signature,
      signerName,
      signedAt: input.now,
      ...(input.replaces ? { replaces: input.replaces } : {}),
    },
  };
}

/** Reads a signed form out of storage or off the network. null: not one this app can show. */
export function parseSigned(raw: unknown): SignedForm | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const form = parseForm({ v: 1, ...(r.form && typeof r.form === "object" ? (r.form as object) : {}) });
  const signature = parseSignature(r.signature);
  if (!str(r.id) || !str(r.memberId) || !str(r.filledByUid) || !form || !signature || typeof r.signedAt !== "number") return null;
  const as = r.filledAs === "staff" || r.filledAs === "other" ? r.filledAs : "self";
  const answers = r.answers && typeof r.answers === "object" ? tidyAnswers(form, r.answers as Answers) : {};
  return {
    id: str(r.id),
    tripId: str(r.tripId),
    memberId: str(r.memberId),
    memberName: str(r.memberName),
    forUid: str(r.forUid) || null,
    filledByUid: str(r.filledByUid),
    filledByName: str(r.filledByName),
    filledAs: as,
    form: { title: form.title, parts: form.parts },
    answers,
    signature,
    signerName: str(r.signerName),
    signedAt: r.signedAt,
    ...(r.receivedAt === null || typeof r.receivedAt === "number" ? { receivedAt: r.receivedAt as number | null } : {}),
    ...(str(r.replaces) ? { replaces: str(r.replaces) } : {}),
  };
}

/**
 * Whose form each one is, on the list as it is now. A form signed on someone's own account is that account's,
 * whatever row it names: nobody can sign as another traveller. A form filled in for a name on the list follows
 * the name when the organiser links it to the person who joined (lib/members.ts linkMember).
 */
export function ownersOf(members: Pick<Member, "id" | "userId" | "was">[], signed: SignedForm[]): SignedForm[] {
  const byUid = new Map(members.flatMap((m) => (m.userId ? [[m.userId, m.id] as const] : [])));
  const linked = new Map(members.flatMap((m) => (m.was ?? []).map((id) => [id, m.id] as const)));
  return signed.map((s) => {
    const id = (s.forUid && byUid.get(s.forUid)) || (linked.get(s.memberId) ?? s.memberId);
    return id === s.memberId ? s : { ...s, memberId: id };
  });
}

/** One traveller's signed versions, oldest first. The last one is the one that stands. */
export function versionsOf(all: SignedForm[], memberId: string): SignedForm[] {
  return all.filter((s) => s.memberId === memberId).sort((a, b) => a.signedAt - b.signedAt || a.id.localeCompare(b.id));
}

export function latestOf(all: SignedForm[], memberId: string): SignedForm | null {
  const v = versionsOf(all, memberId);
  return v[v.length - 1] ?? null;
}

/**
 * Who really filled a version in: the name on the trip's list for that account now, since the account is
 * what the server checked. Falls back to the name written at the time for someone who has left.
 */
export function filledByLabel(trip: Pick<Trip, "members" | "agency">, s: Pick<SignedForm, "filledByUid" | "filledByName" | "filledAs">): string | null {
  if (s.filledAs === "self") return null;
  const who = trip.members.find((x) => x.userId === s.filledByUid)?.name || s.filledByName || "Someone else";
  if (trip.agency?.ownerId === s.filledByUid) return `${who}, ${trip.agency.name}`;
  return `${who}, ${trip.agency?.leaders?.includes(s.filledByUid) ? "tour leader" : "traveller"}`;
}

/**
 * signed  the form as it stands now
 * old     signed, but the operator changed the wording since
 * none    not signed
 */
export type SignState = "signed" | "old" | "none";

export interface SignRow {
  member: Member;
  state: SignState;
  latest: SignedForm | null;
  /** How many signed versions this traveller has */
  versions: number;
  /** Health questions answered yes on the version that stands */
  flags: Flag[];
  /** Set when someone else filled it in: "Ravi Deshmukh, tour leader" */
  filledBy: string | null;
}

export interface SignOverview {
  rows: SignRow[];
  signed: SignRow[];
  notSigned: SignRow[];
  /** Signed an earlier wording: asked to sign again */
  old: SignRow[];
  /** Anyone whose answers need a look: a yes on a health question */
  look: SignRow[];
  total: number;
}

/** The operator's list: who has signed, who has not, and whose answers need a look. Counts the paying travellers, not the staff. */
export function signOverview(trip: Pick<Trip, "members" | "agency" | "ownerId">, form: SafetyForm | null, signed: SignedForm[]): SignOverview {
  const key = form ? formKey(form) : "";
  const rows: SignRow[] = guests(trip).map((member) => {
    const versions = versionsOf(signed, member.id);
    const latest = versions[versions.length - 1] ?? null;
    const state: SignState = !latest ? "none" : form && formKey(latest.form) !== key ? "old" : "signed";
    return { member, state, latest, versions: versions.length, flags: latest ? flagsOf(latest.form, latest.answers) : [], filledBy: latest ? filledByLabel(trip, latest) : null };
  });
  return {
    rows,
    signed: rows.filter((r) => r.state === "signed"),
    notSigned: rows.filter((r) => r.state === "none"),
    old: rows.filter((r) => r.state === "old"),
    look: rows.filter((r) => r.flags.length > 0),
    total: rows.length,
  };
}

/** One line for the Manage tab: "12 of 20 signed · 2 need a look" */
export function overviewLine(o: SignOverview, hasForm: boolean): string {
  if (!hasForm) return "Risk form, roll calls and incidents, in one file";
  if (!o.total) return "Form ready. Add travellers to ask them to sign";
  const parts = [`${o.signed.length} of ${o.total} signed`];
  if (o.look.length) parts.push(`${o.look.length} need${o.look.length === 1 ? "s" : ""} a look`);
  return parts.join(" · ");
}

/**
 * The private reminder for one traveller. `link` is the trip's invite link: it opens the trip for someone
 * already on it, and lets the others join first. It never mentions anyone's answers.
 */
export function signReminder(trip: Pick<Trip, "name" | "agency">, member: Pick<Member, "name" | "userId">, formTitle: string, link: string, again = false): string {
  const what = formTitle.trim() || "form";
  const ask = again ? `we changed the ${what} for ${trip.name}. Please read it and sign it again before the trip` : `please fill in and sign the ${what} for ${trip.name} before the trip`;
  const how = member.userId ? "Open the trip in Orbit and tap “Fill in and sign”" : "Join the trip in Orbit with this link, then tap “Fill in and sign”";
  return `Hi ${greetName(member.name)}, ${ask}. It takes a few minutes on your phone.\n\n${how}:\n${link}${signOff(trip)}`;
}
