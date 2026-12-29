import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KINDS, kindFile, knownScene, placeScene, SCENES, sceneFile, sightScene, stopKind, type Scene, type StopKind } from "./silhouette";
import { OWN_PIC, aroundOf, filedArt, sightCard, stopArt } from "./stopArt";

const VARANASI = { lat: 25.31, lng: 83.01 };
const PARIS = { lat: 48.86, lng: 2.35 };
const KYOTO = { lat: 35.01, lng: 135.77 };
const MADURAI = { lat: 9.92, lng: 78.12 };
const scenes = (want: Partial<Record<Scene, string[]>>) => {
  for (const [scene, names] of Object.entries(want)) for (const name of names) expect(placeScene({ name }), name).toBe(scene);
};
const kinds = (coords: { lat: number; lng: number } | null, want: Partial<Record<StopKind, string[]>>) => {
  for (const [kind, names] of Object.entries(want)) for (const name of names) expect(stopKind({ name, coords }), name).toBe(kind);
};

describe("the drawings", () => {
  it("are all part of the app", () => {
    for (const file of [...SCENES.map(sceneFile), ...KINDS.map(kindFile), OWN_PIC]) expect(existsSync(`public${file}`), file).toBe(true);
  });

  it("are kept for offline use on the web, the small ones from the start", () => {
    const listed = /const KINDS =\s*"([^"]+)"/.exec(readFileSync("public/sw.js", "utf8"))?.[1].split(" ");
    expect(listed).toEqual([...KINDS]);
  });

  it("are worked out quickly: a long plan asks for hundreds", () => {
    const names = Array.from({ length: 500 }, (_, i) => `Visit to the old palace garden ${i}, then lunch`);
    const start = performance.now();
    for (const name of names) stopKind({ name, coords: VARANASI });
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("placeScene: the big scene of a place", () => {
  it("knows well-known places all over the world", () => {
    scenes({
      river: ["Varanasi", "Kashi yatra", "Haridwar", "Rishikesh"],
      coast: ["Goa", "Maldives", "Phuket", "Santorini", "Côte d'Azur", "Fort Kochi"],
      island: ["Bali", "Ubud"],
      temple: ["Tirupati", "Madurai", "Rameswaram"],
      ruins: ["Hampi", "Angkor Wat", "Chichen Itza"],
      columns: ["Rome", "Roman Forum", "Athens", "Pompeii", "Ephesus"],
      hills: ["Munnar", "Coorg"],
      palace: ["Jaipur", "Jodhpur"],
      city: ["New York", "Tokyo", "Singapore", "Dubai", "Mumbai", "Sydney", "São Paulo"],
      oldtown: ["Florence", "Vienna", "Lisbon", "Zürich", "York"],
      // The best known cities of Europe can be told apart by their picture
      tower: ["Paris", "Paris with friends", "France"],
      clock: ["London", "UK trip"],
      canal: ["Amsterdam", "Bruges", "Copenhagen"],
      castle: ["Prague", "Edinburgh", "Budapest"],
      pagoda: ["Kyoto", "Beijing", "Japan"],
      mosque: ["Istanbul", "Agra", "Marrakech"],
      desert: ["Jaisalmer", "Wadi Rum"],
      snow: ["Manali", "Leh", "Interlaken"],
      lake: ["Alleppey", "Srinagar", "Udaipur"],
      forest: ["Kanha", "Jim Corbett National Park", "Masai Mara"],
      road: ["Road trip", "Tuscany"],
    });
  });

  it("finds the place inside a trip's name, and goes by where the trip is going", () => {
    scenes({ coast: ["Goa long weekend", "Mumbai to Goa", "Goa with friends 2027"], snow: ["Road trip to Ladakh", "Manali road trip"], mosque: ["Delhi to Agra road trip"] });
  });

  it("matches whole words, and an everyday word only when it stands alone", () => {
    expect(placeScene({ name: "Nice" })).toBe("coast");
    expect(knownScene({ name: "A nice break from work" })).toBeNull();
    expect(knownScene({ name: "Goalkeepers reunion" })).toBeNull();
    expect(knownScene({ name: "Mum's 60th" })).toBeNull();
  });

  it("then reads the name, the line about it, and the days, in that order", () => {
    scenes({ coast: ["Beach week with the gang"], lake: ["Lake Placid"], forest: ["Nagzira National Park"], temple: ["Our temple town"] });
    expect(placeScene({ name: "Xanadu", about: "Hill station in Kerala" })).toBe("hills");
    // Every town's article says "city": that is no skyline
    expect(knownScene({ name: "Xanadu", about: "City in Somewhere" })).toBeNull();
    expect(placeScene({ name: "Family trip", days: ["Arrival", "Tirumala darshan"] })).toBe("temple");
    expect(placeScene({ name: "Beach house", days: ["Tirumala darshan"] })).toBe("coast");
    expect(knownScene({ name: "Trip", days: ["Arrival", "Day 2 Highlights", "Departure"] })).toBeNull();
  });

  it("draws a temple the way they are built there", () => {
    expect(placeScene({ name: "The old temple", coords: KYOTO })).toBe("pagoda");
    expect(placeScene({ name: "The old temple", coords: { lat: 12, lng: 79.5 } })).toBe("temple");
    expect(placeScene({ name: "The old temple", coords: { lat: 37.6, lng: 22.9 } })).toBe("columns");
  });

  it("goes by the map when the words say nothing: a known place close by, else the kind of land", () => {
    const at = (lat: number, lng: number) => placeScene({ name: "Xanadu", coords: { lat, lng } });
    expect(at(15.55, 73.76)).toBe("coast"); // beside Goa
    expect(at(42.72, 12.11)).toBe("oldtown"); // Umbria
    expect(at(25.75, 71.39)).toBe("desert"); // the Thar
    expect(at(35.47, 133.05)).toBe("pagoda"); // western Japan
    expect(at(67.86, 20.2)).toBe("snow"); // Lapland
    expect(at(-39.49, 176.9)).toBe("lake"); // New Zealand
    expect(at(-85, 0)).toBe("snow");
    expect(at(10, -40)).toBe("hills"); // the middle of an ocean
  });

  it("gives the same place the same scene, and hills when nothing is known", () => {
    expect(placeScene({ name: "" })).toBe("hills");
    expect(new Set([1, 2, 3].map(() => placeScene({ name: "Xanadu", coords: PARIS }))).size).toBe(1);
  });
});

describe("stopKind: the small picture of a stop", () => {
  it("knows the stops of a real plan", () => {
    kinds(VARANASI, {
      hotel: ["Check in at BrijRama Palace", "Night stay · Mahanandi"],
      show: ["Ganga Aarti, Dashashwamedh Ghat"],
      ghat: ["Assi Ghat", "Manikarnika Ghat"],
      temple: ["Kashi Vishwanath Temple"],
      stupa: ["Sarnath, Dhamek Stupa", "Chaukhandi Stupa"],
      fort: ["Ramnagar Fort"],
      thali: ["Dinner at Darbhanga", "Lunch"],
      chaat: ["Lunch at Kashi Chat Bhandar", "Kachori breakfast"],
      drink: ["Blue Lassi"],
      river: ["Sunrise boat ride"],
      "market-2": ["Silk weavers"],
      street: ["Old city walk", "Vishwanath Gali"],
      train: ["Train home"],
      flight: ["Flight to Mumbai"],
      bus: ["Bus to Prayagraj"],
      car: ["Cab to airport", "Petrol stop", "Drive to Sarnath"],
    });
  });

  it("goes by the last word that says what a thing is", () => {
    kinds(null, {
      street: ["Church Street", "Beach Road", "Mall Road"],
      hotel: ["Lake View Hotel", "Taj Mahal Palace Hotel", "Houseboat check-in"],
      museum: ["Train museum"],
      cafe: ["Bus stand tea"],
      market: ["Anjuna flea market"],
      tower: ["Fort Aguada Lighthouse"],
      church: ["Basilica of Bom Jesus"],
      trek: ["Everest Base Camp"],
    });
  });

  it("takes a town for a town, whatever words are in its name", () => {
    kinds(null, { beach: ["Fort Kochi", "Port Blair"], mountain: ["Mount Abu"], lake: ["Udaipur"] });
  });

  it("knows sights whose names say nothing, or something else", () => {
    kinds(PARIS, { tower: ["Eiffel Tower"], church: ["Notre-Dame", "Sacré-Cœur"], museum: ["Louvre", "Palace of Versailles"], street: ["Champs-Élysées"], bridge: ["Pont Neuf"], monument: ["Arc de Triomphe"], park: ["Villa Borghese"] });
    kinds(KYOTO, { shrine: ["Fushimi Inari", "Yasaka Shrine"], bamboo: ["Arashiyama Bamboo Grove"], pagoda: ["Kinkaku-ji", "Nijo Castle"] });
    kinds(null, { mosque: ["Taj Mahal"], temple: ["Golden Temple"], "temple-4": ["Meenakshi Amman Temple"], columns: ["Colosseum", "Temple of Zeus"], ruins: ["Angkor Wat"], beach: ["Marine Drive"] });
  });

  it("draws an Indian plate, palace or stage only where there is one", () => {
    expect(stopKind({ name: "Lunch", coords: PARIS })).toBe("food");
    expect(stopKind({ name: "Lunch" })).toBe("food");
    expect(stopKind({ name: "Lunch", around: VARANASI })).toBe("thali");
    expect(stopKind({ name: "Thali at a friend's in London", coords: { lat: 51.5, lng: -0.1 } })).toBe("thali");
    expect(stopKind({ name: "Grand Palace", coords: PARIS })).toBe("museum");
    expect(stopKind({ name: "The Lion King musical", coords: { lat: 51.5, lng: -0.1 } })).toBe("night");
  });

  it("reads the line Wikipedia has about a sight", () => {
    expect(stopKind({ name: "Alte Pinakothek", about: "Art museum in Munich, Germany" })).toBe("museum");
    expect(stopKind({ name: "Charbagh", about: "Railway station in Lucknow" })).toBe("train");
    expect(stopKind({ name: "Tulsi Manas", about: "Hindu temple in Varanasi, India", coords: VARANASI })).toMatch(/^temple/);
    expect(stopKind({ name: "Karnak", about: "Ancient Egyptian temple complex" })).toBe("columns");
  });

  it("shares the temple pictures out by name, always the same for the same one", () => {
    const names = ["Durga Temple", "Tulsi Manas Mandir", "New Vishwanath Temple", "Nepali Mandir", "Sankat Mochan Temple", "Bharat Mata Mandir", "Kaal Bhairav Mandir", "Annapurna Temple"];
    const got = names.map((name) => stopKind({ name, coords: VARANASI }));
    expect(new Set(got).size).toBe(3);
    expect(got).not.toContain("temple-4");
    expect(names.map((name) => stopKind({ name, coords: VARANASI }))).toEqual(got);
    // In the south most temples have a gate tower
    const south = Array.from({ length: 30 }, (_, i) => stopKind({ name: `Temple ${i}`, coords: MADURAI }));
    expect(south.filter((k) => k === "temple-4").length).toBeGreaterThan(15);
    expect(new Set(south).size).toBe(2);
  });

  it("goes by what it was filed as when the name says nothing", () => {
    expect(stopKind({ name: "Casa Anjuna", category: "Hotels & Stays" })).toBe("hotel");
    expect(stopKind({ name: "Kashi Art", category: "amenity:cafe" })).toBe("cafe");
    expect(stopKind({ name: "Vande Bharat return", category: "Tickets & Darshan" })).toBe("train");
  });

  it("shows the place around a stop nobody can place, and the map with a pin when that isn't known either", () => {
    expect(stopKind({ name: "Meet Ravi", coords: VARANASI })).toBe("river");
    expect(stopKind({ name: "Meet Ravi", coords: PARIS })).toBe("street");
    expect(stopKind({ name: "Meet Ravi" })).toBe("own-stop");
    expect(stopKind({ name: "Meet Ravi", around: VARANASI })).toBe("own-stop");
    expect(stopKind({ name: "Doctor appointment", coords: { lat: 10, lng: -40 } })).toBe("own-stop");
    expect(stopKind({ name: "" })).toBe("own-stop");
  });
});

describe("sightScene: a sight on a wide card", () => {
  it("is the scene that is true for it, else the one of its place", () => {
    const of = (name: string, coords = VARANASI, place: Scene = "river") => sightScene({ name, coords }, place);
    expect([of("Kashi Vishwanath Temple"), of("Assi Ghat"), of("Ramnagar Fort"), of("Bharat Kala Bhavan Museum")]).toEqual(["temple", "river", "palace", "river"]);
    expect([of("Tokyo Tower", { lat: 35.66, lng: 139.75 }, "city"), of("Fushimi Inari", KYOTO, "pagoda"), of("Notre-Dame", PARIS, "oldtown")]).toEqual(["city", "pagoda", "oldtown"]);
  });
});

describe("a stop's file", () => {
  it("is its drawing, from its English name; null when none fits", () => {
    expect(stopArt({ place: "काशी विश्वनाथ", placeEn: "Kashi Vishwanath Temple" })).toBe("/art/p-temple.jpg");
    expect(stopArt({ place: "Meet Ravi" })).toBeNull();
    expect(stopArt({ place: "6E-412 Pune to Varanasi", leg: { mode: "flight", at: "from" } })).toBe("/art/p-flight.jpg");
  });

  it("for a booking is its stop's, else what it is itself", () => {
    expect(filedArt({ title: "Sugam darshan tickets", category: "Tickets & Darshan" }, { place: "Kashi Vishwanath Temple" })).toBe("/art/p-temple.jpg");
    expect(filedArt({ title: "Booking for day 3", category: "Hotels & Stays" }, null)).toBe("/art/p-hotel.jpg");
    expect(filedArt({ title: "Something", category: "Other" }, { place: "Meet Ravi" })).toBeNull();
  });

  it("knows roughly where a stop without a pin is, unless the trip goes to several places", () => {
    const d = (coords: typeof PARIS, id: string) => ({ id, name: id, coords, fromDay: 1, toDay: 1 });
    expect(aroundOf({ days: [], destinations: [d(PARIS, "a")] })).toEqual(PARIS);
    expect(aroundOf({ days: [], destinations: [d(PARIS, "a"), d(KYOTO, "b")] })).toBeNull();
    expect(aroundOf({ days: [{ title: "", stops: [{ id: "s", time: "", place: "Louvre", note: "", coords: PARIS }] }] })).toEqual(PARIS);
  });
});

describe("sightCard", () => {
  it("shows each sight as what it is, and a sight nothing fits as the place it is in", () => {
    expect(sightCard({ name: "Kashi Vishwanath Temple", about: "Hindu temple in Varanasi" }, "river")).toBe("/art/p-temple.jpg");
    expect(sightCard({ name: "Ramnagar Fort", about: "Fort in Varanasi" }, "river")).toBe("/art/p-fort.jpg");
    expect(sightCard({ name: "São Jorge Castle", about: "Castle in Lisbon", coords: { lat: 38.71, lng: -9.13 } }, "oldtown")).toBe("/art/p-castle.jpg");
    expect(sightCard({ name: "Meet Ravi" }, "river")).toBe("/art/river.jpg");
  });
});
