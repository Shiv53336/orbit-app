import { describe, expect, it } from "vitest";
import { placeHits } from "./geo";
import { haversineKm } from "./haversine";
import { enteredPlace, typedPlace } from "./newTrip";
import { knownNames, knownPin } from "./silhouette";
import type { LatLng } from "./types";
import { spotByName, wellKnownFirst, whichPlace } from "./whichPlace";

/** One result of the map search: "kind|state or more, country|lat,lng", with a name of its own before a ":" when it has one */
const feature = (asked: string, line: string) => {
  const [first, where, pin] = line.split("|");
  const [name, kind] = first.includes("=") ? first.split("=") : [asked, first];
  const [key, value] = kind.includes(":") ? kind.split(":") : ["place", kind];
  const parts = where.split(",").map((s) => s.trim());
  const [lat, lng] = pin.split(",").map(Number);
  const country = parts.pop();
  const state = parts.pop();
  const county = parts.pop();
  return { geometry: { coordinates: [lng, lat] as [number, number] }, properties: { name, osm_key: key, osm_value: value, county, state, country } };
};
/** What the list under the search box shows for these results: as components/trip/usePlaceSearch.ts makes it */
const shown = (typed: string, lines: string[], asked = typed) => wellKnownFirst(typed, placeHits({ features: lines.map((l) => feature(asked, l)) }, true)).slice(0, 6);

