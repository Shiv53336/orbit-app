"use client";

import { addDays, dayDate, minutesOf, startOfDay, toISODate } from "./dates";
import { newId } from "./ids";
import { processImage } from "./image";
import { repo } from "./repo";
import type { AppUser, Day, Expense, ExpenseCategory, Photo, Trip, TripDoc } from "./types";

/**
 * Two demo orbits from the prototype, dated relative to today so the
 * dashboard is always "live". Demo photos are drawn on a canvas and go
 * through the real compression pipeline.
 */

type StopSpec = [time: string, place: string, docRef?: string];

function buildDays(specs: [title: string, stops: StopSpec[]][], docIds: Record<string, string>): Day[] {
  return specs.map(([title, stops]) => ({
    title,
    stops: stops.map(([time, place, ref]) => ({
      id: newId(),
      time,
      place,
      note: "",
      docId: ref ? docIds[ref] ?? null : null,
    })),
  }));
}

async function demoImage(from: string, to: string, emoji: string, label: string): Promise<Blob> {
  const w = 2880;
  const h = 2160;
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
  ctx.font = `800 ${Math.round(h * 0.055)}px Inter, system-ui, sans-serif`;
  ctx.fillText(label.toUpperCase(), w / 2, h * 0.7);
  const blob = await new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.95),
  );
  c.width = 0;
  c.height = 0;
  return blob;
}

async function addDemoPhoto(
  trip: Trip,
  spec: { day: number | null; time: string; uploader: string; from: string; to: string; emoji: string; label: string },
) {
  const original = await demoImage(spec.from, spec.to, spec.emoji, spec.label);
  const processed = await processImage(original, true);
  const id = newId();
  const blobKey = `photo-${trip.id}-${id}`;
  const thumbKey = `${blobKey}-t`;
  await repo().putBlob(blobKey, processed.main);
  await repo().putBlob(thumbKey, processed.thumb);
  const uploader = trip.members.find((m) => m.name === spec.uploader) ?? trip.members[0];
  const takenAt =
    spec.day === null ? null : dayDate(trip, spec.day).getTime() + minutesOf(spec.time) * 60_000;
  const photo: Photo = {
    id,
    tripId: trip.id,
    day: spec.day,
    uploaderMemberId: uploader.id,
    takenAt,
    uploadedAt: Date.now(),
    fileName: `${spec.label.replace(/\s+/g, "_")}.jpg`,
    originalBytes: original.size,
    storedBytes: processed.main.size,
    width: processed.width,
    height: processed.height,
    compressed: processed.compressed,
    blobKey,
    thumbKey,
  };
  await repo().add(trip.id, "photos", photo);
  return { originalBytes: original.size, storedBytes: processed.main.size };
}

const BULK_ART: [from: string, to: string, emoji: string][] = [
  ["#4F46E5", "#7C3AED", "🌄"],
  ["#0EA5E9", "#4F46E5", "🛣️"],
  ["#F59E0B", "#F43F5E", "🌅"],
  ["#10B981", "#0D9488", "🏕️"],
];

/** "Simulate Bulk": 10 demo shots spread across days and uploaders; the first has no EXIF date. */
export async function simulateBulkUpload(trip: Trip, onProgress?: (done: number, total: number) => void) {
  let originalBytes = 0;
  let storedBytes = 0;
  const total = 10;
  for (let i = 0; i < total; i++) {
    onProgress?.(i, total);
    const day = i === 0 ? null : (i % trip.days.length) + 1;
    const [from, to, emoji] = BULK_ART[i % BULK_ART.length];
    const uploader = trip.members[i % trip.members.length];
    const label = day === null ? "No EXIF" : trip.days[day - 1].title;
    const sizes = await addDemoPhoto(trip, {
      day,
      time: `${String(8 + (i % 10)).padStart(2, "0")}:${String((i * 7) % 60).padStart(2, "0")}`,
      uploader: uploader.name,
      from,
      to,
      emoji,
      label,
    });
    originalBytes += sizes.originalBytes;
    storedBytes += sizes.storedBytes;
  }
  onProgress?.(total, total);
  return { added: total, failed: 0, untagged: 1, originalBytes, storedBytes };
}

