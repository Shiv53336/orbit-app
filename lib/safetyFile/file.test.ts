import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetDateStyle } from "../dates";
import type { RollCall } from "../types";
import { DEFAULT_FORMAT, esc, fileHtml, fileName, fileSummary, type FileInput } from "./file";
import { ANSWERS, FORM, INK, sign, trek } from "./fixtures";
import { newIncident, newNote } from "./incidents";
import { keepRoll } from "./rolls";
import type { IncidentItem, RollEntry } from "./types";

const T0 = 1_800_000_000_000;
const fmt = { when: (ms: number) => `<t${ms - T0}>`, zone: "Asia/Kolkata" };
const roll = (label: string, here: string[], at: number): RollCall => ({ label, here, at, by: "u-ravi" });

function input(over: Partial<FileInput> = {}): FileInput {
  const trip = trek();
  let n = 0;
  const rolls: RollEntry[] = [];
  for (const r of [roll("Base village", ["m-asha", "m-james", "m-meera", "m-kid"], T0), roll("Summit", ["m-asha", "m-james"], T0 + 4 * 3_600_000)]) rolls.push(keepRoll(rolls, r, trip, () => `r${++n}`)!);
  const inc = newIncident({ id: "i1", trip, by: "u-ravi", at: T0 + 100, place: "Second ladder", what: "Asha slipped on wet rock.\nTwisted her left ankle.", people: ["m-asha"], others: "", done: "Strapped the ankle.", now: T0 + 200 });
  const note = newNote({ id: "n1", trip, by: "agent", incidentId: "i1", text: "X-ray: no fracture.", now: T0 + 300 });
  if (!inc.ok || !note.ok) throw new Error("not made");
  const incidents: IncidentItem[] = [inc.item, note.item];
  const signed = [
    sign("m-james", "u-james", { id: "j1", now: T0 - 5000 }),
    sign("m-james", "u-james", { id: "j2", now: T0 - 4000, answers: { ...ANSWERS, heart: { yes: true, text: "High blood pressure" } }, replaces: "j1" }),
    { ...sign("m-asha", "u-asha", { id: "a1", now: T0 - 3000 }), receivedAt: T0 - 2000 },
    sign("m-kid", "u-ravi", { id: "k1", now: T0 - 1000 }),
  ];
  return { trip, form: FORM, signed, rolls, incidents, madeBy: "Ravi Deshmukh", now: T0 + 999, ...over };
}

describe("dates and times, on screen and in the file", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    forgetDateStyle();
  });
  it.each([
    ["en-US", "Dec 28, 2026, 10:30 AM"],
    ["en-IN", "28 Dec 2026, 10:30 AM"],
    ["de-DE", "28 Dec 2026, 10:30"],
  ])("follow the phone: %s", (language, said) => {
    vi.stubGlobal("navigator", { language });
    forgetDateStyle();
    expect(DEFAULT_FORMAT.when(new Date(2026, 11, 28, 10, 30).getTime())).toBe(said);
  });
});

describe("what the hand-over file contains", () => {
  it("counts everything in it", () => {
    expect(fileSummary(input())).toMatchObject({ travellers: 5, signedNow: 3, signedOld: 0, notSigned: ["Meera Joshi"], versions: 4, earlier: 1, needLook: 1, rolls: 2, incidents: 1, notes: 1, unsent: 0 });
  });

  it("says so in plain lines on the first page", () => {
    const lines = fileSummary(input()).lines.join("\n");
    expect(lines).toContain("The traveller list: 5 people");
    expect(lines).toContain("4 signed forms from 3 people");
    expect(lines).toContain("1 earlier version that was replaced is included");
    expect(lines).toContain("Not signed: Meera Joshi.");
    expect(lines).toContain("1 person answered yes to a question");
    expect(lines).toContain("Roll calls: 2 roll calls");
    expect(lines).toContain("The incident log: 1 entry and 1 follow-up note.");
  });

  it("counts the forms of someone taken off the list, which are in the file too", () => {
    const base = input();
    const trip = { ...base.trip, members: base.trip.members.filter((m) => m.id !== "m-james") };
    const sum = fileSummary({ ...base, trip });
    expect(sum).toMatchObject({ versions: 4, earlier: 1, signedNow: 2 });
    expect(sum.lines.join("\n")).toContain("4 signed forms from 3 people");
    expect(sum.lines.join("\n")).toContain("1 person of those is no longer on the traveller list.");
    const html = fileHtml({ ...base, trip }, fmt);
    expect(html).toContain("4 signed forms, in the order of the traveller list, then people who are no longer on it.");
    // Their two versions still read as two versions of one form
    expect(html).toContain("Version 2 of 2");
    expect(html).toContain("Replaced by a later version");
  });

  it("says when some records had not reached the server", () => {
    expect(fileSummary(input({ unsent: ["k1", "r2"] })).lines.join("\n")).toContain("2 records in this file were still waiting on this phone for a signal");
  });

  it("claims nothing about any law or rule, and says nobody checked it", () => {
    const html = fileHtml(input(), fmt);
    expect(html).toContain("It has not been checked against any law, rule or registration requirement");
    expect(html).not.toMatch(/compl(y|ies|iant)|meets the|satisf|approved by|as required by/i);
  });
});

