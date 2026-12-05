"use client";

import { addDays, dayDate, minutesOf, sortStops, startOfDay, toISODate, tripPhase } from "./dates";
import { promoteIdea } from "./ideas";
import { newId } from "./ids";
import { processImage, type ExifInfo } from "./image";
import { repo } from "./repo";
import { chipToneFor } from "./theme";
import type { AppUser, Booking, BookingTag, ChecklistItem, Day, Expense, ExpenseCategory, IdeaCategory, Photo, PollCategory, PollPin, Trip, TripDoc, VaultCategory } from "./types";

/**
 * Demo orbits from the Screen 2–6 designs, dated relative to today so the
 * South India circuit is always live (today = Day 3) and Varanasi is upcoming.
 * Demo photos are drawn on a canvas and go through the real compression pipeline.
 */

interface StopSpec {
  t: string;
  p: string;
  /** [lat, lng] */
  c?: [number, number];
  chips?: string[];
  closes?: string;
  /** typed drive to the next stop: [km, minutes] */
  leg?: [number, number];
  /** key other demo records use to point at this stop */
  ref?: string;
}

function buildDays(specs: { title: string; stay?: string; stops: StopSpec[] }[], doneThrough: number) {
  const refs: Record<string, { id: string; day: number }> = {};
  const days: Day[] = specs.map((d, i) => ({
    title: d.title,
    stay: d.stay,
    stops: d.stops.map((s) => {
      const id = newId();
      if (s.ref) refs[s.ref] = { id, day: i + 1 };
      return {
        id,
        time: s.t,
        place: s.p,
        note: "",
        chips: (s.chips ?? []).map((text) => ({ text, tone: chipToneFor(text) })),
        closesAt: s.closes ?? null,
        done: i + 1 <= doneThrough,
        coords: s.c ? { lat: s.c[0], lng: s.c[1] } : null,
        legOverride: s.leg ? { km: s.leg[0], minutes: s.leg[1] } : null,
      };
    }),
  }));
  // typed drives are measured to the following stop
  for (const d of days) d.stops.forEach((s, i) => s.legOverride && d.stops[i + 1] && (s.legOverride.toStopId = d.stops[i + 1].id));
  return { days, refs };
}

// ---------------- demo images ----------------

async function demoImage(from: string, to: string, emoji: string, label: string): Promise<Blob> {
  const w = 2400;
  const h = 1800;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.beginPath();
  ctx.arc(w * 0.92, h * 0.05, h * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.10)";
  ctx.beginPath();
  ctx.arc(w * 0.06, h * 0.98, h * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${Math.round(h * 0.26)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  ctx.fillText(emoji, w / 2, h * 0.44);
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = `800 ${Math.round(h * 0.055)}px "Plus Jakarta Sans Variable", system-ui, sans-serif`;
  ctx.fillText(label.toUpperCase(), w / 2, h * 0.7);
  const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.95));
  c.width = 0;
  c.height = 0;
  return blob;
}

interface PhotoSpec {
  day: number | null;
  stop?: string;
  time: string;
  uploader: string;
  art: [string, string, string];
  label: string;
  caption: string;
  fav?: boolean;
}

async function addDemoPhoto(trip: Trip, user: AppUser, refs: Record<string, { id: string; day: number }>, spec: PhotoSpec) {
  const original = await demoImage(spec.art[0], spec.art[1], spec.art[2], spec.label);
  const processed = await processImage(original, true);
  const id = newId();
  const blobKey = `photo-${trip.id}-${id}`;
  const thumbKey = `${blobKey}-t`;
  await repo().putBlob(blobKey, processed.main);
  await repo().putBlob(thumbKey, processed.thumb);
  const uploader = trip.members.find((m) => m.name === spec.uploader) ?? trip.members[0];
  const photo: Photo = {
    id,
    tripId: trip.id,
    day: spec.day,
    stopId: spec.stop ? refs[spec.stop]?.id ?? null : null,
    uploaderMemberId: uploader.id,
    takenAt: spec.day === null ? null : dayDate(trip, spec.day).getTime() + minutesOf(spec.time) * 60_000,
    gps: null,
    uploadedAt: Date.now(),
    fileName: `${spec.label.replace(/\s+/g, "_")}.jpg`,
    caption: spec.caption,
    favBy: spec.fav ? [user.id] : [],
    originalBytes: original.size,
    storedBytes: processed.main.size,
    width: processed.width,
    height: processed.height,
    compressed: processed.compressed,
    blobKey,
    thumbKey,
  };
  await repo().add(trip.id, "photos", photo);
}

