// Made-up trips for the design checks. No real person is in here.
import { DAYS, TRUE } from "./tirth.mjs";
export const NOW = Date.parse("2026-12-29T10:30:00+05:30");
const H = 3600e3, D = 24 * H;
const COL = ["indigo", "violet", "sky", "rose", "amber", "emerald", "pink", "teal"];
const iso = (n) => new Date(NOW + 5.5 * H + n * D).toISOString().slice(0, 10);
const ME = { id: "ume", name: "Asha Rao", email: "asha@example.com", createdAt: NOW - 90 * D, upiId: "asha@upi", profileCompletedAt: NOW - 90 * D };
const mem = (names, meName) => names.map((n, i) => ({ id: `m${i}`, name: n, color: COL[i % 8], userId: n === meName ? "ume" : i < 4 ? `u${i}` : null, role: i === 0 ? "owner" : "member", upiId: i < 3 ? `p${i}@upi` : null }));
let sid = 0;
const stop = (time, place, note = "", c = null, x = {}) => ({ id: `s${++sid}`, time, place, note, coords: c ? { lat: c[0], lng: c[1] } : null, ...x });
const trip = (id, o) => ({ id, name: "Trip", code: "ORB-" + id.toUpperCase().slice(0, 5), startDate: iso(-1), days: [], theme: "orbit", ownerId: "ume", memberUserIds: ["ume"], members: mem(["Asha Rao"], "Asha Rao"), joinPolicy: "open", createdAt: NOW - 20 * D, updatedAt: NOW - H, ...o });
const items = (o = {}) => { const r = {}; for (const k of ["photos", "expenses", "payments", "docs", "bookings", "checklist", "moneyLog"]) r[k] = Object.fromEntries((o[k] ?? []).map((x) => [x.id, x])); return r; };
const exp = (t, i, title, amt, cat, paidBy, split, x = {}) => ({ id: `e${i}`, tripId: t, title, amountPaise: Math.round(amt * 100), currency: "INR", category: cat, paidBy, splitAmong: split, splitMode: "equal", day: 1, createdAt: NOW - (i + 1) * 3 * H, createdBy: "ume", ...x });
const book = (t, i, title, tag, cat, status, stopId = null, x = {}) => ({ id: `b${i}`, tripId: t, title, tag, category: cat, stopId, booked: status === "booked", status, docId: null, createdAt: NOW - i * H, createdBy: "ume", ...x });
const doc = (t, i, title, cat, x = {}) => ({ id: `d${i}`, tripId: t, title, category: cat, stopId: null, day: null, code: "", details: "", file: null, visibility: "shared", createdAt: NOW - i * H, createdBy: "ume", ...x });
const chk = (t, i, group, text, done = false, x = {}) => ({ id: `c${i}`, tripId: t, group, text, done, createdAt: NOW - i * H, createdBy: "ume", ...x });
const photos = (t, n, days, x = {}) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, tripId: t, day: i % 9 === 8 ? null : 1 + (i % days), stopId: null, uploaderMemberId: `m${i % 3}`, uploaderUid: i % 3 === 0 ? "ume" : `u${i % 3}`, takenAt: NOW - 30 * H + i * 7 * 60e3, gps: null, caption: i % 5 === 0 ? "By the river at first light" : "", favBy: i % 4 === 0 ? ["ume"] : [], uploadedAt: NOW - 5 * H + i * 1000, fileName: `IMG_${2000 + i}.jpg`, originalBytes: 3e6, storedBytes: 4e5, width: i % 3 === 1 ? 900 : 1200, height: i % 3 === 1 ? 1200 : 800, compressed: true, blobKey: `ph/${t}/${i}`, thumbKey: `ph/${t}/${i}`, ...x }));
const db = (trips, its) => ({ "orbit.v1.db": { version: 2, trips: Object.fromEntries(trips.map((t) => [t.id, t])), items: its } });
const base = (user = ME, prefs = {}) => ({ "orbit.v1.session": { ...user }, "orbit.v1.users": [{ ...user }], "orbit.v1.prefs": { theme: "light", ...prefs }, "orbit.intro.v1": "1", "orbit.v1.introSeen": 1 });