/** Name, what the search answers for it, and the one that is meant ("country, lat,lng"), or "?" and the one to ask about first */
const PLACES: [string, string[], string][] = [
  ["Goa", ["boundary:administrative|India|15.3,74.08", "town|Camarines Sur, Bicol Region, Philippines|13.7,123.49", "village|Nord, Burkina Faso|13.4,-2.3", "village|East Java, Indonesia|-7.9,112.6"], "India"],
  ["Kochi", ["city|Kerala, India|9.93,76.26", "city|Kochi Prefecture, Japan|33.56,133.53", "state|Japan|33.4,133.3"], "India"],
  ["Hyderabad", ["city|Telangana, India|17.36,78.47", "city|Sindh, Pakistan|25.38,68.37"], "India"],
  ["Salem", ["city|Tamil Nadu, India|11.65,78.16", "city|Oregon, United States|44.94,-123.04", "city|Massachusetts, United States|42.52,-70.9", "town|New Hampshire, United States|42.79,-71.2"], "?India"],
  ["Puri", ["town|Odisha, India|19.8,85.83", "boundary:administrative|Puri, Odisha, India|19.9,85.6", "village|Luanda, Angola|-7.7,15.6"], "India"],
  ["Leh", ["town|Leh District, Ladakh, India|34.16,77.58", "boundary:administrative|Ladakh, India|33.9,77.9", "village|Vorarlberg, Austria|47.2,10.1"], "India"],
  ["Agra", ["city|Uttar Pradesh, India|27.18,78.02", "city|Kansas, United States|39.76,-99.12", "village|Lesbos, Greece|39.1,26.1"], "India"],
  ["Manali", ["town|Himachal Pradesh, India|32.24,77.19", "suburb|Chennai, Tamil Nadu, India|13.17,80.26"], "India 32"],
  ["Ooty", ["town|Tamil Nadu, India|11.41,76.7"], "India"],
  ["Coorg", ["county|Karnataka, India|12.34,75.8", "hamlet|Queensland, Australia|-27,152"], "India"],
  ["Munnar", ["town|Kerala, India|10.09,77.06", "village|Tamil Nadu, India|9.4,78.9"], "India 10"],
  ["Pondicherry", ["city|Puducherry, India|11.93,79.83", "suburb|Goa, India|15.4,73.9"], "India 11"],
  ["Varanasi", ["city|Uttar Pradesh, India|25.32,83.01", "village|Karnataka, India|14.7,75.1"], "India 25"],
  ["Tirupati", ["city|Andhra Pradesh, India|13.63,79.42", "boundary:administrative|Andhra Pradesh, India|13.8,79.6", "hamlet|Bihar, India|25,85"], "India 13"],
  ["Hampi", ["village|Karnataka, India|15.34,76.46", "town|Satakunta, Finland|61,22"], "India"],
  ["Rishikesh", ["city|Uttarakhand, India|30.09,78.27", "village|Maharashtra, India|18.1,75.2"], "India 30"],
  ["Andaman", ["archipelago|Andaman and Nicobar Islands, India|12.5,92.8", "village|Jambi, Indonesia|-1.6,103.5"], "India"],
  ["Kerala", ["state|India|10.35,76.51", "village|Gujarat, India|22.6,72.5", "town|Bamako, Mali|12.6,-8"], "India 10"],
  ["Ladakh", ["boundary:administrative|India|34.2,77.6", "village|Punjab, Pakistan|31,73"], "India"],
  ["Sikkim", ["state|India|27.6,88.45"], "India"],
  ["Bali", ["state|Indonesia|-8.34,115.09", "island|Bali, Indonesia|-8.4,115.2", "town|Rajasthan, India|25.2,73.3", "village|Crete, Greece|35.4,24.8"], "Indonesia"],
  ["Phuket", ["city|Phuket Province, Thailand|7.88,98.39", "province|Thailand|7.95,98.33"], "Thailand"],
  ["Paris", ["city|Ile-de-France, France|48.86,2.35", "city|Lamar County, Texas, United States|33.66,-95.56", "town|Ontario, Canada|43.2,-80.38", "town|Kentucky, United States|38.21,-84.25"], "France"],
  ["London", ["city|England, United Kingdom|51.51,-0.13", "city|Ontario, Canada|42.98,-81.25", "town|Kentucky, United States|37.13,-84.08"], "United Kingdom"],
  ["Rome", ["city|Lazio, Italy|41.89,12.48", "city|Georgia, United States|34.26,-85.16", "city|New York, United States|43.21,-75.46"], "Italy"],
  ["Venice", ["city|Veneto, Italy|45.44,12.33", "city|Florida, United States|27.1,-82.45", "suburb|Los Angeles, California, United States|33.99,-118.47"], "Italy"],
  ["Sintra", ["town|Lisbon, Portugal|38.8,-9.38", "quarter|Porto, Norte, Portugal|41.16,-8.65"], "Portugal 38"],
  ["Porto", ["city|Norte, Portugal|41.15,-8.61", "village|Zamora, Castile and León, Spain|42.17,-6.9", "town|Corsica, France|42.27,8.7"], "Portugal"],
  ["Granada", ["city|Andalusia, Spain|37.17,-3.6", "city|Granada Department, Nicaragua|11.93,-85.95", "province|Andalusia, Spain|37.3,-3.3", "town|Meta, Colombia|3.5,-73.7"], "Spain"],
  ["Cordoba", ["Córdoba=city|Andalusia, Spain|37.88,-4.78", "Córdoba=city|Cordoba, Argentina|-31.42,-64.18", "Córdoba=city|Veracruz, Mexico|18.88,-96.93", "Córdoba=state|Argentina|-32,-63.7", "Cordoba=town|Quezon, Philippines|14.1,121.9"], "Spain"],
  ["Santiago", ["city|Santiago Metropolitan Region, Chile|-33.44,-70.65", "city|Dominican Republic|19.45,-70.69", "city|Isabela, Philippines|16.69,121.55"], "Chile"],
  ["Naples", ["city|Campania, Italy|40.84,14.25", "city|Florida, United States|26.14,-81.79"], "Italy"],
  ["Florence", ["city|Tuscany, Italy|43.77,11.26", "city|South Carolina, United States|34.2,-79.76", "city|Alabama, United States|34.8,-87.68"], "Italy"],
  ["Athens", ["city|Attica, Greece|37.98,23.73", "city|Georgia, United States|33.96,-83.38", "city|Ohio, United States|39.33,-82.1"], "Greece"],
  ["Cambridge", ["city|England, United Kingdom|52.21,0.12", "city|Massachusetts, United States|42.37,-71.11", "city|Ontario, Canada|43.36,-80.31"], "United Kingdom"],
  ["York", ["city|England, United Kingdom|53.96,-1.08", "city|Pennsylvania, United States|39.96,-76.73", "town|Western Australia, Australia|-31.89,116.77"], "United Kingdom"],
  ["Birmingham", ["city|England, United Kingdom|52.48,-1.9", "city|Alabama, United States|33.52,-86.81"], "United Kingdom"],
  ["Braga", ["city|Braga, Portugal|41.55,-8.42", "town|Rio Grande do Sul, Brazil|-27.6,-53.7", "boundary:administrative|Portugal|41.6,-8.3"], "Portugal"],
  ["Georgia", ["country|Georgia|41.68,44.03", "boundary:administrative|United States|32.33,-83.11", "town|Vermont, United States|44.73,-73.12", "town|New Jersey, United States|40.19,-74.28"], "?Georgia"],
  ["Victoria", ["state|Australia|-36.6,144.68", "city|British Columbia, Canada|48.43,-123.37", "city|Texas, United States|28.81,-97", "town|Gozo, Malta|36.04,14.24", "city|Seychelles|-4.62,55.45"], "?Australia"],
  ["San Jose", ["San José=city|Costa Rica|9.93,-84.08", "city|California, United States|37.34,-121.89", "city|Nueva Ecija, Philippines|15.79,120.99", "town|Antique, Philippines|10.74,121.94"], "?Costa Rica"],
  ["Valencia", ["city|Valencian Community, Spain|39.47,-0.38", "city|Carabobo, Venezuela|10.16,-68", "city|Bukidnon, Philippines|7.9,125.09", "province|Valencian Community, Spain|39.4,-0.8"], "Spain"],
  ["Malaga", ["Málaga=city|Andalusia, Spain|36.72,-4.42", "Málaga=town|Santander, Colombia|6.7,-72.73", "Malaga=town|Washington, United States|47.37,-120.2"], "Spain"],
  ["Sydney", ["city|New South Wales, Australia|-33.87,151.21", "town|Nova Scotia, Canada|46.14,-60.18"], "Australia"],
  ["Perth", ["city|Western Australia, Australia|-31.96,115.86", "city|Scotland, United Kingdom|56.4,-3.43", "town|Ontario, Canada|44.9,-76.25"], "Australia"],
  ["Hawaii", ["state|United States|19.59,-155.43", "island|Hawaii, United States|19.6,-155.52", "village|Lagos, Nigeria|6.5,3.4"], "United States"],
  ["Crete", ["island|Region of Crete, Greece|35.31,24.9", "town|Illinois, United States|41.44,-87.63", "city|Nebraska, United States|40.63,-96.96"], "Greece"],
  ["Capri", ["island|Campania, Italy|40.55,14.24", "town|Campania, Italy|40.55,14.24", "village|Wielkopolska, Poland|52,17"], "Italy"],
  ["Zermatt", ["village|Valais, Switzerland|46.02,7.75"], "Switzerland"],
  // Whole countries and states
  ["Peru", ["country|Peru|-6.87,-75.05", "city|Indiana, United States|40.75,-86.07", "city|Illinois, United States|41.33,-89.13"], "Peru"],
  ["Ecuador", ["country|Ecuador|-1.34,-79.37", "town|Bahia, Brazil|-12,-41"], "Ecuador"],
  ["Punjab", ["state|India|30.93,75.5", "province|Pakistan|30.81,72.12"], "?India"],
];

