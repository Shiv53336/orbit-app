import { describe, expect, it } from "vitest";
import { normalizeDraft, parseClock } from "./draft";
import { detectMode, draftStartDate, findDate, parseItineraryText } from "./parse";

const REF = "2026-12-10";

describe("clock times", () => {
  it("reads the usual ways people write times", () => {
    expect(parseClock("07:15 AM")).toBe("07:15");
    expect(parseClock("7.15pm")).toBe("19:15");
    expect(parseClock("12:30 PM")).toBe("12:30");
    expect(parseClock("12:15 a.m.")).toBe("00:15");
    expect(parseClock("0715 hrs")).toBe("07:15");
    expect(parseClock("19:30")).toBe("19:30");
    expect(parseClock("7 AM")).toBe("07:00");
    expect(parseClock("25:00")).toBeNull();
    expect(parseClock("13 PM")).toBeNull();
    expect(parseClock("soon")).toBeNull();
  });
});

describe("dates", () => {
  it("finds dates and fills in the year from the trip", () => {
    expect(findDate("Day 1 (Dec 18):", REF)?.date).toBe("2026-12-18");
    expect(findDate("18th December 2026", REF)?.date).toBe("2026-12-18");
    expect(findDate("Thu, 18 Dec", REF)?.date).toBe("2026-12-18");
    expect(findDate("Jan 23", REF)?.date).toBe("2027-01-23");
    expect(findDate("18/12", REF)?.date).toBe("2026-12-18");
    expect(findDate("2026-12-19", REF)?.date).toBe("2026-12-19");
    expect(findDate("Feb 30", REF)).toBeNull();
    expect(findDate("18/12", REF, false)).toBeNull();
  });
});

describe("transport modes", () => {
  it("spots flights, trains, buses, cabs, own cars and boats", () => {
    expect(detectMode("IndiGo 6E-412 flight Pune to Varanasi")).toBe("flight");
    expect(detectMode("Vande Bharat to Ayodhya • Coach C4")).toBe("train");
    expect(detectMode("Narayanadri Express to Tirupati")).toBe("train");
    expect(detectMode("AC Sleeper Bus from Hyderabad")).toBe("bus");
    expect(detectMode("Sunrise Private Bajra Boat")).toBe("boat");
    expect(detectMode("Pre-booked airport cab")).toBe("cab");
    expect(detectMode("Roadtrip Drive (Pune → North Goa)")).toBe("car");
    expect(detectMode("Self-drive to Srisailam")).toBe("car");
    expect(detectMode("Kashi Vishwanath Darshan")).toBe("stop");
    expect(detectMode("Carry original Aadhaar")).toBe("stop");
  });
});

