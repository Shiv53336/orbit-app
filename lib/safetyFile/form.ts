import type { UserId } from "../types";
import { PART_KINDS, type Answer, type Answers, type FormPart, type PartKind, type SafetyForm } from "./types";

/**
 * The operator's form: starter forms, editing, the steps a traveller goes through, and checking the answers.
 * Pure: no storage and no browser APIs. Words are kept as the operator typed them; nothing is translated.
 */

const PART_KINDS_SET = new Set<string>(PART_KINDS);

export const FORM_TITLE_MAX = 80;
export const PART_MAX = 40;
/** The operator's own text (terms, cancellation) may be long; a statement or question is a line or two */
export const TEXT_MAX: Record<PartKind, number> = { text: 4000, agree: 400, yesno: 300, short: 120, contact: 120 };
export const HEADING_MAX = 80;
export const ANSWER_MAX = 500;
export const PHONE_MAX = 24;

export const PART_LABEL: Record<PartKind, string> = {
  text: "Your own text",
  agree: "Statement to tick",
  yesno: "Yes or no question",
  short: "Short answer",
  contact: "Contact with phone",
};

export const PART_HELP: Record<PartKind, string> = {
  text: "Terms, cancellation, what to expect. Travellers read it; there is nothing to fill in.",
  agree: "The traveller ticks it to go on.",
  yesno: "A yes opens a box for details and shows on your list as needing a look.",
  short: "A line of text, like medicines or blood group.",
  contact: "A name and a phone number, like an emergency contact.",
};

export type StarterKind = "trek" | "tour";

type Draft = Omit<FormPart, "id">;

const TREK: Draft[] = [
  { kind: "text", title: "About this trek", text: "" },
  { kind: "agree", text: "I understand that trekking has risks, such as falls, bad weather and falling ill far from a hospital." },
  { kind: "agree", text: "I will follow the trek leader's instructions, and I will tell the leader at once if I feel unwell." },
  { kind: "agree", text: "The details I give here are true as far as I know." },
  { kind: "yesno", text: "Do you have a heart, lung or blood pressure condition?" },
  { kind: "yesno", text: "Do you have asthma, diabetes or epilepsy?" },
  { kind: "yesno", text: "Have you had surgery, a serious injury or a hospital stay in the last 12 months?" },
  { kind: "yesno", text: "Do you have any allergy, such as to a medicine, a food or insect stings?" },
  { kind: "yesno", text: "Is there anything else about your health the leader should know?" },
  { kind: "short", text: "Medicines you take", optional: true },
  { kind: "short", text: "Blood group", optional: true },
  { kind: "contact", text: "Emergency contact" },
  { kind: "text", title: "Terms and cancellation", text: "" },
];

const TOUR: Draft[] = [
  { kind: "agree", text: "I will tell the tour leader at once if I feel unwell." },
  { kind: "agree", text: "The details I give here are true as far as I know." },
  { kind: "yesno", text: "Do you have a health condition the tour leader should know about?" },
  { kind: "yesno", text: "Do you have any allergy, such as to a medicine or a food?" },
  { kind: "yesno", text: "Do you need help with walking or stairs?" },
  { kind: "short", text: "Medicines you take", optional: true },
  { kind: "contact", text: "Emergency contact" },
  { kind: "text", title: "Terms and cancellation", text: "" },
];

/** A form to start from, for the operator to edit. `id` makes the part ids. The empty text parts are dropped on save if left empty. */
export function starterForm(kind: StarterKind, by: UserId, now: number, id: () => string): SafetyForm {
  return { v: 1, title: kind === "trek" ? "Risk form" : "Traveller form", parts: (kind === "trek" ? TREK : TOUR).map((p) => ({ ...p, id: id() })), updatedAt: now, updatedBy: by };
}

export function newPart(kind: PartKind, id: string): FormPart {
  return { id, kind, text: "", ...(kind === "text" ? { title: "" } : {}), ...(kind === "short" ? { optional: true } : {}) };
}

