import { describe, expect, it } from "vitest";
import { applyImport, planImport } from "./import/apply";
import { normalizeDraft } from "./import/draft";
import { needsPageImages } from "./import/pdf";
import { autoTitle, dayStay, dayTitle, editedDay, keptEnglish, languageLabel, shortDayTitle, softBreaks, stopNote, stopPlace } from "./planText";
import type { Day, Stop } from "./types";

const stop: Stop = { id: "s1", time: "09:30", place: "महाकाली दर्शन", note: "शीघ्र दर्शन तिकीट", placeEn: "Mahakali Darshan", noteEn: "Quick darshan ticket" };

describe("English copy of an imported plan", () => {
  it("shows English only when asked and when there is a copy", () => {
    expect(stopPlace(stop, true)).toBe("Mahakali Darshan");
    expect(stopNote(stop, true)).toBe("Quick darshan ticket");
    expect(stopPlace(stop, false)).toBe("महाकाली दर्शन");
    // A stop added by hand later has no copy: it stays as typed
    expect(stopPlace({ place: "जेवण" }, true)).toBe("जेवण");
    // Translated name, note edited since: the edited note shows
    expect(stopNote({ placeEn: "X", note: "नवीन" }, true)).toBe("नवीन");
    const day: Day = { title: "नागपूर → चंद्रपूर", titleEn: "Nagpur → Chandrapur", stay: "आसिफाबाद", stayEn: "Asifabad", stops: [] };
    expect(dayTitle(day, true)).toBe("Nagpur → Chandrapur");
    expect(dayStay(day, true)).toBe("Asifabad");
    expect(dayStay({ stay: undefined }, true)).toBe("");
  });

  it("drops the English copy of whatever an edit changes", () => {
    expect(keptEnglish(stop, stop.place, stop.note)).toEqual({ placeEn: "Mahakali Darshan", noteEn: "Quick darshan ticket" });
    expect(keptEnglish(stop, stop.place, "नवीन टीप")).toEqual({ placeEn: "Mahakali Darshan" });
    expect(keptEnglish(stop, "चंद्रपूर", stop.note)).toEqual({});
    expect(keptEnglish(null, "x", "y")).toEqual({});

    const day: Day = { title: "अ", titleEn: "A", stay: "ब", stayEn: "B", stops: [] };
    expect(editedDay(day, "अ", "ब")).toMatchObject({ titleEn: "A", stayEn: "B" });
    const changed = editedDay(day, "नवीन", "ब");
    expect(changed.titleEn).toBeUndefined();
    expect(changed.stayEn).toBe("B");
  });

  it("names languages in their own script", () => {
    expect(languageLabel("Marathi")).toBe("मराठी");
    expect(languageLabel("tamil")).toBe("தமிழ்");
    expect(languageLabel("German")).toBe("Deutsch"); // PLN-41
    expect(languageLabel("Japanese")).toBe("日本語");
    expect(languageLabel("Klingon")).toBe("Klingon");
  });
});

describe("reading non-English plans", () => {
  it("keeps English copies and the language from the AI reply", () => {
    const d = normalizeDraft({
      title: "विदर्भ दर्शन",
      language: "Marathi",
      days: [
        {
          day: 1,
          date: "2027-03-13",
          title: "नागपूर → चंद्रपूर",
          titleEn: "Nagpur → Chandrapur",
          stay: "आसिफाबाद",
          stayEn: "Asifabad",
          stops: [{ time: "04:00", estimated: false, place: "नागपूरहून निघा", note: "", mode: "car", mapQuery: "Nagpur, Maharashtra", placeEn: "Leave Nagpur", noteEn: "" }],
        },
      ],
    });
    expect(d.language).toBe("Marathi");
    expect(d.days[0]).toMatchObject({ titleEn: "Nagpur → Chandrapur", stayEn: "Asifabad" });
    expect(d.days[0].stops[0]).toMatchObject({ placeEn: "Leave Nagpur", mode: "car", mapQuery: "Nagpur, Maharashtra" });
  });

  it("has no language for English plans", () => {
    const d = normalizeDraft({ title: "Goa", language: "English", days: [{ day: 1, title: "Arrive", stops: [{ time: "10:00", place: "Calangute Beach", placeEn: "", note: "" }] }] });
    expect(d.language).toBeUndefined();
    expect(d.days[0].stops[0].placeEn).toBeUndefined();
  });

  it("sends page images for Indian-script PDFs", () => {
    expect(needsPageImages("द वस १ १३ मा र् च")).toBe(true);
    expect(needsPageImages("திருப்பதி")).toBe(true);
    expect(needsPageImages("Day 1: Pune → Goa")).toBe(false);
  });
});

