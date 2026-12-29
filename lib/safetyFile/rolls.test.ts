import { describe, expect, it } from "vitest";
import type { RollCall } from "../types";
import { trek } from "./fixtures";
import { SAME_ROLL_MS, allHere, countedBy, countedByGroup, keepRoll, nameIn, parseRoll, rollHistory, rollLine } from "./rolls";
import type { RollEntry } from "./types";

const HOUR = 60 * 60_000;
const T0 = 1_800_000_000_000;
const roll = (label: string, here: string[], at: number, by = "u-ravi"): RollCall => ({ label, here, at, by });
const ids = () => {
  let n = 0;
  return () => `r${++n}`;
};
/** Plays a run of taps the way the app does: each one against the history so far. */
function play(taps: RollCall[], trip = trek()): RollEntry[] {
  const id = ids();
  let history: RollEntry[] = [];
  for (const t of taps) {
    const e = keepRoll(history, t, trip, id);
    if (e) history = [...history.filter((x) => x.id !== e.id), e];
  }
  return history;
}

describe("keeping every roll call", () => {
  it("keeps the time, the checkpoint, who counted, who was there and who was missing", () => {
    const [e] = play([roll("Base village", ["m-asha", "m-james"], T0)]);
    expect(e).toEqual({
      id: "r1",
      label: "Base village",
      startedAt: T0,
      at: T0,
      counted: [{ uid: "u-ravi", name: "Ravi Deshmukh" }],
      here: ["m-asha", "m-james"],
      missing: ["m-meera", "m-kid"],
      names: { "m-asha": "Asha Kulkarni", "m-james": "James Whitfield", "m-meera": "Meera Joshi", "m-kid": "Arjun Kulkarni" },
    });
  });

  it("someone marked not coming is kept as that, not as missing", () => {
    const first: RollCall = { ...roll("Base village", ["m-asha", "m-james"], T0), away: ["m-kid"] };
    const [e] = play([first]);
    expect([e.missing, e.away]).toEqual([["m-meera"], ["m-kid"]]);
    expect(rollLine(e)).toBe("2 of 3 here, 1 missing, 1 not coming");
    expect(parseRoll(JSON.parse(JSON.stringify(e)))).toEqual(e);
    // They come after all, in the same count
    const [later] = play([first, { ...roll("Base village", ["m-asha", "m-james", "m-kid"], T0 + 60_000), away: [] }]);
    expect([later.here, later.missing, later.away]).toEqual([["m-asha", "m-james", "m-kid"], ["m-meera"], []]);
  });

  it("says everyone was here only when everyone on the list was", () => {
    expect(allHere({ here: ["m-asha", "m-james"] })).toBe("Everyone on the list was here.");
    expect(allHere({ here: ["m-asha"], away: [] })).toBe("Everyone on the list was here.");
    expect(allHere({ here: ["m-asha"], away: ["m-kid"] })).toBe("Everyone who was coming was here.");
    expect(allHere({ here: [], away: ["m-kid"] })).toBe("Nobody on the list was coming.");
  });

  it("taps in one count are one roll call, with its first and last time", () => {
    const h = play([roll("Base village", ["m-asha"], T0), roll("Base village", ["m-asha", "m-james"], T0 + 60_000), roll("Base village", ["m-asha", "m-james", "m-meera", "m-kid"], T0 + 120_000)]);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ startedAt: T0, at: T0 + 120_000, missing: [] });
  });

  it("a count at the next checkpoint is a new roll call, and the earlier one is still there", () => {
    const h = play([roll("Base village", ["m-asha", "m-james", "m-meera", "m-kid"], T0), roll("Summit", ["m-asha"], T0 + 3 * HOUR), roll("Summit", ["m-asha", "m-james"], T0 + 3 * HOUR + 1000), roll("Bus", ["m-asha"], T0 + 3 * HOUR + 5000)]);
    expect(h.map((e) => [e.label, e.here.length, e.missing.length])).toEqual([
      ["Base village", 4, 0],
      ["Summit", 2, 2],
      ["Bus", 1, 3],
    ]);
  });

  it("the same place counted again later is another roll call", () => {
    const h = play([roll("Hotel lobby", ["m-asha"], T0), roll("Hotel lobby", ["m-james"], T0 + SAME_ROLL_MS + 1)]);
    expect(h.map((e) => e.here)).toEqual([["m-asha"], ["m-james"]]);
  });

  it("a count named after the first taps is still one roll call", () => {
    const h = play([roll("Roll call", ["m-asha"], T0), roll("Summit", ["m-asha", "m-james"], T0 + 30_000)]);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ label: "Summit", startedAt: T0 });
  });

  it("a late arrival ticked after a long pause is a new entry, and the count that found them missing stays", () => {
    const h = play([roll("Hotel lobby", ["m-asha", "m-james", "m-meera"], T0), roll("Hotel lobby", ["m-asha", "m-james", "m-meera", "m-kid"], T0 + 40 * 60_000)]);
    expect(h.map((e) => [e.startedAt - T0, e.missing])).toEqual([
      [0, ["m-kid"]],
      [40 * 60_000, []],
    ]);
  });

  it("a spelling put right in the name is still one roll call", () => {
    const h = play([roll("Hotel loby", ["m-asha"], T0), roll("Hotel lobby", ["m-asha"], T0 + 20_000), roll("Hotel lobby", ["m-asha", "m-james"], T0 + 40_000)]);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ label: "Hotel lobby", here: ["m-asha", "m-james"] });
  });

  it("ignores a count older than what is already kept", () => {
    const h = play([roll("Summit", ["m-asha"], T0 + 5000)]);
    expect(keepRoll(h, roll("Base village", ["m-james"], T0), trek(), ids())).toBeNull();
  });

  it("never folds two named checkpoints into one", () => {
    expect(play([roll("Base village", ["m-asha"], T0), roll("Summit", ["m-asha", "m-james"], T0 + 30_000)])).toHaveLength(2);
  });

  it("names everyone who counted, once each", () => {
    const [e] = play([roll("Summit", ["m-asha"], T0, "u-ravi"), roll("Summit", ["m-asha", "m-james"], T0 + 1, "agent"), roll("Summit", ["m-asha", "m-james", "m-kid"], T0 + 2, "u-ravi")]);
    expect(countedBy(e)).toBe("Ravi Deshmukh and Office");
  });

  it("writes nothing when what is kept already says the same", () => {
    const h = play([roll("Summit", ["m-asha"], T0)]);
    expect(keepRoll(h, roll("Summit", ["m-asha"], T0), trek(), ids())).toBeNull();
  });

  it("keeps the name of someone taken off the list afterwards", () => {
    const [e] = play([roll("Summit", ["m-asha"], T0)]);
    const later = keepRoll([e], roll("Summit", ["m-asha"], T0 + 1), trek({ members: trek().members.filter((m) => m.id !== "m-meera") }), ids())!;
    expect(nameIn(later, "m-meera")).toBe("Meera Joshi");
    expect(later.missing).toEqual(["m-james", "m-kid"]);
    expect(nameIn(later, "nobody")).toMatch(/no longer/);
  });

  it("reads a kept entry back and refuses junk", () => {
    const [e] = play([roll("Summit", ["m-asha"], T0)]);
    expect(parseRoll(JSON.parse(JSON.stringify(e)))).toEqual(e);
    expect(parseRoll({ label: "x" })).toBeNull();
    expect(parseRoll(null)).toBeNull();
  });
});

