import { describe, expect, it } from "vitest";
import { readMapLink } from "./mapLink";

describe("readMapLink", () => {
  it("takes the pin, not the middle of the map, from a Google Maps place", () => {
    expect(readMapLink("https://www.google.com/maps/place/Assi+Ghat/@25.2880,83.0001,17z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d25.2890!4d83.0067?hl=en")).toEqual({ name: "Assi Ghat", coords: { lat: 25.289, lng: 83.0067 }, short: false });
  });
  it("reads a search link, with a name or with a spot", () => {
    expect(readMapLink("https://www.google.com/maps/search/?api=1&query=25.3,83.01")).toEqual({ name: "", coords: { lat: 25.3, lng: 83.01 }, short: false });
    expect(readMapLink("https://maps.google.co.in/?q=Durga+Temple,+Varanasi")).toEqual({ name: "Durga Temple", coords: null, short: false });
  });
  it("reads Apple Maps, OpenStreetMap and geo links", () => {
    expect(readMapLink("https://maps.apple.com/?ll=48.8583,2.2945&q=Eiffel%20Tower")).toEqual({ name: "Eiffel Tower", coords: { lat: 48.8583, lng: 2.2945 }, short: false });
    expect(readMapLink("https://www.openstreetmap.org/#map=17/48.8583/2.2945")?.coords).toEqual({ lat: 48.8583, lng: 2.2945 });
    expect(readMapLink("geo:0,0?q=35.0,135.7(Kinkaku-ji)")).toEqual({ name: "Kinkaku-ji", coords: { lat: 35, lng: 135.7 }, short: false });
  });
  it("says a short link is short, and keeps the name that came with it", () => {
    expect(readMapLink("Assi Ghat https://maps.app.goo.gl/AbC123")).toEqual({ name: "Assi Ghat", coords: null, short: true });
  });
  it("is not fooled by other text", () => {
    expect(readMapLink("Assi Ghat")).toBeNull();
    expect(readMapLink("https://example.com/place/Assi")).toBeNull();
    expect(readMapLink("https://www.google.com/maps/place/%E0%A4%A")).not.toBeUndefined();
  });
});
