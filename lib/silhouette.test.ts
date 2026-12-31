import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { KINDS, kindFile, knownScene, placeScene, SCENES, sceneFile, sightScene, stopKind, tileFiles, type Scene, type StopKind } from "./silhouette";
import { OWN_PIC, aroundOf, filedArt, mealArt, sightCard, stopArt } from "./stopArt";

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

  it("have a small copy for the tiles a cover is picked from, and only the big scenes do", () => {
    let total = 0;
    for (const big of SCENES.map(sceneFile)) {
      const [small, then] = tileFiles(big);
      expect(then).toBe(big); // where the small one can't be had
      const f = readFileSync(`public${small}`);
      // The jpeg's own frame header: height and width
      const at = [0xc0, 0xc2].map((m) => f.indexOf(Buffer.from([0xff, m, 0, 17, 8]))).find((i) => i > 0)!;
      expect([f.readUInt16BE(at + 7), f.readUInt16BE(at + 5)], small).toEqual([480, 447]);
      total += f.length;
    }
    expect(total).toBeLessThan(600_000);
    for (const other of ["blob:https://orbit/1", kindFile("beach"), OWN_PIC]) expect(tileFiles(other)).toEqual([other]);
  });

  it("are kept for offline use on the web, the small ones once a trip is open", () => {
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
      ruins: ["Hampi", "Badami", "Karnataka"],
      // No gate tower of Hampi, and no houseboat of Kerala, outside India
      "ruins-2": ["Angkor Wat", "Chichen Itza", "Mexico", "Cambodia trip", "Guatemala", "Sigiriya"],
      columns: ["Rome", "Roman Forum", "Athens", "Pompeii", "Ephesus"],
      hills: ["Munnar", "Coorg", "Mount Bromo"],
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
      lake: ["Alleppey", "Srinagar", "Udaipur", "Kerala backwaters"],
      "lake-2": ["Norway", "Lake Como", "Canada", "New Zealand", "Finland", "Lake Tahoe", "Pokhara"],
      forest: ["Kanha", "Jim Corbett National Park", "Masai Mara"],
      road: ["Road trip", "Tuscany"],
    });
  });

  it("gives the temple of Bali to Bali, and the beach to the small islands around it", () => {
    scenes({ island: ["Bali", "Indonesia"], coast: ["Nusa Penida", "Lombok", "Labuan Bajo", "Raja Ampat"] });
    expect(placeScene({ name: "Our island", coords: { lat: -8.73, lng: 115.54 } })).toBe("coast");
    expect(placeScene({ name: "Our island", coords: { lat: -8.5, lng: 115.26 } })).toBe("island");
    expect(stopKind({ name: "Nusa Penida island", coords: { lat: -8.73, lng: 115.54 } })).toBe("beach");
    expect(stopKind({ name: "Mount Bromo" })).toBe("mountain");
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
    scenes({ coast: ["Beach week with the gang"], "lake-2": ["Lake Placid"], lake: ["Houseboat weekend"], forest: ["Nagzira National Park"], temple: ["Our temple town"] });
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
    expect(at(-39.49, 176.9)).toBe("lake-2"); // New Zealand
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
      hotel: ["Check in at BrijRama Palace", "Night stay · Asifabad"],
      show: ["Ganga Aarti, Dashashwamedh Ghat"],
      ghat: ["Assi Ghat"], "ghat-2": ["Dashashwamedh Ghat"], "ghat-3": ["Manikarnika Ghat"],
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
      car: ["Cab to airport", "Petrol stop"],
      road: ["Drive to Sarnath", "Leave Nagpur", "Leave for Asifabad", "To Nashik", "Reach Varanasi", "Leave after breakfast", "After breakfast, to Prayagraj"],
    });
  });

  it("goes by the last word that says what a thing is", () => {
    kinds(null, {
      street: ["Church Street", "Beach Road", "Mall Road"],
      hotel: ["Lake View Hotel", "Taj Mahal Palace Hotel", "Houseboat check-in"],
      museum: ["Train museum"],
      cafe: ["Bus stand tea"],
      market: ["Anjuna flea market"],
      lighthouse: ["Fort Aguada Lighthouse"],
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
    kinds(null, { mosque: ["Taj Mahal"], temple: ["Golden Temple"], "temple-6": ["Meenakshi Amman Temple"], columns: ["Colosseum", "Temple of Zeus"], "ruins-2": ["Angkor Wat"], beach: ["Marine Drive"] });
  });

  it("draws an Indian plate, palace or stage only where there is one", () => {
    expect(stopKind({ name: "Lunch", coords: PARIS })).toBe("food");
    expect(stopKind({ name: "Lunch" })).toBe("food");
    expect(stopKind({ name: "Lunch", around: VARANASI })).toBe("thali");
    expect(stopKind({ name: "Thali at a friend's in London", coords: { lat: 51.5, lng: -0.1 } })).toBe("thali");
    expect(stopKind({ name: "Grand Palace", coords: PARIS })).toBe("museum");
  });

  it("shows a stage for a play, an opera or a musical everywhere, and the lamp for an aarti or a festival", () => {
    kinds({ lat: 51.5, lng: -0.1 }, { theatre: ["The Lion King musical"], night: ["Lantern festival"] });
    kinds({ lat: 19.08, lng: 72.88 }, { theatre: ["Opera House", "Mamma Mia musical", "Kathakali performance", "Sound and light show"], show: ["Evening aarti", "Ganesh festival"] });
    kinds(null, { theatre: ["Puppet show"], show: ["Ganga aarti"] });
  });

  it("knows the gondola that is a boat from the one that goes up a mountain", () => {
    kinds({ lat: 45.4371, lng: 12.3326 }, { river: ["Gondola ride", "Gondola"] });
    kinds({ lat: 34.05, lng: 74.38 }, { snow: ["Gulmarg gondola", "Gondola ride"] });
    kinds({ lat: 51.15, lng: -115.57 }, { snow: ["Banff Gondola", "Cable car"] });
    kinds(null, { river: ["Gondola ride"], snow: ["Gulmarg gondola"] });
  });

  it("shows the stall of bangles only in South Asia, and shopping bags in the rest of the world", () => {
    kinds(VARANASI, { market: ["Godowlia market", "Shopping"] });
    kinds({ lat: 45.4371, lng: 12.3326 }, { shop: ["Rialto market"] });
    kinds({ lat: 51.505, lng: -0.09 }, { shop: ["Borough Market", "Souvenir shopping"] });
    kinds({ lat: 1.3, lng: 103.83 }, { shop: ["Shopping mall"] });
    kinds(null, { shop: ["Flea market"] });
  });

  it("draws a lake and old stones as they are there: Kerala's boat and Hampi's tower only in India", () => {
    kinds({ lat: 60.86, lng: 7.11 }, { "lake-2": ["Flam", "The lake"] });
    kinds({ lat: 20.68, lng: -88.57 }, { "ruins-2": ["Chichen Itza", "Mayan temple", "The ruins"] });
    kinds({ lat: 13.41, lng: 103.87 }, { "ruins-2": ["Angkor Wat", "Ancient temple"] });
    kinds({ lat: 9.5, lng: 76.34 }, { lake: ["Vembanad Lake", "Houseboat"] });
    kinds({ lat: 15.33, lng: 76.46 }, { ruins: ["Hampi ruins"] });
    kinds({ lat: 28.21, lng: 83.96 }, { "lake-2": ["Phewa Lake"] });
    kinds({ lat: 7.95, lng: 80.75 }, { "ruins-2": ["Ancient city ruins"] });
    kinds({ lat: 37.94, lng: 27.34 }, { columns: ["The ruins"] });
    kinds(null, { "lake-2": ["Walk to the lake"], lake: ["Houseboat"], "ruins-2": ["Pyramid"], ruins: ["Stepwell"] });
    expect(sightScene({ name: "Lake Tekapo", coords: { lat: -44, lng: 170.48 } })).toBe("lake-2");
    expect(sightScene({ name: "Chichen Itza" })).toBe("ruins-2");
    expect(placeScene({ name: "Xanadu", about: "Lake in Italy", coords: { lat: 45.99, lng: 9.6 } })).toBe("lake-2");
    expect(placeScene({ name: "By the river", coords: { lat: 47, lng: 8 } })).toBe("lake-2");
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
    const south = Array.from({ length: 60 }, (_, i) => stopKind({ name: `${String.fromCharCode(97 + (i % 26))}${i % 7}amman Temple`, coords: { lat: 10.5, lng: 78.5 } }));
    expect(south).not.toContain("temple-3");
    expect(new Set(south).size).toBeGreaterThan(7);
  });

  it("keeps one picture for one temple, whatever the visit is called", () => {
    const at = { lat: 13.0338, lng: 80.2696 };
    const same = ["Kapaleeshwarar darshan", "Kapaleeshwarar morning darshan", "Darshan slot", "Reach the temple"].map((name) => stopKind({ name, coords: at }));
    expect(new Set(same)).toEqual(new Set(["temple-15"]));
    expect(stopKind({ name: "Kodandarama temple", coords: { lat: 18.15, lng: 79.63 } })).toBe(stopKind({ name: "Kodandarama evening darshan", coords: { lat: 18.15, lng: 79.63 } }));
    // The well-known ones differ from each other
    const known = ["Meenakshi temple", "Kashi Vishwanath", "Venkateswara Swamy", "Ramanathaswamy", "Somnath temple"].map((name) => stopKind({ name, coords: { lat: 12, lng: 79 } }));
    expect(new Set(known).size).toBe(known.length);
  });

  it("draws the temple towns of the north as they are", () => {
    kinds(null, { temple: ["Amritsar"], "temple-3": ["Shirdi"], "temple-12": ["Tiruvannamalai"] });
  });

  it("gives a famous tower its own look, and never the Eiffel Tower's to another", () => {
    kinds(null, { clock: ["Big Ben", "Clock tower"], spire: ["Burj Khalifa"], minar: ["Qutub Minar"], lighthouse: ["Point Reyes Lighthouse"], keep: ["Belem Tower"], tower: ["Eiffel Tower", "Tokyo Tower"], "own-stop": ["Leaning Tower of Pisa"], statue: ["Statue of Liberty"] });
  });

  it("knows a stadium from a camp, and an opera house from a street stall", () => {
    kinds({ lat: 41.38, lng: 2.12 }, { stadium: ["Camp Nou", "Olympic Stadium"], theatre: ["Sydney Opera House"] });
  });

  it("lets the word beside a sight's name decide: museum, shop, park", () => {
    kinds(VARANASI, { museum: ["Sarnath Museum"], stupa: ["Dhamek Stupa", "Sarnath"], "market-2": ["Banarasi silk shop"], park: ["Sri Venkateswara Zoological Park"], mountain: ["Natural Arch, Tirumala hills"] });
  });

  it("shows sunrise over the sea on the coast, over the hills inland", () => {
    expect(stopKind({ name: "Sunrise", coords: { lat: 8.078, lng: 77.555 } })).toBe("sea");
    expect(stopKind({ name: "Sunrise", coords: { lat: 32.24, lng: 77.19 } })).toBe("view");
    expect(stopKind({ name: "Holy dip (sea) bath" })).toBe("sea");
  });

  it("reads the everyday words of other languages", () => {
    kinds(VARANASI, { hotel: ["होटल"], thali: ["दोपहर का भोजन"], ghat: ["अस्सी घाट"] });
    kinds({ lat: 35.66, lng: 139.75 }, { tower: ["東京タワー"], shrine: ["明治神宮"], museum: ["国立博物館"], train: ["京都駅"], city: ["東京スカイツリー展望デッキ"] });
    kinds(PARIS, { museum: ["متحف اللوفر أبوظبي", "Museo del Prado", "Музей"], beach: ["Playa de Palma"], flight: ["Aeropuerto de Barajas"], food: ["Mittagessen"], church: ["Église Saint-Sulpice"] });
    for (const name of ["東京タワー", "होटल", "Hôtel"]) expect(stopKind({ name })).not.toBe("own-stop");
  });

  it("draws no Indian temple, fort or palace for one in Paris", () => {
    kinds(PARIS, { "own-stop": ["Temple visit"], church: ["Shrine visit"], castle: ["The castle"], museum: ["Royal palace"] });
    kinds(KYOTO, { pagoda: ["Temple visit"], shrine: ["Shrine visit"] });
  });

  it("goes by what it was filed as when the name says nothing", () => {
    expect(stopKind({ name: "Casa Anjuna", category: "Hotels & Stays" })).toBe("hotel");
    expect(stopKind({ name: "Kashi Art", category: "amenity:cafe" })).toBe("cafe");
    expect(stopKind({ name: "Vande Bharat return", category: "Tickets & Darshan" })).toBe("train");
  });

  it("shows the map with a pin for a stop nobody can place, never the sight it is near", () => {
    kinds(VARANASI, { "own-stop": ["Meet Ravi", "ATM", "Pharmacy"] });
    // A pool is in a town as often as by the sea
    kinds(PARIS, { "own-stop": ["Swimming pool", "Rooftop pool"], beach: ["Swimming at the beach"], hotel: ["Pool villa"], car: ["Car pool"] });
    kinds({ lat: 19.83, lng: 79.47 }, { "own-stop": ["Warora checkpost", "Chandrapur — parking"] });
    expect(stopKind({ name: "Meet Ravi", coords: PARIS })).toBe("own-stop");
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
    // The line of a sight that was picked stays with it as its note
    expect(stopArt({ place: "Silathoranam", note: "Natural arch in Andhra Pradesh, India" })).toBe("/art/p-mountain.jpg");
    expect(stopArt({ place: "Meet Ravi", note: "Meet him at the temple gate" })).toBeNull();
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
    // …where its day says which
    const two = { days: [{ title: "", stops: [{ id: "x", time: "", place: "Temple visit", note: "", coords: null }] }, { title: "", stops: [{ id: "y", time: "", place: "Temple visit", note: "", coords: null }] }], destinations: [d(PARIS, "a"), { ...d(KYOTO, "b"), fromDay: 2, toDay: 2 }] };
    expect([aroundOf(two, "x"), aroundOf(two, "y"), aroundOf(two, 2), aroundOf(two, "gone")]).toEqual([PARIS, KYOTO, KYOTO, null]);
    expect(aroundOf({ days: [{ title: "", stops: [{ id: "s", time: "", place: "Louvre", note: "", coords: PARIS }] }] })).toEqual(PARIS);
  });
});