const isThe = (h: { detail: string; label: string; coords: LatLng } | null | undefined, meant: string) => {
  const [, land, lat] = /^(.*?)(?: (\d+))?$/.exec(meant)!;
  expect(h && (h.detail.split(", ").pop() || h.label)).toBe(land);
  if (lat) expect(Math.floor(h!.coords.lat)).toBe(Number(lat));
};

describe("a name that is typed whole", () => {
  for (const [name, lines, meant] of PLACES)
    it(`${name} is ${meant.replace("?", "asked about, first ")}`, () => {
      // As the search ranks them, and as it does near a trip on the other side of the world
      for (const list of [lines, [...lines].reverse()]) {
        const hits = shown(name, list);
        const p = typedPlace(name.toLowerCase(), hits, undefined)!;
        if (meant.startsWith("?")) {
          expect([p.hit, p.several]).toEqual([null, true]);
          // Which of two cities comes first is the search's to say
          if (list === lines || ["Georgia", "Victoria"].includes(name)) isThe(p.meant, meant.slice(1));
          expect(p.meant).toBe(hits[0]);
          expect(enteredPlace(name, hits, null)).toBe("ask");
        } else {
          isThe(p.hit, meant);
          expect([p.meant, p.several]).toEqual([null, undefined]);
          // The first in the list, and what Enter adds
          expect(hits[0]).toBe(p.hit);
          expect(enteredPlace(name, hits, null)).toBe(p.hit);
        }
        expect(hits.length).toBe(Math.min(6, placeHits({ features: list.map((l) => feature(name, l)) }, true).length));
      }
    });
});

