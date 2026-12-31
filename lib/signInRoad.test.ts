import { describe, expect, it } from "vitest";
import { changeOver, type Rider, type Road } from "./signInRoad";

/** A road that writes down what happens on it. `at` runs when a line is written: somebody taps right then. */
function make(spots: Road["spots"], at: (line: string) => void = () => {}) {
  const log: string[] = [];
  const out = new Set<Rider>();
  const say = (line: string) => {
    log.push(line);
    at(line);
  };
  const road: Road = {
    spots,
    isOut: (id) => out.has(id),
    party: (id, yes) => {
      if (yes) out.add(id);
      else out.delete(id);
      say(`${id} party ${yes ? "out" : "in"}`);
    },
    painted: async () => {},
    drive: async (id, to) => {
      spots[id] = to;
      say(`${id} ${to}`);
    },
    wait: async () => {},
  };
  return { road, log, out };
}

describe("the picture behind sign-in", () => {
  it("lets one drive off before the other pulls in, and its party gets out", async () => {
    const { road, log } = make({ trip: "out", agency: "out" });
    await changeOver(road, "trip", () => true);
    await changeOver(road, "agency", () => true);
    expect(log).toEqual(["trip here", "trip party out", "trip party in", "trip gone", "agency here", "agency party out"]);
  });

  it("drives straight on when the choice changed as it pulled in", async () => {
    let who: Rider = "agency";
    const { road, log } = make({ trip: "gone", agency: "out" }, (line) => {
      if (line === "agency here") who = "trip";
    });
    await changeOver(road, "agency", () => who === "agency");
    await changeOver(road, "trip", () => who === "trip");
    expect(log).toEqual(["agency here", "agency gone", "trip here", "trip party out"]);
  });

  it("stays, and its party gets out again, when it is chosen again before it left", async () => {
    let who: Rider = "agency";
    const { road, log, out } = make({ trip: "here", agency: "out" }, (line) => {
      if (line === "trip party in") who = "trip";
    });
    out.add("trip");
    await changeOver(road, "agency", () => who === "agency");
    await changeOver(road, "trip", () => who === "trip");
    expect(log).toEqual(["trip party in", "trip party out"]);
  });

  it("does nothing for a choice that no longer counts", async () => {
    const { road, log } = make({ trip: "here", agency: "out" });
    await changeOver(road, "agency", () => false);
    expect(log).toEqual([]);
  });
});
