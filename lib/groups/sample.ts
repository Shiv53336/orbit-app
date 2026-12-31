/**
 * A made-up big trip, the same every time: an Umrah group in buses, with long real-looking names, phone numbers,
 * three hotels' rooms, families, a head count in progress and a full plan with saved road lines. It is what
 * lib/groups/size.test.ts measures; nothing in the app shows it.
 */
import type { Day, Member, Room, Stay, SubGroup, TravellerRecord, Trip } from "../types";
import { MEMBER_COLORS } from "../types";

const GIVEN = ["Siti Aminah", "Muhammad Hafiz", "Nur Aisyah Humaira", "Ahmad Faizal", "Wan Nurul Izzah", "Abdul Rahman", "Noraini", "Mohd Zulkifli", "Fatimah Az-Zahra", "Syed Iskandar", "Lakshmi Narayanan", "Venkata Subramanian", "Khadijah", "Ismail Sabri", "Rohani", "Tengku Amirul"];
const PARENT = ["Yusof", "Abdullah", "Wan Mohd Zulkifli", "Hassan Basri", "Ibrahim Khalil", "Othman", "Sulaiman", "Mohd Noor", "Ramasamy Iyer", "Abu Bakar"];
const FOOD = ["", "Vegetarian", "No seafood, mild food only", "Diabetic: low sugar", "", "No nuts"];

const pad = (n: number, w = 3) => String(n).padStart(w, "0");
/** A member id the length the app makes them (16 letters and digits) */
const mid = (i: number) => `m0sample${pad(i, 8)}`;
/** An account id the length Firebase gives (28) */
const uid = (i: number) => `uSampleAccount${pad(i, 14)}`;
const rid = (stay: number, i: number) => `r${stay}sample${pad(i, 8)}`;

export function sampleName(i: number): string {
  const link = i % 2 ? "bin" : "binti";
  return `${GIVEN[i % GIVEN.length]} ${link} ${PARENT[(i * 7) % PARENT.length]}`;
}

/** A road line the size a long day's drive saves (an encoded polyline is plain letters and signs) */
function roadLine(chars: number, seed: number): string {
  let out = "";
  for (let i = 0; i < chars; i++) out += String.fromCharCode(63 + ((i * 31 + seed * 17) % 64));
  return out;
}

function samplePlan(dayCount: number, stopsADay: number): Day[] {
  return Array.from({ length: dayCount }, (_, d) => ({
    title: `Day ${d + 1}: Madinah, Masjid Quba, Jabal Uhud and back to the hotel`,
    stay: "Hotel contoh Madinah, near Gate 25",
    stops: Array.from({ length: stopsADay }, (_, s) => ({
      id: `s${pad(d)}sample${pad(s, 6)}`,
      time: `${pad(6 + s * 2, 2)}:30`,
      place: `Stop ${s + 1}: Masjid Quba, the first mosque, south gate`,
      note: "Meet at the bus by the south gate. Wear your lanyard, carry water and your room key. The bus leaves on time; call your bus leader if you are running late. ".repeat(2).trim(),
      chips: [
        { text: "Dress code", tone: "amber" as const },
        { text: "Bring ID", tone: "indigo" as const },
      ],
      closesAt: "21:00",
      done: s < 2,
      coords: { lat: 24.4672 + d / 100, lng: 39.6111 + s / 100 },
      // One long drive a day (about 8,000 characters saved) and short hops between the rest
      ...(s < stopsADay - 1 ? { road: { key: `s${pad(d)}sample${pad(s + 1, 6)}|24.46720,39.61110|24.47720,39.62110`, km: s === 0 ? 420 : 6, minutes: s === 0 ? 300 : 15, line: roadLine(s === 0 ? 8000 : 1500, d * 10 + s) } } : {}),
    })),
  }));
}

export interface SampleOptions {
  /** Paying travellers, not counting the organiser and the bus leaders */
  travellers: number;
  /** How many travellers a bus holds (default 45) */
  busSize?: number;
  days?: number;
  stopsADay?: number;
  /** Leave the plan out, to measure what the people alone take */
  noPlan?: boolean;
  /** How many of them the head count has ticked (default: all but one) */
  here?: number;
  /** A fixed time for every date in it */
  now?: number;
}

