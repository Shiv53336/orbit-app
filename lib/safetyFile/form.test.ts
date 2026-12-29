import { describe, expect, it } from "vitest";
import { answerProblem, answerText, flagsOf, formEdited, formKey, formProblem, minutesFor, movePart, newPart, parseForm, problemsIn, starterForm, stepsOf, takes, tidyAnswers, tidyForm } from "./form";
import type { FormPart, SafetyForm } from "./types";

const ids = () => {
  let n = 0;
  return () => `p${++n}`;
};
const trek = () => starterForm("trek", "agent", 1, ids());
const form = (parts: FormPart[], title = "Risk form"): SafetyForm => ({ v: 1, title, parts, updatedAt: 1, updatedBy: "agent" });

describe("leaving the editor", () => {
  const f = trek();
  it("asks after any change: typing, moving, adding or taking away a part", () => {
    expect(formEdited(f, trek())).toBe(false);
    expect(formEdited(f, { ...f, title: "Risk form 2" })).toBe(true);
    expect(formEdited(f, { ...f, parts: f.parts.map((p, i) => (i ? p : { ...p, text: "Steep" })) })).toBe(true);
    expect(formEdited(f, { ...f, parts: f.parts.slice(1) })).toBe(true);
    expect(formEdited(f, { ...f, parts: movePart(f.parts, "p2", 1) })).toBe(true);
    // A part just added is not kept until it has words, but the person did add it
    expect(formEdited(f, { ...f, parts: [...f.parts, newPart("yesno", "new")] })).toBe(true);
  });
});

describe("how long a form takes", () => {
  it("goes by what is in it", () => {
    const one: FormPart = { id: "a", kind: "agree", text: "I follow the tour leader." };
    expect(takes(form([one]))).toBe("Takes 1 minute");
    expect(takes(tidyForm(trek()))).toBe("Takes about 3 minutes");
    expect(minutesFor(form(Array.from({ length: 13 }, (_, i) => ({ ...one, id: `${i}`, kind: i < 8 ? ("agree" as const) : ("yesno" as const) }))))).toBe(3);
    expect(minutesFor(form([{ id: "t", kind: "text", text: "word ".repeat(700) }, one]))).toBe(4);
  });
});

describe("starter forms", () => {
  it("a trek form has statements to tick, health questions, short answers, an emergency contact and room for the operator's own text", () => {
    const kinds = trek().parts.map((p) => p.kind);
    for (const k of ["text", "agree", "yesno", "short", "contact"]) expect(kinds).toContain(k);
    expect(new Set(trek().parts.map((p) => p.id)).size).toBe(trek().parts.length);
  });

  it("a tour form is shorter and is its own form", () => {
    const tour = starterForm("tour", "agent", 1, ids());
    expect(tour.parts.length).toBeLessThan(trek().parts.length);
    expect(tour.title).toBe("Traveller form");
  });

  it("claims nothing about any law, rule or fitness", () => {
    const words = JSON.stringify([trek(), starterForm("tour", "agent", 1, ids())]).toLowerCase();
    for (const w of ["law", "legal", "complies", "compliant", "government", "maharashtra", "fit to", "certif"]) expect(words).not.toContain(w);
  });
});

describe("editing the form", () => {
  it("moves a part up and down, and leaves the ends where they are", () => {
    const parts = [newPart("agree", "a"), newPart("yesno", "b"), newPart("short", "c")];
    expect(movePart(parts, "c", -1).map((p) => p.id)).toEqual(["a", "c", "b"]);
    expect(movePart(parts, "a", 1).map((p) => p.id)).toEqual(["b", "a", "c"]);
    expect(movePart(parts, "a", -1)).toBe(parts);
    expect(movePart(parts, "c", 1)).toBe(parts);
    expect(movePart(parts, "zz", 1)).toBe(parts);
  });

  it("saves the words as typed, in any language, and drops parts that say nothing", () => {
    const f = tidyForm(form([{ id: "a", kind: "agree", text: "  मला माहित आहे की हा ट्रेक कठीण आहे.  " }, { id: "b", kind: "text", title: "Terms", text: "   " }, { id: "c", kind: "text", title: " Cancellation ", text: "Line one\r\n\r\n\r\n\r\nLine two  " }], "  जोखीम फॉर्म "));
    expect(f.title).toBe("जोखीम फॉर्म");
    expect(f.parts).toEqual([{ id: "a", kind: "agree", text: "मला माहित आहे की हा ट्रेक कठीण आहे." }, { id: "c", kind: "text", title: "Cancellation", text: "Line one\n\nLine two" }]);
  });

  it("keeps 'may be left empty' only where it means something, and never two parts with one id", () => {
    const f = tidyForm(form([{ id: "a", kind: "agree", text: "I agree", optional: true }, { id: "b", kind: "short", text: "Blood group", optional: true }, { id: "b", kind: "short", text: "Twice" }]));
    expect(f.parts).toEqual([{ id: "a", kind: "agree", text: "I agree" }, { id: "b", kind: "short", text: "Blood group", optional: true }]);
  });

  it("is not ready with nothing to tick or answer", () => {
    expect(formProblem(form([]))).toMatch(/at least one/);
    expect(formProblem(form([{ id: "t", kind: "text", text: "Our terms" }]))).toMatch(/something to sign/);
    expect(formProblem(trek())).toBeNull();
  });

  it("reads a stored form and refuses what is not one", () => {
    expect(parseForm(null)).toBeNull();
    expect(parseForm({ v: 2, parts: [] })).toBeNull();
    expect(parseForm({ v: 1, title: "X", parts: [{ id: "a", kind: "bogus", text: "x" }] })).toBeNull();
    expect(parseForm(JSON.parse(JSON.stringify(tidyForm(trek()))))).toEqual(tidyForm(trek()));
  });

  it("gives the same key to the same words and a new key when a word changes", () => {
    const a = tidyForm(trek());
    const b = { ...a, updatedAt: 99, parts: a.parts.map((p) => ({ ...p })) };
    expect(formKey(a)).toBe(formKey(b));
    b.parts[0] = { ...b.parts[0], text: b.parts[0].text + "!" };
    expect(formKey(a)).not.toBe(formKey(b));
  });
});

