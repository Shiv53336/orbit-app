import { travellers } from "../agency";
import { fmtDateRange, fmtDayYear, fmtTime, toISODate, tripEndISO } from "../dates";
import { recordOf } from "../people";
import type { Trip } from "../types";
import { answerText, flagsOf, formKey } from "./form";
import { incidentLog, involved } from "./incidents";
import { countedBy, countedByGroup, nameIn, rollHistory, rollLine } from "./rolls";
import { SIG_H, SIG_W, isSignaturePath } from "./signature";
import { filledByLabel, signOverview, versionsOf } from "./signed";
import type { IncidentItem, RollEntry, SafetyForm, SignedForm } from "./types";

/**
 * The hand-over file: one page that holds a trip's whole safety record, made on the leader's phone from
 * what the phone already has. It is a single HTML document with nothing to load from anywhere (its styles
 * and the signatures are written into it), so it opens in any browser with no signal and prints to PDF.
 *
 * Pure: no storage and no browser APIs. The file states what it contains. It does not say that any law
 * or rule is met: nobody has checked it against one.
 */

export interface FileInput {
  trip: Trip;
  form: SafetyForm | null;
  signed: SignedForm[];
  rolls: RollEntry[];
  incidents: IncidentItem[];
  /** Records on this phone that have not reached the server yet. They are in the file all the same. */
  unsent?: string[];
  /** Who made the file */
  madeBy: string;
  now: number;
}

export interface FileFormat {
  /** A date and time for a reader, in the phone's own style: "2 Feb 2027, 7:42 PM", "Feb 2, 2027, 7:42 PM" */
  when(ms: number): string;
  /** The time zone the times are written in, when known: "Asia/Kolkata" */
  zone?: string;
}

export const DEFAULT_FORMAT: FileFormat = {
  when: (ms) => {
    const d = new Date(ms);
    return `${fmtDayYear(toISODate(d))}, ${fmtTime(`${d.getHours()}:${d.getMinutes()}`)}`;
  },
};

