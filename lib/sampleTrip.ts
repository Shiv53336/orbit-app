import { addDays, nextLongWeekend, parseISODate } from "./dates";
import type { Day, Stop, Trip } from "./types";

/**
 * The trip behind "Look at a sample trip" on an empty Home. It is only ever drawn (components/screens/home/SampleTrip.tsx):
 * nothing of it is saved to anybody's account, on the phone or in the cloud.
 */
type Line = [time: string, place: string, note: string, lat: number, lng: number];
const DAYS: [title: string, ...Line[]][] = [
  [
    "Beaches of the north",
    ["09:30", "Breakfast at the beach shack", "Table for four by the water", 15.5241, 73.7613],
    ["11:00", "Candolim Beach", "Umbrellas and a first swim", 15.518, 73.7625],
    ["16:30", "Fort Aguada", "The old lighthouse and the sea walls", 15.492, 73.7737],
    ["18:15", "Sunset at Chapora Fort", "Ten minutes on foot from the car park", 15.6056, 73.7367],
  ],
  [
    "Old Goa and Panaji",
    ["09:00", "Basilica of Bom Jesus", "Shoulders covered inside", 15.5009, 73.9116],
    ["11:30", "Fontainhas old town walk", "Coloured houses and small galleries", 15.4966, 73.8325],
    ["13:30", "Lunch in Panaji", "Fish thali, then coffee next door", 15.498, 73.8278],
    ["17:30", "Mandovi river cruise", "Board 20 minutes early", 15.5012, 73.8341],
  ],
  [
    "South, and home",
    ["08:00", "Drive to Palolem", "Fill up on the way", 15.2832, 73.9862],
    ["10:30", "Palolem Beach", "Kayaks at the north end", 15.01, 74.0232],
    ["13:00", "Lunch by the bay", "Asha has the booking", 15.0089, 74.0227],
    ["17:45", "Flight home", "At the airport two hours before", 15.3803, 73.835],
  ],
];

export type SampleTrip = Pick<Trip, "id" | "name" | "startDate" | "days" | "destinations" | "members" | "badge">;

/** Three days on the coast, on the next long weekend */
export function sampleTrip(now: Date): SampleTrip {
  const days: Day[] = DAYS.map(([title, ...stops], d) => ({
    title,
    stops: stops.map(([time, place, note, lat, lng], i): Stop => ({ id: `sample-${d}-${i}`, time, place, note, coords: { lat, lng } })),
  }));
  return {
    id: "sample",
    name: "Goa long weekend",
    startDate: nextLongWeekend(now).start,
    days,
    destinations: [{ id: "goa", name: "Goa", coords: { lat: 15.5, lng: 73.83 }, fromDay: 1, toDay: days.length }],
    members: ["Asha", "Rohan", "Mei", "Sam"].map((name, i) => ({ id: `sample-m${i}`, name, color: (["indigo", "violet", "sky", "rose"] as const)[i], userId: null, role: i ? "member" : "owner" })),
  };
}

/** The date of a day of it, 1 for the first */
export const sampleDate = (trip: Pick<SampleTrip, "startDate">, day: number): Date => addDays(parseISODate(trip.startDate), day - 1);
