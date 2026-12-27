import { describe, expect, it } from "vitest";
import { linkMember } from "../members";
import { ANSWERS, FORM, INK, sign, trek } from "./fixtures";
import { filledByLabel, latestOf, mayFillFor, overviewLine, ownersOf, parseSigned, signForm, signOverview, signReminder, versionsOf } from "./signed";

const member = (id: string) => trek().members.find((m) => m.id === id)!;

/** A form another traveller filled in for a child, as earlier versions of the app let them */
const OLD_KID = { ...sign("m-kid", "u-ravi"), filledByUid: "u-asha", filledByName: "Asha Kulkarni", filledAs: "other" as const };

describe("who may fill in a form", () => {
  it("a traveller for themselves only: not for a traveller with the app, nor for one with no phone", () => {
    expect(mayFillFor(trek(), "u-asha", member("m-asha"))).toBe("self");
    expect(mayFillFor(trek(), "u-asha", member("m-kid"))).toBeNull();
    expect(mayFillFor(trek(), "u-asha", member("m-james"))).toBeNull();
  });

  it("the agency and a tour leader for anyone; a stranger for no one", () => {
    expect(mayFillFor(trek(), "u-ravi", member("m-james"))).toBe("staff");
    expect(mayFillFor(trek(), "agent", member("m-meera"))).toBe("staff");
    expect(mayFillFor(trek(), "stranger", member("m-meera"))).toBeNull();
  });
});

describe("signing", () => {
  const input = { id: "s1", trip: trek(), form: FORM, member: member("m-james"), by: { uid: "u-james", name: "James Whitfield" }, answers: ANSWERS, signature: { kind: "drawn" as const, path: INK }, signerName: " James  Whitfield ", now: 1_800_000_000_000 };

  it("keeps the exact words signed, the answers, the signature, the name and the time", () => {
    const r = signForm(input);
    expect(r).toMatchObject({ ok: true, signed: { id: "s1", tripId: "t1", memberId: "m-james", memberName: "James Whitfield", forUid: "u-james", filledByUid: "u-james", filledAs: "self", signerName: "James Whitfield", signedAt: 1_800_000_000_000, signature: { kind: "drawn", path: INK }, form: { title: "Risk form", parts: FORM.parts }, answers: ANSWERS } });
  });

  it("accepts a typed name from someone who cannot draw", () => {
    expect(signForm({ ...input, signature: { kind: "typed", name: " James Whitfield " } })).toMatchObject({ ok: true, signed: { signature: { kind: "typed", name: "James Whitfield" } } });
  });

  it("refuses an unfinished form, a missing signature, a missing name and someone else's form", () => {
    expect(signForm({ ...input, answers: { heart: { yes: false } } })).toEqual({ ok: false, why: "Some answers are still missing." });
    expect(signForm({ ...input, signature: null })).toMatchObject({ ok: false });
    expect(signForm({ ...input, signature: { kind: "drawn", path: "M1 1 L1 1" } })).toMatchObject({ ok: false });
    expect(signForm({ ...input, signerName: " " })).toMatchObject({ ok: false });
    expect(signForm({ ...input, by: { uid: "u-asha", name: "Asha Kulkarni" } })).toMatchObject({ ok: false });
  });

  it("says who filled it in when a leader did, or another traveller on a form from an earlier version", () => {
    const kid = OLD_KID;
    expect(kid).toMatchObject({ filledAs: "other", filledByUid: "u-asha", filledByName: "Asha Kulkarni", forUid: null });
    expect(filledByLabel(trek(), kid)).toBe("Asha Kulkarni, traveller");
    expect(filledByLabel(trek(), sign("m-meera", "u-ravi"))).toBe("Ravi Deshmukh, tour leader");
    expect(filledByLabel(trek(), sign("m-meera", "agent"))).toBe("Office, Sample Himal Treks");
    expect(filledByLabel(trek(), sign("m-james", "u-james"))).toBeNull();
  });

  it("names the filler from the account the server checked, not from what the record claims", () => {
    expect(filledByLabel(trek(), { ...OLD_KID, filledByName: "Sample Himal Treks" })).toBe("Asha Kulkarni, traveller");
  });
});

describe("versions", () => {
  it("a change is a new signed version and the old one stays", () => {
    const v1 = sign("m-james", "u-james", { id: "v1", now: 100 });
    const v2 = sign("m-james", "u-james", { id: "v2", now: 200, answers: { ...ANSWERS, heart: { yes: true, text: "High blood pressure" } }, replaces: "v1" });
    const all = [v2, sign("m-asha", "u-asha"), v1];
    expect(versionsOf(all, "m-james").map((s) => s.id)).toEqual(["v1", "v2"]);
    expect(latestOf(all, "m-james")).toMatchObject({ id: "v2", replaces: "v1" });
    expect(v1.answers.heart).toEqual({ yes: false });
    expect(latestOf(all, "m-meera")).toBeNull();
  });

  it("survives storage: what comes back is what was signed, and junk is refused", () => {
    const s = sign("m-james", "u-james");
    expect(parseSigned(JSON.parse(JSON.stringify({ ...s, receivedAt: 555 })))).toEqual({ ...s, receivedAt: 555 });
    expect(parseSigned(JSON.parse(JSON.stringify({ ...s, receivedAt: null })))).toEqual({ ...s, receivedAt: null });
    expect(parseSigned({ ...s, signature: { kind: "drawn", path: "<script>" } })).toBeNull();
    expect(parseSigned({ ...s, form: { title: "x", parts: [] } })).toBeNull();
    expect(parseSigned(null)).toBeNull();
  });
});