describe("when the search leaves the well-known place out", () => {
  const lisbon = { lat: 38.72, lng: -9.14 };
  const porto = { lat: 41.15, lng: -8.61 };
  it("has it from Orbit's own list", () => {
    const goa = shown("Goa", ["town|Camarines Sur, Bicol Region, Philippines|13.7,123.49"]);
    expect(goa.map((h) => h.detail)).toEqual(["India", "Camarines Sur, Bicol Region, Philippines"]);
    isThe(typedPlace("goa", goa, { name: "Porto" }, porto)!.hit, "India 15");
    // Half a name is asked about, and the answer is the famous one
    for (const list of [["quarter|Porto, Norte, Portugal|41.16,-8.65"], ["quarter|Porto, Norte, Portugal|41.16,-8.65", "town|Lisbon, Portugal|38.8,-9.38"]]) {
      const p = typedPlace("Sint", shown("Sint", list, "Sintra"), { name: "Porto" }, porto)!;
      expect(p).toMatchObject({ name: "Sint", hit: null, meant: { label: "Sintra" } });
      expect(haversineKm(p.meant!.coords, lisbon)).toBeLessThan(30);
    }
  });
  it("shows it first for every place Orbit has a pin for, whatever the search sends", () => {
    expect(knownNames().length).toBeGreaterThan(600);
    for (const name of knownNames()) {
      const pin = knownPin(name)!;
      // Nothing, or two others of its name on the other side of the world
      for (const lines of [[], [`town|Somewhere, Elsewhere|${-pin.lat},${pin.lng > 0 ? pin.lng - 180 : pin.lng + 180}`, `village|Nowhere, Elsewhere|${-pin.lat - 3},${pin.lng > 0 ? pin.lng - 170 : pin.lng + 170}`]]) {
        const hits = shown(name, lines);
        expect([name, hits.length, haversineKm(hits[0].coords, pin)]).toEqual([name, lines.length + 1, 0]);
        expect([name, hits[0].detail]).toEqual([name, expect.stringMatching(/^[A-Z]/)]);
        expect(typedPlace(name, hits, undefined)).toMatchObject({ hit: hits[0], meant: null });
        expect(enteredPlace(name, hits, null)).toBe(hits[0]);
      }
    }
  });
  it("has the names and the countries right", () => {
    const row = (name: string) => {
      const [h] = shown(name, []);
      return `${h.label}, ${h.detail}`;
    };
    expect(["aurangabad", "Kashmir", "perth", "monaco", "nice", "sao paulo", "xi an", "HAWAII", "playa del carmen", "Quebec City"].map(row)).toEqual(["Aurangabad, India", "Kashmir, India", "Perth, Australia", "Monaco, Monaco", "Nice, France", "São Paulo, Brazil", "Xi'an, China", "Hawaii, United States", "Playa del Carmen, Mexico", "Quebec City, Canada"]);
  });
});