const BATCH_ART: [string, string, string][] = [
  ["#4F46E5", "#7C3AED", "🛕"],
  ["#0EA5E9", "#4F46E5", "🛣️"],
  ["#F59E0B", "#F43F5E", "🌅"],
  ["#10B981", "#0D9488", "🌴"],
];

/**
 * "Add 6 demo photos" in the upload sheet: 4 with capture times on stops of
 * the trip (they auto-sort) and 2 without (they land in Needs Tagging) —
 * then they go through the same queue + compression as real files.
 */
export async function demoPhotoBatch(trip: Trip): Promise<{ files: File[]; exif: ExifInfo[] }> {
  // On a live trip, only "shoot" on days that have happened
  const phase = tripPhase(trip, new Date());
  const lastDay = phase.phase === "live" ? phase.day : trip.days.length;
  const stops = trip.days.slice(0, lastDay).flatMap((d, i) => sortStops(d.stops).map((s) => ({ s, day: i + 1 })));
  const files: File[] = [];
  const exif: ExifInfo[] = [];
  for (let i = 0; i < 6; i++) {
    const pick = stops.length ? stops[(i * 2 + 1) % stops.length] : null;
    const tagged = i < 4 && pick;
    const [from, to, emoji] = BATCH_ART[i % BATCH_ART.length];
    const label = tagged ? pick.s.place.split(/\s[—–-]\s/)[0] : `WhatsApp forward ${i - 3}`;
    const blob = await demoImage(from, to, tagged ? emoji : "📲", label);
    files.push(new File([blob], `${label.replace(/\W+/g, "_")}.jpg`, { type: "image/jpeg" }));
    exif.push({ takenAt: tagged ? dayDate(trip, pick.day).getTime() + (minutesOf(pick.s.time) + 25) * 60_000 : null, gps: tagged ? pick.s.coords ?? null : null });
  }
  return { files, exif };
}

// ---------------- records ----------------

function expense(
  trip: Trip,
  user: AppUser,
  refs: Record<string, { id: string; day: number }>,
  e: { title: string; rupees: number; category: ExpenseCategory; payer: string; stop: string; among?: string[]; exact?: Record<string, number>; shares?: Record<string, number> },
  order: number,
): Expense {
  const byName = (n: string) => trip.members.find((m) => m.name === n) ?? trip.members[0];
  const at = refs[e.stop];
  return {
    id: newId(),
    tripId: trip.id,
    title: e.title,
    amountPaise: e.rupees * 100,
    category: e.category,
    paidBy: byName(e.payer).id,
    splitMode: e.exact ? "exact" : e.shares ? "shares" : "equal",
    splitAmong: e.exact ? Object.keys(e.exact).map((n) => byName(n).id) : e.shares ? Object.keys(e.shares).map((n) => byName(n).id) : (e.among ?? trip.members.map((m) => m.name)).map((n) => byName(n).id),
    exactShares: e.exact ? Object.fromEntries(Object.entries(e.exact).map(([n, r]) => [byName(n).id, r * 100])) : null,
    shareUnits: e.shares ? Object.fromEntries(Object.entries(e.shares).map(([n, u]) => [byName(n).id, u])) : null,
    day: at?.day ?? null,
    stopId: at?.id ?? null,
    receipt: null,
    createdAt: Date.now() - (100 - order) * 1000,
    createdBy: user.id,
  };
}

function doc(trip: Trip, user: AppUser, refs: Record<string, { id: string; day: number }>, d: { key: string; title: string; category: VaultCategory; code: string; stop?: string; details: string; private?: boolean }): TripDoc {
  const at = d.stop ? refs[d.stop] : undefined;
  return {
    id: d.key,
    tripId: trip.id,
    title: d.title,
    category: d.category,
    code: d.code,
    stopId: at?.id ?? null,
    day: at?.day ?? null,
    details: d.details,
    file: null,
    visibility: d.private ? "private" : "shared",
    createdAt: Date.now(),
    createdBy: user.id,
  };
}

function booking(trip: Trip, user: AppUser, refs: Record<string, { id: string; day: number }>, b: { title: string; tag: BookingTag; category: VaultCategory; stop?: string; docId?: string; booked: boolean }, order: number): Booking {
  return {
    id: newId(),
    tripId: trip.id,
    title: b.title,
    tag: b.tag,
    category: b.category,
    stopId: b.stop ? refs[b.stop]?.id ?? null : null,
    booked: b.booked,
    docId: b.docId ?? null,
    createdAt: Date.now() + order,
    createdBy: user.id,
  };
}

