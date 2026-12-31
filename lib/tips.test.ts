import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { endTips, friendAt, LAST_WORDS, tipDone, tipsDone, tipsFor, tipsSeen, type TipTrip } from "./tips";

const ids = (t: Partial<TipTrip>) => tipsFor({ set: "trip", canEdit: true, planned: true, joined: false, ...t }).map((x) => x.id);

describe("which tips a first trip gets", () => {
  it("is four taps for the person who made the trip", () => {
    expect(ids({})).toEqual(["day", "add", "ask", "split"]);
  });
  it("starts with the first stop when nothing is planned yet", () => {
    expect(ids({ planned: false })).toEqual(["add", "ask", "split"]);
    expect(tipsFor({ set: "trip", canEdit: true, planned: false, joined: false })[0].say).toContain("first stop");
  });
  it("leaves out what a client of an agency can't do, and an invite once somebody is in", () => {
    expect(ids({ canEdit: false })).toEqual(["day", "split"]);
    expect(ids({ joined: true })).toEqual(["day", "add", "split"]);
  });
  it("gives an agency the plan, the link, the update and the payments", () => {
    expect(ids({ set: "agency", planned: false })).toEqual(["plan", "link", "tell", "paid"]);
    expect(ids({ set: "agency", joined: true })).toEqual(["tell", "paid"]);
  });
  it("keeps the words short", () => {
    for (const set of ["trip", "agency"] as const) for (const planned of [true, false]) for (const t of tipsFor({ set, canEdit: true, planned, joined: false })) expect(t.say.length).toBeLessThanOrEqual(42);
    expect(Object.values(LAST_WORDS).every((w) => w.length < 30)).toBe(true);
  });
  it("points only at things the screens have marked", () => {
    const src = ["components/trip/plan/DayCard.tsx", "components/trip/InviteGroupCard.tsx", "components/trip/plan/PlanTicket.tsx", "components/agency/manage/Tickets.tsx", "components/agency/ManageTab.tsx"].map((f) => readFileSync(f, "utf8")).join();
    const names = (["trip", "agency"] as const).flatMap((set) => tipsFor({ set, canEdit: true, planned: set === "trip", joined: false }).flatMap((t) => t.at)).flatMap((a) => /data-tip="(\w+)"/.exec(a)?.[1] ?? []);
    expect(names.length).toBeGreaterThan(4);
    for (const n of names) expect(src).toMatch(new RegExp(`\\b(data-)?tip="${n}"`));
    for (const f of ["tip-friend", "tip-guide"]) expect(existsSync(`public/art/${f}.webp`)).toBe(true);
  });
});

describe("who has had them", () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } });
  });
  it("goes on where the person was, then never again, each set and each person apart", () => {
    tipDone("a", "trip", "day");
    tipDone("a", "trip", "day");
    expect(tipsDone("a", "trip")).toEqual(["day"]);
    expect(tipsSeen("a", "trip")).toBe(false);
    endTips("a", "trip");
    tipDone("a", "trip", "add");
    expect(tipsSeen("a", "trip")).toBe(true);
    expect(tipsSeen("a", "agency")).toBe(false);
    expect(tipsSeen("b", "trip")).toBe(false);
  });
});

describe("where the friend stands", () => {
  it("is under the lit thing, or over it near the foot of the screen", () => {
    expect(friendAt({ left: 0, top: 300, width: 100, height: 60 }, 800, 142)).toEqual({ top: 378 });
    expect(friendAt({ left: 0, top: 734, width: 88, height: 72 }, 800, 142)).toEqual({ bottom: 84 });
  });
});

it("moves nothing with Reduce Motion on", () => {
  expect(readFileSync("components/trip/tips.css", "utf8")).toMatch(/prefers-reduced-motion: reduce\) \{[\s\S]*\.tp-hole > i,[\s\S]*animation: none !important;/);
});