/** A client trip of `travellers` people in buses of 45, every one of them joined, roomed at three hotels and counted. */
export function sampleTrip(opts: SampleOptions): Trip {
  const n = opts.travellers;
  const now = opts.now ?? 1_800_000_000_000;
  const buses = Math.max(1, Math.ceil(n / (opts.busSize ?? 45)));
  const leaders = Array.from({ length: buses }, (_, b) => uid(9000 + b));
  const guests: Member[] = Array.from({ length: n }, (_, i) => ({ id: mid(i), name: sampleName(i), color: MEMBER_COLORS[i % MEMBER_COLORS.length], userId: uid(i), role: "member" as const, upiId: null }));
  const staff: Member[] = leaders.map((u, b) => ({ id: mid(9000 + b), name: b % 2 ? `Ustazah Nurul Huda ${b + 1}` : `Ustaz Hafiz Rahman ${b + 1}`, color: "indigo" as const, userId: u, role: "member" as const, upiId: null }));
  const owner: Member = { id: mid(9999), name: "Contoh Travel & Tours", color: "amber", userId: uid(9999), role: "owner", upiId: null };
  const members = [owner, ...staff, ...guests];

  const people: Record<string, TravellerRecord> = Object.fromEntries(guests.map((m, i) => [m.id, { phone: `+6012${pad(3_456_000 + i, 7)}`, food: FOOD[i % FOOD.length], emergency: `${sampleName(i + 3)}, +6013${pad(7_650_000 + i, 7)}`, idReceived: i % 5 !== 0 }]));

  // Families of four for half the group, pairs for the rest
  const families: SubGroup[] = [];
  for (let i = 0, f = 0; i < n; f++) {
    const size = f % 2 ? 2 : 4;
    const ids = guests.slice(i, i + size).map((m) => m.id);
    i += size;
    if (ids.length > 1) families.push({ id: `g1sample${pad(f, 8)}`, name: `${PARENT[f % PARENT.length]} family ${f + 1}`, kind: "family", members: ids });
  }
  const busGroups: SubGroup[] = Array.from({ length: buses }, (_, b) => ({ id: `g0sample${pad(b, 8)}`, name: `Bus ${"ABCDEFGH"[b] ?? b + 1}`, kind: "bus" as const, leader: leaders[b], members: guests.filter((_, i) => i % buses === b).map((m) => m.id) }));
  const lists: SubGroup[] = [
    { id: "g2sample00000000", name: "Women", kind: "list", members: guests.filter((_, i) => i % 2 === 0).map((m) => m.id) },
    { id: "g2sample00000001", name: "Men", kind: "list", members: guests.filter((_, i) => i % 2 === 1).map((m) => m.id) },
  ];

  const stays: Stay[] = ["Hotel contoh Makkah", "Hotel contoh Madinah", "Hotel contoh Jeddah"].map((hotel, h) => {
    const rooms: Room[] = families.map((f, i) => ({ id: rid(h, i), no: String(400 + i), kind: f.members.length === 4 ? "Quad" : "Twin", members: f.members }));
    return { id: `st${h}sample0000000`, hotel, when: "18 to 22 December, 4 nights", rooms };
  });

  const here = guests.slice(0, opts.here ?? Math.max(0, n - 1)).map((m) => m.id);
  return {
    id: "tsample000000000",
    name: "Umrah Disember 2026, Kumpulan A",
    code: "ORB-UMR7K2M",
    startDate: "2026-12-18",
    days: opts.noPlan ? [{ title: "Day 1", stops: [] }] : samplePlan(opts.days ?? 14, opts.stopsADay ?? 8),
    theme: "orbit",
    badge: { kind: "icon", icon: "plane", color: "indigo" },
    ownerId: owner.userId!,
    memberUserIds: members.map((m) => m.userId!),
    members,
    joinPolicy: "approval",
    joinRequests: Array.from({ length: 5 }, (_, i) => ({ userId: uid(8000 + i), name: sampleName(500 + i), email: `traveller${i}@example.com`, upiId: null, requestedAt: now })),
    plan: "pass",
    terms: 2,
    big: true,
    keepUntil: now + 183 * 86_400_000,
    destinations: ["Makkah", "Madinah", "Jeddah"].map((name, i) => ({ id: `d${i}sample00000000`, name, coords: { lat: 21.4 + i, lng: 39.8 + i }, fromDay: i * 5 + 1, toDay: i * 5 + 5 })),
    // The logo is a small picture kept as text: about 5 KB
    agency: { ownerId: owner.userId!, name: "Contoh Travel & Tours Sdn Bhd", city: "Kuala Lumpur", phone: "+60312345678", logo: `data:image/png;base64,${"A".repeat(6800)}`, leaders },
    updates: Array.from({ length: 20 }, (_, i) => ({ id: `u${pad(i)}sample0000000`, kind: "time" as const, text: "The bus to Masjid Quba now leaves at 14:00 from the hotel's south gate, not 13:30. ".repeat(6).slice(0, 500), by: owner.userId!, at: now - i * 3_600_000 })),
    rollCall: { label: "Before the bus leaves for Masjid Quba", here, at: now, by: leaders[0], started: now - 600_000, counted: Object.fromEntries(busGroups.map((g, b) => [g.id, { by: leaders[b], at: now }])) },
    groups: [...busGroups, ...families, ...lists],
    stays,
    contacts: Array.from({ length: 12 }, (_, i) => ({ id: `c${pad(i)}sample0000000`, name: `Driver ${i + 1}, Bus ${"ABCDEFGH"[i % 8]}`, note: "Coach WXY 1234, booked through the hotel desk", phone: `+9665${pad(1_230_000 + i, 7)}`, urgent: i < 3 })),
    info: Array.from({ length: 6 }, (_, i) => ({ id: `i${pad(i)}sample0000000`, title: ["Meeting point", "What to carry", "Dress code", "Included", "Money", "Health"][i], text: "Bring your passport, lanyard and room key every time the group moves. ".repeat(9).slice(0, 600) })),
    // On a client trip payments and traveller records live beside the trip, not on it; an older app kept them here, so they are measured here
    pay: { price: 1_250_000, currency: "MYR", due: "2026-11-30", paid: Object.fromEntries(guests.map((m, i) => [m.id, i % 3 ? 1_250_000 : 500_000])) },
    people,
    feedback: Object.fromEntries(guests.slice(0, Math.floor(n / 2)).map((m) => [m.id, { overall: 5, stay: 4, food: 4, leader: 5, text: "Very well organised. The hotel in Madinah was close to the mosque and the leaders looked after my mother.", at: now }])),
    createdAt: now,
    updatedAt: now,
  };
}