/* ---- The owner's own plan as an import should have saved it: every stop pinned at the true place (pinned) or none (nopins) ---- */
export function tirthDays(pins = true) {
  sid = 1000;
  return DAYS.map(([title, stay, , st]) => ({ title, stay, stops: st.map(([t, p, n, q, k]) => stop(t, p, n, pins && TRUE[k] ? TRUE[k] : null, pins || !q ? {} : { pinQuery: q })) }));
}
export const WORLDS = {
  tirth() {
    const people = ["Asha Rao", "Vikram Rao", "Meena Rao", "Sunil Kulkarni"];
    const t = trip("tirth", { name: "Tirth Yatra", startDate: iso(-1), days: tirthDays(), members: mem(people, "Asha Rao"), memberUserIds: ["ume", "u1", "u2", "u3"], destinations: [{ id: "x1", name: "South India", coords: null, fromDay: 1, toDay: 9 }], theme: "sunset" });
    t.days[0].stops.forEach((s) => (s.done = true));
    const all = people.map((_, i) => `m${i}`), T = "tirth";
    return { ...base(), ...db([t], { tirth: items({
      expenses: [exp(T, 1, "Diesel at Nandyal", 3200, "Fuel & FASTag", "m0", all), exp(T, 2, "Haritha Hotel, two rooms", 4800, "Stay", "m1", all), exp(T, 3, "Lunch at Srisailam", 1240, "Food", "m2", all), exp(T, 4, "Sheeghra darshan tickets", 600, "Tickets", "m0", all), exp(T, 5, "Coconut and flowers", 180.5, "Misc", "m3", ["m0", "m3"])],
      payments: [{ id: "pay1", tripId: T, from: "m2", to: "m0", amountPaise: 50000, currency: "INR", createdAt: NOW - 2 * H, createdBy: "ume" }],
      bookings: [book(T, 1, "Tirupati / Tirumala room (24 Jan)", "Urgent", "Hotels & Stays", "open"), book(T, 2, "Tirumala ₹300 darshan", "Urgent", "Tickets & Darshan", "booked"), book(T, 3, "Srirangam / Trichy hotel", "Book Early", "Hotels & Stays", "progress"), book(T, 4, "Hosur hotel", "Optional", "Hotels & Stays", "open")],
      docs: [doc(T, 1, "Tirumala darshan ticket", "Tickets & Darshan", { code: "TTD4471920", bookingId: "b2", details: "25 Jan, 8 AM slot" }), doc(T, 2, "Haritha Hotel, Mahanandi", "Hotels & Stays", { code: "HRT-20391" }), doc(T, 3, "Aadhaar copy", "Personal IDs", { visibility: "private" }), doc(T, 4, "Car insurance", "Car & Road")],
      checklist: [chk(T, 1, "Dress code", "Dhoti and kurta for each darshan"), chk(T, 2, "Dress code", "Saree or set-mundu", true), chk(T, 3, "Car & road prep", "Check tyres and spare", true), chk(T, 4, "Car & road prep", "FASTag balance"), chk(T, 5, "Documents", "Original ID for everyone")],
      photos: photos(T, 26, 2) }) }) };
  },
  /* the same plan before any pin is found */
  nopins() { const w = WORLDS.tirth(); const t = w["orbit.v1.db"].trips.tirth; t.days = tirthDays(false); return w; },
  /* very long and unusual names, big money, many people */
  names() {
    const P = ["Asha Rao", "Venkatanarasimharajuvaripeta Subrahmanyeswara Rao", "श्रीनिवास रामानुजन अय्यंगार", "李小龍", "محمد عبد الرحمن الهاشمي", "Maximiliana-Alexandra von Hohenlohe-Langenburg", "Ñuño Ångström", "👨‍👩‍👧 The Patil family", "Jo", "ஸ்ரீராம் வெங்கடேசன்", "Oluwaseun Adebayo-Williams", "Anna", "Ann", "Åsa Öberg"];
    const long = "Thiruvananthapuram Kanyakumari Rameswaram and Madurai Grand Family Pilgrimage With Grandparents 2026–2027";
    const T = "names", all = P.map((_, i) => `m${i}`);
    const days = [
      { title: "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch → Bangor", stay: "The Shangri-La Rasa Sayang Resort and Spa, Batu Ferringhi Beach Road, Penang", stops: [
        stop("00:05", "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch railway station", "Take the photo with the long platform sign before the coach party arrives, then walk to the marquess's column and come back by the lane behind the shop. ".repeat(2), [53.2209, -4.2093]),
        stop("09:00", "東京スカイツリー展望デッキ", "", [35.71, 139.81]), stop("11:59", "متحف اللوفر أبوظبي", "تذاكر عند المدخل", [24.53, 54.4]), stop("12:00", "Lunch", "", null, { chips: [{ text: "Closes 12:30 PM sharp, no entry after", tone: "rose" }, { text: "Dhoti / saree only", tone: "amber" }, { text: "Phones in locker", tone: "indigo" }], closesAt: "12:30" }), stop("23:55", "Sree Padmanabhaswamy Temple East Fort Entrance Gate Number Two (Kizhakke Kotta)", "", [8.4828, 76.9436])] },
      { title: "", stay: "", stops: [] },
      { title: "Rest", stay: "Ibis", stops: [stop("10:00", "A", "")] }];
    const t = trip(T, { name: long, startDate: iso(0), days, members: mem(P, "Asha Rao"), memberUserIds: ["ume", "u1", "u2", "u3"], destinations: [{ id: "x1", name: "Llanfairpwllgwyngyll", coords: { lat: 53.22, lng: -4.2 }, fromDay: 1, toDay: 1 }, { id: "x2", name: "Thiruvananthapuram", coords: { lat: 8.48, lng: 76.94 }, fromDay: 2, toDay: 3 }], joinRequests: [{ userId: "uq", name: "Venkatasubramanian Krishnamoorthy Iyer", email: "venkatasubramanian.krishnamoorthy.iyer@example.com", requestedAt: NOW - H }] });
    const t2 = trip("short", { name: "Goa", startDate: iso(12), days: [{ title: "Arrive", stops: [stop("10:00", "Baga Beach", "", [15.55, 73.75])] }], members: mem(["Asha Rao", "Jo"], "Asha Rao") });
    return { ...base({ ...ME, name: "Asha Rao" }), ...db([t, t2], { [T]: items({
      expenses: [exp(T, 1, "Reservation deposit for the houseboat with full-board meals for all fourteen of us", 98765432.1, "Stay", "m1", all), exp(T, 2, "晩ご飯", 128450, "Food", "m3", all, { currency: "JPY" }), exp(T, 3, "Toll", 0.5, "Fuel & FASTag", "m8", all), exp(T, 4, "Museum", 1234567.89, "Tickets", "m5", all, { currency: "IDR" }), exp(T, 5, "Taxi", 99.99, "Car/Parking", "m0", ["m0", "m4"], { currency: "USD" }), exp(T, 6, "Gifts", 2500, "Misc", "m6", all, { currency: "EUR" })],
      bookings: [book(T, 1, "Vivekananda Rock Memorial and Thiruvalluvar Statue ferry with special entrance queue for senior citizens", "Urgent", "Tickets & Darshan", "open"), book(T, 2, "Venue", "Optional", "Other", "booked")],
      docs: [doc(T, 1, "Thiruvananthapuram Rajdhani Express 12431 return tickets for fourteen passengers", "Tickets & Darshan", { code: "PNR 4418723390 / 4418723391 / 4418723392", stopId: days[0].stops[4].id, day: 1 }), doc(T, 2, "旅券", "Personal IDs", { visibility: "private" })],
      checklist: [chk(T, 1, "Things that grandmother must not forget to carry herself", "Blood-pressure machine, its charger, two spare batteries and the prescription in a plastic folder"), chk(T, 2, "Kids", "Hats", true)],
      photos: photos(T, 5, 3, { caption: "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch, everybody together at last after a very long bus ride" }) }), short: items() }) };
  },
  /* nothing in it yet */
  empty() { const t = trip("empty", { name: "Weekend away", startDate: iso(20), days: [{ title: "", stops: [] }, { title: "", stops: [] }] }); return { ...base(), ...db([t], { empty: items() }) }; },
  /* an account with no trips */
  fresh() { return { ...base(), ...db([], {}) }; },
  /* first launch */
  first() { return {}; },
  /* a trip abroad that ended last week, one that starts tomorrow, one far off */
  past() {
    const P = ["Asha Rao", "Vikram Rao", "Jo"], all = ["m0", "m1", "m2"];
    const kyoto = (id, name, off) => trip(id, { name, startDate: iso(off), members: mem(P, "Asha Rao"), memberUserIds: ["ume", "u1", "u2"], destinations: [{ id: "k", name: "Kyoto", coords: { lat: 35.01, lng: 135.76 }, fromDay: 1, toDay: 3 }], days: [
      { title: "Kyoto", stay: "Hotel Kanra", stops: [stop("09:00", "Fushimi Inari Taisha", "Go up before the crowds", [34.9671, 135.7727]), stop("12:00", "Nishiki Market", "Lunch as you walk", [35.005, 135.7649]), stop("15:00", "Kinkaku-ji", "", [35.0394, 135.7292]), stop("19:00", "Gion", "Lanterns at dusk", [35.0037, 135.7788])] },
      { title: "Nara", stay: "Hotel Kanra", stops: [stop("08:30", "Train to Nara", "JR Nara Line", [34.9858, 135.7588]), stop("10:00", "Todai-ji", "", [34.689, 135.8398]), stop("13:00", "Nara Park", "Deer", [34.685, 135.843])] },
      { title: "Osaka", stay: "", stops: [stop("10:00", "Osaka Castle", "", [34.6873, 135.5262]), stop("18:00", "Dotonbori", "Takoyaki", [34.6687, 135.5013])] }] });
    const a = kyoto("kyoto", "Kyoto in winter", -8), b = kyoto("japan", "Japan with Jo", 1), c = kyoto("later", "Cherry blossom week", 95);
    const ex = (T) => [exp(T, 1, "Ryokan", 48000, "Stay", "m1", all, { currency: "JPY" }), exp(T, 2, "Ramen", 3600, "Food", "m0", all, { currency: "JPY" }), exp(T, 3, "JR tickets", 4320, "Tickets", "m2", all, { currency: "JPY" })];
    return { ...base(), ...db([a, b, c], { kyoto: items({ expenses: ex("kyoto"), photos: photos("kyoto", 14, 3) }), japan: items({ expenses: ex("japan"), bookings: [book("japan", 1, "TeamLab tickets", "Book Early", "Tickets & Darshan", "open")] }), later: items() }) };
  },
  /* a travel agency with a full bus */
  agency() {
    const F = ["Priya", "Rahul", "Anjali", "Suresh", "Kavita", "Imran", "Neha", "Arjun", "Lakshmi", "Deepak", "Farah", "Mohan", "Sneha", "Ganesh", "Ritu", "Joseph", "Pooja", "Vivek", "Asma", "Kiran"], L = ["Deshpande", "Iyer", "Khan", "Patil", "Fernandes"];
    const names = ["Asha Rao", ...Array.from({ length: 40 }, (_, i) => `${F[i % 20]} ${L[(i * 3) % 5]}`)];
    names[7] = "Venkatanarasimharajuvaripeta Subrahmanyeswara Rao"; names[12] = "श्रीनिवास रामानुजन अय्यंगार";
    const members = mem(names, "Asha Rao"), ids = members.map((m) => m.id), T = "varan";
    const ag = { ownerId: "ume", name: "Sahyadri Tours & Travels", city: "Pune", phone: "+91 98200 00000", leaders: ["u1"] };
    const days = [
      { title: "Pune → Varanasi", stay: "Hotel Ganges View", stops: [stop("06:30", "Pune Airport", "Meet at gate 2", [18.5793, 73.9089]), stop("12:00", "Hotel Ganges View", "Check-in", [25.2897, 83.0062]), stop("18:30", "Ganga aarti, Dashashwamedh Ghat", "Boats leave at 6", [25.3069, 83.0104])] },
      { title: "Varanasi", stay: "Hotel Ganges View", stops: [stop("05:30", "Sunrise boat ride", "", [25.2897, 83.0062]), stop("09:00", "Kashi Vishwanath Temple", "", [25.3109, 83.0107]), stop("13:00", "Lunch", "", null), stop("16:00", "Sarnath", "", [25.3811, 83.0214])] },
      { title: "Prayagraj", stay: "", stops: [stop("08:00", "Triveni Sangam", "", [25.4246, 81.8836])] }];
    const paid = {}, records = {}; ids.slice(1).forEach((m, i) => { paid[m] = i % 3 === 0 ? 1850000 : i % 3 === 1 ? 900000 : 0; if (paid[m]) records[`r${i}`] = { id: `r${i}`, memberId: m, amount: paid[m], date: iso(-20 + (i % 9)), method: ["upi", "bank", "cash"][i % 3], ref: `UTR${40021 + i}`, at: NOW - 9 * D, by: "ume" }; });
    const people = Object.fromEntries(ids.slice(1).map((m, i) => [m, { phone: i % 7 === 0 ? "" : `+91 98200 ${String(10000 + i)}`, food: ["Veg", "Jain", "", "No onion, no garlic, no mushroom please"][i % 4], emergency: i % 5 ? "Ravi +91 98200 55555" : "", idReceived: i % 2 === 0 }]));
    const t = trip(T, { name: "Kashi Yatra, December group", startDate: iso(-1), days, members, memberUserIds: ["ume", "u1", "u2", "u3"], agency: ag, people, destinations: [{ id: "v", name: "Varanasi", coords: { lat: 25.31, lng: 83.01 }, fromDay: 1, toDay: 2 }, { id: "pr", name: "Prayagraj", coords: { lat: 25.42, lng: 81.88 }, fromDay: 3, toDay: 3 }],
      pay: { price: 1850000, currency: "INR", due: iso(-5), paid, records, parts: [{ amount: 500000, due: iso(-30) }] },
      stays: [{ id: "st1", hotel: "Hotel Ganges View", when: "Dec 28 – 30", rooms: Array.from({ length: 12 }, (_, i) => ({ id: `rm${i}`, no: `${101 + i}`, kind: ["Twin", "Triple", "Double"][i % 3], members: ids.slice(1 + i * 2, 3 + i * 2) })) }],
      contacts: [{ id: "ct1", name: "Hotel Ganges View desk", note: "Front desk", phone: "+91 542 000 0000", urgent: true }, { id: "ct2", name: "Ramesh (driver)", note: "Bus UP65 AT 1234", phone: "+91 98200 77777" }],
      info: [{ id: "in1", title: "What to wear", text: "Cover shoulders and knees at the temple. Warm layer for the boat." }, { id: "in2", title: "Money", text: "Carry small notes." }],
      rollCall: { label: "Sunrise boat ride", here: ids.slice(1, 27), at: NOW - 2 * H, by: "ume", started: NOW - 2.2 * H }, updates: [{ id: "up1", kind: "meeting", text: "Bus leaves the hotel at 8:30, not 9.", by: "ume", at: NOW - 3 * H }],
      groups: [{ id: "g1", name: "Bus 1", kind: "bus", leader: "u1", members: ids.slice(1, 21) }, { id: "g2", name: "Bus 2", kind: "bus", leader: null, members: ids.slice(21) }],
      feedback: {} });
    const up = trip("kashm", { name: "Kashmir in tulip season with houseboat stay and Gulmarg gondola", startDate: iso(40), days: days.map((d) => ({ ...d, stops: d.stops.map((s) => ({ ...s, id: "k" + s.id })) })), members: members.slice(0, 9), agency: ag, pay: { price: 3499900, currency: "INR", due: iso(10), paid: { m1: 3499900 } } });
    const done = trip("goaag", { name: "Goa New Year batch", startDate: iso(-20), days: [{ title: "Goa", stops: [stop("10:00", "Baga Beach", "", [15.55, 73.75])] }], members: members.slice(0, 16), agency: ag, pay: { price: 1200000, currency: "INR", paid: Object.fromEntries(ids.slice(1, 16).map((m) => [m, 1200000])) }, feedback: Object.fromEntries(ids.slice(1, 9).map((m, i) => [m, { overall: 5 - (i % 3), stay: 4, food: 3 + (i % 3), leader: 5, text: i % 2 ? "" : "Lovely trip, the bus was late on day two.", at: NOW - 9 * D }])) });
    return { ...base(), "orbit.v1.agency.ume": { agency: { name: ag.name, city: "Pune", phone: ag.phone, logo: null, crew: [{ id: "cr1", name: "Vikram Rao", phone: "+91 98200 11111", uid: "u1", at: NOW - 60 * D }, { id: "cr2", name: "Venkatanarasimharajuvaripeta Rao", phone: "+91 98200 22222", at: NOW - 60 * D }], createdAt: NOW - 80 * D }, mode: "agency" }, ...db([t, up, done], { [T]: items({ bookings: [book(T, 1, "Boat for 40, sunrise", "Urgent", "Tickets & Darshan", "open"), book(T, 2, "Return train", "Book Early", "Tickets & Darshan", "booked")], docs: [doc(T, 1, "Train ticket", "Tickets & Darshan", { forMemberId: "m1", code: "4418723390", day: 1 }), doc(T, 2, "Group darshan pass", "Tickets & Darshan", { code: "KVT-8821", day: 2 })], checklist: [chk(T, 1, "Before leaving", "Print rooming list")], photos: photos(T, 8, 2), expenses: [exp(T, 1, "Boat hire", 9000, "Tickets", "m0", ids.slice(0, 41))] }), kashm: items(), goaag: items() }) };
  },
  /* the agency's own trip as one of its travellers sees it */
  client() { const w = WORLDS.agency(); delete w["orbit.v1.agency.ume"]; const d = w["orbit.v1.db"], t = d.trips.varan; d.trips = { varan: t }; d.items = { varan: d.items.varan }; t.ownerId = "u9"; t.agency.ownerId = "u9"; t.members[0].userId = "u9"; t.members[0].name = "Sahyadri Tours"; t.members[1] = { ...t.members[1], userId: "ume", name: "Asha Rao" }; t.agency.leaders = []; t.memberUserIds = ["u9", "ume", "u2", "u3"]; return w; },
};