function expense(
  trip: Trip,
  user: AppUser,
  title: string,
  rupees: number,
  category: ExpenseCategory,
  payer: string,
  day: number,
): Expense {
  const paidBy = trip.members.find((m) => m.name === payer) ?? trip.members[0];
  return {
    id: newId(),
    tripId: trip.id,
    title,
    amountPaise: rupees * 100,
    category,
    paidBy: paidBy.id,
    splitAmong: trip.members.map((m) => m.id),
    day,
    createdAt: Date.now() - (10 - day) * 1000,
    createdBy: user.id,
  };
}

function doc(trip: Trip, user: AppUser, id: string, d: Omit<TripDoc, "id" | "tripId" | "createdAt" | "createdBy" | "file">): TripDoc {
  return { ...d, id, tripId: trip.id, file: null, createdAt: Date.now(), createdBy: user.id };
}

export async function loadDemoTrips(user: AppUser, onProgress?: (msg: string) => void): Promise<void> {
  const today = startOfDay(new Date());
  const me = user.name;

  // ---------------- Himachal & Ladakh (live: today is Day 3) ----------------
  const h = { flight: newId(), hotels: newId(), ilp: newId() };
  const himachal = await repo().createTrip(
    {
      name: "Himachal & Ladakh",
      startDate: toISODate(addDays(today, -2)),
      dayCount: 10,
      travelerNames: ["Aarav", "Rohan", "Priya"],
      theme: "orbit",
      days: buildDays(
        [
          ["Manali Arrival", [["09:00", "Manali Volvo Drop & Check-in", "hotels"], ["16:00", "Hadimba Temple & Old Manali"]]],
          ["Solang Valley", [["10:00", "Solang Valley Ropeway & Snow Point"], ["18:30", "Mall Road Cafe Hopping"]]],
          [
            "Atal Tunnel → Jispa",
            [
              ["08:30", "Atal Tunnel South Portal", "ilp"],
              ["11:45", "Sissu Waterfall & Lahaul Bridge", "ilp"],
              ["16:30", "Jispa River Camp Check-in", "hotels"],
            ],
          ],
          ["Jispa → Sarchu", [["08:00", "Baralacha La & Suraj Tal"], ["14:30", "Sarchu High-Altitude Camp"]]],
          ["Sarchu → Leh", [["07:30", "Gata Loops & Tanglang La"], ["17:00", "Arrive Leh • Hotel Grand Dragon", "hotels"]]],
          ["Leh Acclimatization", [["10:30", "Leh Palace & Local Market"], ["17:00", "Shanti Stupa Sunset"]]],
          ["Khardung La → Nubra", [["09:00", "Khardung La Pass (17,982 ft)", "ilp"], ["15:30", "Hunder Sand Dunes & Bactrian Camels"]]],
          ["Nubra → Pangong Lake", [["08:30", "Shyok Valley Scenic Drive"], ["14:00", "Pangong Tso Lakeside Cottages"]]],
          ["Pangong → Leh", [["06:30", "Pangong Sunrise & Chang La Pass"], ["16:00", "Farewell Dinner in Leh"]]],
          ["Leh Departure", [["07:30", "Leh Airport (IXL) Return Flight", "flight"]]],
        ],
        h,
      ),
    },
    user,
  );

  for (const d of [
    doc(himachal, user, h.flight, {
      title: "IndiGo Return Flight (IXL → DEL)",
      type: "Ticket",
      day: 10,
      code: "6E-HIM89",
      details: `4 passengers (${me}, Aarav, Rohan, Priya) • Flight 6E-2190 • Seats 12A–12D.`,
    }),
    doc(himachal, user, h.hotels, {
      title: "Jispa Camp & Leh Hotel Vouchers",
      type: "Hotel",
      day: 3,
      code: "JLE-4402",
      details: "2 Swiss tents at Jispa + 2 heated rooms at Grand Dragon Leh. Paid in full.",
    }),
    doc(himachal, user, h.ilp, {
      title: "Ladakh Inner Line Permit (ILP)",
      type: "Permit / ID",
      day: 3,
      code: "ILP-2026-91",
      details: "Approved for Atal Tunnel, Khardung La, Nubra Valley & Pangong Tso.",
    }),
  ]) {
    await repo().add(himachal.id, "docs", d);
  }

  for (const e of [
    expense(himachal, user, "Innova Crysta 10-Day Booking", 24000, "Transport", me, 1),
    expense(himachal, user, "Manali Mountain Villa (2 Nights)", 11200, "Stay", "Priya", 1),
    expense(himachal, user, "Solang Valley Ropeway & Gear", 4400, "Activities", "Aarav", 2),
    expense(himachal, user, "Old Manali Cafe Dinner", 2800, "Food", "Rohan", 2),
  ]) {
    await repo().add(himachal.id, "expenses", e);
  }

  const photoSpecs = [
    { day: 3, time: "09:12", uploader: "Priya", from: "#4F46E5", to: "#0EA5E9", emoji: "🏔️", label: "Atal Tunnel" },
    { day: 3, time: "11:20", uploader: me, from: "#2563EB", to: "#14B8A6", emoji: "🌊", label: "Sissu Valley" },
    { day: 2, time: "12:05", uploader: "Aarav", from: "#7C3AED", to: "#6366F1", emoji: "🚡", label: "Solang Ropeway" },
    { day: 1, time: "17:30", uploader: "Rohan", from: "#059669", to: "#0D9488", emoji: "🌲", label: "Old Manali" },
    { day: null, time: "", uploader: "Aarav", from: "#475569", to: "#4338CA", emoji: "📸", label: "No EXIF" },
  ];
  for (let i = 0; i < photoSpecs.length; i++) {
    onProgress?.(`Preparing demo photos ${i + 1}/${photoSpecs.length}…`);
    await addDemoPhoto(himachal, photoSpecs[i]);
  }

  // ---------------- Varanasi Getaway (upcoming) ----------------
  onProgress?.("Adding Varanasi Getaway…");
  const v = { train: newId(), hotel: newId(), darshan: newId() };
  const varanasi = await repo().createTrip(
    {
      name: "Varanasi Getaway",
      startDate: toISODate(addDays(today, 19)),
      dayCount: 4,
      travelerNames: ["Neha", "Vikram"],
      theme: "sunset",
      days: buildDays(
        [
          ["Ghats & Ganga Aarti", [["13:30", "Check-in: BrijRama Heritage Ghat", "hotel"], ["17:45", "Dashashwamedh Ghat Ganga Aarti"]]],
          ["Kashi & Sunrise Boat", [["05:30", "Sunrise Boat Ride (Assi to Manikarnika)"], ["08:30", "Kashi Vishwanath Corridor Darshan", "darshan"]]],
          ["Sarnath & Assi Ghat", [["10:00", "Sarnath Dhamek Stupa & Museum"], ["17:30", "Evening Chai & Music at Assi Ghat"]]],
          ["Street Food & Departure", [["09:30", "Kachori Sabzi, Malaiyyo & Blue Lassi"], ["15:00", "Vande Bharat Express Return", "train"]]],
        ],
        v,
      ),
    },
    user,
  );
  // Demo of a locked invite: joining Varanasi needs the admin's approval.
  await repo().updateTrip(varanasi.id, { joinPolicy: "approval" });

  for (const d of [
    doc(varanasi, user, v.train, {
      title: "Vande Bharat Express (NDLS ↔ BSB)",
      type: "Ticket",
      day: 1,
      code: "PNR-88241",
      details: `3 passengers (${me}, Neha, Vikram) • Coach C4, Seats 21–23.`,
    }),
    doc(varanasi, user, v.hotel, {
      title: "BrijRama Palace Ghat Confirmation",
      type: "Hotel",
      day: 1,
      code: "BRP-1092",
      details: "2 heritage rooms • Complimentary station pickup included.",
    }),
    doc(varanasi, user, v.darshan, {
      title: "Kashi Vishwanath Sugam Darshan Pass",
      type: "Permit / ID",
      day: 2,
      code: "KVT-7741",
      details: "Morning 8:30 AM slot for 3 • Carry original photo ID.",
    }),
  ]) {
    await repo().add(varanasi.id, "docs", d);
  }

  for (const e of [
    expense(varanasi, user, "Vande Bharat Express Tickets (3)", 5400, "Transport", me, 1),
    expense(varanasi, user, "BrijRama Heritage Stay Advance", 9600, "Stay", "Neha", 1),
    expense(varanasi, user, "Private Sunrise Boat Booking", 1800, "Activities", "Vikram", 2),
  ]) {
    await repo().add(varanasi.id, "expenses", e);
  }
}
