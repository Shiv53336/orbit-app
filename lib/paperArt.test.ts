import { expect, it } from "vitest";
import { bookingArt, paperLook } from "./paperArt";
import type { Stop, VaultCategory } from "./types";

const stop = (place: string, extra: Partial<Stop> = {}): Stop => ({ id: "x", time: "09:00", place, note: "", ...extra });
const look = (title: string, at?: Stop, category: VaultCategory = "Tickets & Darshan") => paperLook({ title, category }, at);

it("gives each ticket the drawing and colour of what it is for (VLT-10, VLT-26)", () => {
  expect(look("Vande Bharat to Chennai", stop("Kashi Vishwanath Temple"))).toEqual({ tone: "train", art: "/art/tix-train.jpg" });
  expect(look("Special entry", stop("Tirumala Venkateswara Temple")).tone).toBe("temple");
  expect(look("Sunrise boat").tone).toBe("boat");
  expect(look("6E 412", stop("Pune airport", { leg: { mode: "flight", at: "from" } })).tone).toBe("flight");
  expect(look("SD7041", stop("Salar Jung Museum")).tone).toBe("museum");
  expect(look("PNR 88")).toEqual({ tone: "ticket", art: "/art/tix-ticket.jpg" });
});
it("draws the other papers by their kind, and leaves an ID card its sign", () => {
  expect(look("Haritha stay", undefined, "Hotels & Stays")).toEqual({ tone: "hotel", art: "/art/p-hotel.jpg" });
  expect(look("Vehicle booking", undefined, "Car & Road").art).toBe("/art/p-car.jpg");
  expect(look("Asha's passport", undefined, "Personal IDs")).toEqual({ tone: "id", art: null });
  expect(look("Insurance", undefined, "Other").art).toBe("/art/m-form.jpg");
});
it("draws every booking: a bed for a hotel at any stop, a clipboard for insurance (TOD-16, TOD-39)", () => {
  const temple = stop("Meenakshi Temple");
  expect(bookingArt({ title: "Hotel Stay", category: "Hotels & Stays" }, temple)).toBe("/art/p-hotel.jpg");
  expect(bookingArt({ title: "Timed entry tickets", category: "Tickets & Darshan" })).toMatch(/^\/art\/tix-/);
  expect(bookingArt({ title: "Travel insurance", category: "Other" })).toBe("/art/m-form.jpg");
});