describe("places of mourning", () => {
  it("shows a memorial's stone arch, whatever word is in the name", () => {
    kinds(null, {
      monument: ["Dachau concentration camp", "Dachau, concentration camp", "Munich: Dachau concentration camp", "Dachau Concentration Camp Memorial Site", "Treblinka extermination camp", "Manzanar internment camp", "Changi prison camp", "Kutupalong refugee camp", "Refugee camp site", "Forced labour camp",
        "Auschwitz-Birkenau", "Killing Fields", "S-21 Tuol Sleng", "Kigali Genocide Memorial", "Jallianwala Bagh", "Robben Island", "Cellular Jail, Port Blair", "Hoa Lo Prison",
        "Gettysburg Battlefield", "Kanchanaburi War Cemetery", "Omaha Beach", "Anzac Cove", "Pearl Harbor", "Death Railway", "Hiroshima Peace Memorial Park", "9/11 Memorial Pools", "Bhopal gas tragedy memorial", "Chernobyl", "Elmina Castle", "Gorée Island", "Old Slave Market", "Burial ground", "Reach Dachau concentration camp"],
      museum: ["Tuol Sleng Genocide Museum", "Hiroshima Peace Memorial Museum", "Museum of Genocide Victims"],
    });
    kinds(VARANASI, { "ghat-3": ["Manikarnika Ghat", "Cremation ghat"] });
  });

  it("goes by the line about it and by the map's own class too", () => {
    expect(stopKind({ name: "Stutthof", about: "Nazi concentration camp in Poland", coords: { lat: 54.33, lng: 19.15 } })).toBe("monument");
    expect(stopKind({ name: "Topography of Terror", about: "Holocaust museum in Berlin" })).toBe("museum");
    expect(stopKind({ name: "Xanadu", category: "historic:battlefield" })).toBe("monument");
    expect(sightCard({ name: "Killing Fields" }, "coast")).toBe("/art/p-monument.jpg");
  });

  it("leaves what else a group does there as it is", () => {
    kinds(null, { hotel: ["Hotel near Dachau concentration camp", "Hotel Ibis, opposite 9/11 Memorial"], food: ["Lunch near the killing fields"], train: ["Train to Dachau concentration camp"], road: ["Leave Auschwitz", "To Dachau concentration camp"], ship: ["Robben Island ferry"], park: ["Park near the war cemetery"], stadium: ["War Memorial Stadium"], theatre: ["War Memorial Opera House"], temple: ["Golden Temple and Jallianwala Bagh"] });
  });

  it("keeps the tent for a real camp, and every other place as it was", () => {
    kinds(null, { trek: ["Everest Base Camp", "Triund camp", "Desert camp", "Camping at Pawna Lake", "Riverside camp", "Transit camp Dhunche", "Campsite", "Swiss tents"], stadium: ["Camp Nou", "Memorial Stadium"], park: ["Memorial Park", "Peace Park"], beach: ["Prison Island", "Baga Beach"], hotel: ["Old Jail Hotel"], market: ["Anjuna flea market"], street: ["Jail Road"], mosque: ["Humayun's Tomb"], desert: ["Death Valley"] });
    expect(stopKind({ name: "Dachau Palace", about: "Palace in Bavaria", coords: { lat: 48.26, lng: 11.43 } })).toBe("museum");
  });

  it("has quiet hills for the big scene, unless a town is named", () => {
    scenes({ hills: ["Robben Island", "Omaha Beach", "Cellular Jail, Port Blair", "Dachau concentration camp", "Kutupalong refugee camp"], pagoda: ["Hiroshima Peace Memorial Park"], oldtown: ["Munich: Dachau concentration camp"], coast: ["Radhanagar beach"], forest: ["Camping weekend"] });
    expect(placeScene({ name: "Cellular Jail", coords: { lat: 11.67, lng: 92.75 } })).toBe("hills");
    // One such day doesn't make the picture of a trip
    expect(placeScene({ name: "Family trip", days: ["Omaha Beach", "Tirumala darshan"] })).toBe("temple");
  });
});

describe("mealArt", () => {
  it("is an Indian plate only on a trip in India, and the plain one where nothing is known", () => {
    const trip = (...pins: (typeof PARIS | null)[]) => ({ days: [], destinations: pins.map((coords, i) => ({ id: String(i), name: `Town ${i}`, coords, fromDay: 1, toDay: 1 })) });
    expect([mealArt(trip(VARANASI)), mealArt(trip(VARANASI, MADURAI))]).toEqual(["/art/p-thali.jpg", "/art/p-thali.jpg"]);
    expect([mealArt(trip(KYOTO)), mealArt(trip(VARANASI, KYOTO)), mealArt(trip(null)), mealArt({ days: [] })]).toEqual(Array(4).fill("/art/p-food.jpg"));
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