describe("filling the form in", () => {
  const f = form([
    { id: "t", kind: "text", title: "Terms", text: "No refund after 1 March." },
    { id: "h", kind: "yesno", text: "Any heart condition?" },
    { id: "a", kind: "agree", text: "I will tell my leader if I feel unwell." },
    { id: "m", kind: "short", text: "Medicines", optional: true },
    { id: "b", kind: "short", text: "Blood group" },
    { id: "e", kind: "contact", text: "Emergency contact" },
  ]);

  it("goes step by step: read and agree, about you, sign", () => {
    const steps = stepsOf(f);
    expect(steps.map((s) => s.key)).toEqual(["read", "you", "sign"]);
    expect(steps[0].parts.map((p) => p.id)).toEqual(["t", "a"]);
    expect(steps[1].parts.map((p) => p.id)).toEqual(["h", "m", "b", "e"]);
    expect(stepsOf(form([{ id: "a", kind: "agree", text: "I agree" }])).map((s) => s.key)).toEqual(["read", "sign"]);
  });

  it("says what is still missing, part by part", () => {
    expect(problemsIn(f.parts, {})).toEqual({ h: "Choose yes or no.", a: "Tick this to go on.", b: "Fill this in.", e: "Add their name." });
    expect(problemsIn(f.parts, { h: { yes: false }, a: { ticked: true }, b: { text: "O+" }, e: { text: "Sarah", phone: "+44 7700 900123" } })).toEqual({});
  });

  it("asks for details after a yes, and for a real phone number with a contact", () => {
    expect(answerProblem(f.parts[1], { yes: true })).toMatch(/little more/);
    expect(answerProblem(f.parts[1], { yes: true, text: "Stent in 2024" })).toBeNull();
    expect(answerProblem(f.parts[5], { text: "Sarah", phone: "12345" })).toMatch(/phone/);
    expect(answerProblem({ ...f.parts[5], optional: true }, {})).toBeNull();
  });

  it("keeps only answers the form asked for, and no details after a no", () => {
    expect(tidyAnswers(f, { h: { yes: false, text: "left over" }, a: { ticked: true }, zz: { text: "not on the form" }, t: { text: "x" }, m: { text: "   " }, e: { text: " Sarah ", phone: " +44 7700 900123 " } })).toEqual({
      h: { yes: false },
      a: { ticked: true },
      e: { text: "Sarah", phone: "+44 7700 900123" },
    });
  });

  it("flags every question answered yes, with the traveller's own words", () => {
    expect(flagsOf(f, { h: { yes: true, text: "Stent in 2024" } })).toEqual([{ question: "Any heart condition?", details: "Stent in 2024" }]);
    expect(flagsOf(f, { h: { yes: false } })).toEqual([]);
  });

  it("writes each answer as a line", () => {
    expect(answerText(f.parts[1], { yes: true, text: "Stent" })).toBe("Yes: Stent");
    expect(answerText(f.parts[1], { yes: false })).toBe("No");
    expect(answerText(f.parts[2], { ticked: true })).toBe("Ticked");
    expect(answerText(f.parts[3], undefined)).toBe("Left empty");
    expect(answerText(f.parts[5], { text: "Sarah", phone: "+44 7700 900123" })).toBe("Sarah, +44 7700 900123");
  });
});
