import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emergencyNumbers } from "./emergency";
import { SURE_PLACES } from "./emergencyPlaces";
import { setZoneLookup } from "./tripClock";
import type { Trip } from "./types";

type Place = [lat: number, lng: number];
const on = (...places: Place[]) => emergencyNumbers({ days: [{ title: "", stops: places.map(([lat, lng], i) => ({ id: `${i}`, time: "09:00", place: "x", note: "", coords: { lat, lng } })) }] } as Pick<Trip, "days">, 0);
const say = (...places: Place[]) => on(...places).map((n) => `${n.number} ${n.what}`);

describe("emergency numbers, with the app's own table of places", () => {
  beforeAll(async () => {
    const find = (await import("tz-lookup")) as unknown as { default: (lat: number, lng: number) => string };
    setZoneLookup((c) => find.default(c.lat, c.lng));
  });
  afterAll(() => setZoneLookup(null));

  it.each<[string, Place, string | null]>([
    ["New York", [40.758, -73.985], "911"],
    ["Los Angeles", [34.05, -118.24], "911"],
    ["Honolulu", [21.31, -157.86], "911"],
    ["Toronto", [43.65, -79.38], "911"],
    ["Niagara Falls, between the two", [43.09, -79.07], "911"],
    ["San Diego, by Mexico", [32.71, -117.16], "911"],
    ["Mexico City", [19.43, -99.13], "911"],
    ["Rio de Janeiro", [-22.95, -43.21], "192"],
    ["Buenos Aires", [-34.6, -58.38], "107"],
    ["Santiago", [-33.45, -70.66], "131"],
    ["Cusco", [-13.52, -71.97], "106"],
    ["Bogota", [4.71, -74.07], "123"],
    ["Tokyo", [35.68, 139.76], "119"],
    ["Seoul", [37.566, 126.978], "119"],
    ["Beijing", [39.9, 116.4], "120"],
    ["Hong Kong", [22.3, 114.17], "999"],
    ["Taipei", [25.03, 121.56], "119"],
    ["Bangkok", [13.75, 100.5], "191"],
    ["Phuket", [7.89, 98.4], "191"],
    ["Chiang Mai", [18.79, 98.99], "191"],
    ["Hanoi", [21.03, 105.85], "115"],
    ["Ha Long", [20.95, 107.05], "115"],
    ["Hue", [16.46, 107.59], "115"],
    ["Ho Chi Minh City", [10.78, 106.7], "115"],
    ["Siem Reap", [13.36, 103.86], "119"],
    ["Luang Prabang", [19.89, 102.13], "1195"],
    ["Bali", [-8.51, 115.26], "118"],
    ["Kuala Lumpur", [3.15, 101.71], "999"],
    ["Singapore", [1.283, 103.86], "995"],
    ["Manila", [14.6, 120.98], "911"],
    ["Colombo", [6.93, 79.85], "1990"],
    ["Kathmandu", [27.71, 85.32], "102"],
    ["Paro", [27.43, 89.42], "112"],
    ["Male", [4.18, 73.51], "102"],
    ["Dhaka", [23.81, 90.41], "999"],
    ["Dubai", [25.2, 55.27], "998"],
    ["Doha", [25.29, 51.53], "999"],
    ["Muscat", [23.59, 58.41], "9999"],
    ["Mecca", [21.42, 39.83], "911"],
    ["Jerusalem", [31.778, 35.229], "101"],
    ["Petra", [30.33, 35.44], "911"],
    ["Cairo", [30.04, 31.24], "123"],
    ["Marrakesh", [31.63, -7.98], "150"],
    ["Nairobi", [-1.29, 36.82], "999"],
    ["Zanzibar", [-6.16, 39.19], "112"],
    ["Cape Town", [-33.92, 18.42], "112"],
    ["Sydney", [-33.86, 151.21], "000"],
    ["Uluru", [-25.34, 131.04], "000"],
    ["Queenstown", [-45.03, 168.66], "111"],
    ["Lisbon", [38.72, -9.14], "112"],
    ["Madeira", [32.65, -16.91], "112"],
    ["Athens", [37.97, 23.73], "112"],
    ["Prague", [50.08, 14.42], "112"],
    ["Vienna", [48.21, 16.37], "144"],
    ["Reykjavik", [64.15, -21.94], "112"],
    ["Oslo", [59.91, 10.75], "113"],
    ["Istanbul", [41.01, 28.98], "112"],
    ["Rome", [41.9, 12.49], "112"],
    ["Dubrovnik", [42.64, 18.11], "112"],
    ["The Lake District, by the Isle of Man", [54.43, -2.96], "112"],
    ["Mont Saint-Michel, by Jersey", [48.636, -1.511], "112"],
    ["Jersey", [49.19, -2.11], null],
    ["Gibraltar", [36.14, -5.353], "999"],
    ["Skopje", [42, 21.43], "194"],
    ["Kyiv", [50.45, 30.52], "103"],
    ["Tashkent", [41.31, 69.28], "103"],
  ])("%s", (_name, at, first) => {
    expect(on(at)[0]?.number ?? null).toBe(first);
  });

  /** Towns beside a border, many of which the table has in the wrong country. True country's numbers, or none. */
  const RIGHT: Record<string, string[]> = {
    TH: ["191", "1669", "1155", "199"], KH: ["119", "117", "118"], MM: ["192", "199", "191"], LA: ["1195", "1191", "1190"], MY: ["999", "994"], SG: ["995", "999"], ID: ["118", "119", "110", "112"], CN: ["120", "110", "119"], VN: ["115", "113", "114"],
    AE: ["998", "999", "997"], OM: ["9999"], IL: ["101", "100", "102"], JO: ["911"], EG: ["123", "122", "126", "180"], KE: ["999"], TZ: ["112"], UG: ["999"], ZA: ["112", "10177", "10111"], BW: ["997", "999", "998"], ZM: ["992", "991", "993"], ZW: [], LS: [], MZ: [],
    BR: ["192", "190", "193"], AR: ["107", "911", "100"], PY: [], UY: [], CL: ["131", "133", "132"], PE: ["106", "105", "116"], CO: ["123", "119"], EC: ["911"], VE: [], AL: ["127", "112", "128"], GR: ["112"], BA: ["124", "122", "123"], ME: ["112"], HR: ["112"], NO: ["113", "112", "110"], SE: ["112"],
    GE: ["112"], AZ: ["103", "102", "101"], TR: ["112"], NP: ["102", "100", "1144", "101"], BT: ["112", "113", "110"], BD: ["999"], PK: ["1122", "15"], HK: ["999"], MO: [], KZ: ["103", "102", "101", "112"], UZ: ["103", "102", "101", "112"], MX: ["911"], IQ: [], SY: [],
  };
  it.each<[string, string, Place]>([
    ["Aranyaprathet", "TH", [13.688, 102.505]], ["Poipet", "KH", [13.657, 102.563]], ["Mae Sai", "TH", [20.433, 99.876]], ["Tachileik", "MM", [20.447, 99.884]], ["Mae Sot", "TH", [16.713, 98.571]], ["Myawaddy", "MM", [16.689, 98.508]],
    ["Chiang Khong", "TH", [20.26, 100.405]], ["Huay Xai", "LA", [20.277, 100.414]], ["Nong Khai", "TH", [17.878, 102.742]], ["Vientiane", "LA", [17.966, 102.613]], ["Mukdahan", "TH", [16.545, 104.723]], ["Savannakhet", "LA", [16.557, 104.752]],
    ["Nakhon Phanom", "TH", [17.41, 104.78]], ["Khong Chiam", "TH", [15.32, 105.5]], ["Pakse", "LA", [15.12, 105.8]], ["Sadao", "TH", [6.638, 100.424]], ["Padang Besar", "MY", [6.663, 100.32]], ["Sungai Kolok", "TH", [6.03, 101.966]], ["Kota Bharu", "MY", [6.125, 102.238]],
    ["Koh Lipe", "TH", [6.49, 99.3]], ["Johor Bahru", "MY", [1.4927, 103.7414]], ["Woodlands", "SG", [1.437, 103.787]], ["Tuas", "SG", [1.32, 103.65]], ["Forest City", "MY", [1.334, 103.594]], ["Pengerang", "MY", [1.37, 104.1]], ["Batam", "ID", [1.13, 104.05]],
    ["Shenzhen", "CN", [22.543, 114.058]], ["Shekou", "CN", [22.485, 113.91]], ["Yantian", "CN", [22.58, 114.27]], ["Sheung Shui", "HK", [22.503, 114.128]], ["Macau", "MO", [22.19, 113.54]], ["Zhuhai", "CN", [22.27, 113.57]],
    ["Moc Bai", "VN", [11.08, 106.17]], ["Bavet", "KH", [11.08, 106.12]], ["Ha Tien", "VN", [10.38, 104.48]], ["Kep", "KH", [10.48, 104.3]], ["Lang Son", "VN", [21.85, 106.76]], ["Lao Cai", "VN", [22.486, 103.97]], ["Hekou", "CN", [22.507, 103.96]], ["Mong Cai", "VN", [21.524, 107.966]], ["Dongxing", "CN", [21.547, 107.972]],
    ["Dien Bien Phu", "VN", [21.39, 103.02]], ["Vinh", "VN", [18.68, 105.68]], ["Phonsavan", "LA", [19.45, 103.2]], ["Boten", "LA", [21.19, 101.68]], ["Entikong", "ID", [0.965, 110.31]], ["Khorgas", "CN", [44.21, 80.41]],
    ["Hatta", "AE", [24.8, 56.12]], ["Al Ain", "AE", [24.207, 55.745]], ["Buraimi", "OM", [24.25, 55.79]], ["Khasab", "OM", [26.18, 56.24]], ["Eilat", "IL", [29.558, 34.948]], ["Aqaba", "JO", [29.532, 35.006]], ["Taba", "EG", [29.49, 34.89]], ["Sweimeh, Dead Sea", "JO", [31.72, 35.59]], ["Rafah", "EG", [31.28, 34.24]], ["Irbid", "JO", [32.55, 35.85]],
    ["Namanga", "KE", [-2.545, 36.79]], ["Masai Mara", "KE", [-1.49, 35.14]], ["Serengeti north", "TZ", [-1.8, 34.9]], ["Busia", "UG", [0.466, 34.09]], ["Malaba", "KE", [0.636, 34.27]], ["Kasane", "BW", [-17.8, 25.15]], ["Victoria Falls", "ZW", [-17.925, 25.84]], ["Livingstone", "ZM", [-17.85, 25.86]], ["Maseru", "LS", [-29.31, 27.48]], ["Komatipoort", "ZA", [-25.43, 31.95]], ["Musina", "ZA", [-22.35, 30.04]],
    ["Foz do Iguacu", "BR", [-25.54, -54.58]], ["Puerto Iguazu", "AR", [-25.6, -54.57]], ["Ciudad del Este", "PY", [-25.51, -54.61]], ["Uruguaiana", "BR", [-29.76, -57.08]], ["Colonia", "UY", [-34.46, -57.84]], ["Arica", "CL", [-18.478, -70.32]], ["Tacna", "PE", [-18.01, -70.25]], ["Leticia", "CO", [-4.215, -69.94]], ["Tabatinga", "BR", [-4.23, -69.94]], ["Tulcan", "EC", [0.81, -77.72]], ["Ipiales", "CO", [0.83, -77.64]], ["Cucuta", "CO", [7.89, -72.5]], ["Puerto Williams", "CL", [-54.93, -67.61]],
    ["Sarande", "AL", [39.88, 20]], ["Ksamil", "AL", [39.77, 20]], ["Shkoder", "AL", [42.07, 19.51]], ["Trebinje", "BA", [42.71, 18.34]], ["Neum", "BA", [42.92, 17.62]], ["Kotor", "ME", [42.42, 18.77]], ["Svinesund", "NO", [59.1, 11.27]], ["Stromstad", "SE", [58.94, 11.17]],
    ["Hopa", "TR", [41.39, 41.42]], ["Balakan", "AZ", [41.7, 46.4]], ["Lagodekhi", "GE", [41.83, 46.28]], ["Zhangmu", "CN", [27.99, 85.98]], ["Kodari", "NP", [27.97, 85.96]], ["Birgunj", "NP", [27, 84.87]], ["Nepalgunj", "NP", [28.05, 81.62]], ["Phuentsholing", "BT", [26.85, 89.39]], ["Teknaf", "BD", [20.86, 92.3]], ["Maungdaw", "MM", [20.82, 92.37]], ["Wagah", "PK", [31.605, 74.57]], ["Everest base camp, Tibet", "CN", [28.14, 86.85]],
    ["Tashkent", "UZ", [41.31, 69.28]], ["Saryagash", "KZ", [41.45, 69.17]], ["Tijuana", "MX", [32.53, -117.02]],
  ])("%s says what is right in %s, or nothing", (_name, iso, at) => {
    for (const n of on(at)) expect(RIGHT[iso]).toContain(n.number);
  });

  it.each(SURE_PLACES)("$name: the table agrees that it is in $iso, or has it under a neighbour's clock", ({ iso, south, west, north, east }) => {
    expect(south).toBeLessThan(north);
    expect(west).toBeLessThan(east);
    const [lat, lng] = [(south + north) / 2, (west + east) / 2];
    expect(on([lat, lng]).length).toBeGreaterThan(0);
    // The corners too: a box that reaches into the next country would show its numbers there
    for (const c of [[south, west], [south, east], [north, west], [north, east]] as Place[]) for (const n of on(c)) if (RIGHT[iso]) expect(RIGHT[iso]).toContain(n.number);
  });

  it("near a border, only a number that is right on both sides", () => {
    expect(say([47.55, 7.59])).toEqual(["112 Emergency number"]); // Basel
    expect(say([46.2, 6.14])).toEqual(["112 Emergency number"]); // Geneva
    expect(say([41.65, 41.64])).toEqual(["112 Police, ambulance, fire"]); // Batumi, Turkey beside it
    expect(say([41.31, 69.28], [43.24, 76.9])).toEqual(["103 Ambulance", "102 Police", "101 Fire"]); // Tashkent and Almaty
    expect(say([25.03, 121.56], [39.9, 116.4])).toEqual([]); // Taipei and Beijing share only the police
    expect(say([31.605, 74.57])).toEqual([]); // Wagah
  });
  it("a day in two countries: what works in both, or nothing", () => {
    expect(say([40.758, -73.985], [43.65, -79.38])).toEqual(["911 Police, ambulance, fire"]);
    expect(say([48.86, 2.35], [51.51, -0.13])).toEqual(["112 Police, ambulance, fire"]);
    expect(say([1.283, 103.86], [3.15, 101.71])).toEqual([]);
    expect(say([13.75, 100.5], [13.36, 103.86])).toEqual([]);
  });
  it("says nothing where the source did not settle it", () => {
    for (const at of [[-22.56, 17.08], [18.48, -69.93], [-17.83, 31.05], [33.31, 44.37]] as Place[]) expect(on(at)).toEqual([]);
  });
});
