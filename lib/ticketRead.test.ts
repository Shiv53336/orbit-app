import { describe, expect, it } from "vitest";
import { readTicket } from "./ticketRead";
import type { Stop, Trip } from "./types";

const stop = (id: string, time: string, place: string): Stop => ({ id, time, place, note: "" });
const trip = {
  startDate: "2026-12-27",
  days: [
    { title: "", stops: [stop("in", "15:00", "Check in at BrijRama Palace")] },
    { title: "", stops: [stop("boat", "05:30", "Sunrise boat ride"), stop("bhu", "10:00", "Salar Jung Museum")] },
    { title: "", stops: [] },
    { title: "", stops: [stop("lunch", "13:00", "Lunch"), stop("train", "15:00", "Vande Bharat to Delhi")] },
  ],
} as unknown as Trip;

describe("reading a ticket", () => {
  it("reads an Indian train ticket, whose headings stand over their values", () => {
    const pdf = [
      "Electronic Reservation Slip (ERS)",
      "PNR\tTrain No./Name\tClass",
      "8412556203\t22435/VANDE BHARAT EXP\tCHAIR CAR (CC)",
      "Booked From\tBoarding At\tTo",
      "VARANASI JN (BSB)\tVARANASI JN (BSB)\tNEW DELHI (NDLS)",
      "Start Date* 30-Dec-2026\tDeparture* 15:00 30-Dec-2026\tArrival* 23:00 30-Dec-2026",
      "Quota\tDistance\tBooking Date",
      "GENERAL (GN)\t771 KM\t02-Dec-2026 19:32:11",
      "Passenger Details:",
      "1. ASHA SHAH 41 F CNF/C4/21/WINDOW SIDE",
      "2. ROHAN SHAH 44 M CNF/C4/22/AISLE",
      "3. MEERA SHAH 12 F CNF/C4/23/WINDOW SIDE",
      "Ticket Fare\t₹ 5,235.00",
    ].join("\n");
    expect(readTicket(pdf, trip)).toEqual({ title: "Train, Varanasi Jn to New Delhi", category: "Tickets & Darshan", code: "8412556203", date: "2026-12-30", day: 4, stopId: "train", facts: { time: "15:00", coach: "C4", seats: "21 to 23", people: "3" } });
  });

  it("reads a pasted message", () => {
    const sms = "PNR:4418723390,TRN:22435,DOJ:30-12-26,CC,BSB-NDLS,DP:15:00,Coach C4 Seats 21, 22";
    expect(readTicket(sms, trip)).toMatchObject({ code: "4418723390", date: "2026-12-30", day: 4, facts: { time: "15:00", coach: "C4", seats: "21 and 22" } });
    const museum = "Your visit to Salar Jung Museum is confirmed.\nBooking ID: SD7041\nDate: 28 December 2026\nTime slot: 10:00 AM to 12:00 PM\n4 Adults, 1 Child\nEntry gate 2";
    expect(readTicket(museum, trip)).toMatchObject({ category: "Tickets & Darshan", code: "SD7041", day: 2, stopId: "bhu", facts: { time: "10:00", gate: "2", people: "5" } });
  });

  it("reads a boarding pass", () => {
    const pass = "IndiGo\nBoarding Pass\nFrom: Pune (PNQ)\tTo: Varanasi (VNS)\nFlight\tDate\tGate\tSeat\n6E 412\t27 Dec 2026\t5B\t14C\nBoarding 09:35\tDeparture 10:20\tArrival 12:25\nPNR K7QX2P";
    expect(readTicket(pass, trip)).toMatchObject({ title: "Flight, Pune to Varanasi", code: "K7QX2P", day: 1, facts: { time: "10:20", gate: "5B", seats: "14C" } });
  });

  it("reads a hotel booking: its number, its first day and its guests, and no clock time", () => {
    const mail = "Booking confirmation\nBrijRama Palace\nConfirmation number: 4821.559.013\nBooking number: BR-20417\nCheck-in: Sunday 27 December 2026, from 14:00\nCheck-out: Wednesday 30 December 2026, until 11:00\nGuests: 4\nRoom: Heritage double";
    expect(readTicket(mail, trip)).toMatchObject({ title: "BrijRama Palace", category: "Hotels & Stays", code: "BR-20417", day: 1, stopId: "in", facts: { people: "4", room: "Heritage double" } });
    expect(readTicket(mail, trip)!.facts.time).toBeUndefined();
  });

  it("goes by the trip for a date in figures, and never takes the day it was bought", () => {
    const us = { ...trip, startDate: "2027-03-04" } as Trip;
    expect(readTicket("Museum entry\nOrder date: 01/28/2027\nVisit date: 03/05/2027 2:30 PM\nOrder no: MX99812", us)).toMatchObject({ date: "2027-03-05", day: 2, code: "MX99812", facts: { time: "14:30" } });
    expect(readTicket("Entry ticket\nIssued 28/12/2026 11:12\nTicket number 5512098", trip)).toMatchObject({ date: "", code: "5512098", facts: {} });
  });

  it("leaves the boxes empty rather than guess", () => {
    expect(readTicket("", trip)).toBeNull();
    expect(readTicket("Happy journey! See you soon.", trip)).toBeNull();
    // Off this trip: the date is known, the day is not
    expect(readTicket("Train ticket PNR 8412556203 on 15 Feb 2027 at 11:15", trip)).toMatchObject({ date: "2027-02-15", day: null, stopId: null });
    // A price and a distance are no clock times
    expect(readTicket("Entry pass\nBooking ID: AB12345\nTotal Rs. 12.50\nDistance 11.20 km", trip)!.facts.time).toBeUndefined();
  });

  it("reads seats at the end of a sentence, and names a ride that has no other name", () => {
    const r = readTicket("Your booking is confirmed. PNR 8412556203, 30 Dec, dep 15:00, coach C4, seats 21 to 24. Happy journey", trip);
    expect(r).toMatchObject({ title: "Train ticket", facts: { coach: "C4", seats: "21 to 24" } });
  });
});
