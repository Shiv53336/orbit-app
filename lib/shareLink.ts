import { sceneFor } from "./cover-scene";
import { addDays, fmtDateRange, parseISODate, toISODate } from "./dates";
import { SITE_URL } from "./legal";
import { placeScene, SCENES, type Scene } from "./silhouette";
import { waysTo } from "./shareWays";
import type { Trip, UserId } from "./types";
import { going } from "./skipped";

/**
 * View-only links: a trip's plan opened from a link, with no sign-in and no app.
 *
 * The link never opens the trip record. It opens a cleaned copy, made by sharedView() below and
 * kept by the server (functions/src/shareOps.ts):
 *
 *   sharedTrips/{linkId}   -> SharedTrip   anyone may read one by its id, nobody may list them
 *   tripShares/{tripId}    -> ShareState   which link is on; read by the people who run the trip
 *
 * The id is 24 random letters and digits (142 bits), so it can't be guessed. Turning the link off deletes both records
 * (the link stops at once); turning it on again makes a new id.
 *
 * Pure: no storage and no browser APIs, so the app, the public page and the server share it.
 */

export const SHARE_VERSION = 1;

export interface SharedStop {
  /** 24h "HH:mm", or "" when the stop has no time */
  time: string;
  place: string;
  /** Its English name, on a plan written in another language */
  placeEn?: string;
  /** How far it is from the stop before, in km, as the Plan says it. Missing when that is not known. */
  km?: number;
  /** The km are a straight-line guess */
  about?: boolean;
  /** The km are those of a drive with stops on the way: where it ends */
  to?: string;
}

export interface SharedDay {
  title: string;
  /** Where the group sleeps that night */
  stay?: string;
  /** The same two in English, on a plan written in another language */
  titleEn?: string;
  stayEn?: string;
  stops: SharedStop[];
}

/** Everything a view-only link shows. Nothing else about the trip leaves it. */
export interface SharedTrip {
  v: typeof SHARE_VERSION;
  name: string;
  /** "YYYY-MM-DD" of Day 1 */
  startDate: string;
  /** Which of Orbit's drawings to show. The trip's cover photo is never shared: it may show people. */
  cover: Scene;
  /** Who shared it: the agency on a client trip, otherwise the organiser's first name */
  by: string;
  /** Set on a client trip. No phone number and no city. */
  agency?: { name: string; logo?: string };
  /** The language the plan is written in ("Hindi") when it isn't English and has English names beside its own */
  lang?: string;
  days: SharedDay[];
  /** When the copy was last made (ms) */
  updatedAt: number;
}

/**
 * The exact fields that are shared, level by level. sharedView() writes only these and parseShared()
 * reads only these; lib/shareLink.test.ts fails if a trip field outside this list gets out.
 *
 * Not shared, among others: travellers' names, phone numbers, emergency contacts, payments, expenses,
 * photos (the cover photo too), tickets and documents, rooming, roll call, the invite code, the
 * agency's phone, stop notes, chips, map pins (only the km between two stops), ticks, updates, "Good to know" and feedback.
 */
export const SHARED_FIELDS = {
  trip: ["v", "name", "startDate", "cover", "by", "agency", "lang", "days", "updatedAt"],
  agency: ["name", "logo"],
  day: ["title", "stay", "titleEn", "stayEn", "stops"],
  stop: ["time", "place", "placeEn", "km", "about", "to"],
} as const;

/** tripShares/{tripId}: the link that is on for a trip. */
export interface ShareState {
  /** The link's id (the document id in sharedTrips) */
  id: string;
  /** Who turned it on */
  byUid: UserId;
  at: number;
}

const MAX_DAYS = 90;
const MAX_STOPS = 80;
/** An agency logo is a small square data URL (about 5 KB). Anything else is left out. */
const LOGO = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGO = 60_000;

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const clock = (v: unknown): string => (typeof v === "string" && /^\d{1,2}:\d{2}$/.test(v.trim()) ? v.trim() : "");
const logoOf = (v: unknown): string | undefined => (typeof v === "string" && v.length <= MAX_LOGO && LOGO.test(v) ? v : undefined);