/** Moves a part one place up (-1) or down (1). The ends stay where they are. */
export function movePart(parts: FormPart[], id: string, by: -1 | 1): FormPart[] {
  const i = parts.findIndex((p) => p.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= parts.length) return parts;
  const out = [...parts];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Keeps the operator's paragraphs; trims each end and squeezes runs of empty lines */
const block = (v: unknown, max: number) =>
  typeof v === "string"
    ? v
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
        .slice(0, max)
    : "";

/** The form as it is saved: trimmed, within the limits, and without parts that say nothing. */
export function tidyForm(form: SafetyForm): SafetyForm {
  const seen = new Set<string>();
  const parts: FormPart[] = [];
  for (const p of form.parts) {
    if (!p || !PART_KINDS_SET.has(p.kind) || !p.id || seen.has(p.id)) continue;
    const text = p.kind === "text" ? block(p.text, TEXT_MAX.text) : line(p.text, TEXT_MAX[p.kind]);
    if (!text) continue;
    seen.add(p.id);
    const title = p.kind === "text" ? line(p.title, HEADING_MAX) : "";
    parts.push({ id: p.id, kind: p.kind, text, ...(title ? { title } : {}), ...((p.kind === "short" || p.kind === "contact") && p.optional ? { optional: true } : {}) });
    if (parts.length === PART_MAX) break;
  }
  return { v: 1, title: line(form.title, FORM_TITLE_MAX) || "Risk form", parts, updatedAt: form.updatedAt, updatedBy: form.updatedBy };
}

/** Why a form can't be given to travellers yet, in words for the operator. null: it can. */
export function formProblem(form: SafetyForm): string | null {
  const tidy = tidyForm(form);
  if (!tidy.parts.length) return "Add at least one statement or question.";
  if (!tidy.parts.some((p) => p.kind !== "text")) return "Add something to tick or answer, so there is something to sign.";
  return null;
}

/** Reads a form that came out of storage or over the network. null: not a form this app can show. */
export function parseForm(raw: unknown): SafetyForm | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<SafetyForm>;
  if (r.v !== 1 || !Array.isArray(r.parts)) return null;
  const form = tidyForm({ v: 1, title: typeof r.title === "string" ? r.title : "", parts: r.parts as FormPart[], updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : 0, updatedBy: typeof r.updatedBy === "string" ? r.updatedBy : "" });
  return form.parts.length ? form : null;
}

/**
 * A short fingerprint of the words: two forms with the same key read the same to a traveller.
 * Tells a form signed before the operator changed the wording from one signed after.
 */