describe("the hand-over file", () => {
  const html = fileHtml(input(), fmt);

  it("is one self-contained page: nothing is loaded from anywhere", () => {
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).not.toMatch(/<script|<link|<img|src=|href=|url\(|@import|https?:\/\//i);
  });

  it("has the trip, the operator, the leaders and the traveller list", () => {
    expect(html).toContain("<h1>Harishchandragad trek</h1>");
    expect(html).toContain("Sample Himal Treks, Pune, +91 98220 00000");
    expect(html).toContain("<dt>Tour leaders</dt><dd>Ravi Deshmukh</dd>");
    expect(html).toContain("<td>Asha Kulkarni</td><td>+919822011111</td><td>Sunil Kulkarni, +91 98220 22222</td><td>Signed</td>");
    expect(html).toContain("<td>Meera Joshi</td><td></td><td></td><td>Not signed</td>");
    expect(html).toContain("Made &lt;t999&gt; by Ravi Deshmukh");
    expect(html).toContain("Asia/Kolkata");
  });

  it("has every signed form with its words, answers, signature, name and time", () => {
    expect(html.match(/class="box form page"/g)).toHaveLength(4);
    expect(html).toContain(`<path d="${INK}"`);
    expect(html).toContain("<dt>I know this trek is steep and that weather can change fast.</dt><dd>Ticked</dd>");
    expect(html).toContain('<dd class="yes">Yes: High blood pressure</dd>');
    expect(html).toContain("<b>James Whitfield</b>, &lt;t-4000&gt;");
    expect(html).toContain("Reached Orbit &lt;t-2000&gt;.");
  });

  it("keeps the replaced version, marked, after the one that stands", () => {
    expect(html).toContain("Version 2 of 2");
    expect(html).toContain("Version 1 of 2</span><span class=\"tag\">Replaced by a later version");
    expect(html.indexOf("Version 2 of 2")).toBeLessThan(html.indexOf("Version 1 of 2"));
  });

  it("says who filled in a form for someone with no phone", () => {
    expect(html).toContain("Filled in on the phone of Ravi Deshmukh, tour leader.");
  });

  it("has every roll call in the order they were taken, with who was missing", () => {
    expect(html.indexOf("<h3>Base village</h3>")).toBeLessThan(html.indexOf("<h3>Summit</h3>"));
    expect(html).toContain('<dt>Missing</dt><dd class="yes">Meera Joshi, Arjun Kulkarni</dd><dt>Here</dt><dd>Asha Kulkarni, James Whitfield</dd>');
    expect(html).toContain("Counted by Ravi Deshmukh.");
  });

  it("has the incident log with its follow-up notes", () => {
    expect(html).toContain("<h3>&lt;t100&gt;, Second ladder</h3>");
    expect(html).toContain("Asha slipped on wet rock.<br>Twisted her left ankle.");
    expect(html).toContain("Follow-up note by Office, &lt;t300&gt;");
    expect(html).toContain("A saved entry cannot be changed in the app.");
  });

  it("shows a typed name as a typed name", () => {
    const typed = { ...sign("m-meera", "u-ravi", { id: "m1", now: T0 }), signature: { kind: "typed" as const, name: "Meera Joshi" } };
    const out = fileHtml(input({ signed: [typed] }), fmt);
    expect(out).toContain('<span class="typed">Meera Joshi</span>');
    expect(out).toContain("Typed name, used in place of a drawn signature.");
  });

  it("never lets typed words become part of the page", () => {
    const evil = '<img src=x onerror=alert(1)>"\'&';
    const trip = trek({ name: evil, agency: { ...trek().agency!, name: evil }, members: trek().members.map((m) => (m.id === "m-meera" ? { ...m, name: evil } : m)), people: { "m-meera": { phone: evil, food: "", emergency: evil, idReceived: false } } });
    const form = { ...FORM, title: evil, parts: FORM.parts.map((p) => ({ ...p, text: `${p.text}${evil}`, ...(p.title ? { title: evil } : {}) })) };
    const s = { ...sign("m-meera", "u-ravi", { trip, form, answers: { risk: { ticked: true }, heart: { yes: true, text: evil }, meds: { text: evil }, ec: { text: evil, phone: "1234567" } } }), signerName: evil, signature: { kind: "drawn" as const, path: 'M0 0"><script>alert(1)</script>' } };
    const inc = newIncident({ id: "i", trip, by: "u-ravi", at: T0, place: evil, what: evil, people: ["m-meera"], others: evil, done: evil, now: T0 });
    const note = newNote({ id: "n", trip, by: "u-ravi", incidentId: "i", text: evil, now: T0 });
    if (!inc.ok || !note.ok) throw new Error("not made");
    const rollEntry = keepRoll([], roll(evil, ["m-meera"], T0), trip, () => "r")!;
    const out = fileHtml({ trip, form, signed: [s], rolls: [rollEntry], incidents: [inc.item, note.item], madeBy: evil, now: T0 }, { when: () => evil, zone: evil });
    expect(out).not.toMatch(/<img|<script|onerror=alert\(1\)>/);
    expect(out).toContain("The signature could not be shown.");
    expect(esc(evil)).toBe("&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;");
  });

  it("works for a trip with nothing in its file yet, and for an old trip with only a latest count", () => {
    const empty = fileHtml({ trip: trek(), form: null, signed: [], rolls: [], incidents: [], madeBy: "", now: T0 }, fmt);
    for (const s of ["The operator has not set up a form for this trip.", "Nobody has signed yet.", "No roll call was taken in the app.", "Nothing was written in the incident log."]) expect(empty).toContain(s);
    const old = fileHtml({ trip: trek({ rollCall: roll("Hotel lobby", ["m-asha"], T0) }), form: null, signed: [], rolls: [], incidents: [], madeBy: "", now: T0 }, fmt);
    expect(old).toContain("<h3>Hotel lobby</h3>");
    expect(old).toContain("This is the latest count on the trip record.");
  });

  it("holds 80 signed forms, 40 roll calls and an incident log in well under a megabyte", () => {
    const base = trek();
    const members = [...base.members.slice(0, 2), ...Array.from({ length: 80 }, (_, i) => ({ id: `g${i}`, name: `Traveller Number ${i}`, color: "indigo" as const, userId: `u${i}`, role: "member" as const }))];
    const trip = trek({ members, memberUserIds: ["agent", "u-ravi", ...members.slice(2).map((m) => m.userId!)] });
    const signed = members.slice(2).map((m, i) => sign(m.id, m.userId!, { trip, id: `s${i}`, now: T0 + i }));
    const rolls: RollEntry[] = [];
    let n = 0;
    for (let i = 0; i < 40; i++) rolls.push(keepRoll(rolls, roll(`Checkpoint ${i}`, members.slice(2, 70).map((m) => m.id), T0 + i * 3 * 3_600_000), trip, () => `r${++n}`)!);
    const out = fileHtml({ trip, form: FORM, signed, rolls, incidents: [], madeBy: "Ravi", now: T0 }, fmt);
    expect(out.match(/class="box form page"/g)).toHaveLength(80);
    expect(out.length).toBeLessThan(700_000);
    // And no single record comes anywhere near Firestore's 1 MB a record
    expect(Math.max(...signed.map((s) => JSON.stringify(s).length), ...rolls.map((r) => JSON.stringify(r).length))).toBeLessThan(20_000);
  });

  it("names the file after the trip and the day, with no letters a file name can't have", () => {
    expect(fileName({ name: 'Raigad: "night" trek / batch 2?' }, new Date(2027, 1, 6, 9).getTime())).toBe("Safety file - Raigad night trek batch 2 - 2027-02-06.html");
  });
});