/** Who may turn the link on and off: the trip's owner, or the agency and its tour leaders on a client trip. */
export function canShareLink(trip: Pick<Trip, "ownerId" | "agency" | "memberUserIds">, uid: UserId | null | undefined): boolean {
  if (!uid || !trip.memberUserIds.includes(uid)) return false;
  return trip.ownerId === uid || (!!trip.agency && (trip.agency.ownerId === uid || !!trip.agency.leaders?.includes(uid)));
}

/** "Shared by …": the agency's name, or the organiser's first name. Never a traveller's. */
export function sharedBy(trip: Pick<Trip, "agency" | "members" | "ownerId">): string {
  const agency = text(trip.agency?.name, 80);
  if (agency) return agency;
  const owner = trip.members.find((m) => m.userId === trip.ownerId) ?? trip.members.find((m) => m.role === "owner");
  return text(owner?.name, 80).split(" ")[0].slice(0, 20) || "the organiser";
}

/** The cleaned copy of a trip. Built field by field: a new field on Trip is not shared until it is added here. */
export function sharedView(t: Trip, now: number = Date.now()): SharedTrip {
  const agencyName = text(t.agency?.name, 80);
  const logo = logoOf(t.agency?.logo);
  const lang = text(t.planLanguage, 40);
  /** The English copy of something, only where the plan has another language and the copy says something else */
  const en = <K extends string>(key: K, own: unknown, copy: unknown) => {
    const v = lang ? text(copy, 160) : "";
    return (v && v !== text(own, 160) ? { [key]: v } : {}) as { [k in K]?: string };
  };
  return {
    v: SHARE_VERSION,
    name: text(t.name, 120) || "Trip",
    startDate: /^\d{4}-\d{2}-\d{2}$/.test(t.startDate) ? t.startDate : "",
    cover: sceneFor({ name: t.name, days: t.days, badge: t.badge, destinations: t.destinations }),
    by: sharedBy(t),
    ...(agencyName ? { agency: { name: agencyName, ...(logo ? { logo } : {}) } } : {}),
    ...(lang ? { lang } : {}),
    days: (t.days ?? []).slice(0, MAX_DAYS).map((d) => {
      const stay = text(d.stay, 160);
      const stops = going(d.stops ?? [])
        .slice(0, MAX_STOPS)
        .filter((s) => text(s.place, 160));
      const far = waysTo(stops);
      return {
        title: text(d.title, 160),
        ...(stay ? { stay } : {}),
        ...en("titleEn", d.title, d.titleEn),
        ...en("stayEn", d.stay, d.stayEn),
        stops: stops.map((s, i) => ({ time: clock(s.time), place: text(s.place, 160), ...en("placeEn", s.place, s.placeEn), ...far[i], ...(far[i].to ? { to: text(far[i].to, 160) } : {}) })),
      };
    }),
    updatedAt: now,
  };
}

/** Whether two copies show the same thing (when they were made doesn't count). */
export function sameShared(a: SharedTrip, b: SharedTrip): boolean {
  return JSON.stringify({ ...a, updatedAt: 0 }) === JSON.stringify({ ...b, updatedAt: 0 });
}

/**
 * The drawing a copy asks for. A copy made before there was one for every kind of place may say "beach", or "orbit"
 * for a trip nothing was known about; that one is worked out again from what the copy shows.
 */
function coverOf(v: unknown, name: string, days: SharedDay[]): Scene {
  if (SCENES.includes(v as Scene)) return v as Scene;
  return v === "beach" ? "coast" : placeScene({ name, days: days.map((d) => d.title) });
}

/**
 * Reads a copy that came over the network or out of storage. Takes only the shared fields, so
 * the page can't show anything else even if the record held more. null: not a copy this app can show.
 */
