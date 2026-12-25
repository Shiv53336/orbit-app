import { describe, expect, it } from "vitest";
import { dayPhotoPlaces } from "./usePlacePhotos";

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
