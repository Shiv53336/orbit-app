import { LIMITS, minutesOfClock, type DraftDay, type DraftStop, type ImportDraft, type PlanPlace } from "./draft";
import { closingAt, saidClosing } from "./hours";

/**
 * Puts what a plan says in its tables onto the stops it is about: the km and time of each drive on the stop it
 * starts from, opening hours, tickets and rules on the place itself. Nothing is worked out or looked up here;
 * what fits no stop is kept as a note of the day.
 */

const COMMON = new Set(["temple", "mandir", "darshan", "hotel", "check", "arrive", "arrival", "leave", "after", "before", "breakfast", "lunch", "dinner", "early", "evening", "morning", "night", "from", "with", "near", "city", "town", "fort", "beach", "market", "museum", "road", "station", "airport", "village", "ghat", "swamy", "devi", "tomorrow", "today", "ticket", "entry", "free", "stop", "visit", "place"]);
const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, (m) => (/[\u0300-\u036f]/.test(m) ? "" : m)).toLowerCase();
const wordsOf = (s: string): string[] => fold(s).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const names = (s: string) => wordsOf(s).filter((w) => w.length > 3 && !COMMON.has(w));
const bare = (s: string) => s.replace(/\([^)]*\)/g, " ").trim();

/** Does a text name this place? One of its own words is enough: "Bhoga Nandeeshwara temple darshan" names "Bhoga Nandeeshwara, Nandi". */
function naming(text: string, place: string): boolean {
  const own = names(place).length ? names(place) : wordsOf(place).filter((w) => w.length > 2);
  const said = new Set(wordsOf(text));
  return own.some((w) => said.has(w));
}

const DEPART = /^(?:(?:after|post) \p{L}+[,:]?\s+)?(?:leave|depart(?:ure)?|set off|start|drive|head|proceed|go|to)\b|^(?:leaving|driving|departing)\b/iu;
const departs = (s: DraftStop) => DEPART.test(s.placeEn || s.place) && !/^to(?:ur|p)\b/i.test(s.place);
const textOf = (s: DraftStop) => `${s.place} ${s.placeEn ?? ""} ${s.note} ${s.noteEn ?? ""}`;
const own = (s: DraftStop) => `${s.place} ${s.placeEn ?? ""}`;
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function addNote(s: DraftStop, words: string): boolean {
  if (!words || fold(s.note).includes(fold(words))) return true;
  if (s.note.length + words.length + 2 > LIMITS.note) return false;
  s.note = s.note ? `${s.note.replace(/[\s.]+$/, "")}. ${words}` : words;
  return true;
}

const drove = (minutes: number) => (minutes ? `, ${[minutes >= 60 ? `${Math.floor(minutes / 60)} h` : "", minutes % 60 ? `${minutes % 60} min` : ""].filter(Boolean).join(" ")}` : "");

/** Each drive on the stop it starts from. Returns the ones the day's stops say nothing of. */
function fitLegs(d: DraftDay): string[] {
  const left: string[] = [];
  let at = 0;
  for (const [k, leg] of (d.legs ?? []).entries()) {
    const later = (d.legs ?? []).slice(k + 1).map((l) => bare(l.to));
    const to = bare(leg.to);
    const stops = d.stops;
    const named = stops.findIndex((s, i) => i >= at && departs(s) && naming(own(s), to));
    const nextOff = stops.findIndex((s, i) => i > (named >= 0 ? named : at) && departs(s) && !naming(own(s), to) && later.some((x) => naming(own(s), x)));
    const until = nextOff < 0 ? stops.length : nextOff;
    let end = stops.findIndex((s, i) => i > named && i >= at && i < until && !departs(s) && naming(textOf(s), to));
    let start = named;
    if (start < 0 && end > 0) {
      start = stops.findLastIndex((s, i) => i >= at && i < end && departs(s));
      if (start < 0 && end > at) start = end - 1;
    }
    if (start >= 0 && end < 0 && start + 1 < stops.length) end = start + 1;
    if (start >= 0 && end > start && !stops[start].drive) {
      stops[start].drive = { km: leg.km, minutes: leg.minutes, to, over: end - start };
      // "To Tirupati (39 km)": the way itself says it now
      if (new RegExp(`^~?${String(leg.km).replace(".", "\\.")}\\s*k\\.?m\\.?$`, "i").test(stops[start].note)) stops[start].note = "";
      if (leg.drive && stops[start].mode === "stop" && departs(stops[start])) stops[start].mode = "car";
      at = end;
      continue;
    }
    const words = `${leg.km} km${leg.from ? ` from ${bare(leg.from)}` : ""}${drove(leg.minutes)}`;
    if (end >= 0 && addNote(stops[end], words)) at = end;
    else left.push(`${leg.from ? `${leg.from} to ` : ""}${leg.to}: ${leg.km} km${drove(leg.minutes)}.`);
  }
  return left;
}

function placeWords(p: PlanPlace): string {
  const hours = p.hours.replace(/(\d)\s*([–-])\s*(\d)/g, "$1$2$3").replace(/[.\s]+$/, "");
  return [hours && `${/^~?\d/.test(hours) ? "Open" : "Hours:"} ${hours}`, p.info && sentence(p.info.replace(/[.\s]+$/, ""))].filter(Boolean).join(". ");
}