describe("whose form it is", () => {
  it("a form signed on someone's own account counts for them, not for the traveller it names", () => {
    // Asha's phone sends a form that says it is James's
    const forged = { ...sign("m-asha", "u-asha"), memberId: "m-james", memberName: "James Whitfield" };
    const o = signOverview(trek(), FORM, ownersOf(trek().members, [forged]));
    expect(o.signed.map((r) => r.member.name)).toEqual(["Asha Kulkarni"]);
  });

  it("a form signed on the leader's phone follows the name when the person joins and is linked", () => {
    const trip = trek({ members: [...trek().members, { id: "x1", name: "meera_j", color: "indigo", userId: "u-meera", role: "member" }] });
    const linked = { ...trip, ...linkMember(trip, "m-meera", "x1") };
    const signed = ownersOf(linked.members, [sign("m-meera", "u-ravi")]);
    expect(signOverview(linked, FORM, signed).signed.map((r) => [r.member.id, r.member.name])).toEqual([["x1", "Meera Joshi"]]);
  });
});

describe("the operator's list", () => {
  it("shows who has signed, who has not, and whose answers need a look", () => {
    const signed = [sign("m-james", "u-james"), sign("m-asha", "u-asha", { answers: { ...ANSWERS, heart: { yes: true, text: "Asthma inhaler" } } }), OLD_KID];
    const o = signOverview(trek(), FORM, signed);
    expect(o.total).toBe(4); // the tour leader and the office are not asked
    expect(o.signed.map((r) => r.member.name)).toEqual(["Asha Kulkarni", "James Whitfield", "Arjun Kulkarni"]);
    expect(o.notSigned.map((r) => r.member.name)).toEqual(["Meera Joshi"]);
    expect(o.look.map((r) => [r.member.name, r.flags])).toEqual([["Asha Kulkarni", [{ question: "Any heart, lung or blood pressure condition?", details: "Asthma inhaler" }]]]);
    expect(o.rows.find((r) => r.member.id === "m-kid")?.filledBy).toBe("Asha Kulkarni, traveller");
    expect(overviewLine(o, true)).toBe("3 of 4 signed · 1 needs a look");
  });

  it("asks again when the wording changed after someone signed", () => {
    const changed = { ...FORM, parts: FORM.parts.map((p) => (p.id === "risk" ? { ...p, text: "I know this trek goes above 1,400 m." } : p)) };
    const o = signOverview(trek(), changed, [sign("m-james", "u-james")]);
    expect(o.old.map((r) => r.member.name)).toEqual(["James Whitfield"]);
    expect(o.signed).toEqual([]);
  });

  it("uses the latest version only: a no that became a yes needs a look", () => {
    const signed = [sign("m-james", "u-james", { id: "a", now: 1 }), sign("m-james", "u-james", { id: "b", now: 2, answers: { ...ANSWERS, heart: { yes: true, text: "New medicine" } } })];
    const row = signOverview(trek(), FORM, signed).rows.find((r) => r.member.id === "m-james")!;
    expect(row).toMatchObject({ versions: 2, state: "signed" });
    expect(row.flags).toHaveLength(1);
  });

  it("has a line for a trip with no form or no travellers", () => {
    expect(overviewLine(signOverview(trek(), null, []), false)).toMatch(/Risk form/);
    expect(overviewLine(signOverview(trek({ members: trek().members.slice(0, 2) }), FORM, []), true)).toMatch(/Add travellers/);
  });
});

describe("the reminder", () => {
  it("is private to one traveller, carries the link, and never mentions answers", () => {
    const text = signReminder(trek(), member("m-james"), "Risk form", "https://example.org/join/ORB-HAR7K2M");
    expect(text).toContain("Hi James,");
    expect(text).toContain("sign the Risk form for Harishchandragad trek");
    expect(text).toContain("https://example.org/join/ORB-HAR7K2M");
    expect(text).toContain("Sample Himal Treks, +91 98220 00000");
    expect(text).not.toMatch(/health|answer/i);
  });

  it("tells someone with no app to join first, and says so when the form changed", () => {
    expect(signReminder(trek(), member("m-meera"), "Risk form", "L")).toContain("Join the trip in Orbit with this link");
    expect(signReminder(trek(), member("m-james"), "Risk form", "L", true)).toContain("sign it again");
  });
});
