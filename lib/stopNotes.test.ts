import { describe, expect, it } from "vitest";
import { stopName, tellsSomething } from "./stopNotes";

describe("which notes get a card in Notes", () => {
  it("leaves out a bare distance, drive or road number", () => {
    for (const s of ["", "  ", "39 km", "≈ 120 km", "NH44", "via NH 765", "62 km, 1 h 30 min", "NH44 · 120 km", "2 h drive"]) expect(tellsSomething(s), s).toBe(false);
  });
  it("keeps what there is to know or do", () => {
    for (const s of ["1–1.5 hours", "2 h 30 min", "1–2 hours on weekends", "39 km, fill the tank first", "NH44 is closed after 9 PM", "Optional", "₹100"]) expect(tellsSomething(s), s).toBe(true);
  });
});

describe("the stop's name under a note", () => {
  it("is never cut to nothing", () => {
    expect(stopName("(Optional) Museum of Art")).toBe("Museum of Art");
    expect(stopName("Reach 5,000 steps viewpoint")).toBe("Reach 5,000 steps viewpoint");
    expect(stopName("Sarnath, Dhamek Stupa")).toBe("Sarnath");
    expect(stopName("Tirupati — check-in")).toBe("Tirupati");
    expect(stopName("(Optional)")).toBe("(Optional)");
  });
});