/** Hours, tickets and rules on the stop at that place. Returns the ones for places the day doesn't stop at. */
function fitPlaces(d: DraftDay): string[] {
  const left: string[] = [];
  for (const p of d.places ?? []) {
    const [name, ...town] = bare(p.name).split(",");
    const at = (words: string) => d.stops.filter((s) => !departs(s) && naming(textOf(s), words));
    let found = d.stops.filter((s) => !departs(s) && naming(own(s), name));
    if (!found.length) found = at(name);
    // "Ranganathaswamy, Srirangam", and the day says "Vishwaroopa Seva darshan", a word that stands with its hours
    if (!found.length) found = d.stops.filter((s) => !departs(s) && names(`${p.hours} ${p.info}`).filter((w) => w.length > 6).some((w) => wordsOf(own(s)).includes(w)));
    if (!found.length && town.length) found = at(town.join(" ")).filter((s) => !/check-?\s?in|check-?\s?out|lunch|dinner/i.test(s.place)).slice(0, 1);
    const words = placeWords(p);
    if (!found.length || !addNote(found[0], words)) left.push(`${p.name}: ${words}.`);
    // Hours for one part of the visit ("Vishwaroopa 6–7:15; Sarva darshan 9–12") are not when the place shuts
    if (!/^~?\d/.test(p.hours)) continue;
    for (const s of found) if (!s.closesAt && !s.noTime) {
      const shuts = closingAt(p.hours, s.time);
      if (shuts && minutesOfClock(shuts) > minutesOfClock(s.time)) s.closesAt = shuts;
    }
  }
  return left;
}

const capital = (s: string) => (/^\p{Ll}/u.test(s) && !/^(?:https?:|www\.|\S+@)/i.test(s) ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

/** The plan's tables, read onto its stops. Notes begin with a capital, however the plan's line ran. */
export function fitFacts(draft: ImportDraft): ImportDraft {
  return {
    ...draft,
    days: draft.days.map(({ legs, places, ...rest }) => {
      const d: DraftDay = { ...rest, legs, places, stops: rest.stops.map((s) => ({ ...s })) };
      for (const s of d.stops) {
        const shuts = s.noTime || s.closesAt ? null : saidClosing(`${s.place}. ${s.note}`, s.time);
        if (shuts) s.closesAt = shuts;
      }
      const left = [...fitLegs(d), ...fitPlaces(d)];
      for (const s of d.stops) {
        s.note = capital(s.note);
        if (s.noteEn) s.noteEn = capital(s.noteEn);
      }
      const notes = [...(d.notes ?? []), ...left].map(capital);
      delete d.legs;
      delete d.places;
      if (d.stayNote) d.stayNote = capital(d.stayNote);
      if (d.late) d.late = capital(d.late);
      return { ...d, ...(notes.length ? { notes } : {}) };
    }),
  };
}

const alike = (a: DraftStop, b: DraftStop) => names(own(b)).some((w) => names(`${own(a)} ${a.mapQuery}`).includes(w));
const joined = (a: string | undefined, b: string | undefined) => (!b ? a : !a ? b : b.length > a.length ? b : a);

/**
 * The AI reads a plan's stops better than the rules on the phone, but leaves its tables and warnings out (an
 * older server is never even asked for them). What the phone read of those goes onto the AI's stops, matched by
 * time and name. The AI's stops, their order and their names stay as they are.
 */
export function addFacts(ai: ImportDraft, local: ImportDraft): ImportDraft {
  const days = ai.days.map((d) => {
    const from = local.days.find((l) => (d.date && l.date ? l.date === d.date : l.day === d.day));
    if (!from) return d;
    const twin = new Map<DraftStop, number>();
    const stops = d.stops.map((s) => ({ ...s }));
    const taken = new Set<number>();
    for (const l of from.stops) {
      const free = (i: number) => !taken.has(i);
      let i = stops.findIndex((s, k) => free(k) && !s.noTime && !l.noTime && s.time === l.time && alike(s, l));
      if (i < 0) i = stops.findIndex((s, k) => free(k) && !s.noTime && !l.noTime && !l.estimated && s.time === l.time);
      if (i < 0) i = stops.findIndex((s, k) => free(k) && alike(s, l) && Math.abs(minutesOfClock(s.time) - minutesOfClock(l.time)) <= 60);
      if (i < 0) continue;
      taken.add(i);
      twin.set(l, i);
      const s = stops[i];
      s.until ??= l.until;
      s.closesAt ??= l.closesAt;
      if (s.estimated) s.said ??= l.said;
      // In another language the AI's note has an English copy: the plan's own words stand beside it as they are
      s.note = joined(s.note, l.note) ?? "";
      for (const k of ["until", "closesAt", "said"] as const) if (s[k] === undefined) delete s[k];
    }
    from.stops.forEach((l, k) => {
      const i = twin.get(l);
      const end = l.drive ? twin.get(from.stops[k + l.drive.over]) : undefined;
      if (i === undefined || !l.drive || stops[i].drive) return;
      if (end !== undefined && end > i) stops[i].drive = { ...l.drive, over: end - i };
      if (stops[i].mode === "stop" && l.mode !== "stop") stops[i].mode = l.mode;
    });
    const notes = [...(d.notes ?? [])];
    for (const n of from.notes ?? []) if (!notes.some((x) => fold(x).includes(fold(n).slice(0, 40)))) notes.push(n);
    const late = joined(d.late, from.late);
    const stayNote = joined(d.stayNote, from.stayNote);
    return { ...d, stay: d.stay || from.stay, ...(notes.length ? { notes: notes.slice(0, LIMITS.dayNotes) } : {}), ...(late ? { late } : {}), ...(stayNote ? { stayNote } : {}), stops };
  });
  const more = (a: string[] | undefined, b: string[] | undefined) => (a?.length ? a : b);
  const bookings = more(ai.bookings, local.bookings);
  const carry = more(ai.carry, local.carry);
  return { ...ai, days, ...(bookings?.length ? { bookings } : {}), ...(carry?.length ? { carry } : {}), ...(local.unused?.length ? { unused: local.unused } : {}) };
}
