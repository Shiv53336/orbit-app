import { describe, expect, it } from "vitest";
import { draftStats, normalizeDraft, parseClock } from "./draft";
import { dateOrder, detectMode, draftStartDate, findDate, parseItineraryText } from "./parse";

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

describe("day-first or month-first dates", () => {
  const US = `1/3/2027 - Arrival day\n9:00 AM - Meet at Arusha Coffee Lodge\n\n1/4/2027 - Tarangire\n6:00 AM - Game drive\n\n1/5/2027 - Serengeti\n7:00 AM - Drive to Naabi Hill Gate`;

  it("reads a US plan dated 1/3, 1/4, 1/5 as 3, 4, 5 January, from the run of days", () => {
    const d = parseItineraryText(US, "2027-01-03");
    expect(d.days.map((x) => [x.day, x.date, x.title])).toEqual([
      [1, "2027-01-03", "Arrival day"],
      [2, "2027-01-04", "Tarangire"],
      [3, "2027-01-05", "Serengeti"],
    ]);
    // The run decides even when the trip's own dates point the other way
    expect(parseItineraryText(US, "2027-03-01", { end: "2027-05-01" }).days.map((x) => x.date)).toEqual(["2027-01-03", "2027-01-04", "2027-01-05"]);
  });

  it("still reads 3/4, 4/4, 5/4 as 3, 4, 5 April", () => {
    const d = parseItineraryText(`3/4/2027 - Arrival\n9:00 Hotel\n4/4/2027 - Tour\n9:00 Go\n5/4/2027 - Leave\n9:00 Go`, "2027-01-01");
    expect(d.days.map((x) => x.date)).toEqual(["2027-04-03", "2027-04-04", "2027-04-05"]);
  });

  it("takes a number above 12 as the day, and takes the date out of the day's title", () => {
    const d = parseItineraryText(`Day 1 - 6/14/2027 - Arrive Kilimanjaro, transfer to Arusha\n8:10 PM - Arrive JRO airport\nDay 2 - 6/15/2027 - Arusha to Tarangire\n7:30 AM - Breakfast`, "2027-06-01");
    expect(d.days.map((x) => [x.date, x.title])).toEqual([
      ["2027-06-14", "Arrive Kilimanjaro, transfer to Arusha"],
      ["2027-06-15", "Arusha → Tarangire"],
    ]);
    expect(findDate("6/14/2027", REF)?.date).toBe("2027-06-14");
    expect(findDate("27/12/2026", REF, true, "mdy")?.date).toBe("2026-12-27");
    expect(findDate("13/13/2027", REF)).toBeNull();
  });

  it("lets the trip's own dates settle a date nothing else decides, and falls back to day-first", () => {
    const one = `Day 1 (3/4/2027) - Arrival\n9:00 Hotel`;
    expect(parseItineraryText(one, "2027-04-03", { end: "2027-04-10" }).days[0].date).toBe("2027-04-03");
    expect(parseItineraryText(one, "2027-03-04", { end: "2027-03-09" }).days[0].date).toBe("2027-03-04");
    expect(parseItineraryText(one, "2027-08-01", { end: "2027-08-05" }).days[0].date).toBe("2027-04-03");
  });

  it("weighs the evidence in order: a number above 12, the run of days, the trip", () => {
    const f = (a: number, b: number, day: number | null = null) => ({ a, b, year: 2027, day });
    expect(dateOrder([f(6, 14), f(1, 2)], "2027-01-01")).toBe("mdy");
    expect(dateOrder([f(27, 12), f(1, 2)], "2027-01-01")).toBe("dmy");
    expect(dateOrder([f(1, 3), f(1, 4), f(1, 5)], "2027-01-01")).toBe("mdy");
    // Day 1 and Day 4: three days apart only when read month-first
    expect(dateOrder([f(2, 5, 1), f(2, 8, 4)], "2027-01-01")).toBe("mdy");
    expect(dateOrder([f(3, 4)], "2027-03-04", "2027-03-09")).toBe("mdy");
    expect(dateOrder([f(3, 4)], "2027-09-01")).toBe("dmy");
    expect(dateOrder([], "2027-09-01")).toBe("dmy");
  });

  it("does not take a clock time, a distance or a range for a date", () => {
    expect(findDate("8.30 breakfast", REF)).toBeNull();
    expect(findDate("3.5 km walk", REF)).toBeNull();
    expect(findDate("rooms 10-12", REF)).toBeNull();
    expect(findDate("18.12.2026", REF)?.date).toBe("2026-12-18");
    expect(findDate("18-12-2026", REF)?.date).toBe("2026-12-18");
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

  it("turns a day of untimed lines into stops with no time, in the order written", () => {
    const d = parseItineraryText(`Day 1: Goa\n- Chapora Fort\n- Anjuna Beach shacks\n- Fish thali at Vinayak`, REF);
    expect(d.days[0].title).toBe("Goa");
    expect(d.days[0].stops.map((s) => [s.place, s.noTime, s.estimated])).toEqual([
      ["Chapora Fort", true, true],
      ["Anjuna Beach shacks", true, true],
      ["Fish thali at Vinayak", true, true],
    ]);
    // No clock is made up: all three share the start-of-day slot, which only keeps their order
    expect(new Set(d.days[0].stops.map((s) => s.time))).toEqual(new Set(["09:00"]));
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

describe("a day-by-day brochure with few clock times", () => {
  const EBC = `Everest Base Camp Trek - 14 Days

Day 03: Phakding to Namche Bazaar (3,440m) - 6 hrs, 11 km
7:00 am Breakfast
12 noon - Lunch at Jorsalle
3:30 PM Arrive Namche Bazaar

Day 04: Acclimatisation day in Namche Bazaar
Hike to Everest View Hotel (3,880m)
Sherpa Museum visit

Day 05: Namche to Tengboche (3,860m) - 5 hrs
Day 09: Lobuche to Gorak Shep (5,164m), visit Everest Base Camp (5,364m) - 8 hrs
Day 13: Fly back to Kathmandu
Day 14: Departure`;

  it("gives every day at least one stop, made from the day line, with no made-up time", () => {
    const d = parseItineraryText(EBC, "2027-04-04");
    expect(d.days.map((x) => [x.day, x.stops.length])).toEqual([[3, 3], [4, 2], [5, 1], [9, 1], [13, 1], [14, 1]]);
    expect(d.days[2].stops[0]).toMatchObject({ place: "Namche to Tengboche (3,860m)", note: "5 hrs", noTime: true, estimated: true, mapQuery: "Tengboche" });
    expect(d.days[3].stops[0]).toMatchObject({ place: "Lobuche to Gorak Shep (5,164m), visit Everest Base Camp (5,364m)", note: "8 hrs", noTime: true, mapQuery: "Gorak Shep" });
    expect(d.days[4].stops[0]).toMatchObject({ place: "Fly back to Kathmandu", mode: "flight", noTime: true, mapQuery: "Kathmandu" });
    expect(d.days[5].stops[0]).toMatchObject({ place: "Departure", noTime: true });
    expect(d.days[1].stops.map((s) => [s.place, s.noTime])).toEqual([["Hike to Everest View Hotel (3,880m)", true], ["Sherpa Museum visit", true]]);
    expect(d.days[0].stops.every((s) => !s.noTime && !s.estimated)).toBe(true);
    expect(draftStats(d)).toMatchObject({ stops: 9, noTime: 6, estimated: 0 });
  });

  it("keeps a day's title in full", () => {
    const d = parseItineraryText(EBC, "2027-04-04");
    expect(d.days[3].title).toBe("Lobuche to Gorak Shep (5,164m), visit Everest Base Camp (5,364m) - 8 hrs");
    expect(d.days[0].title).toBe("Phakding to Namche Bazaar (3,440m) - 6 hrs, 11 km");
    const long = normalizeDraft({ days: [{ day: 1, title: "word ".repeat(60), stops: [{ time: "09:00", place: "x" }] }] }).days[0].title;
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("lines that say when without a clock", () => {
  it("reads noon and midnight as clock times", () => {
    const d = parseItineraryText(`Day 1\n7.45am - Start trek\n12 noon - Lunch at Jorsalle\n3:30 PM Arrive Namche Bazaar\nDay 2\nNoon - Picnic at the hippo pool\n12 midnight - Depart for the airport\nDay 3\n12:00 noon - Check out\nMidnight: Flight home`, REF);
    expect(d.days[0].stops.map((s) => [s.time, s.place, s.estimated])).toEqual([
      ["07:45", "Start trek", false],
      ["12:00", "Lunch at Jorsalle", false],
      ["15:30", "Arrive Namche Bazaar", false],
    ]);
    expect(d.days[1].stops.map((s) => [s.time, s.place])).toEqual([["00:00", "Depart for the airport"], ["12:00", "Picnic at the hippo pool"]]);
    expect(d.days[2].stops.map((s) => [s.time, s.place])).toEqual([["00:00", "Flight home"], ["12:00", "Check out"]]);
    expect(parseClock("12 noon")).toBe("12:00");
    expect(parseClock("midnight")).toBe("00:00");
  });

  it("keeps an \"After Subuh - …\" line as a stop with no time, in its place in the day", () => {
    const d = parseItineraryText(
      `Day 1 (27/12/2026) - Kuala Lumpur to Madinah
17:00 - Check in Hotel Saja Al Madinah
After Isyak - Briefing and dinner
Day 2 (28/12/2026) - Madinah
After Subuh - Inner ziarah: Raudhah, Baqi' cemetery
8.00am - Breakfast at hotel
2.00pm - Outer ziarah: Quba Mosque`,
      "2026-12-27",
    );
    expect(d.days[0].stops.map((s) => [s.place, s.note, !!s.noTime])).toEqual([
      ["Check in Hotel Saja Al Madinah", "", false],
      ["Briefing and dinner", "After Isyak", true],
    ]);
    expect(d.days[1].stops.map((s) => [s.place, s.note, !!s.noTime])).toEqual([
      ["Inner ziarah: Raudhah, Baqi' cemetery", "After Subuh", true],
      ["Breakfast at hotel", "", false],
      ["Outer ziarah: Quba Mosque", "", false],
    ]);
    // Its slot is the stop next to it, so sorting by time keeps it where the plan put it
    expect(d.days[0].stops[1].time).toBe("17:00");
    expect(d.days[1].stops[0].time).toBe("08:00");
  });

  it("keeps a short line above the day's first time as a stop, and a line under a stop as its note", () => {
    const d = parseItineraryText(`Day 1: Hampi\nVirupaksha temple\n10:00 Coracle ride\nBring a hat\nToday we explore the old city with our guide.`, REF);
    expect(d.days[0].stops.map((s) => [s.place, s.note, !!s.noTime])).toEqual([
      ["Virupaksha temple", "", true],
      ["Coracle ride", "Bring a hat • Today we explore the old city with our guide.", false],
    ]);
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