function check(trip: Trip, user: AppUser, group: string, text: string, done: boolean, order: number): ChecklistItem {
  return { id: newId(), tripId: trip.id, group, text, done, createdAt: Date.now() + order, createdBy: user.id };
}

const DEMO_REQUESTER: AppUser = { id: "demo-ananya", name: "Ananya Sharma", email: "ananya.sharma@example.com", createdAt: 0 };

interface PollSpec {
  q: string;
  category: PollCategory;
  stop?: string;
  multi?: boolean;
  /** minutes from now; omitted = no deadline */
  closesIn?: number;
  options: [string, string?][];
  /** member name -> option indexes */
  votes: Record<string, number[]>;
  /** decided: winning option index, and what it pinned */
  decided?: { option: number; hoursAgo: number; pin?: PollPin };
  notes?: [string, string][];
  createdHoursAgo: number;
}

interface IdeaSpec {
  title: string;
  category: IdeaCategory;
  link?: string;
  by: string;
  votes: string[];
  hoursAgo: number;
  /** put it on the schedule: day + time */
  promote?: [number, string];
}

/** Adds wishlist ideas; promoted ones go on the schedule. Returns the days after promotion. */
async function addDemoIdeas(trip: Trip, user: AppUser, days: Day[], specs: IdeaSpec[]): Promise<Day[]> {
  const byName = (n: string) => trip.members.find((m) => m.name === n) ?? trip.members[0];
  const now = Date.now();
  for (const it of specs) {
    const idea = {
      id: newId(),
      tripId: trip.id,
      title: it.title,
      category: it.category,
      link: it.link ?? null,
      memberId: byName(it.by).id,
      votes: it.votes.map((n) => byName(n).id),
      promoted: null,
      pollId: null,
      createdAt: now - it.hoursAgo * 3_600_000,
      createdBy: user.id,
    };
    if (it.promote) {
      const r = promoteIdea(days, idea, it.promote[0], it.promote[1], it.by);
      days = r.days;
      await repo().add(trip.id, "ideas", { ...idea, promoted: r.pin });
    } else {
      await repo().add(trip.id, "ideas", idea);
    }
  }
  await repo().updateTrip(trip.id, { days });
  return days;
}

async function addDemoPoll(trip: Trip, user: AppUser, refs: Record<string, { id: string; day: number }>, p: PollSpec) {
  const now = Date.now();
  const byName = (n: string) => trip.members.find((m) => m.name === n) ?? trip.members[0];
  const options = p.options.map(([text, note]) => ({ id: newId(), text, ...(note ? { note } : {}) }));
  const at = p.stop ? refs[p.stop] : undefined;
  const id = newId();
  const created = now - p.createdHoursAgo * 3_600_000;
  await repo().add(trip.id, "polls", {
    id,
    tripId: trip.id,
    question: p.q,
    category: p.category,
    stopId: at?.id ?? null,
    day: at?.day ?? null,
    multi: !!p.multi,
    options,
    votes: Object.fromEntries(Object.entries(p.votes).map(([name, idx]) => [byName(name).id, idx.map((i) => options[i].id)])),
    closesAt: p.closesIn ? now + p.closesIn * 60_000 : null,
    decision: p.decided ? { optionId: options[p.decided.option].id, at: now - p.decided.hoursAgo * 3_600_000, by: user.id, pin: p.decided.pin ?? null } : null,
    createdAt: created,
    createdBy: user.id,
  });
  let k = 0;
  for (const [name, text] of p.notes ?? []) {
    await repo().add(trip.id, "pollNotes", { id: newId(), tripId: trip.id, pollId: id, memberId: byName(name).id, text, createdAt: created + ++k * 7 * 60_000, createdBy: user.id });
  }
}

