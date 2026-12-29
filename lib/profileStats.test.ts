import { describe, expect, it } from "vitest";
import { NO_DATES } from "./dates";
import { namesOf, profileStats } from "./profileStats";

const NOW = new Date(2026, 11, 29, 10);
const t = (id: string, startDate: string, days: number, places: [string, number, number][] = []) => ({ id, name: id, startDate, days: Array.from({ length: days }, () => ({ title: "", stops: [] })), destinations: places.map(([name, fromDay, toDay]) => ({ id: name, name, fromDay, toDay })) });

describe("the numbers on Profile", () => {
  it("counts days and places of trips that happened, not of those to come", () => {
    const s = profileStats([t("kyoto", "2026-12-20", 3, [["Kyoto", 1, 3]]), t("goa", "2026-12-28", 5, [["Goa", 1, 3], ["Hampi", 4, 5]]), t("later", "2027-03-01", 9, [["Oslo", 1, 9]])], NOW);
    expect(s).toEqual({ daysAway: 5, places: 2, next: "Now" });
  });
  it("a place is counted once, and a trip that names none counts as one", () => {
    expect(profileStats([t("a", "2026-01-01", 2, [["Goa", 1, 2]]), t("b", "2026-02-01", 2, [["goa ", 1, 2]]), t("c", "2026-03-01", 1)], NOW).places).toBe(2);
  });
  it("says what is next", () => {
    expect(profileStats([], NOW).next).toBe("Nothing yet");
    expect(profileStats([t("a", "2026-01-01", 2)], NOW).next).toBe("Nothing yet");
    expect(profileStats([t("a", "2026-12-30", 2)], NOW).next).toBe("Tomorrow");
    expect(profileStats([t("a", "2027-01-23", 2), t("b", NO_DATES, 2)], NOW).next).toBe("In 25 days");
    expect(profileStats([t("b", NO_DATES, 2)], NOW).next).toBe("No dates yet");
  });
  it("names a few and counts the rest", () => {
    expect([namesOf(["A"]), namesOf(["A", "B"]), namesOf(["A", "B", "C"]), namesOf(["A", "B", "C", "D", "E"])]).toEqual(["A", "A and B", "A, B and C", "A, B and 3 more"]);
  });
});
