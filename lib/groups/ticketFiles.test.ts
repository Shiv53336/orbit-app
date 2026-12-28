import { describe, expect, it } from "vitest";
import type { Member } from "../types";
import { fileWords, matchFiles } from "./ticketFiles";

const P = (names: string[]): Member[] => names.map((name, i) => ({ id: `m${i}`, name, color: "indigo", userId: null, role: "member" }));
const who = (file: string, names: string[]) => {
  const people = P(names);
  const r = matchFiles([file], people)[0];
  return { is: people.find((m) => m.id === r.memberId)?.name ?? null, maybe: r.maybe.map((id) => people.find((m) => m.id === id)!.name) };
};

describe("whose ticket a file is, from its name alone", () => {
  const LIST = ["Asha Kulkarni", "Asha Patil", "Rohan Patil", "Dr. Henry Whitfield"];

  it("reads the words of a file name, however they are joined", () => {
    expect([...fileWords("AshaKulkarni_S5-14.pdf")]).toEqual(["asha", "kulkarni", "s", "5", "14"]);
    expect([...fileWords("TICKET-ASHA KULKARNI.PDF")]).toEqual(["ticket", "asha", "kulkarni"]);
  });

  it("takes a file when the whole name is in it, in any order and any capitals", () => {
    for (const f of ["Asha_Kulkarni.pdf", "KULKARNI-ASHA-MRS.pdf", "ticket (3) asha kulkarni S5 14.pdf", "AshaKulkarni1.jpg", "4521889107_Kulkarni Asha.png"]) expect(who(f, LIST).is, f).toBe("Asha Kulkarni");
    expect(who("henry whitfield boarding pass.pdf", LIST).is).toBe("Dr. Henry Whitfield");
  });

  it("never picks from part of a name: it says who it may be", () => {
    expect(who("asha.pdf", LIST)).toEqual({ is: null, maybe: ["Asha Kulkarni", "Asha Patil"] });
    expect(who("rohan-ticket.pdf", LIST)).toEqual({ is: null, maybe: ["Rohan Patil"] });
    expect(who("IMG_20270108.jpg", LIST)).toEqual({ is: null, maybe: [] });
    // Words inside other words do not count
    expect(who("ashapatilsomething.pdf", LIST)).toEqual({ is: null, maybe: [] });
  });

  it("two people with the same name are never told apart by a guess", () => {
    expect(who("Asha Patil.pdf", ["Asha Patil", "asha patil", "Ravi Shah"])).toEqual({ is: null, maybe: ["Asha Patil", "asha patil"] });
  });

  it("two people named in one file: neither is picked", () => {
    expect(who("Ravi Shah booked by Asha Patil Kulkarni.pdf", ["Ravi Shah", "Asha Patil Kulkarni", "Rohan Mehta"])).toEqual({ is: null, maybe: ["Asha Patil Kulkarni", "Ravi Shah"] });
    expect(who("Ravi Shah, Asha Patil.pdf", ["Ravi Shah", "Asha Patil"]).is).toBeNull();
  });

  it("the longer name wins when a shorter one is inside it", () => {
    expect(who("Asha Patil Kulkarni.pdf", ["Asha Patil", "Asha Patil Kulkarni"]).is).toBe("Asha Patil Kulkarni");
    expect(who("Asha Patil.pdf", ["Asha Patil", "Asha Patil Kulkarni"]).is).toBe("Asha Patil");
  });

  it("a parent's name after bin or binti may be left out, and names in other scripts work", () => {
    expect(who("Nur Aisyah.pdf", ["Nur Aisyah binti Mohd Zul", "Hafiz bin Rahman"]).is).toBe("Nur Aisyah binti Mohd Zul");
    expect(who("आशा_कुलकर्णी.pdf", ["आशा कुलकर्णी", "रवि शाह"]).is).toBe("आशा कुलकर्णी");
  });

  it("someone with one name is matched only when nobody else has that word", () => {
    expect(who("Sukarno-ferry.pdf", ["Sukarno", "Ravi Shah"]).is).toBe("Sukarno");
    expect(who("Ravi.pdf", ["Ravi", "Ravi Shah"])).toEqual({ is: null, maybe: ["Ravi", "Ravi Shah"] });
  });

  it("keeps the order of the files, for a big group", () => {
    const names = Array.from({ length: 150 }, (_, i) => `Person${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} Family${String.fromCharCode(97 + (i % 26))}`);
    const people = P(names);
    expect(matchFiles(names.map((n) => `${n}.pdf`).reverse(), people).map((r) => r.memberId)).toEqual(people.map((m) => m.id).reverse());
  });
});
