/**
 * A made-up Overpass answer in the real shape ("out center tags"), for the tests and for looking
 * at the screen. The places are invented around Jaipur's City Palace; they are not real map data.
 */
export const CITY_PALACE = { lat: 26.9258, lng: 75.8237 };

const node = (id: number, dLat: number, dLng: number, tags: Record<string, string>) => ({ type: "node", id, lat: CITY_PALACE.lat + dLat, lon: CITY_PALACE.lng + dLng, tags });

export const OVERPASS_ANSWER = {
  version: 0.6,
  generator: "Overpass API 0.7.62.1 084b4234",
  osm3s: { timestamp_osm_base: "2026-12-26T09:14:02Z", copyright: "The data included in this document is from www.openstreetmap.org. The data is made available under ODbL." },
  elements: [
    node(101, 0.0012, 0.0006, { amenity: "toilets", name: "Sulabh Complex", fee: "yes", charge: "5 INR", wheelchair: "yes", opening_hours: "Mo-Su 06:00-22:00" }),
    node(102, -0.0021, 0.0011, { amenity: "toilets", access: "customers" }),
    node(103, 0.0004, -0.0003, { amenity: "toilets", fee: "no" }),
    node(104, 0.003, 0.003, { amenity: "toilets", access: "private" }),
    node(105, 0.001, 0.001, { "disused:amenity": "toilets", amenity: "toilets" }),
    node(201, 0.0008, -0.0012, { amenity: "drinking_water", fee: "no" }),
    node(301, -0.0009, 0.0015, { amenity: "atm", operator: "State Bank of India", opening_hours: "24/7" }),
    node(302, 0.0031, -0.002, { amenity: "bank", atm: "yes", name: "Bank of Baroda", opening_hours: "Mo-Fr 10:00-16:00; Sa 10:00-13:00; Su off; PH off" }),
    node(303, 0.004, 0.004, { amenity: "bank", name: "A bank with no cash machine" }),
    node(401, 0.0015, 0.002, { amenity: "pharmacy", name: "Jain Medical Store", "name:en": "Jain Medical Store", opening_hours: "Mo-Sa 09:00-21:00" }),
    { type: "way", id: 501, center: { lat: CITY_PALACE.lat + 0.012, lon: CITY_PALACE.lng - 0.009 }, nodes: [1, 2, 3, 1], tags: { amenity: "hospital", name: "SMS Hospital", emergency: "yes", opening_hours: "24/7" } },
    node(502, 0.002, -0.004, { amenity: "clinic", name: "City Clinic", opening_hours: "by appointment" }),
    { type: "way", id: 503, center: { lat: CITY_PALACE.lat + 0.05, lon: CITY_PALACE.lng }, tags: { amenity: "hospital", name: "Too far away" } },
    node(601, 0.0018, -0.0007, { amenity: "restaurant", name: "LMB", "diet:vegetarian": "only", cuisine: "indian", opening_hours: "08:00-23:00" }),
    node(602, -0.0015, -0.002, { amenity: "fast_food", name: "Shree Pure Veg Bhojnalaya" }),
    node(603, 0.002, 0.002, { amenity: "restaurant", name: "Royal Veg & Non-Veg Dhaba" }),
    node(604, 0.0022, 0.0022, { amenity: "cafe", name: "Corner Cafe", "diet:vegetarian": "yes", "diet:vegan": "yes", opening_hours: "Mo-Fr 09:00-13:00,16:00-22:00" }),
    { type: "way", id: 701, center: { lat: CITY_PALACE.lat - 0.003, lon: CITY_PALACE.lng + 0.0025 }, tags: { amenity: "place_of_worship", religion: "muslim", name: "جامع مسجد", "name:en": "Jama Masjid" } },
    { type: "relation", id: 702, center: { lat: CITY_PALACE.lat + 0.0005, lon: CITY_PALACE.lng + 0.0004 }, tags: { amenity: "place_of_worship", religion: "hindu", name: "Govind Dev Ji Temple", opening_hours: "04:30-12:00,17:00-21:00" } },
    node(801, 0.011, 0.012, { amenity: "fuel", name: "Indian Oil", brand: "IndianOil", opening_hours: "24/7" }),
    node(901, 0.001, 0.001, { amenity: "bench" }),
    { type: "node", id: 902, tags: { amenity: "toilets" } },
  ],
};

/** What the server sends when nothing is there */
export const OVERPASS_EMPTY = { version: 0.6, generator: "Overpass API 0.7.62.1 084b4234", osm3s: { timestamp_osm_base: "2026-12-26T09:14:02Z" }, elements: [] };
