import { describe, expect, it } from "vitest";
import type { Trip } from "../types";
import { csvCell, csvFile, csvStyle, fileStem, payCsv } from "./export";

const trip = {
  name: "Goa",
  ownerId: "o",
  members: [
    { id: "o", name: "Agency", color: 0, userId: "o", role: "owner" },
    { id: "a", name: "Asha Rao", color: 1, userId: null, role: "member" },
  ],
  agency: { ownerId: "o", name: "Agency", leaders: [] },
  pay: { price: 125050, currency: "EUR", paid: { a: 25000 }, records: { r: { id: "r", memberId: "a", amount: 25000, date: "2026-12-01", method: "cash", ref: "", at: 1, by: "o" } } },
} as unknown as Trip;

describe("the saved lists open in columns (AGP-10)", () => {
  it("uses the marks this phone's language uses", () => {
    expect(csvStyle("en-IN")).toEqual({ sep: ",", dec: "." });
    expect(csvStyle("en-US")).toEqual({ sep: ",", dec: "." });
    for (const l of ["de-DE", "fr-FR", "es-ES", "pl-PL", "pt-BR"]) expect(csvStyle(l)).toEqual({ sep: ";", dec: "," });
    expect(csvStyle("de-CH")).toEqual({ sep: ";", dec: "." });
    expect(csvStyle("not a language")).toEqual({ sep: ",", dec: "." });
  });

  it("writes amounts so that they can be added up", () => {
    expect(payCsv(trip, "2026-12-29", csvStyle("en-GB"))).toContain("Asha Rao,1250.50,250.00,1000.50,");
    expect(payCsv(trip, "2026-12-29", csvStyle("de-DE"))).toContain('Asha Rao;"1250,50";"250,00";"1000,50";');
  });

  it("quotes either mark, keeps numbers and never lets a name be a formula", () => {
    expect(csvFile([["Rao, Asha", "a;b", 'say "hi"']], { sep: ";", dec: "," })).toBe('\uFEFF"Rao, Asha";"a;b";"say ""hi"""\r\n');
    expect([csvCell("-40,50"), csvCell("-40.50"), csvCell("=1+1")]).toEqual(['"-40,50"', "-40.50", "'=1+1"]);
  });
});

describe("the name of a saved file (AGP-9)", () => {
  it("keeps every script, and leaves out what a file name can't hold", () => {
    expect(fileStem("काशी यात्रा")).toBe("काशी-यात्रा");
    expect(fileStem("São Paulo")).toBe("São-Paulo");
    expect(fileStem("رحلة العمرة")).toBe("رحلة-العمرة");
    expect(fileStem("Goa / Dec: 12?")).toBe("Goa-Dec-12");
    expect(fileStem("🎉")).toBe("trip");
    expect([...fileStem("Kashmir in tulip season with houseboat stay and Gulmarg gondola")].length).toBeLessThanOrEqual(40);
  });
});