describe("importing a Marathi plan", () => {
  it("stores English copies on days and stops", () => {
    const draft = normalizeDraft({
      language: "Marathi",
      days: [{ day: 1, title: "नागपूर → चंद्रपूर", titleEn: "Nagpur → Chandrapur", stay: "आसिफाबाद", stayEn: "Asifabad", stops: [{ time: "09:30", place: "महाकाली दर्शन", placeEn: "Mahakali Darshan", note: "", noteEn: "" }] }],
    });
    const trip = { startDate: "2027-03-13", days: [{ title: "Day 1", stops: [] }] };
    const plan = planImport(trip, draft);
    const s = draft.days[0].stops[0];
    const r = applyImport(trip, draft, plan, [{ day: 1, time: s.time, place: s.place, note: s.note, placeEn: s.placeEn, noteEn: s.noteEn, mode: s.mode, estimated: false, coords: null }]);
    expect(r.days[0]).toMatchObject({ title: "नागपूर → चंद्रपूर", titleEn: "Nagpur → Chandrapur", stay: "आसिफाबाद", stayEn: "Asifabad" });
    expect(r.days[0].stops[0]).toMatchObject({ place: "महाकाली दर्शन", placeEn: "Mahakali Darshan" });
    expect(r.days[0].stops[0].noteEn).toBeUndefined();
  });
});


describe("a day's name", () => {
  it("is empty while nobody has given one", () => {
    for (const title of [autoTitle(1), "Day 12", "Arrival & Kickoff", "Wrap-up & Departure"]) expect(dayTitle({ title }, false)).toBe("");
    expect(dayTitle({ title: "Day 2 in the hills" }, false)).toBe("Day 2 in the hills");
    expect(dayTitle({ title: "Arrival" }, false)).toBe("Arrival");
  });

  it("is short on the card", () => {
    expect(shortDayTitle("Temples and Sarnath")).toBe("Temples and Sarnath");
    expect(shortDayTitle("Nashik → Satpur (Saptashrungi)")).toBe("Nashik → Satpur (Saptashrungi)");
    expect(shortDayTitle("Satpur → Someshwar → Trimbak → Igatpuri → Akola")).toBe("Satpur to Akola");
    expect(shortDayTitle("Ratnagiri → Ganpatipule (Jaigad) → Nashik")).toBe("Ratnagiri to Nashik");
    expect(shortDayTitle("Queenstown -> Glenorchy -> Paradise -> Queenstown")).toBe("Queenstown and back");
    expect(shortDayTitle("Old town walk, the harbour, the fort at sunset and dinner with the whole family")).toBe("Old town walk, the harbour, the fort at…");
    expect(shortDayTitle("(all of this name stands in brackets, so it stays)")).toMatch(/^\(all of this/);
  });

  it("breaks a very long name inside a word, never near its ends", () => {
    expect(softBreaks("Nagpur to Nashik")).toBe("Nagpur to Nashik");
    const parts = softBreaks("Thiruvananthapuram").split("\u00ad");
    expect(parts.join("")).toBe("Thiruvananthapuram");
    expect(parts.length).toBeGreaterThan(1);
    expect(parts[0].length).toBeGreaterThanOrEqual(4);
    expect(parts.at(-1)!.length).toBeGreaterThanOrEqual(4);
  });
});
