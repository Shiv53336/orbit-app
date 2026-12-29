import type { UserId } from "../types";

/**
 * The safety file of a trip an agency runs: the operator's own form, each traveller's signed copy,
 * every roll call and the incident log.
 *
 * None of it lives on the trip record, which every traveller's phone downloads and which may hold
 * 1 MB at most. It sits beside the trip, one small record each (firebase/firestore.rules):
 *
 *   trips/{tripId}/safety/form        SafetyForm    the form as it stands: every member reads it, the people who run the trip write it
 *   trips/{tripId}/signed/{id}        SignedForm    one signed version: the traveller, whoever filled it, and the people who run the trip
 *   trips/{tripId}/rollCalls/{id}     RollEntry     one roll call: the people who run the trip
 *   trips/{tripId}/incidents/{id}     IncidentItem  an incident or a follow-up note: the people who run the trip
 *
 * A signed form and an incident are written once and never changed: a change is a new record.
 * This file holds no logic. It records what was entered; it does not say any law or rule is met.
 */

/**
 * The simple parts a form is made of.
 *   text     the operator's own words to read (terms, cancellation)
 *   agree    a statement the traveller ticks
 *   yesno    a yes or no question, with a details box when the answer is yes
 *   short    a short answer (medicines, blood group)
 *   contact  a name and a phone number (emergency contact)
 */
export const PART_KINDS = ["text", "agree", "yesno", "short", "contact"] as const;
export type PartKind = (typeof PART_KINDS)[number];

export interface FormPart {
  id: string;
  kind: PartKind;
  /** `text` parts only: the heading over the words */
  title?: string;
  /** What the traveller reads: the words, the statement, the question, or the field's label. As typed by the operator, in their language. */
  text: string;
  /** `short` and `contact`: may be left empty */
  optional?: boolean;
}

export interface SafetyForm {
  v: 1;
  /** "Risk form" */
  title: string;
  parts: FormPart[];
  updatedAt: number;
  updatedBy: UserId;
}

/** One part's answer. agree: `ticked`. yesno: `yes`, with `text` for the details. short: `text`. contact: `text` is the name, with `phone`. */
export interface Answer {
  ticked?: boolean;
  yes?: boolean;
  text?: string;
  phone?: string;
}

export type Answers = Record<string, Answer>;

/** Drawn with a finger (an SVG path inside SIG_W x SIG_H), or the name typed by someone who cannot draw. */
export type Signature = { kind: "drawn"; path: string } | { kind: "typed"; name: string };

/** Whose hands filled it: the traveller's own or the people who run the trip. "other" (another traveller) is only on forms from before that was closed. */
export type FilledAs = "self" | "staff" | "other";

/** One signed version of the form. Never changed after it is saved. */
export interface SignedForm {
  id: string;
  tripId: string;
  /** Whose form it is */
  memberId: string;
  /** Their name on the trip's list when it was signed */
  memberName: string;
  /** Their account, when they have one: they can read their own copy. null for a traveller with no phone. */
  forUid: UserId | null;
  /** The account it was filled in on. The security rules make sure this is the person who sent it. */
  filledByUid: UserId;
  filledByName: string;
  filledAs: FilledAs;
  /** The exact words that were signed */
  form: Pick<SafetyForm, "title" | "parts">;
  answers: Answers;
  signature: Signature;
  /** Who signed, as typed under the signature */
  signerName: string;
  /** The phone's clock when Sign was pressed */
  signedAt: number;
  /** When it reached Orbit's server. null while it waits on the phone for signal; missing without cloud sync. */
  receivedAt?: number | null;
  /** The version this one replaces, when the answers were changed */
  replaces?: string | null;
}

/** One roll call, kept. `here` and `missing` hold member ids; `names` keeps the names as they were. */
export interface RollEntry {
  id: string;
  /** The checkpoint or stop, as the leader named it */
  label: string;
  /** First and last tap */
  startedAt: number;
  at: number;
  /** Everyone who counted, in the order they joined in */
  counted: { uid: UserId; name: string }[];
  here: string[];
  missing: string[];
  /** Marked "not coming" for this roll call: neither here nor missing. Not on entries where nobody was. */
  away?: string[];
  names: Record<string, string>;
  /** When the count on the trip record began (RollCall.started): what tells one count from the next. Missing on older entries. */
  count?: number;
  /** On a trip counted bus by bus: each bus (or "Not on a bus") with who last counted it and when */
  byGroup?: { name: string; by: string; at: number }[];
  /** Not stored: the only count an older trip has, read from the trip record */
  legacy?: boolean;
}

/** Something that happened on the trip, written down by a leader. Never changed after saving. */
export interface Incident {
  id: string;
  kind: "incident";
  /** When it happened */
  at: number;
  /** Typed by the leader; never read from the phone */
  place: string;
  what: string;
  /** Travellers involved, with their names as they were */
  people: { id: string; name: string }[];
  /** Anyone else involved, typed */
  others: string;
  /** What was done about it */
  done: string;
  by: UserId;
  byName: string;
  savedAt: number;
}

/** A later note on an incident. The incident itself stays as it was written. */
export interface IncidentNote {
  id: string;
  kind: "note";
  incidentId: string;
  text: string;
  by: UserId;
  byName: string;
  savedAt: number;
}

export type IncidentItem = Incident | IncidentNote;

/** Everything in a trip's safety file that this person may see. */
export interface SafetyData {
  form: SafetyForm | null;
  signed: SignedForm[];
  rolls: RollEntry[];
  incidents: IncidentItem[];
  /** Ids of records saved on this phone that have not reached the server yet */
  unsent: string[];
  /** False until the first answer from this phone's store */
  loaded: boolean;
}

export const EMPTY_SAFETY: SafetyData = { form: null, signed: [], rolls: [], incidents: [], unsent: [], loaded: false };