describe("the history of a trip", () => {
  it("is every roll call, newest first", () => {
    const h = play([roll("Base village", ["m-asha"], T0), roll("Summit", ["m-asha"], T0 + 3 * HOUR)]);
    expect(rollHistory(trek({ rollCall: roll("Summit", ["m-asha"], T0 + 3 * HOUR) }), h).map((e) => e.label)).toEqual(["Summit", "Base village"]);
  });

  it("an old trip with only its latest count still opens, and shows that count", () => {
    const old = rollHistory(trek({ rollCall: roll("Hotel lobby", ["m-asha", "m-james"], T0) }), []);
    expect(old).toHaveLength(1);
    expect(old[0]).toMatchObject({ label: "Hotel lobby", legacy: true, here: ["m-asha", "m-james"], missing: ["m-meera", "m-kid"], startedAt: T0 });
    expect(rollLine(old[0])).toBe("2 of 4 here, 2 missing");
  });

  it("is empty for a trip that never took one", () => {
    expect(rollHistory(trek(), [])).toEqual([]);
    expect(rollHistory(trek({ rollCall: null }), [])).toEqual([]);
  });

  it("shows the latest count beside the kept ones when it was never kept", () => {
    const h = play([roll("Base village", ["m-asha"], T0)]);
    const all = rollHistory(trek({ rollCall: roll("Summit", ["m-james"], T0 + 5 * HOUR) }), h);
    expect(all.map((e) => [e.label, !!e.legacy])).toEqual([
      ["Summit", true],
      ["Base village", false],
    ]);
  });
});