export function formKey(form: Pick<SafetyForm, "title" | "parts">): string {
  const s = JSON.stringify([form.title, form.parts.map((p) => [p.kind, p.title ?? "", p.text, !!p.optional])]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length.toString(36);
}

/** Whether closing the editor would lose something: any letter typed, or a part added, moved or taken away. Tidying doesn't count here, an unfinished part does. */
export function formEdited(before: Pick<SafetyForm, "title" | "parts">, now: Pick<SafetyForm, "title" | "parts">): boolean {
  const key = (f: Pick<SafetyForm, "title" | "parts">) => JSON.stringify([f.title, f.parts.map((p) => [p.id, p.kind, p.title ?? "", p.text, !!p.optional])]);
  return key(before) !== key(now);
}

// ---------------------------------------------------------------------------
// The traveller's side: steps, and what is still missing
// ---------------------------------------------------------------------------

export type StepKey = "read" | "you" | "sign";

export interface FormStep {
  key: StepKey;
  title: string;
  /** Empty for the signing step */
  parts: FormPart[];
}

/**
 * The steps a traveller goes through: what to read and tick, the questions about them, then the signature.
 * Inside a step the parts keep the operator's order. A step with nothing in it is left out.
 */
export function stepsOf(form: Pick<SafetyForm, "parts">): FormStep[] {
  const read = form.parts.filter((p) => p.kind === "text" || p.kind === "agree");
  const you = form.parts.filter((p) => p.kind === "yesno" || p.kind === "short" || p.kind === "contact");
  return [...(read.length ? [{ key: "read" as const, title: "Read and agree", parts: read }] : []), ...(you.length ? [{ key: "you" as const, title: "About you", parts: you }] : []), { key: "sign" as const, title: "Sign", parts: [] }];
}

/** Seconds a part takes: a tick, a yes or no, a line to type, a contact to look up */
const PART_SECONDS: Record<PartKind, number> = { text: 0, agree: 10, yesno: 10, short: 15, contact: 30 };

/** How long the form takes to read, fill in and sign, in whole minutes: never less than 1. */
export function minutesFor(form: Pick<SafetyForm, "parts">): number {
  const words = form.parts.filter((p) => p.kind === "text").reduce((n, p) => n + p.text.split(/\s+/).filter(Boolean).length, 0);
  const seconds = form.parts.reduce((n, p) => n + PART_SECONDS[p.kind], 20) + (words / 200) * 60;
  return Math.max(1, Math.round(seconds / 60));
}

/** "Takes 1 minute", "Takes about 3 minutes" */
export const takes = (form: Pick<SafetyForm, "parts">) => (minutesFor(form) === 1 ? "Takes 1 minute" : `Takes about ${minutesFor(form)} minutes`);

const digits = (s: string | undefined) => (s ?? "").replace(/\D/g, "").length;

/** What is wrong with one answer, in words for the traveller. null: nothing. */
export function answerProblem(part: FormPart, a: Answer | undefined): string | null {
  switch (part.kind) {
    case "text":
      return null;
    case "agree":
      return a?.ticked ? null : "Tick this to go on.";
    case "yesno":
      if (a?.yes === undefined) return "Choose yes or no.";
      return a.yes && !a.text?.trim() ? "Say a little more, so the leader knows." : null;
    case "short":
      return part.optional || a?.text?.trim() ? null : "Fill this in.";
    case "contact": {
      const name = !!a?.text?.trim();
      const phone = digits(a?.phone);
      if (part.optional && !name && !phone) return null;
      if (!name) return "Add their name.";
      return phone >= 7 ? null : "Add their phone number.";
    }
  }
}

/** Part id → what is wrong, for the parts given. Empty: this step is done. */
export function problemsIn(parts: FormPart[], answers: Answers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of parts) {
    const why = answerProblem(p, answers[p.id]);
    if (why) out[p.id] = why;
  }
  return out;
}

/** The answers as they are kept: only for parts on the form, trimmed, and nothing a part has no use for. */
export function tidyAnswers(form: Pick<SafetyForm, "parts">, answers: Answers): Answers {
  const out: Answers = {};
  for (const p of form.parts) {
    const a = answers[p.id];
    if (p.kind === "text" || !a) continue;
    if (p.kind === "agree") {
      if (a.ticked) out[p.id] = { ticked: true };
    } else if (p.kind === "yesno") {
      if (a.yes !== undefined) out[p.id] = a.yes ? { yes: true, text: block(a.text, ANSWER_MAX) } : { yes: false };
    } else if (p.kind === "short") {
      const text = line(a.text, ANSWER_MAX);
      if (text) out[p.id] = { text };
    } else {
      const text = line(a.text, ANSWER_MAX);
      const phone = line(a.phone, PHONE_MAX);
      if (text || phone) out[p.id] = { text, phone };
    }
  }
  return out;
}

export interface Flag {
  question: string;
  details: string;
}

/** The questions answered "yes", about health or anything else the operator asks: what the leader should look at. It is the traveller's own answer, nothing more. */
export function flagsOf(form: Pick<SafetyForm, "parts">, answers: Answers): Flag[] {
  return form.parts.filter((p) => p.kind === "yesno" && answers[p.id]?.yes === true).map((p) => ({ question: p.text, details: answers[p.id]?.text?.trim() ?? "" }));
}

/** One answer as a line of text, for the operator's view and the hand-over file. */
export function answerText(part: FormPart, a: Answer | undefined): string {
  switch (part.kind) {
    case "text":
      return "";
    case "agree":
      return a?.ticked ? "Ticked" : "Not ticked";
    case "yesno":
      return a?.yes === undefined ? "No answer" : a.yes ? `Yes${a.text?.trim() ? `: ${a.text.trim()}` : ""}` : "No";
    case "short":
      return a?.text?.trim() || "Left empty";
    case "contact":
      return [a?.text?.trim(), a?.phone?.trim()].filter(Boolean).join(", ") || "Left empty";
  }
}
