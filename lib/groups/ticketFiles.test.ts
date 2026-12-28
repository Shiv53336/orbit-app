import { describe, expect, it } from "vitest";
import type { Member } from "../types";
import { fileWords, matchFiles } from "./ticketFiles";

const P = (names: string[]): Member[] => names.map((name, i) => ({ id: `m${i}`, name, color: "indigo", userId: null, role: "member" }));
const who = (file: string, names: string[], known: string[] = []) => {
  const people = P(names);
  const r = matchFiles([file], people, known)[0];
  return { is: people.find((m) => m.id === r.memberId)?.name ?? null, maybe: r.maybe.map((id) => people.find((m) => m.id === id)!.name) };
};
const LIST = ["Asha Kulkarni", "Asha Patil", "Rohan Patil", "Dr. Henry Whitfield"];

describe("sure: the whole name, side by side, and nobody else it could be", () => {
  it("reads the words of a file name, however they are joined", () => {
    expect(fileWords("AshaKulkarni_S5-14.pdf")).toEqual(["asha", "kulkarni", "s5", "14"]);
    expect(fileWords("TICKET-ASHA KULKARNI.PDF")).toEqual(["ticket", "asha", "kulkarni"]);
  });
  it("any capitals, seats, numbers and ticket words around it", () => {
    for (const f of ["Asha_Kulkarni.pdf", "Mrs ASHA KULKARNI.pdf", "ticket (3) asha kulkarni S5 14.pdf", "AshaKulkarni1.jpg", "4521889107_Asha Kulkarni.png", "Asha Kulkarni return.pdf"]) expect(who(f, LIST).is, f).toBe("Asha Kulkarni");
    expect(who("henry whitfield boarding pass.pdf", LIST).is).toBe("Dr. Henry Whitfield");
    expect(who("Priya_Sen_Return.pdf", ["Priya Sen", "Priya Sengupta"]).is).toBe("Priya Sen");
    expect(who("Rohan_Patil_S5.pdf", ["S Patil", "Asha Patil", "Rohan Patil"]).is).toBe("Rohan Patil");
    expect(who("Jo-Ann Smith.pdf", ["Jo Ann Smith", "Ravi Shah"]).is).toBe("Jo Ann Smith");
    expect(who("Ronald McDonald.pdf", ["Ronald McDonald"]).is).toBe("Ronald McDonald");
    expect(who("RONALD MCDONALD.pdf", ["Ronald McDonald"]).is).toBe("Ronald McDonald");
    expect(who("आशा_कुलकर्णी.pdf", ["आशा कुलकर्णी", "रवि शाह"]).is).toBe("आशा कुलकर्णी");
  });
  it("a place of the trip, or a word most of the files share, is not somebody's name", () => {
    expect(who("Asha Kulkarni Varanasi.pdf", LIST).is).toBeNull();
    expect(who("Asha Kulkarni Varanasi.pdf", LIST, ["Train to Varanasi"]).is).toBe("Asha Kulkarni");
    const people = P(LIST);
    expect(matchFiles(["Rajdhani Asha Kulkarni.pdf", "Rajdhani Asha Patil.pdf", "Rajdhani Rohan Patil.pdf"], people).map((r) => r.memberId)).toEqual(["m0", "m1", "m2"]);
  });
  it("keeps the order of the files, for a big group", () => {
    const names = Array.from({ length: 150 }, (_, i) => `Person${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))} Family${String.fromCharCode(97 + (i % 26))}`.toLowerCase());
    const people = P(names);
    expect(matchFiles(names.map((n) => `${n}.pdf`).reverse(), people).map((r) => r.memberId)).toEqual(people.map((m) => m.id).reverse());
  });
});