describe("a trip counted bus by bus (lib/groups)", () => {
  // The trip record says when its count began and who counted each bus; both are kept
  const buses = () => ({
    ...trek(),
    groups: [
      { id: "g-a", name: "Bus A", kind: "bus" as const, leader: "u-ravi", members: ["m-asha", "m-james"] },
      { id: "g-b", name: "Bus B", kind: "bus" as const, leader: "u-agent", members: ["m-meera", "m-kid"] },
    ],
  });

  it("is one roll call with every bus leader who counted, and who counted which bus", () => {
    const [e, ...more] = play(
      [
        { label: "Lunch stop", here: ["m-asha", "m-james"], at: T0, by: "u-ravi", started: T0, counted: { "g-a": { by: "u-ravi", at: T0 } } },
        { label: "Lunch stop", here: ["m-asha", "m-james", "m-meera"], at: T0 + 60_000, by: "u-agent", started: T0, counted: { "g-a": { by: "u-ravi", at: T0 }, "g-b": { by: "u-agent", at: T0 + 60_000 } } },
      ],
      buses(),
    );
    expect(more).toEqual([]);
    expect(e).toMatchObject({ id: `c${T0}`, count: T0, here: ["m-asha", "m-james", "m-meera"], missing: ["m-kid"] });
    expect(e.counted.map((c) => c.uid)).toEqual(["u-ravi", "u-agent"]);
    expect(e.byGroup?.map((g) => [g.name, g.at])).toEqual([
      ["Bus A", T0],
      ["Bus B", T0 + 60_000],
    ]);
    expect(countedByGroup(e)).toContain("Bus A: Ravi Deshmukh");
    expect(parseRoll(JSON.parse(JSON.stringify(e)))).toEqual(e);
  });

  it("two leaders' phones that both begin keeping the same count write the same entry", () => {
    const first: RollCall = { label: "Lunch stop", here: ["m-asha"], at: T0, by: "u-ravi", started: T0 };
    const a = keepRoll([], first, buses(), () => "phone-a");
    const b = keepRoll([], { ...first, here: ["m-asha", "m-meera"], at: T0 + 5_000, by: "u-agent" }, buses(), () => "phone-b");
    expect(a?.id).toBe(b?.id);
  });

  it("a count begun afresh is a new roll call, however soon and under the same name", () => {
    const kept = play([
      { label: "Lunch stop", here: ["m-asha", "m-james", "m-meera"], at: T0, by: "u-ravi", started: T0 },
      { label: "Lunch stop", here: ["m-asha"], at: T0 + 3 * 60_000, by: "u-ravi", started: T0 + 3 * 60_000 },
    ]);
    expect(kept.map((e) => [e.here.length, e.missing.length])).toEqual([
      [3, 1],
      [1, 3],
    ]);
  });

  it("a late tick in the same count, after a long pause, still leaves the earlier entry as it was", () => {
    const kept = play([
      { label: "Lunch stop", here: ["m-asha", "m-james", "m-meera"], at: T0, by: "u-ravi", started: T0 },
      { label: "Lunch stop", here: ["m-asha", "m-james", "m-meera", "m-kid"], at: T0 + 2 * SAME_ROLL_MS, by: "u-ravi", started: T0 },
    ]);
    expect(kept.map((e) => e.missing.length)).toEqual([1, 0]);
    // and the trip's own count is not shown a second time as an old trip's leftover
    const shown = rollHistory({ ...trek(), rollCall: { label: "Lunch stop", here: ["m-asha", "m-james", "m-meera", "m-kid"], at: T0 + 2 * SAME_ROLL_MS, by: "u-ravi", started: T0 } }, kept);
    expect(shown.filter((e) => e.legacy)).toEqual([]);
  });
});
