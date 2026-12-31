import { existsSync, readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { endTips, friendAt, isClear, lastWords, scrollFor, tipDone, tipsDone, tipsFor, tipsSeen, type Box, type TipTrip } from "./tips";

const ids = (t: Partial<TipTrip>) => tipsFor({ set: "trip", canEdit: true, planned: true, joined: false, ...t }).map((x) => x.id);

describe("which tips a first trip gets", () => {
  it("is four taps for the person who made the trip", () => {
    expect(ids({})).toEqual(["day", "add", "ask", "split"]);
  });
  it("starts with the first stop when nothing is planned yet", () => {
    expect(ids({ planned: false })).toEqual(["add", "ask", "split"]);
    expect(tipsFor({ set: "trip", canEdit: true, planned: false, joined: false })[0].say).toBe("Start here.");
  });
  it("starts on an empty plan at the gold button of its ticket, before the plus in the bar", () => {
    expect(tipsFor({ set: "trip", canEdit: true, planned: false, joined: false })[0].at).toEqual(['[data-tip="start"]', '[data-tip="import"]', ".pp-add"]);
    // The sights when a place is known, and the import under it only then is not the gold one
    expect(readFileSync("components/trip/plan/PlanTicket.tsx", "utf8")).toMatch(/tone="gold" data-tip="start"[\s\S]*tone=\{at \? "line" : "gold"\} data-tip="import"/);
  });
  it("opens a day that is folded, never one whose stops are showing", () => {
    expect(tipsFor({ set: "trip", canEdit: true, planned: true, joined: false })[0].at).toEqual(['[data-closed]:not([data-state="done"]) .pl-dh']);
    expect(readFileSync("components/trip/plan/DayCard.tsx", "utf8")).toContain("data-closed={(n > 0 && !open) || undefined}");
  });
  it("says somebody is ready only when there is a plan", () => {
    expect(lastWords({ set: "trip", canEdit: true, planned: true })).toBe("You’re ready to go!");
    expect(lastWords({ set: "trip", canEdit: true, planned: false })).toBe("Add a stop when you’re ready.");
    expect(lastWords({ set: "agency", canEdit: true, planned: false })).toBe("Add a plan when you’re ready.");
    expect(lastWords({ set: "trip", canEdit: false, planned: false })).toBe("The plan is on its way.");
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
    for (const set of ["trip", "agency"] as const) for (const canEdit of [true, false]) for (const planned of [true, false]) expect(lastWords({ set, canEdit, planned }).length).toBeLessThan(30);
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
  const box = (top: number, height: number): Box => ({ left: 0, top, width: 100, height });
  it("is under the lit thing, or over it near the foot of the screen", () => {
    const room = { top: 24, bottom: 740 };
    expect(friendAt(box(300, 60), room, 142)).toBe(378);
    expect(friendAt(box(740, 60), room, 142)).toBe(580);
  });
  it("is over a thing when the tabs would be under it", () => {
    // 360 x 740, tabs from 680: there is room on the screen, but not above the tabs
    expect(friendAt(box(440, 90), { top: 0, bottom: 680 }, 142)).toBe(280);
  });
  it("keeps all of a tall friend on the screen, with large text too", () => {
    const room = { top: 24, bottom: 540 };
    for (const friend of [142, 260, 380, 500]) for (let top = 24; top < 480; top += 12) {
      const at = friendAt(box(top, 60), room, friend);
      expect(at).toBeGreaterThanOrEqual(room.top);
      expect(at + friend).toBeLessThanOrEqual(room.bottom);
    }
  });
});

describe("bringing a thing into view", () => {
  const box = (top: number, height: number): Box => ({ left: 0, top, width: 100, height });
  const after = (b: Box, by: number) => ({ ...b, top: b.top - by });
  it("leaves the page alone when the thing is clear and the friend fits", () => {
    expect(scrollFor(box(300, 90), { top: 142, bottom: 680 }, { top: 0, bottom: 680 }, 142)).toBe(0);
  });
  it("brings a day out from under the bars of a laptop, to the middle", () => {
    const page = { top: 194, bottom: 800 };
    expect(isClear(box(22, 122), page)).toBe(false);
    const b = after(box(22, 122), scrollFor(box(22, 122), page, { top: 0, bottom: 800 }, 142));
    expect(b.top).toBe(436);
    expect(isClear(b, page)).toBe(true);
  });
  it("puts it at the foot of a phone on its side, with all of the friend over it", () => {
    const page = { top: 142, bottom: 360 };
    const room = { top: 0, bottom: 360 };
    const b = after(box(120, 122), scrollFor(box(120, 122), page, room, 142));
    expect(isClear(b, page)).toBe(true);
    expect(friendAt(b, room, 142)).toBe(70);
    expect(friendAt(b, room, 142) + 142).toBeLessThan(b.top);
  });
  it("leaves room for large words on a small phone", () => {
    const page = { top: 142, bottom: 539 };
    const room = { top: 0, bottom: 539 };
    const b = after(box(300, 72), scrollFor(box(300, 72), page, room, 364));
    expect(isClear(b, page)).toBe(true);
    expect(friendAt(b, room, 364) + 364).toBeLessThanOrEqual(b.top);
  });
  it("shows the top of a thing that is taller than the page, and asks for nothing more", () => {
    const page = { top: 142, bottom: 360 };
    const b = after(box(500, 300), scrollFor(box(500, 300), page, { top: 0, bottom: 360 }, 142));
    expect(b.top).toBe(142);
    expect(isClear(b, page)).toBe(true);
    expect(scrollFor(b, page, { top: 0, bottom: 360 }, 142)).toBe(0);
  });
});

it("takes a screen reader to the lit button and reads the tip with it", () => {
  const src = readFileSync("components/trip/Tips.tsx", "utf8");
  expect(src).toContain('setAttribute("aria-describedby", SAY)');
  expect(src).toContain("<p id={SAY}>");
  expect(src).toContain("button.focus({ preventScroll: true })");
});

it("moves nothing with Reduce Motion on", () => {
  expect(readFileSync("components/trip/tips.css", "utf8")).toMatch(/prefers-reduced-motion: reduce\) \{[\s\S]*\.tp-hole > i,[\s\S]*animation: none !important;/);
});
