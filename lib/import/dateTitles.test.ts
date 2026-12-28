import { describe, expect, it } from "vitest";
import { isOnlyDate, withoutDate, withoutDateTitles } from "./dateTitles";

describe("dates written as titles", () => {
  it("knows a title that is only a date", () => {
    for (const t of ["5th January", "5 Jan 2024", "Tue, 5 Jan", "January 5, 2024", "05/01/2024", "2024-01-05", "5 to 8 January 2024", "Day 2 (6 Jan)", "Sunday", "18 दिसंबर", "5 de mayo", "5.1.24"]) expect([t, isOnlyDate(t)]).toEqual([t, true]);
  });

  it("leaves everything else alone", () => {
    for (const t of ["Arrival in Goa", "Day 3", "May flowers", "Sunday market", "Good Friday", "Fort 7", "10-12 km walk", "Terminal 2 to 4", "Avenida 5 de Mayo", "26 January Parade", "Rajdhani 12951", "Old Goa (North)", ""]) expect(withoutDate(t)).toBe(t);
  });

  it("takes the date off the edge of a title", () => {
    expect(withoutDate("5 Jan 2024: Arrival in Goa")).toBe("Arrival in Goa");
    expect(withoutDate("Tue, 5 Jan - Old Goa and Panjim")).toBe("Old Goa and Panjim");
    expect(withoutDate("Day 1 - 5 Jan - Fly to Leh - rest")).toBe("Fly to Leh - rest");
    expect(withoutDate("Arrive in Goa (5 Jan)")).toBe("Arrive in Goa");
    expect(withoutDate("Goa (North), 5 Jan")).toBe("Goa (North)");
    expect(withoutDate("Goa trip 5 Jan 2024")).toBe("Goa trip");
    expect(withoutDate("Kashi yatra from 5 to 8 January 2024")).toBe("Kashi yatra");
    expect(withoutDate("5 Jan 2024 Arrival in Goa")).toBe("Arrival in Goa");
    expect(withoutDate("5 Jan 2024")).toBe("");
  });

  it("cleans a draft's name, day titles and their English, and keeps the days' own dates", () => {
    const draft = withoutDateTitles({
      title: "5 Jan 2024",
      days: [
        { day: 1, date: "2024-01-05", title: "5 जनवरी", titleEn: "5 January", stay: "Hotel", stops: [] },
        { day: 2, date: "2024-01-06", title: "Old Goa", titleEn: "Old Goa, 6 Jan", stay: "", stops: [] },
      ],
    });
    expect(draft.title).toBe("");
    expect(draft.days[0]).toEqual({ day: 1, date: "2024-01-05", title: "", stay: "Hotel", stops: [] });
    expect(draft.days[1]).toMatchObject({ date: "2024-01-06", title: "Old Goa", titleEn: "Old Goa" });
  });
});
