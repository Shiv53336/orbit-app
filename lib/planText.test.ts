import { describe, expect, it } from "vitest";
import { applyImport, planImport } from "./import/apply";
import { normalizeDraft } from "./import/draft";
import { needsPageImages } from "./import/pdf";
import { dayStay, dayTitle, editedDay, keptEnglish, languageLabel, stopNote, stopPlace } from "./planText";
import type { Day, Stop } from "./types";

const stop: Stop = { id: "s1", time: "09:30", place: "मल्लिकार्जुन दर्शन", note: "शीघ्र दर्शन तिकीट", placeEn: "Mallikarjuna Darshan", noteEn: "Quick darshan ticket" };

describe("English copy of an imported plan", () => {
  it("shows English only when asked and when there is a copy", () => {
    expect(stopPlace(stop, true)).toBe("Mallikarjuna Darshan");
    expect(stopNote(stop, true)).toBe("Quick darshan ticket");
    expect(stopPlace(stop, false)).toBe("मल्लिकार्जुन दर्शन");
    // A stop added by hand later has no copy: it stays as typed
    expect(stopPlace({ place: "जेवण" }, true)).toBe("जेवण");
    // Translated name, note edited since: the edited note shows
    expect(stopNote({ placeEn: "X", note: "नवीन" }, true)).toBe("नवीन");
    const day: Day = { title: "हैदराबाद → श्रीशैलम", titleEn: "Hyderabad → Srisailam", stay: "महानंदी", stayEn: "Mahanandi", stops: [] };
    expect(dayTitle(day, true)).toBe("Hyderabad → Srisailam");
    expect(dayStay(day, true)).toBe("Mahanandi");
    expect(dayStay({ stay: undefined }, true)).toBe("");
  });

  it("drops the English copy of whatever an edit changes", () => {
    expect(keptEnglish(stop, stop.place, stop.note)).toEqual({ placeEn: "Mallikarjuna Darshan", noteEn: "Quick darshan ticket" });
    expect(keptEnglish(stop, stop.place, "नवीन टीप")).toEqual({ placeEn: "Mallikarjuna Darshan" });
    expect(keptEnglish(stop, "श्रीशैलम", stop.note)).toEqual({});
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
    expect(languageLabel("Swahili")).toBe("Swahili");
  });
});

describe("reading non-English plans", () => {
  it("keeps English copies and the language from the AI reply", () => {
    const d = normalizeDraft({
      title: "तीर्थयात्रा",
      language: "Marathi",
      days: [
        {
          day: 1,
          date: "2027-01-23",
          title: "हैदराबाद → श्रीशैलम",
          titleEn: "Hyderabad → Srisailam",
          stay: "महानंदी",
          stayEn: "Mahanandi",
          stops: [{ time: "04:00", estimated: false, place: "हैदराबादहून निघा", note: "", mode: "car", mapQuery: "Hyderabad, Telangana", placeEn: "Leave Hyderabad", noteEn: "" }],
        },
      ],
    });
    expect(d.language).toBe("Marathi");
    expect(d.days[0]).toMatchObject({ titleEn: "Hyderabad → Srisailam", stayEn: "Mahanandi" });
    expect(d.days[0].stops[0]).toMatchObject({ placeEn: "Leave Hyderabad", mode: "car", mapQuery: "Hyderabad, Telangana" });
  });

  it("has no language for English plans", () => {
    const d = normalizeDraft({ title: "Goa", language: "English", days: [{ day: 1, title: "Arrive", stops: [{ time: "10:00", place: "Calangute Beach", placeEn: "", note: "" }] }] });
    expect(d.language).toBeUndefined();
    expect(d.days[0].stops[0].placeEn).toBeUndefined();
  });

  it("sends page images for Indian-script PDFs", () => {
    expect(needsPageImages("द वस १ २३ जा ने वा री")).toBe(true);
    expect(needsPageImages("திருப்பதி")).toBe(true);
    expect(needsPageImages("Day 1: Pune → Goa")).toBe(false);
  });
});

describe("importing a Marathi plan", () => {
  it("stores English copies on days and stops", () => {
    const draft = normalizeDraft({
      language: "Marathi",
      days: [{ day: 1, title: "हैदराबाद → श्रीशैलम", titleEn: "Hyderabad → Srisailam", stay: "महानंदी", stayEn: "Mahanandi", stops: [{ time: "09:30", place: "मल्लिकार्जुन दर्शन", placeEn: "Mallikarjuna Darshan", note: "", noteEn: "" }] }],
    });
    const trip = { startDate: "2027-01-23", days: [{ title: "Day 1", stops: [] }] };
    const plan = planImport(trip, draft);
    const s = draft.days[0].stops[0];
    const r = applyImport(trip, draft, plan, [{ day: 1, time: s.time, place: s.place, note: s.note, placeEn: s.placeEn, noteEn: s.noteEn, mode: s.mode, estimated: false, coords: null }]);
    expect(r.days[0]).toMatchObject({ title: "हैदराबाद → श्रीशैलम", titleEn: "Hyderabad → Srisailam", stay: "महानंदी", stayEn: "Mahanandi" });
    expect(r.days[0].stops[0]).toMatchObject({ place: "मल्लिकार्जुन दर्शन", placeEn: "Mallikarjuna Darshan" });
    expect(r.days[0].stops[0].noteEn).toBeUndefined();
  });
});