describe("a city with a new name", () => {
  const CITIES: [string, string, string][] = [
    ["Chhatrapati Sambhajinagar", "Aurangabad", "Maharashtra, India"],
    ["Chhatrapati Sambhaji Nagar", "Aurangabad", "Maharashtra, India"],
    ["Prayagraj", "Allahabad", "Uttar Pradesh, India"],
    ["Bengaluru", "Bangalore", "Karnataka, India"],
    ["Mumbai", "Bombay", "Maharashtra, India"],
    ["Chennai", "Madras", "Tamil Nadu, India"],
    ["Kolkata", "Calcutta", "West Bengal, India"],
    ["Varanasi", "Banaras", "Uttar Pradesh, India"],
    ["Puducherry", "Pondicherry", "Puducherry, India"],
    ["Mysuru", "Mysore", "Karnataka, India"],
    ["Kochi", "Cochin", "Kerala, India"],
    ["Thiruvananthapuram", "Trivandrum", "Kerala, India"],
    ["Gurugram", "Gurgaon", "Haryana, India"],
    ["Ho Chi Minh City", "Saigon", "Vietnam"],
  ];
  for (const [now, before, where] of CITIES)
    it(`${before} is ${now}, by either name and once`, () => {
      const pin = knownPin(before)!;
      expect(knownPin(now)).toEqual(pin);
      const here = `${where}|${pin.lat + 0.03},${pin.lng - 0.02}`;
      const other = "town|Somewhere, Elsewhere|-40,-60";
      // The search has it under one of the names, or under both; and others of the name that was typed
      for (const has of [[now], [before], [before, now], [now, before]])
        for (const typed of [now, before]) {
          const hits = shown(typed, [`${typed}=${other}`, ...has.map((n) => `${n}=city|${here}`)]);
          expect([typed, has, hits.length]).toEqual([typed, has, 2]);
          expect(haversineKm(hits[0].coords, pin)).toBeLessThan(10);
          expect(typedPlace(typed, hits, undefined)).toMatchObject({ hit: hits[0], meant: null });
        }
      // Half the old name, where the search has another town of it
      const half = shown(before.slice(0, 5), [other, `${now}=city|${here}`], before);
      expect(half.map((h) => h.label)).toEqual([now, before]);
    });
  it("is no other place that only shares its pin", () => {
    expect(shown("Capri", ["Sorrento=town|Campania, Italy|40.63,14.37"]).map((h) => h.label)).toEqual(["Capri", "Sorrento"]);
    expect(shown("Hawaii", ["Honolulu=city|Hawaii, United States|21.3,-157.86"]).map((h) => h.label)).toEqual(["Hawaii", "Honolulu"]);
  });
});

describe("a trip that is near another place of that name", () => {
  const of = (name: string) => shown(name, PLACES.find((p) => p[0] === name)![1]);
  it("is asked which one, a city close by first", () => {
    const boston = { lat: 42.36, lng: -71.06 };
    const osaka = { lat: 34.69, lng: 135.5 };
    expect(typedPlace("Cambridge", of("Cambridge"), { name: "Boston" }, boston)).toMatchObject({ hit: null, several: true, meant: { detail: "Massachusetts, United States" } });
    expect(typedPlace("Kochi", of("Kochi"), { name: "Osaka" }, osaka)).toMatchObject({ several: true, meant: { coords: { lat: 33.56 } } });
    expect(typedPlace("Salem", of("Salem"), { name: "Portland" }, { lat: 45.52, lng: -122.67 })).toMatchObject({ several: true, meant: { detail: "Oregon, United States" } });
    // A small town there is asked about too, after the famous one
    expect(typedPlace("Goa", of("Goa"), { name: "Manila" }, { lat: 14.6, lng: 120.98 })).toMatchObject({ several: true, meant: { detail: "India" } });
  });
  it("is not, when it is only a part of a town, or the famous one is near too", () => {
    expect(typedPlace("Sintra", of("Sintra"), { name: "Porto" }, { lat: 41.15, lng: -8.61 })?.several).toBeUndefined();
    expect(typedPlace("Manali", of("Manali"), { name: "Chennai" }, { lat: 13.08, lng: 80.27 })?.several).toBeUndefined();
    expect(typedPlace("Goa", of("Goa"), { name: "Hampi" }, { lat: 15.34, lng: 76.46 })?.several).toBeUndefined();
  });
});

