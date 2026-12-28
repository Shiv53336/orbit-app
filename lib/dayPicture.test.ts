import { describe, expect, it } from "vitest";
import { dayPhotoPlaces, markedStop } from "./usePlacePhotos";

const at = { lat: 25.31, lng: 83.01 };

describe("dayPhotoPlaces: which of a day's stops can stand for the day", () => {
  it("puts sights first, in the order they are visited", () => {
    const places = dayPhotoPlaces([{ place: "Depart Hyderabad" }, { place: "Srisailam Temple" }, { place: "Check-in Haritha Hotel", coords: at }, { place: "Mahanandi" }]);
    expect(places.map((p) => p.name)).toEqual(["Srisailam Temple", "Mahanandi", "Check-in Haritha Hotel"]);
  });

  it("leaves out travel, meals and beds that have no pin, so a common word can't match another place", () => {
    expect(dayPhotoPlaces([{ place: "Lunch" }, { place: "Hotel check-in" }, { place: "Airport drop" }])).toEqual([]);
  });

  it("looks a stop up by its name only, without the note after a dash, comma or bracket", () => {
    const places = dayPhotoPlaces([{ place: "Kashi Vishwanath Temple - morning darshan" }, { place: "Sarnath (half day)" }, { place: "Assi Ghat, sunset" }]);
    expect(places.map((p) => p.name)).toEqual(["Kashi Vishwanath Temple", "Sarnath", "Assi Ghat"]);
  });

  it("asks for at most three places a day and never the same one twice", () => {
    const places = dayPhotoPlaces([{ place: "Sarnath" }, { place: "sarnath" }, { place: "Assi Ghat" }, { place: "Ramnagar Fort" }, { place: "Manikarnika Ghat" }]);
    expect(places.map((p) => p.name)).toEqual(["Sarnath", "Assi Ghat", "Ramnagar Fort"]);
  });

  it("keeps a stop's pin with it and skips names too short to look up", () => {
    expect(dayPhotoPlaces([{ place: "Go" }, { place: "Dashashwamedh Ghat", coords: at }])).toEqual([{ name: "Dashashwamedh Ghat", coords: at }]);
  });
});

describe("what the day is planned around", () => {
  const names = (stops: Parameters<typeof dayPhotoPlaces>[0]) => dayPhotoPlaces(stops).map((p) => p.name);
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

describe("a sight with no pin of its own", () => {
  const PUNE = { lat: 18.52, lng: 73.85 };
  const DELHI = { lat: 28.61, lng: 77.21 };
  it("is checked against where the day is: one of the day's pins, else the trip's nearest", () => {
    const withPin = dayPhotoPlaces([{ place: "Shaniwar Wada", coords: PUNE }, { place: "Mall Road" }]);
    expect(withPin).toEqual([
      { name: "Shaniwar Wada", coords: PUNE },
      { name: "Mall Road", coords: PUNE, withinKm: 150 },
    ]);
    // The day has no pin at all: the place the trip was last at
    expect(dayPhotoPlaces([{ place: "Red Fort" }], DELHI)).toEqual([{ name: "Red Fort", coords: DELHI, withinKm: 150 }]);
    // Nothing anywhere to check against: by name, as before
    expect(dayPhotoPlaces([{ place: "Red Fort" }])).toEqual([{ name: "Red Fort", coords: null }]);
  });

  it("a hotel or a station still needs a pin of its own to stand for the day", () => {
    expect(dayPhotoPlaces([{ place: "Shaniwar Wada", coords: PUNE }, { place: "Hotel check-in" }]).map((p) => p.name)).toEqual(["Shaniwar Wada"]);
  });
});

