import { describe, expect, it } from "vitest";
import { dayArt, dayPlaces, markedStop } from "./dayPicture";

const at = { lat: 25.31, lng: 83.01 };
const names = (stops: Parameters<typeof dayPlaces>[0]) => dayPlaces(stops).map((p) => p.name);

describe("dayPlaces: which of a day's stops can stand for the day", () => {
  it("puts sights first, in the order they are visited, then travel, meals and beds", () => {
    expect(names([{ place: "Depart Hyderabad" }, { place: "Srisailam Temple" }, { place: "Check-in Haritha Hotel", coords: at }, { place: "Mahanandi" }])).toEqual(["Srisailam Temple", "Mahanandi", "Depart Hyderabad", "Check-in Haritha Hotel"]);
  });

  it("knows a stop by its name only, without the note after a dash, comma or bracket", () => {
    expect(names([{ place: "Kashi Vishwanath Temple - morning darshan" }, { place: "Sarnath (half day)" }, { place: "Assi Ghat, sunset" }])).toEqual(["Kashi Vishwanath Temple", "Sarnath", "Assi Ghat"]);
  });

  it("never has the same place twice, nor a name too short to mean anything", () => {
    expect(names([{ place: "Sarnath" }, { place: "sarnath" }, { place: "Go" }, { place: "Assi Ghat" }])).toEqual(["Sarnath", "Assi Ghat"]);
  });
});

describe("what the day is planned around", () => {
  it("puts a sight with a ticket or a closing time before the first sight of the day", () => {
    expect(names([{ place: "Assi Ghat" }, { place: "Kashi Vishwanath Temple", marked: true }, { place: "Lunch", coords: at }])).toEqual(["Kashi Vishwanath Temple", "Assi Ghat", "Lunch"]);
  });

  it("and a train with its ticket before a hotel, but never before a sight", () => {
    expect(names([{ place: "Hotel check-out", coords: at }, { place: "Train home", coords: at, marked: true }])).toEqual(["Train home", "Hotel check-out"]);
    expect(names([{ place: "Train home", coords: at, marked: true }, { place: "Assi Ghat" }])).toEqual(["Assi Ghat", "Train home"]);
  });

  it("counts a closing time or a ticket, not a hotel's voucher", () => {
    expect([markedStop({ closesAt: "17:00" }), markedStop({}, [{ category: "Tickets & Darshan" }]), markedStop({}, [{ category: "Hotels & Stays" }]), markedStop({ closesAt: null })]).toEqual([true, true, false, false]);
  });
});

describe("dayArt: the drawing on a day's card", () => {
  it("is of the first place that has one, with no signal and no pin needed", () => {
    expect(dayArt([{ place: "Meet Ravi" }, { place: "Ramnagar Fort" }])).toBe("/art/p-fort.jpg");
    expect(dayArt([{ place: "Kachori breakfast" }, { place: "Train home", marked: true }])).toBe("/art/p-train.jpg");
  });

  it("is the same picture the stop has in the list, and never the drive before it", () => {
    const pilgrims = [{ place: "Leave Hyderabad" }, { place: "Mannanur checkpost" }, { place: "Mallikarjuna Swamy darshan" }, { place: "Mahanandi — check-in" }];
    expect(dayArt(pilgrims, { lat: 16.07, lng: 78.87 })).toBe("/art/p-temple-4.jpg");
    expect(dayArt([{ place: "Castle visit" }], { lat: 51.5, lng: -0.12 })).toBe("/art/p-castle.jpg");
    expect(dayArt([{ place: "किल्ला", placeEn: "The fort" }])).toBe("/art/p-fort.jpg");
  });

  it("is nothing for a day no drawing fits, or an empty one", () => {
    expect(dayArt([{ place: "Meet Ravi" }])).toBeNull();
    expect(dayArt([])).toBeNull();
  });
});