describe("a place that has only its name yet", () => {
  const wiki = (title: string, lat: number, lng: number) => ({ title, at: { lat, lng } });
  it("has no pin while several could be meant", () => {
    expect(spotByName("Salem", wiki("Salem, Massachusetts", 42.52, -70.9))).toBeNull();
    expect(spotByName("salem", wiki("Salem, Tamil Nadu", 11.65, 78.16))).toBeNull();
    expect(spotByName("Georgia", wiki("Georgia (country)", 42, 43.5))).toBeNull();
    expect(spotByName("San Jose", wiki("San José, Costa Rica", 9.93, -84.08))).toBeNull();
    expect(spotByName("Salem", undefined)).toBeNull();
    expect(spotByName("Salem", null)).toBeNull();
  });
  it("is the one everybody means, before any answer and whatever it says", () => {
    const pune = { lat: 18.52, lng: 73.86 };
    for (const found of [undefined, null, wiki("Aurangabad, Bihar", 24.75, 84.37)]) expect(spotByName("Aurangabad", found, pune)).toEqual({ title: "Aurangabad", at: knownPin("Aurangabad") });
    expect(spotByName("Perth", wiki("Perth, Scotland", 56.4, -3.43))!.at.lat).toBeCloseTo(-31.95);
    // The article itself where it is that place
    expect(spotByName("Bombay", wiki("Mumbai", 19.08, 72.88))).toEqual(wiki("Mumbai", 19.08, 72.88));
    expect(spotByName("Cork", wiki("Cork (city)", 51.9, -8.47))!.title).toBe("Cork (city)");
  });
  it("is what its name alone finds, when that has nothing to be told from", () => {
    expect(spotByName("Satara", wiki("Satara", 17.69, 74))!.title).toBe("Satara");
    expect(spotByName("Himachal", wiki("Himachal Pradesh", 31.1, 77.17))!.title).toBe("Himachal Pradesh");
    expect(spotByName("Zermatt Chalet, Zermatt", wiki("Zermatt", 46.02, 7.75))!.title).toBe("Zermatt");
  });
  it("waits for the list when the trip is far from it: another of that name may be close", () => {
    const osaka = { lat: 34.69, lng: 135.5 };
    expect(spotByName("Kochi", wiki("Kochi", 9.97, 76.28), osaka)).toBeNull();
    expect(spotByName("Cambridge", undefined, { lat: 42.36, lng: -71.06 })).toBeNull();
    expect(spotByName("Goa", undefined, { lat: 19.08, lng: 72.88 })!.at).toEqual(knownPin("Goa"));
  });
});

describe("places Orbit does not know", () => {
  it("are one place when a city, its district and its province share the name", () => {
    const hits = shown("Mendoza", ["Mendoza=city|Mendoza, Argentina|-32.89,-68.84", "Mendoza=state|Argentina|-34.6,-68.6"]);
    expect(whichPlace("Mendoza", hits)).toMatchObject({ ask: false, hit: { kind: "place:city" } });
    const satara = shown("Satara", ["city|Maharashtra, India|17.69,74", "boundary:administrative|Satara, Maharashtra, India|17.6,74.2", "village|Gujarat, India|21.5,72"]);
    expect(whichPlace("Satara", satara)).toMatchObject({ ask: false, hit: { kind: "place:city" } });
  });
  it("are asked about when the village the search puts first is another place than the town", () => {
    const oia = ["village|South Aegean, Greece|36.46,25.38", "town|Galicia, Spain|42,-8.87"];
    expect(typedPlace("Oia", shown("Oia", oia), undefined)).toMatchObject({ several: true, meant: { detail: "South Aegean, Greece" } });
  });
  it("stay in their place in the list, and nothing is made up", () => {
    const list = placeHits({ features: ["Goa Gajah=tourism:attraction|Bali, Indonesia|-8.52,115.28", "Gopalganj=town|Bihar, India|26.5,84.4", "Goma=city|North Kivu, DR Congo|-1.67,29.2"].map((l) => feature("Go", l)) }, true);
    expect(wellKnownFirst("Go", list)).toEqual(list);
    expect(wellKnownFirst("Qwertz", [])).toEqual([]);
    expect(whichPlace("Go", list)).toBeNull();
  });
});
