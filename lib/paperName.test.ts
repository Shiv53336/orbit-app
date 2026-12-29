import { describe, expect, it } from "vitest";
import { nameFromFile, namesFor } from "./paperName";

describe("a paper's name from its file", () => {
  it("keeps the words and drops the stamps", () => {
    expect(nameFromFile("Tirth_Yatra_Detailed_Plan_English_261208_103135.pdf")).toBe("Tirth Yatra Detailed Plan English");
    expect(nameFromFile("Asha ticket.pdf")).toBe("Asha ticket");
    expect(nameFromFile("boarding-pass-6E-412.pdf")).toBe("Boarding pass 6E 412");
    expect(nameFromFile("hotel voucher (2).pdf")).toBe("Hotel voucher");
    expect(nameFromFile("Train 22436.pdf")).toBe("Train 22436");
    expect(nameFromFile("टिकट वाराणसी.pdf")).toBe("टिकट वाराणसी");
  });
  it("is empty when the file's name says nothing", () => {
    for (const f of ["IMG_20261228_103135.jpg", "IMG-20261228-WA0004.jpg", "WhatsApp Image 2026-12-28 at 10.31.03 AM.jpeg", "Screenshot_20261228-103135.png", "Screenshot 2026-12-28 at 10.31.03.png", "scan0001.pdf", "7f3a9c12d4e5.pdf", "document (3).pdf", "12345678.pdf"]) expect([f, nameFromFile(f)]).toEqual([f, ""]);
  });
  it("gives each file its own", () => {
    expect(namesFor(["Asha ticket.pdf", "Vikram ticket.pdf"], "")).toEqual(["Asha ticket", "Vikram ticket"]);
    expect(namesFor(["IMG_1234567.jpg", "IMG_1234568.jpg"], "Train tickets")).toEqual(["Train tickets 1/2", "Train tickets 2/2"]);
    expect(namesFor(["IMG_1234567.jpg", "Asha.pdf"], "Train tickets")).toEqual(["Train tickets", "Asha"]);
    expect(namesFor(["ticket.pdf", "ticket (1).pdf"], "")).toEqual(["Ticket 1/2", "Ticket 2/2"]);
    expect(namesFor(["IMG_1234567.jpg"], "")).toEqual([""]);
  });
});