describe("offline reader", () => {
  it("reads a WhatsApp plan", () => {
    const d = parseItineraryText(
      `Day 1 (Dec 18):
07:15 AM - IndiGo 6E-412 flight Pune to Varanasi
02:00 PM - Check-in Assi Ghat Heritage Stay
05:45 PM - Dashashwamedh Ghat Ganga Aarti

Day 2 (Dec 19):
05:30 AM - Sunrise Private Boat Ride (Assi to Manikarnika)
08:30 AM - Kashi Vishwanath Sugam Darshan`,
      REF,
    );
    expect(d.days.map((x) => [x.day, x.date, x.stops.length])).toEqual([
      [1, "2026-12-18", 3],
      [2, "2026-12-19", 2],
    ]);
    expect(d.days[0].stops[0]).toMatchObject({ time: "07:15", place: "IndiGo 6E-412 flight Pune to Varanasi", mode: "flight", estimated: false });
    expect(d.days[0].stops[2]).toMatchObject({ time: "17:45", place: "Dashashwamedh Ghat Ganga Aarti", mode: "stop" });
    expect(d.days[1].stops[0].mode).toBe("boat");
    expect(draftStartDate(d)).toBe("2026-12-18");
  });

  it("reads an agent-style PDF: dated headers, titles, notes under stops, stays and noise", () => {
    const d = parseItineraryText(
      `Sacred Varanasi & Ayodhya — 4 Days
Booking date: 12 Nov 2026
DAY 01 – Varanasi Arrival | Thursday, 18 December 2026
• 7:15 am  IndiGo 6E-412 (PNQ → VNS)
  Arrival at Lal Bahadur Shastri Airport
• 2 pm – Assi Ghat Heritage Stay – Pre-booked airport cab
Evening: Dashashwamedh Ganga Aarti
Overnight stay: Assi Ghat Heritage Stay
DAY 02 - Varanasi to Sarnath (19 Dec)
Morning visit Sarnath Dhamek Stupa
Lunch at Kashi Chaat Bhandar
Terms & conditions apply. Cancellation 25%.`,
      REF,
    );
    expect(d.title).toBe("Sacred Varanasi & Ayodhya — 4 Days");
    expect(d.days).toHaveLength(2);
    const [d1, d2] = d.days;
    expect(d1).toMatchObject({ day: 1, date: "2026-12-18", stay: "Assi Ghat Heritage Stay" });
    expect(d1.title).toContain("Varanasi Arrival");
    expect(d1.stops.map((s) => [s.time, s.place, s.estimated])).toEqual([
      ["07:15", "IndiGo 6E-412 (PNQ → VNS)", false],
      ["14:00", "Assi Ghat Heritage Stay", false],
      ["18:00", "Dashashwamedh Ganga Aarti", true],
    ]);
    expect(d1.stops[0].note).toBe("Arrival at Lal Bahadur Shastri Airport");
    expect(d1.stops[1]).toMatchObject({ note: "Pre-booked airport cab", mode: "cab" });
    expect(d2).toMatchObject({ date: "2026-12-19", title: "Varanasi → Sarnath" });
    expect(d2.stops.map((s) => [s.time, s.place, s.estimated])).toEqual([
      ["09:00", "Sarnath Dhamek Stupa", true],
      ["13:00", "Kashi Chaat Bhandar", true],
    ]);
  });

  it("keeps an afternoon in order when AM/PM is left out", () => {
    const d = parseItineraryText(`Day 3\n9:00 Breakfast at hotel\n11:30 Fort walk\n2:00 Lunch at Vinayak\n4.30 Beach`, REF);
    expect(d.days[0].stops.map((s) => s.time)).toEqual(["09:00", "11:30", "14:00", "16:30"]);
    expect(d.days[0].day).toBe(3);
  });

  it("turns a day of untimed lines into estimated stops", () => {
    const d = parseItineraryText(`Day 1: Goa\n- Chapora Fort\n- Anjuna Beach shacks\n- Fish thali at Vinayak`, REF);
    expect(d.days[0].title).toBe("Goa");
    expect(d.days[0].stops.map((s) => [s.time, s.place, s.estimated])).toEqual([
      ["09:00", "Chapora Fort", true],
      ["11:00", "Anjuna Beach shacks", true],
      ["13:00", "Fish thali at Vinayak", true],
    ]);
  });

  it("merges repeated page headers and numbers dated-only days from their dates", () => {
    const d = parseItineraryText(`18 Dec\n10:00 Temple\n20 Dec\n09:00 Train to Ayodhya`, REF);
    expect(d.days.map((x) => [x.day, x.date])).toEqual([
      [1, "2026-12-18"],
      [3, "2026-12-20"],
    ]);
    const again = parseItineraryText(`Day 1\n10:00 A place\nDay 1\n12:00 Another place`, REF);
    expect(again.days).toHaveLength(1);
    expect(again.days[0].stops).toHaveLength(2);
  });

  it("returns nothing for text that isn't an itinerary", () => {
    expect(parseItineraryText("Invoice #123\nTotal cost ₹45,000 per person\nGST 5%", REF).days).toEqual([]);
  });
});

describe("normalizeDraft (the gate for AI replies)", () => {
  it("fixes times, modes, lengths and ordering, and drops junk", () => {
    const d = normalizeDraft({
      title: "  Trip  ",
      days: [
        {
          day: 1,
          date: "2026-02-30",
          title: "A",
          stay: "",
          stops: [
            { time: "5 PM", place: "Late one", note: "", mode: "stop", mapQuery: "" },
            { time: "morning", place: "x".repeat(50) + " " + "y".repeat(50), note: "n", mode: "rocket", mapQuery: "q" },
            { time: "09:00", place: "", note: "", mode: "stop" },
            "junk",
          ],
        },
        { day: 1, date: null, title: "", stay: "", stops: [{ time: "10:00", place: "Dup number", estimated: false, note: "", mode: "train", mapQuery: "" }] },
        { day: 9, title: "", stay: "", stops: [] },
      ],
    });
    expect(d.title).toBe("Trip");
    expect(d.days.map((x) => x.day)).toEqual([1, 2]);
    expect(d.days[0].date).toBeNull();
    const [a, b] = d.days[0].stops;
    expect(a).toMatchObject({ time: "17:00", place: "Late one", mapQuery: "Late one", estimated: false });
    expect(b).toMatchObject({ time: "18:00", estimated: true, mode: "stop" });
    expect(b.place.length).toBeLessThanOrEqual(80);
    expect(b.note).toContain("y");
    expect(d.days[1].stops[0].mode).toBe("train");
    expect(normalizeDraft(null)).toEqual({ title: "", days: [] });
  });
});