/** The cases a checker found: each of them was given to somebody, and could have been a stranger */
describe("in doubt it asks", () => {
  const asks = (file: string, names: string[], likely?: string[]) => {
    const r = who(file, names);
    expect(r.is, `${file} for ${names.join(", ")}`).toBeNull();
    if (likely) expect(r.maybe, file).toEqual(likely);
  };
  it("two people with one name: the number Orbit put after the second is never looked for in the file", () => {
    const TWO = ["Asha Patil", "Asha Patil 2", "Rohan Shah"];
    for (const f of ["Asha_Patil_S5_seat_2.pdf", "Asha Patil coach 2 seat 14.pdf", "AshaPatil_B2_31.pdf", "Asha Patil (2).pdf", "2 Asha Patil.pdf", "Asha Patil.pdf"]) asks(f, TWO, ["Asha Patil", "Asha Patil 2"]);
    asks("Asha Patil.pdf", ["Asha Patil", "asha  PATIL"]);
    // The first one has left the trip: it may be her ticket
    asks("Asha Patil.pdf", ["Asha Patil 2", "Rohan Shah"], ["Asha Patil 2"]);
    expect(who("Rohan Shah.pdf", TWO).is).toBe("Rohan Shah");
  });
  it("another traveller's words are in the file too", () => {
    asks("Asha Ravi Kale.pdf", ["Ravi Kale", "Asha R Kale"], ["Ravi Kale", "Asha R Kale"]);
    asks("Asha Ravi Kale.pdf", ["Ravi Kale", "Asha Kale"]);
    asks("Ravi & Asha Kale.pdf", ["Ravi Kale", "Asha Kale"]);
    asks("Ravi Shah booked by Asha Patil Kulkarni.pdf", ["Ravi Shah", "Asha Patil Kulkarni"], ["Asha Patil Kulkarni", "Ravi Shah"]);
  });
  it("a word that may be a name nobody on the list has, spelled another way", () => {
    asks("Asha Ravi Kale.pdf", ["Ravi Kale", "Aasha Kale"]);
    asks("Asha Ravi Kale.pdf", ["Ravi Kale", "Meera Shah"], ["Ravi Kale"]);
  });
  it("a longer name on the list holds the same words, or a shorter one does", () => {
    asks("Asha_Kulkarni.pdf", ["Asha Kulkarni", "Asha Patil Kulkarni"], ["Asha Kulkarni", "Asha Patil Kulkarni"]);
    asks("Asha Patil Kulkarni.pdf", ["Asha Patil", "Asha Patil Kulkarni"], ["Asha Patil Kulkarni", "Asha Patil"]);
    asks("Asha_Kulkarni_S5.pdf", ["Asha Patil Kulkarni", "Rohan Shah"], ["Asha Patil Kulkarni"]);
    asks("Ravi Kale.pdf", ["Ravi Kale", "R Kale"], ["Ravi Kale", "R Kale"]);
    expect(who("Ravi Kale.pdf", ["Ravi Kale", "A Kale"]).is).toBe("Ravi Kale");
  });
  it("a coach letter is not an initial, and an initial is not a name", () => {
    asks("Kale_A1_22.pdf", ["A Kale", "Ravi Kale", "Sunita Kale"], ["A Kale", "Ravi Kale", "Sunita Kale"]);
    asks("Patil_S5_14.pdf", ["S Patil", "Asha Patil", "Rohan Patil"]);
    asks("Patil S 5.pdf", ["S Patil", "Asha Patil"]);
    asks("A Kale.pdf", ["A Kale", "Ravi Kale"]);
    asks("A_Kale_S5.pdf", ["Asha Kale", "Ajay Kale"]);
  });
  it("part of a name, the words turned round, or a name with nothing between it", () => {
    asks("asha.pdf", LIST, ["Asha Kulkarni", "Asha Patil"]);
    asks("KULKARNI ASHA.pdf", LIST, ["Asha Kulkarni"]);
    asks("Kumar Ajay.pdf", ["Ajay Kumar", "Ravi Shah"], ["Ajay Kumar"]);
    asks("ashakale.pdf", ["Ravi Shah", "Asha Kale"], ["Asha Kale"]);
    asks("Nur Aisyah.pdf", ["Nur Aisyah binti Mohd Zul", "Hafiz bin Rahman"], ["Nur Aisyah binti Mohd Zul"]);
    asks("IMG_20270108.jpg", LIST, []);
  });
  it("one word is never enough", () => {
    asks("Goa entry.pdf", ["Goa", "Meera Shah"], ["Goa"]);
    asks("Sai darshan.pdf", ["Sai", "Darshan Shah"]);
    asks("Train ticket Asha.pdf", ["Asha", "Asha Kale"]);
    asks("Sukarno-ferry.pdf", ["Sukarno", "Ravi Shah"], ["Sukarno"]);
  });
});
