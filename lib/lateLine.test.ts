import { expect, it } from "vitest";
import { lateLine } from "./cutoff";
const next = { id: "n", time: "20:30", place: "Srirangam", note: "" };
it("says leave by when there is time", () => expect(lateLine(next, 405, 12 * 60)).toEqual({ tone: "ok", text: "Leave by 1:45 PM for Srirangam" }));
it("says how late when there is not", () => expect(lateLine(next, 405, 15 * 60 + 42)).toEqual({ tone: "late", text: "Leave now: you'd reach Srirangam around 10:27 PM, 1h 57m late" }));