export interface FileSummary {
  travellers: number;
  signedNow: number;
  signedOld: number;
  notSigned: string[];
  /** Every signed version in the file, the replaced ones too */
  versions: number;
  earlier: number;
  needLook: number;
  rolls: number;
  incidents: number;
  notes: number;
  unsent: number;
  /** The first page, line by line */
  lines: string[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the file holds, counted. The same lines open the file and show on screen before it is made. */
export function fileSummary(input: FileInput): FileSummary {
  const { trip, form, signed } = input;
  const o = signOverview(trip, form, signed);
  const rolls = rollHistory(trip, input.rolls);
  const log = incidentLog(input.incidents);
  const notes = log.reduce((n, l) => n + l.notes.length, 0);
  // Every signed form is in the file, also those of people who have since been taken off the list
  const versions = signed.length;
  const signers = new Set(signed.map((s) => s.memberId));
  const left = new Set(signed.filter((s) => !trip.members.some((m) => m.id === s.memberId)).map((s) => s.memberId)).size;
  const earlier = versions - signers.size;
  const notSigned = o.notSigned.map((r) => r.member.name);
  const unsent = (input.unsent ?? []).length;
  const lines = [
    `The trip, who runs it and its tour leaders.`,
    `The traveller list: ${plural(travellers(trip).length, "person", "people")}, with the phone number and emergency contact the operator has for each.`,
    form ? `The form travellers were asked to sign: “${form.title}”, as it stood when this file was made.` : `No form: the operator has not set one up for this trip.`,
    `Signed forms: ${plural(versions, "signed form")} from ${plural(signers.size, "person", "people")}, each with the words that were signed, the answers, the signature, the name and the time.` +
      (earlier ? ` ${plural(earlier, "earlier version")} that ${earlier === 1 ? "was" : "were"} replaced ${earlier === 1 ? "is" : "are"} included.` : "") +
      (left ? ` ${plural(left, "person", "people")} of those ${left === 1 ? "is" : "are"} no longer on the traveller list.` : ""),
    ...(form && o.old.length ? [`${plural(o.old.length, "person", "people")} signed before the form's wording was last changed and ${o.old.length === 1 ? "has" : "have"} not signed the new wording.`] : []),
    form && o.total ? (notSigned.length ? `Not signed: ${notSigned.join(", ")}.` : `Every traveller on the list has signed.`) : `No travellers have been asked to sign.`,
    ...(o.look.length ? [`${plural(o.look.length, "person", "people")} answered yes to a question. Their answers are in their forms.`] : []),
    `Roll calls: ${plural(rolls.length, "roll call")}, each with its time, the place, who counted, who was there and who was missing.`,
    `The incident log: ${plural(log.length, "entry", "entries")}${notes ? ` and ${plural(notes, "follow-up note")}` : ""}.`,
    ...(unsent ? [`${plural(unsent, "record")} in this file ${unsent === 1 ? "was" : "were"} still waiting on this phone for a signal and had not reached Orbit when the file was made.`] : []),
  ];
  return { travellers: travellers(trip).length, signedNow: o.signed.length, signedOld: o.old.length, notSigned, versions, earlier, needLook: o.look.length, rolls: rolls.length, incidents: log.length, notes, unsent, lines };
}

/** "Safety file - Harishchandragad trek - 2027-02-02.html" */
export function fileName(trip: Pick<Trip, "name">, now: number): string {
  const d = new Date(now);
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const name = trip.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Trip";
  return `Safety file - ${name} - ${day}.html`;
}

/** Text into HTML: every letter the reader sees went through here. */
export function esc(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Paragraphs and line breaks kept, as the operator typed them */
const lines = (v: string) => esc(v).replace(/\n/g, "<br>");

const CSS = `
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;padding:24px 20px 48px;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Sans Devanagari",sans-serif;color:#14213d;background:#fff}
main{max-width:760px;margin:0 auto}
h1{font-size:26px;line-height:1.2;margin:0 0 4px}
h2{font-size:19px;line-height:1.25;margin:36px 0 10px;padding-bottom:6px;border-bottom:2px solid #14213d}
h3{font-size:16px;margin:0 0 6px}
p{margin:0 0 8px}
.muted{color:#55607a}
.small{font-size:13px}
.box{border:1px solid #c9cfdb;border-radius:10px;padding:14px 16px;margin:0 0 12px}
.note{background:#f4f6fa;border-radius:10px;padding:12px 14px;margin:12px 0}
ul{margin:0 0 8px;padding-left:20px}
li{margin:0 0 6px}
table{width:100%;border-collapse:collapse;margin:0 0 12px}
th,td{text-align:left;vertical-align:top;padding:7px 8px;border-bottom:1px solid #dfe3ea;overflow-wrap:anywhere}
th{font-size:13px;color:#55607a;font-weight:600}
dl{margin:0}
dt{font-size:13px;color:#55607a;margin-top:10px}
dd{margin:2px 0 0;overflow-wrap:anywhere}
.yes{font-weight:700}
.tag{display:inline-block;font-size:12px;font-weight:700;border:1px solid #14213d;border-radius:99px;padding:1px 8px;margin-left:6px;vertical-align:middle}
.sig{border-top:1px solid #c9cfdb;margin-top:14px;padding-top:10px}
.sig svg{display:block;width:260px;max-width:100%;height:auto}
.sig .typed{display:block;font:italic 28px/1.4 Georgia,"Times New Roman",serif;padding:8px 0}
.form{break-inside:avoid-page}
.page{break-before:page}
@media print{body{padding:0}h2{margin-top:0}.box,.note{break-inside:avoid}}
@page{margin:16mm 14mm}
`;

function signatureHtml(s: SignedForm): string {
  if (s.signature.kind === "typed") return `<span class="typed">${esc(s.signature.name)}</span><p class="small muted">Typed name, used in place of a drawn signature.</p>`;
  if (!isSignaturePath(s.signature.path)) return `<p class="small muted">The signature could not be shown.</p>`;
  return `<svg viewBox="0 0 ${SIG_W} ${SIG_H}" role="img" aria-label="Signature of ${esc(s.signerName)}"><path d="${s.signature.path}" fill="none" stroke="#14213d" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function signedHtml(input: FileInput, s: SignedForm, n: number, of: number, f: FileFormat, standing: boolean, currentKey: string): string {
  const filledBy = filledByLabel(input.trip, s);
  const waiting = (input.unsent ?? []).includes(s.id) || s.receivedAt === null;
  const flags = flagsOf(s.form, s.answers);
  const tags = [
    of > 1 ? `Version ${n} of ${of}` : "",
    standing ? "" : "Replaced by a later version",
    standing && currentKey && formKey(s.form) !== currentKey ? "Signed before the wording was changed" : "",
    flags.length ? "Answered yes to a question" : "",
  ].filter(Boolean);
  const parts = s.form.parts
    .map((p) => {
      if (p.kind === "text") return `<div class="note">${p.title ? `<h3>${esc(p.title)}</h3>` : ""}<p>${lines(p.text)}</p></div>`;
      const a = s.answers[p.id];
      return `<dt>${esc(p.text)}</dt><dd${p.kind === "yesno" && a?.yes ? ' class="yes"' : ""}>${lines(answerText(p, a))}</dd>`;
    })
    .join("");
  return `<section class="box form page">
<h3>${esc(s.memberName)}${tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</h3>
<p class="small muted">${esc(s.form.title)}</p>
<dl>${parts}</dl>
<div class="sig">
${signatureHtml(s)}
<p><b>${esc(s.signerName)}</b>, ${esc(f.when(s.signedAt))} <span class="muted small">(the phone's clock)</span></p>
${filledBy ? `<p class="small">Filled in on the phone of ${esc(filledBy)}.</p>` : `<p class="small muted">Filled in and signed on the traveller's own account.</p>`}
<p class="small muted">${typeof s.receivedAt === "number" ? `Reached Orbit ${esc(f.when(s.receivedAt))}.` : waiting ? "Saved on the phone. It had not reached Orbit when this file was made." : "Kept on this phone."}</p>
</div>
</section>`;
}

function rollHtml(e: RollEntry, f: FileFormat): string {
  const who = countedBy(e);
  const list = (ids: string[]) => (ids.length ? esc(ids.map((id) => nameIn(e, id)).join(", ")) : "Nobody");
  return `<section class="box form">
<h3>${esc(e.label)}</h3>
<p>${esc(f.when(e.startedAt))}${e.at - e.startedAt >= 60_000 ? `, last change ${esc(f.when(e.at))}` : ""}. ${esc(rollLine(e))}.</p>
${who ? `<p class="small">Counted by ${esc(who)}.</p>` : ""}
${countedByGroup(e) ? `<p class="small">By bus: ${esc(countedByGroup(e))}.</p>` : ""}
${e.legacy ? `<p class="small muted">This is the latest count on the trip record. It was not kept as its own entry.</p>` : ""}
<dl><dt>Missing</dt><dd${e.missing.length ? ' class="yes"' : ""}>${list(e.missing)}</dd>${e.away?.length ? `<dt>Not coming</dt><dd>${list(e.away)}</dd>` : ""}<dt>Here</dt><dd>${list(e.here)}</dd></dl>
</section>`;
}

/** The whole file as one HTML document. */
export function fileHtml(input: FileInput, f: FileFormat = DEFAULT_FORMAT): string {
  const { trip, form, now } = input;
  const sum = fileSummary(input);
  const agency = trip.agency;
  const leaders = (agency?.leaders ?? []).flatMap((uid) => trip.members.find((m) => m.userId === uid)?.name ?? []);
  const owner = trip.members.find((m) => m.userId === (agency?.ownerId ?? trip.ownerId))?.name;
  const overview = signOverview(trip, form, input.signed);
  const state = new Map(overview.rows.map((r) => [r.member.id, r]));
  const people = travellers(trip);
  const currentKey = form ? formKey(form) : "";
  const dates = /^\d{4}-\d{2}-\d{2}$/.test(trip.startDate) ? fmtDateRange(trip.startDate, tripEndISO(trip), true) : "";

  const signedSections: string[] = [];
  // In the order of the traveller list, each person's versions together, the one that stands first
  // Then the people who have since been taken off the list: still part of the record
  const onList = new Set(trip.members.map((m) => m.id));
  const gone = [...input.signed].sort((a, b) => a.signedAt - b.signedAt).map((s) => s.memberId);
  for (const id of new Set([...onList, ...gone])) {
    const v = versionsOf(input.signed, id);
    [...v].reverse().forEach((s, i) => signedSections.push(signedHtml(input, s, v.length - i, v.length, f, i === 0, currentKey)));
  }

  const rolls = rollHistory(trip, input.rolls);
  const log = incidentLog(input.incidents);

  const SIGN_WORD = { signed: "Signed", old: "Signed an earlier wording", none: "Not signed" } as const;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(`Safety file: ${trip.name}`)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<header>
<p class="small muted">Safety file</p>
<h1>${esc(trip.name)}</h1>
<p>${esc([dates, agency?.name].filter(Boolean).join(" · "))}</p>
<p class="small muted">Made ${esc(f.when(now))} by ${esc(input.madeBy || "the trip's leader")}, from what was on their phone.${f.zone ? ` Times are in the ${esc(f.zone)} time zone.` : ""}</p>
</header>

<section>
<h2>What this file contains</h2>
<ul>${sum.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
<div class="note">
<p><b>What it is.</b> A record of what the operator, the tour leaders and the travellers entered in the Orbit app for this trip. Times come from the clock of the phone that saved each entry.</p>
<p><b>What it is not.</b> Nobody at Orbit has checked this file. It has not been checked against any law, rule or registration requirement, and it does not say that anyone was fit to travel.</p>
<p><b>Keep it private.</b> It holds health details and phone numbers.</p>
</div>
</section>

<section>
<h2>The trip</h2>
<dl>
<dt>Trip</dt><dd>${esc(trip.name)}${dates ? `, ${esc(dates)}` : ""}, ${esc(plural(trip.days.length, "day"))}</dd>
<dt>Operator</dt><dd>${esc([agency?.name, agency?.city, agency?.phone].filter(Boolean).join(", ") || owner || "Not given")}</dd>
${owner && agency ? `<dt>Operator's account</dt><dd>${esc(owner)}</dd>` : ""}
<dt>Tour leaders</dt><dd>${leaders.length ? esc(leaders.join(", ")) : "None named in the app"}</dd>
</dl>
</section>

<section>
<h2>Travellers</h2>
${
  people.length
    ? `<table><thead><tr><th>Name</th><th>Phone</th><th>Emergency contact</th><th>Form</th></tr></thead><tbody>${people
        .map((m) => {
          const rec = recordOf(trip, m.id);
          const row = state.get(m.id);
          const staff = !!m.userId && !!agency?.leaders?.includes(m.userId);
          return `<tr><td>${esc(m.name)}${staff ? ' <span class="muted small">(tour leader)</span>' : ""}</td><td>${esc(rec.phone)}</td><td>${esc(rec.emergency)}</td><td>${row ? esc(form ? SIGN_WORD[row.state] : row.latest ? "Signed" : "") : ""}${row?.flags.length ? '<br><span class="small">Answered yes to a question</span>' : ""}</td></tr>`;
        })
        .join("")}</tbody></table>`
    : `<p class="muted">No travellers on the list.</p>`
}
</section>

<section class="page">
<h2>The form</h2>
${
  form
    ? `<p class="small muted">${esc(form.title)}, as it stood when this file was made. Each signed form below carries the words that person signed.</p><div class="box">${form.parts
        .map((p) => (p.kind === "text" ? `<div class="note">${p.title ? `<h3>${esc(p.title)}</h3>` : ""}<p>${lines(p.text)}</p></div>` : `<p>${esc(p.text)} <span class="muted small">(${p.kind === "agree" ? "to tick" : p.kind === "yesno" ? "yes or no" : p.kind === "contact" ? "name and phone" : "short answer"}${p.optional ? ", may be left empty" : ""})</span></p>`))
        .join("")}</div>`
    : `<p class="muted">The operator has not set up a form for this trip.</p>`
}
</section>

<section>
<h2 class="page">Signed forms</h2>
${signedSections.length ? `<p class="small muted">${esc(plural(signedSections.length, "signed form"))}, in the order of the traveller list${sum.lines.some((l) => l.includes("no longer on the traveller list")) ? ", then people who are no longer on it" : ""}. Where someone signed more than once, the latest comes first and the earlier ones follow.</p>` : `<p class="muted">Nobody has signed yet.</p>`}
${signedSections.join("\n")}
</section>

<section class="page">
<h2>Roll calls</h2>
${rolls.length ? rolls.slice().reverse().map((e) => rollHtml(e, f)).join("\n") : `<p class="muted">No roll call was taken in the app.</p>`}
</section>

<section class="page">
<h2>Incident log</h2>
${
  log.length
    ? log
        .slice()
        .reverse()
        .map(
          ({ incident: i, notes }) => `<section class="box form">
<h3>${esc(f.when(i.at))}${i.place ? `, ${esc(i.place)}` : ""}</h3>
<dl>
<dt>What happened</dt><dd>${lines(i.what)}</dd>
<dt>Who was involved</dt><dd>${esc(involved(i) || "Not said")}</dd>
<dt>What was done</dt><dd>${i.done ? lines(i.done) : "Not said"}</dd>
</dl>
<p class="small muted">Written by ${esc(i.byName || "a leader")}, saved ${esc(f.when(i.savedAt))}. A saved entry cannot be changed in the app.</p>
${notes.map((n) => `<div class="note"><p class="small muted">Follow-up note by ${esc(n.byName || "a leader")}, ${esc(f.when(n.savedAt))}</p><p>${lines(n.text)}</p></div>`).join("")}
</section>`,
        )
        .join("\n")
    : `<p class="muted">Nothing was written in the incident log.</p>`
}
</section>

<footer><p class="small muted">End of the safety file for ${esc(trip.name)}. Made with Orbit ${esc(f.when(now))}.</p></footer>
</main>
</body>
</html>
`;
}