export function parseShared(raw: unknown): SharedTrip | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== SHARE_VERSION || !Array.isArray(r.days)) return null;
  const name = text(r.name, 120);
  if (!name) return null;
  const a = r.agency && typeof r.agency === "object" ? (r.agency as Record<string, unknown>) : null;
  const agencyName = text(a?.name, 80);
  const logo = logoOf(a?.logo);
  const lang = text(r.lang, 40);
  const days = r.days.slice(0, MAX_DAYS).map((d): SharedDay => {
    const day = (d && typeof d === "object" ? d : {}) as Record<string, unknown>;
    const stay = text(day.stay, 160);
    const [titleEn, stayEn] = [text(day.titleEn, 160), text(day.stayEn, 160)];
    return {
      title: text(day.title, 160),
      ...(stay ? { stay } : {}),
      ...(titleEn ? { titleEn } : {}),
      ...(stayEn ? { stayEn } : {}),
      stops: (Array.isArray(day.stops) ? day.stops : [])
        .slice(0, MAX_STOPS)
        .map((s) => {
          const stop = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
          const [placeEn, to] = [text(stop.placeEn, 160), text(stop.to, 160)];
          const km = typeof stop.km === "number" && Number.isFinite(stop.km) && stop.km >= 0 ? stop.km : null;
          return { time: clock(stop.time), place: text(stop.place, 160), ...(placeEn ? { placeEn } : {}), ...(km !== null ? { km, ...(stop.about === true ? { about: true } : {}), ...(to ? { to } : {}) } : {}) };
        })
        .filter((s) => s.place),
    };
  });
  return {
    v: SHARE_VERSION,
    name,
    startDate: typeof r.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.startDate) ? r.startDate : "",
    cover: coverOf(r.cover, name, days),
    by: text(r.by, 80),
    ...(agencyName ? { agency: { name: agencyName, ...(logo ? { logo } : {}) } } : {}),
    ...(lang ? { lang } : {}),
    days,
    updatedAt: typeof r.updatedAt === "number" && Number.isFinite(r.updatedAt) ? r.updatedAt : 0,
  };
}

// ---------------------------------------------------------------------------
// The link
// ---------------------------------------------------------------------------

/** A link id: letters and digits only (so no chat app cuts the link short), at least 22 of them (130 bits). */
export const SHARE_ID = /^[A-Za-z0-9]{22,64}$/;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 24;

/**
 * A new link id: 24 letters and digits from the system's secure random source, each one of 62 with
 * equal chance. That is 142 bits, far past guessing.
 */
export function newShareId(random: (bytes: Uint8Array<ArrayBuffer>) => void = (b) => void globalThis.crypto.getRandomValues(b)): string {
  const bytes = new Uint8Array(32);
  let out = "";
  for (let round = 0; out.length < ID_LENGTH && round < 64; round++) {
    random(bytes);
    for (const b of bytes) {
      // 248 = 4 x 62. A byte above that would make the first few letters more likely than the rest, so it is skipped
      if (b < 248 && out.length < ID_LENGTH) out += ALPHABET[b % 62];
    }
  }
  if (out.length < ID_LENGTH) throw new Error("No secure random numbers on this device");
  return out;
}

const INVITE = /^ORB-[A-Z0-9]{2,12}$/;

/**
 * The link to hand out. The id sits after the # so it is never sent to a server or kept in its logs.
 * `inviteCode`: for someone who is invited as well; the page then offers "Join this trip".
 */
export function shareLink(id: string, inviteCode?: string | null): string {
  const code = inviteCode && INVITE.test(inviteCode) ? `/${inviteCode}` : "";
  return `${SITE_URL}/t#${id}${code}`;
}

/**
 * The invite with the trip's view-only link under it, for a look at the plan before signing in.
 * The link remembers the invite, and its page offers "Join this trip". No link on: the invite as it is.
 */
export function withPlanLink(invite: string, linkId: string | null | undefined, inviteCode: string): string {
  return linkId && SHARE_ID.test(linkId) ? `${invite}\n\nSee the plan first, no sign-in:\n${shareLink(linkId, inviteCode)}` : invite;
}

/**
 * One answer from something that follows a trip's link (lib/shareStore.ts listenShare): the link that is on,
 * or null when it is off. Also null when no answer comes within `ms`, so a message is never held up for it.
 */