export async function loadDemoTrips(user: AppUser, onProgress?: (msg: string) => void): Promise<void> {
  const today = startOfDay(new Date());
  const me = user.name;

  // ---------------- South India Circuit (live: today is Day 3) ----------------
  const si = buildDays(
    [
      {
        title: "Hyderabad → Srisailam → Mahanandi",
        stay: "Mahanandi",
        stops: [
          { t: "04:00", p: "Depart Hyderabad", c: [17.385, 78.4867], chips: ["🚗 Start"], leg: [150, 165], ref: "hyd" },
          { t: "06:45", p: "Mannanur Forest Checkpost", c: [16.3676, 78.7296], chips: ["🌲 Gate opens 6 AM", "30 km/h limit"], leg: [80, 125] },
          { t: "09:30", p: "Srisailam — Mallikarjuna Jyotirlinga", c: [16.0733, 78.8687], chips: ["🎟️ ₹150 / ₹300"], closes: "14:00", leg: [115, 230], ref: "srisailam" },
          { t: "17:30", p: "Mahanandi Check-in & Darshan", c: [15.4712, 78.6345], chips: ["🏨 Night Stay"], closes: "20:00", ref: "mahanandi" },
        ],
      },
      {
        title: "Mahanandi → Srikalahasti → Tirupati",
        stay: "Tirupati / Tirumala",
        stops: [
          { t: "07:00", p: "Depart Mahanandi (via Kadapa)", c: [15.4712, 78.6345], chips: ["☕ Kadapa Tea"], leg: [299, 300], ref: "kadapa" },
          { t: "13:30", p: "Srikalahasti — Vayu Linga", c: [13.7498, 79.6984], chips: ["🎟️ ₹50 / ₹200"], closes: "18:00", leg: [39, 55], ref: "srikalahasti" },
          { t: "17:00", p: "Tirupati / Tirumala Check-in", c: [13.6288, 79.4192], chips: ["🏨 Night Stay"], ref: "tirupati" },
        ],
      },
      {
        title: "Tirumala Darshan → Srirangam",
        stay: "Srirangam / Trichy",
        stops: [
          { t: "08:30", p: "Tirumala — Sri Venkateswara Darshan", c: [13.6833, 79.3472], chips: ["🎟️ ₹300 Ticket", "👔 Strict Dress Code", "📵 No Phones (Locker)"], closes: "09:00", leg: [369, 405], ref: "tirumala" },
          { t: "20:30", p: "Srirangam Check-in", c: [10.8625, 78.6897], chips: ["🏨 Late check-in informed"], ref: "srirangam" },
        ],
      },
      {
        title: "Srirangam → Thanjavur → Rameswaram",
        stay: "Rameswaram",
        stops: [
          { t: "06:00", p: "Srirangam — Vishwaroopa Darshan", c: [10.8625, 78.6897], chips: ["🎟️ ₹100 / ₹250"], leg: [62, 95] },
          { t: "09:30", p: "Thanjavur — Brihadeeswarar Temple", c: [10.7828, 79.1318], closes: "12:30", leg: [247, 255] },
          { t: "16:00", p: "Pamban Bridge & Rameswaram", c: [9.2876, 79.3129], chips: ["🏨 Night Stay", "🛌 Sleep early for 5 AM"], ref: "rameswaram" },
        ],
      },
      {
        title: "Rameswaram → Kanyakumari",
        stay: "Kanyakumari",
        stops: [
          { t: "04:30", p: "Rameswaram — Spatika Linga & 22 Kunds", c: [9.2881, 79.3174], chips: ["🎟️ ₹50 Ticket"], leg: [308, 320] },
          { t: "14:45", p: "Vivekananda Rock Ferry & Sunset", c: [8.078, 77.555], chips: ["🌅 Sunset Point", "🏨 Night Stay"], closes: "16:00", ref: "ferry" },
        ],
      },
      {
        title: "Kanyakumari → Trivandrum → Madurai",
        stay: "Madurai",
        stops: [
          { t: "07:45", p: "Depart Kanyakumari", c: [8.0883, 77.5385], leg: [88, 150] },
          { t: "10:30", p: "Padmanabhaswamy Temple", c: [8.4828, 76.9436], chips: ["👔 Strict Dress Code", "📵 No Phones"], closes: "12:00", leg: [308, 315] },
          { t: "18:30", p: "Madurai — Meenakshi Amman Temple", c: [9.9195, 78.1193], chips: ["📵 No Phones", "🏨 Night Stay"], closes: "21:30" },
        ],
      },
      {
        title: "Madurai → Namakkal → Hosur",
        stay: "Hosur",
        stops: [
          { t: "07:00", p: "Depart Madurai", c: [9.9252, 78.1198], leg: [190, 195] },
          { t: "10:30", p: "Namakkal — 18 ft Anjaneya", c: [11.2189, 78.1677], closes: "13:00", leg: [196, 200] },
          { t: "16:30", p: "Hosur Highway Check-in", c: [12.7409, 77.8253], chips: ["🏨 Night Stay"] },
        ],
      },
      {
        title: "Hosur → Adiyogi → Lepakshi → Anantapur",
        stay: "Anantapur",
        stops: [
          { t: "06:30", p: "Depart Hosur", c: [12.7409, 77.8253], leg: [110, 105] },
          { t: "08:15", p: "Bhoga Nandeeshwara & Adiyogi", c: [13.4184, 77.7176], chips: ["🏔️ Nandi Hills"], leg: [65, 65] },
          { t: "11:20", p: "Lepakshi — Veerabhadra Temple", c: [13.8042, 77.6094], closes: "12:30", leg: [120, 110] },
          { t: "15:45", p: "Anantapur Check-in", c: [14.6819, 77.6006], chips: ["🏨 Night Stay"] },
        ],
      },
      {
        title: "Anantapur → Alampur → Hyderabad",
        stay: "Hyderabad (Home)",
        stops: [
          { t: "07:00", p: "Depart Anantapur", c: [14.6819, 77.6006], leg: [165, 170] },
          { t: "10:00", p: "Alampur — Jogulamba Shakti Peetha", c: [15.8781, 78.1342], chips: ["⏰ Closed 1–2 PM"], closes: "13:00", leg: [214, 235] },
          { t: "16:30", p: "Arrive Hyderabad — Trip Complete", c: [17.385, 78.4867], chips: ["🏁 Home"] },
        ],
      },
    ],
    2,
  );

  const south = await repo().createTrip(
    {
      name: "South India Circuit",
      startDate: toISODate(addDays(today, -2)),
      dayCount: 9,
      travelerNames: ["Aarav", "Rohan", "Priya"],
      theme: "sunset",
      badge: { kind: "icon", icon: "temple", color: "amber" },
      days: si.days,
    },
    user,
  );

  const sd = { tirumala: newId(), mahanandi: newId(), srisailam: newId(), srirangam: newId(), car: newId(), dl: newId() };
  for (const d of [
    doc(south, user, si.refs, { key: sd.tirumala, title: "Tirumala ₹300 Special Entry Darshan", category: "Tickets & Darshan", code: "TTD-2501-8842", stop: "tirumala", details: "9:00 AM slot · 4 devotees · carry original photo ID" }),
    doc(south, user, si.refs, { key: sd.mahanandi, title: "Mahanandi AP Haritha Hotel", category: "Hotels & Stays", code: "APTDC-77319", stop: "mahanandi", details: "2 AC rooms · check-in 5:30 PM" }),
    doc(south, user, si.refs, { key: sd.srisailam, title: "Srisailam Sheeghra Darshan", category: "Tickets & Darshan", code: "SRLM-44102", stop: "srisailam", details: "9:30 AM morning session" }),
    doc(south, user, si.refs, { key: sd.srirangam, title: "Srirangam Grand Residency", category: "Hotels & Stays", code: "SRG-90211", stop: "srirangam", details: "2 deluxe rooms · parking included · late check-in informed" }),
    doc(south, user, si.refs, { key: sd.car, title: "Car RC, Insurance & PUC Bundle", category: "Car & Road", code: "MH12-AB-4821", details: "Valid thru Dec 2027 · comprehensive policy" }),
    doc(south, user, si.refs, { key: sd.dl, title: `${me} — Driver's License (DL)`, category: "Personal IDs", code: "DL-DEMO-00049482", details: "LMV / MCWG · demo document", private: true }),
  ]) {
    await repo().add(south.id, "docs", d);
  }

  let n = 0;
  for (const e of [
    { title: "Full Tank Diesel + FASTag Recharge", rupees: 6400, category: "Fuel & FASTag" as const, payer: me, stop: "hyd" },
    { title: "Srisailam Thali Lunch (4 Plates)", rupees: 1120, category: "Food" as const, payer: "Aarav", stop: "srisailam" },
    { title: "Haritha Hotel Mahanandi (2 Rooms)", rupees: 4800, category: "Stay" as const, payer: me, stop: "mahanandi" },
    { title: "Mahanandi Temple-Town Dinner", rupees: 1250, category: "Food" as const, payer: "Aarav", stop: "mahanandi", shares: { [me]: 1, Aarav: 2, Rohan: 1, Priya: 1 } },
    { title: "Filter Coffee & Tiffin Halt", rupees: 660, category: "Food" as const, payer: "Rohan", stop: "kadapa", among: [me, "Aarav", "Rohan"] },
    { title: "Srikalahasti Rahu-Ketu Puja", rupees: 1500, category: "Tickets" as const, payer: me, stop: "srikalahasti", exact: { [me]: 500, Priya: 1000 } },
    { title: "Alipiri Parking & Ghat Toll", rupees: 400, category: "Car/Parking" as const, payer: "Aarav", stop: "tirupati" },
    { title: "Tirumala ₹300 Special Darshan (4 Tickets)", rupees: 1200, category: "Tickets" as const, payer: "Priya", stop: "tirumala" },
  ]) {
    await repo().add(south.id, "expenses", expense(south, user, si.refs, e, n++));
  }

  n = 0;
  for (const b of [
    { title: "Tirumala ₹300 Darshan Slot", tag: "Urgent" as const, category: "Tickets & Darshan" as const, stop: "tirumala", docId: sd.tirumala, booked: true },
    { title: "Mahanandi Haritha Hotel (Day 1)", tag: "Urgent" as const, category: "Hotels & Stays" as const, stop: "mahanandi", docId: sd.mahanandi, booked: true },
    { title: "Srisailam Sheeghra Darshan Ticket", tag: "Book Early" as const, category: "Tickets & Darshan" as const, stop: "srisailam", docId: sd.srisailam, booked: true },
    { title: "Srirangam Stay (Day 3)", tag: "Book Early" as const, category: "Hotels & Stays" as const, stop: "srirangam", docId: sd.srirangam, booked: true },
    { title: "Rameshwaram Daiwik Hotel", tag: "Book Early" as const, category: "Hotels & Stays" as const, stop: "rameswaram", booked: false },
    { title: "Vivekananda Rock Ferry Ticket", tag: "Optional" as const, category: "Tickets & Darshan" as const, stop: "ferry", booked: false },
  ]) {
    await repo().add(south.id, "bookings", booking(south, user, si.refs, b, n++));
  }
  n = 0;
  for (const [g, text, done] of [
    ["Documents", "Tirumala ₹300 ticket + original Aadhaar IDs", true],
    ["Documents", "Car RC, insurance & PUC copies", true],
    ["Temple Dress Code", "Dhoti / mundu for men (Padmanabhaswamy)", true],
    ["Temple Dress Code", "Saree / traditional wear + spare clothes for Rameswaram kunds", false],
    ["Car & Road Prep", "FASTag recharged (₹3,500+ balance)", true],
    ["Car & Road Prep", "Car service, tyre pressure & stepney check", false],
  ] as const) {
    await repo().add(south.id, "checklist", check(south, user, g, text, done, n++));
  }

  const southTrip = { ...south, days: si.days };
  const photoSpecs: PhotoSpec[] = [
    { day: 1, stop: "srisailam", time: "07:15", uploader: me, art: ["#4F46E5", "#0EA5E9", "🛣️"], label: "Nallamala Ghat", caption: "Nallamala forest ghat drive", fav: true },
    { day: 1, stop: "srisailam", time: "09:50", uploader: "Rohan", art: ["#B45309", "#F59E0B", "🛕"], label: "Srisailam", caption: "Temple gopuram in morning light" },
    { day: 1, stop: "srisailam", time: "12:15", uploader: "Priya", art: ["#059669", "#0D9488", "⛰️"], label: "Sakshi Ganapati", caption: "Group stop near Sakshi Ganapati", fav: true },
    { day: 1, stop: "mahanandi", time: "18:05", uploader: "Aarav", art: ["#0284C7", "#14B8A6", "💧"], label: "Mahanandi", caption: "Pushkarini at dusk" },
    { day: 2, stop: "srikalahasti", time: "14:10", uploader: me, art: ["#7C3AED", "#DB2777", "🪔"], label: "Srikalahasti", caption: "Vayu Linga temple courtyard" },
    { day: 2, stop: "tirupati", time: "17:40", uploader: "Priya", art: ["#E11D48", "#F59E0B", "🌄"], label: "Tirupati", caption: "Sunset over the Tirumala hills", fav: true },
    { day: 3, stop: "tirumala", time: "08:40", uploader: "Rohan", art: ["#4338CA", "#7C3AED", "🙏"], label: "Tirumala", caption: "Queue complex before darshan" },
    { day: null, time: "", uploader: "Rohan", art: ["#475569", "#4338CA", "📲"], label: "Temple timings", caption: "WhatsApp forward — temple timings" },
    { day: null, time: "", uploader: "Priya", art: ["#334155", "#0F766E", "🧾"], label: "FASTag split", caption: "Screenshot — FASTag toll split" },
  ];
  for (let i = 0; i < photoSpecs.length; i++) {
    onProgress?.(`Preparing demo photos ${i + 1}/${photoSpecs.length}…`);
    await addDemoPhoto(southTrip, user, si.refs, photoSpecs[i]);
  }

  onProgress?.("Adding group polls…");
  const southPolls: PollSpec[] = [
    {
      q: "Day 4 stay in Rameswaram?",
      category: "Stay",
      stop: "rameswaram",
      closesIn: 120,
      options: [
        ["Daiwik Hotel Rameshwaram", "₹4,400/room · Breakfast & parking"],
        ["Hotel Brindavan Residency", "₹3,200/room · Near the temple gate"],
        ["Sea-View Beach Cottages", "₹3,800/room · 15 mins from the temple"],
      ],
      votes: { Rohan: [0], Aarav: [0], Priya: [1] },
      notes: [
        ["Rohan", "Daiwik has covered parking for both cars"],
        ["Priya", "Brindavan is right at the gate for the 5 AM darshan"],
      ],
      createdHoursAgo: 3,
    },
    {
      q: "Lunch on the way to Srirangam?",
      category: "Food",
      stop: "tirumala",
      multi: true,
      closesIn: 240,
      options: [
        ["Vellore Saravana Bhavan", "Veg meals · 2h after Tirumala"],
        ["Pack laddu & fruit from Tirupati", "Saves 45 min on the highway"],
        ["Krishnagiri highway dhaba", "Hot dosa & filter coffee"],
      ],
      votes: { Aarav: [0, 2], Rohan: [0], Priya: [1] },
      createdHoursAgo: 1,
    },
    {
      q: "Day 2 departure from Mahanandi?",
      category: "Timing",
      stop: "kadapa",
      options: [["6:30 AM — Beat the ghat traffic"], ["7:00 AM — Breakfast first", "Kadapa tea stop on the way"]],
      votes: { [me]: [1], Aarav: [1], Rohan: [1], Priya: [0] },
      decided: { option: 1, hoursAgo: 30, pin: { kind: "time", stopId: si.refs.kadapa.id, prev: "06:30", value: "07:00" } },
      notes: [["Aarav", "Kids won't eat at 6 — let's do breakfast first"]],
      createdHoursAgo: 40,
    },
  ];
  for (const p of southPolls) await addDemoPoll(south, user, si.refs, p);

  onProgress?.("Adding wishlist ideas…");
  const ramDay = si.refs.rameswaram.day;
  await addDemoIdeas(south, user, si.days, [
    {
      title: "Dhanushkodi Sunrise Point",
      category: "Sightseeing",
      link: "https://www.instagram.com/explore/tags/dhanushkodi/",
      by: "Priya",
      votes: ["Priya", "Aarav", me],
      hoursAgo: 26,
    },
    {
      title: "Murugan Idli Shop, Madurai",
      category: "Food",
      link: "https://www.google.com/maps/search/?api=1&query=Murugan+Idli+Shop+Madurai",
      by: "Rohan",
      votes: ["Rohan", "Priya"],
      hoursAgo: 20,
    },
    {
      title: "Rameswaram Sea-View Homestay",
      category: "Stay",
      link: "https://www.google.com/maps/search/?api=1&query=Rameswaram+homestay+sea+view",
      by: "Aarav",
      votes: ["Aarav"],
      hoursAgo: 8,
    },
    {
      title: "Pamban Bridge Photo Stop",
      category: "Sightseeing",
      link: "https://maps.google.com/?q=9.2814,79.2050",
      by: me,
      votes: [me, "Rohan", "Aarav", "Priya"],
      hoursAgo: 30,
      promote: [ramDay, "15:30"],
    },
  ]);

  // ---------------- Varanasi Getaway (upcoming, approval-only) ----------------
  onProgress?.("Adding Varanasi Getaway…");
  const vn = buildDays(
    [
      {
        title: "Arrival → Dashashwamedh Ganga Aarti",
        stay: "BrijRama Ghat",
        stops: [
          { t: "11:45", p: "Arrival — Varanasi Airport (VNS)", c: [25.4524, 82.8593], chips: ["✈️ IndiGo T1", "🚕 Pre-booked cab"], leg: [26, 55], ref: "arrival" },
          { t: "14:00", p: "Check-in: BrijRama Heritage Ghat", c: [25.3109, 83.0128], chips: ["🏨 Ghat Stay"], leg: [1, 10], ref: "hotel" },
          { t: "17:45", p: "Dashashwamedh Ghat Ganga Aarti", c: [25.3068, 83.0104], chips: ["🪔 Reach 30m early"], closes: "18:15" },
        ],
      },
      {
        title: "Sunrise Boat → Kashi Vishwanath",
        stay: "BrijRama Ghat",
        stops: [
          { t: "05:30", p: "Sunrise Boat Ride (Assi to Manikarnika)", c: [25.2891, 83.0066], chips: ["🌅 Sunrise", "🧥 Light jacket"], leg: [4, 15], ref: "boat" },
          { t: "08:30", p: "Kashi Vishwanath Corridor Darshan", c: [25.3109, 83.0107], chips: ["📵 No Phones", "🎟️ Sugam Pass"], closes: "08:45", ref: "kashi" },
        ],
      },
      {
        title: "Sarnath → Ramnagar Fort",
        stay: "BrijRama Ghat",
        stops: [
          { t: "09:30", p: "Sarnath Dhamek Stupa & Museum", c: [25.3763, 83.0228], chips: ["🏛️ Heritage"], leg: [14, 40] },
          { t: "15:00", p: "Ramnagar Fort & Sunset Chai", c: [25.2697, 83.0252], closes: "17:00" },
        ],
      },
      {
        title: "Street Food Walk → Departure",
        stay: "Home",
        stops: [
          { t: "09:30", p: "Kachori Sabzi & Blue Lassi", c: [25.311, 83.0105], chips: ["🍽️ Food Walk"], leg: [6, 25] },
          { t: "15:00", p: "Vande Bharat Express Return", c: [25.3268, 82.9866], chips: ["🎟️ E-Ticket in Vault"] },
        ],
      },
    ],
    0,
  );
  const varanasi = await repo().createTrip(
    {
      name: "Varanasi Getaway",
      startDate: toISODate(addDays(today, 19)),
      dayCount: 4,
      travelerNames: ["Kabir", "Meera"],
      theme: "ocean",
      badge: { kind: "icon", icon: "waves", color: "sky" },
      days: vn.days,
    },
    user,
  );
  // Demo of a locked invite: joining Varanasi needs the admin's approval — and someone is waiting.
  await repo().updateTrip(varanasi.id, { joinPolicy: "approval" });
  await repo().requestToJoin(varanasi.id, DEMO_REQUESTER);

  const vd = { kashi: newId(), hotel: newId(), flight: newId() };
  for (const d of [
    doc(varanasi, user, vn.refs, { key: vd.kashi, title: "Kashi Vishwanath Sugam Darshan", category: "Tickets & Darshan", code: "KV-0412-5519", stop: "kashi", details: "8:30 AM slot · 3 devotees" }),
    doc(varanasi, user, vn.refs, { key: vd.hotel, title: "BrijRama Palace Ghat Stay", category: "Hotels & Stays", code: "BRP-11820", stop: "hotel", details: "3 nights · 2 heritage rooms" }),
    doc(varanasi, user, vn.refs, { key: vd.flight, title: "IndiGo Flight PNQ → VNS", category: "Tickets & Darshan", code: "6E-K9M4P2", stop: "arrival", details: "Flight 6E-412 · seats 14A–C" }),
  ]) {
    await repo().add(varanasi.id, "docs", d);
  }
  n = 0;
  for (const e of [
    { title: "BrijRama Heritage Ghat Stay (Advance)", rupees: 7500, category: "Stay" as const, payer: me, stop: "hotel" },
    { title: "Private Sunrise Boat Booking", rupees: 1500, category: "Tickets" as const, payer: "Kabir", stop: "boat" },
  ]) {
    await repo().add(varanasi.id, "expenses", expense(varanasi, user, vn.refs, e, n++));
  }
  n = 0;
  for (const b of [
    { title: "IndiGo PNQ → VNS (3 seats)", tag: "Urgent" as const, category: "Tickets & Darshan" as const, stop: "arrival", docId: vd.flight, booked: true },
    { title: "BrijRama Palace Ghat Stay", tag: "Urgent" as const, category: "Hotels & Stays" as const, stop: "hotel", docId: vd.hotel, booked: true },
    { title: "Kashi Vishwanath Sugam Pass", tag: "Book Early" as const, category: "Tickets & Darshan" as const, stop: "kashi", docId: vd.kashi, booked: true },
    { title: "Subah-e-Banaras Sunrise Boat", tag: "Book Early" as const, category: "Tickets & Darshan" as const, stop: "boat", booked: false },
  ]) {
    await repo().add(varanasi.id, "bookings", booking(varanasi, user, vn.refs, b, n++));
  }
  n = 0;
  for (const [g, text, done] of [
    ["Documents", "Original photo ID for Kashi Vishwanath", false],
    ["Packing", "Light jacket for the sunrise boat", false],
  ] as const) {
    await repo().add(varanasi.id, "checklist", check(varanasi, user, g, text, done, n++));
  }
  await addDemoPoll(varanasi, user, vn.refs, {
    q: "Sunrise boat ride on Day 2?",
    category: "Activity",
    stop: "boat",
    options: [
      ["Private bajra boat", "₹2,400 split · Quiet upper deck"],
      ["Shared motor boat", "₹300/person · Faster, more crowded"],
    ],
    votes: { [me]: [0], Kabir: [0], Meera: [1] },
    createdHoursAgo: 20,
  });
}
