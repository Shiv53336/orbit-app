import type { ExpenseCategory } from "./types";

/** Names of two or three words that mean something else than their words do one by one. */
const PHRASES: [ExpenseCategory, RegExp][] = [
  ["Food", /\b(uber eats|room service|food (?:court|truck)|high tea|bar snacks)\b/i],
  ["Car/Parking", /\b(parking|car (?:rental|hire|wash|park)|rental car|(?:bike|scooter|motorbike|van|cycle) (?:rental|hire|rent)|valet)\b/i],
  ["Tickets", /\b(cable car|water ?park|theme park|ropeway|national park|toy train|bus tour|boat (?:ride|trip|tour)|food (?:tour|festival)|city tour)\b/i],
  ["Travel", /\b(water taxi|metro (?:card|pass)|(?:boarding|railway) pass)\b/i],
  ["Fuel & FASTag", /\b((?:gas|petrol|fuel|filling|charging|service) station|petrol pump|toll (?:road|plaza|booth))\b/i],
  ["Shopping", /\b(sim card|night market|shopping mall|gift shop)\b/i],
];

/** Single words, whatever else is in the name. */
const WORDS: [ExpenseCategory, RegExp][] = [
  ["Fuel & FASTag", /\b(petrol|diesel|fuel|cng|fastag|tolls?|gas|gasoline|ev charging)\b/gi],
  ["Food", /\b(food|breakfast|brunch|lunch|dinner|supper|snacks?|tea|chai|coffee|meals?|restaurant|cafe|café|bakery|dhaba|thali|biryani|pizza|burgers?|noodles|sushi|tapas|ice ?cream|gelato|water|juice|drinks?|beers?|wine|cocktails?|pub|bar|groceries|supermarket|swiggy|zomato|doordash|fruit|sweets|dessert)\b/gi],
  ["Stay", /\b(hotel|stay|rooms?|hostel|homestay|resort|lodge|airbnb|oyo|dorm|guest ?house|motel|villa|camp(?:site|ing)?|dharamshala|ryokan|bnb)\b/gi],
  ["Travel", /\b(cabs?|taxis?|auto|rickshaw|tuk[ -]?tuk|uber|ola|rapido|lyft|grab|bolt|gojek|bus|buses|metro|subway|tube|tram|trains?|railway|rail|flights?|airfare|airlines?|ferry|shuttle|transfer|monorail)\b/gi],
  ["Tickets", /\b(darshan|museum|gallery|boat|safari|show|movie|cinema|concert|theatre|theater|zoo|aquarium|cruise|tour|pooja|puja)\b/gi],
  ["Shopping", /\b(shopping|souvenirs?|gifts?|clothes|shoes|market|mall|saree|sari|silk|bangles|jewell?ery|sim|pharmacy|medicines?|sunscreen|toys?)\b/gi],
  ["Car/Parking", /\b(car|bike|scooter|driver|garage|mechanic|puncture|tyres?|tires?)\b/gi],
];
/** They say how it was paid for, not what it was: a bus ticket is the bus */
const WEAK = /\b(tickets?|entry|entrance|pass(?:es)?|admission)\b/i;
/** What comes after one of these is where, when or for whom: "Taxi to hotel" is the taxi */
const REST = /\s+(?:to|from|at|near|for|in|on|by|with|before|after|until|till|and|&|,|-)\s+/i;

function look(text: string): ExpenseCategory | null {
  const phrase = PHRASES.find(([, re]) => re.test(text));
  if (phrase) return phrase[0];
  // The last of them is what it is: "hotel breakfast" is a breakfast, "airport taxi" a taxi
  let best: { c: ExpenseCategory; at: number } | null = null;
  for (const [c, re] of WORDS) for (const m of text.matchAll(re)) if (!best || m.index > best.at) best = { c, at: m.index };
  return best?.c ?? (WEAK.test(text) ? "Tickets" : null);
}

/** The category an expense's name points to, or null when it doesn't say. */
export function guessCategory(title: string): ExpenseCategory | null {
  const first = title.trim().split(REST)[0];
  return look(first) ?? look(title);
}