export function firstShare(listen: (cb: (state: ShareState | null | undefined) => void) => () => void, ms: number): Promise<ShareState | null> {
  return new Promise((resolve) => {
    let stop: (() => void) | null = null;
    let done = false;
    const finish = (state: ShareState | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      stop?.();
      resolve(state);
    };
    const timer = setTimeout(() => finish(null), ms);
    stop = listen((state) => state !== undefined && finish(state));
    // It answered at once, before there was anything to stop
    if (done) stop();
  });
}

/** The link id (and an invite code, when the visitor has one) from /t#ID, /t#ID/ORB-X, /t/ID or /t?k=ID&join=ORB-X. */
export function readShareLink(loc: { pathname: string; search: string; hash: string }): { id: string; invite: string | null } | null {
  const invite = (v: string | null | undefined) => {
    const code = (v ?? "").trim().toUpperCase();
    return INVITE.test(code) ? code : null;
  };
  let hash = loc.hash.replace(/^#\/?/, "");
  try {
    hash = decodeURIComponent(hash);
  } catch {
    /* a stray % in the link: read it as typed */
  }
  const [fromHash, hashCode] = hash.split("/");
  if (SHARE_ID.test(fromHash)) return { id: fromHash, invite: invite(hashCode) };
  const query = new URLSearchParams(loc.search);
  const fromPath = loc.pathname.match(/\/t\/([A-Za-z0-9]+)\/?$/)?.[1] ?? query.get("k") ?? "";
  return SHARE_ID.test(fromPath) ? { id: fromPath, invite: invite(query.get("join")) } : null;
}

/** WhatsApp-friendly: the link on its own line so it is tappable. */
export function shareMessage(name: string, link: string): string {
  return `The plan for “${name}”, day by day. No sign-in or app needed:\n${link}`;
}

// ---------------------------------------------------------------------------
// Words for the page
// ---------------------------------------------------------------------------

/** "Mar 14 – Mar 27, 2027" */
export function sharedDates(t: Pick<SharedTrip, "startDate" | "days">): string {
  if (!t.startDate) return "";
  return fmtDateRange(t.startDate, toISODate(addDays(parseISODate(t.startDate), Math.max(1, t.days.length) - 1)), true);
}

// ---------------------------------------------------------------------------
// Firestore's REST answers (the public page reads the copy without loading the Firebase SDK)
// ---------------------------------------------------------------------------

export interface RestValue {
  stringValue?: string;
  integerValue?: string | number;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  mapValue?: { fields?: Record<string, RestValue> };
  arrayValue?: { values?: RestValue[] };
}

/** One value of a Firestore REST document as plain data. */
export function fromRestValue(v: RestValue): unknown {
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return v.doubleValue;
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.mapValue) return fromRestFields(v.mapValue.fields);
  if (v.arrayValue) return (v.arrayValue.values ?? []).map(fromRestValue);
  return null;
}

export function fromRestFields(fields: Record<string, RestValue> | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields ?? {})) out[k] = fromRestValue(v);
  return out;
}

/** Where a copy is read from. The project id is repeated here so the page needn't load lib/firebase.ts and the SDK with it. */
export const SHARE_API = `https://firestore.googleapis.com/v1/projects/${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "orbit-7ae96"}/databases/(default)/documents`;

/** Where the page's first script leaves the request it started (see EARLY_FETCH). */
export const EARLY = "__orbitShared";

/**
 * A few lines for the page to run before anything else has loaded: they start the request for the
 * plan right away, so it travels while the rest of the page is still downloading. fetchShared()
 * (lib/shareView.ts) picks the answer up. Plain old JavaScript on purpose: it runs as written.
 */
export const EARLY_FETCH = `try{var m=/^#\\/?([A-Za-z0-9]{22,64})(?:\\/|$)/.exec(location.hash);if(m)window.${EARLY}={id:m[1],res:fetch(${JSON.stringify(`${SHARE_API}/sharedTrips/`)}+m[1],{cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer"})}}catch(e){}`;
