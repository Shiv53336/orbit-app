import type { ExpenseCategory } from "./types";

/** Words people type for an expense, most specific first: "petrol pump lunch" is still fuel only if food isn't named first. */
const WORDS: [ExpenseCategory, RegExp][] = [
  ["Fuel & FASTag", /\b(petrol|diesel|fuel|cng|fastag|tolls?)\b/i],
  ["Tickets", /\b(tickets?|darshan|entry|museum|flights?|trains?|ferry|boat|safari|show|movie|pass(es)?)\b/i],
  ["Food", /\b(food|breakfast|lunch|dinner|snacks?|tea|chai|coffee|meals?|restaurant|cafe|dhaba|thali|biryani|pizza|ice cream|water|drinks?|groceries)\b/i],
  ["Stay", /\b(hotel|stay|rooms?|hostel|homestay|resort|lodge|airbnb|oyo|dorm)\b/i],
  ["Car/Parking", /\b(parking|car|cab|taxi|auto|rickshaw|uber|ola|rapido|bus|metro|bike|scooter|driver)\b/i],
];

/** The category an expense's name points to, or null when it doesn't say. */
export function guessCategory(title: string): ExpenseCategory | null {
  return WORDS.find(([, re]) => re.test(title))?.[0] ?? null;
}
