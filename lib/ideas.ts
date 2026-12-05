import { sortStops } from "./dates";
import { newId } from "./ids";
import { undoPin } from "./polls";
import type { Day, Idea, IdeaCategory, IdeaPin, LatLng, Poll, PollCategory, Stop } from "./types";

/**
 * Shared wishlist (Polls tab → Ideas): parse pasted links, sort by upvotes,
 * Promote to Day (a stop, or the day's stay) and Make Poll.
 */

/** Where a link points — drives the chip on the card. */
export type IdeaSource = "maps" | "reel" | "instagram" | "youtube" | "link";

const URL_RE = /https?:\/\/[^\s<>"']+/i;
const BARE_URL_RE = /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/\S*)?$/i;
const TRACKING = /^(utm_\w+|igsh|igshid|si|feature|fbclid|g_st|entry)$/i;

/**
 * Share sheets paste more than a URL: Google Maps sends "Place name\nhttps://maps.app.goo.gl/…",
 * Instagram a reel link with ?igsh=…. Splits it into a clean link and the leftover text.
 */
export function parseShared(text: string): { link: string | null; rest: string } {
  const m = text.match(URL_RE);
  if (m) {
    const raw = m[0].replace(/[).,;!?]+$/, "");
    return { link: cleanLink(raw), rest: text.replace(m[0], " ").replace(/\s+/g, " ").trim() };
  }
  const t = text.trim();
  if (BARE_URL_RE.test(t)) return { link: cleanLink(`https://${t}`), rest: "" };
  return { link: null, rest: t };
}

/** Drops share-tracking params (igsh, utm_*, si…) so the same place pasted twice matches. */
export function cleanLink(link: string): string {
  try {
    const u = new URL(link);
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return link;
  }
}

function parts(link: string): { host: string; path: string } | null {
  try {
    const u = new URL(link);
    return { host: u.hostname.toLowerCase().replace(/^(www|m)\./, ""), path: u.pathname.toLowerCase() };
  } catch {
    return null;
  }
}

export function ideaSource(link: string): IdeaSource {
  const p = parts(link);
  if (!p) return "link";
  const { host, path } = p;
  if (host === "maps.app.goo.gl" || (host === "goo.gl" && path.startsWith("/maps")) || host.startsWith("maps.google.") || host === "maps.apple.com" || (/^google\.[a-z.]+$/.test(host) && path.startsWith("/maps"))) {
    return "maps";
  }
  if (host === "instagram.com" || host === "instagr.am") return /\/(reels?|tv)\//.test(path) ? "reel" : "instagram";
  if (host === "youtube.com" || host === "youtu.be" || host === "music.youtube.com") return "youtube";
  return "link";
}

/** Chip text: "📍 Maps", "🎬 IG Reel", "▶️ YT Short", "🔗 tripadvisor.in" */
export function sourceLabel(link: string): string {
  const src = ideaSource(link);
  if (src === "maps") return "📍 Maps";
  if (src === "reel") return "🎬 IG Reel";
  if (src === "instagram") return "📸 Instagram";
  if (src === "youtube") return parts(link)?.path.startsWith("/shorts/") ? "▶️ YT Short" : "▶️ YouTube";
  return `🔗 ${parts(link)?.host ?? "Link"}`;
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

const COORD_TEXT = /^-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?$/;

/** Full Google Maps links carry the place name (…/maps/place/Murugan+Idli+Shop/@…) — fills the name for you. */
export function titleFromLink(link: string): string | null {
  if (ideaSource(link) !== "maps") return null;
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  const m = u.pathname.match(/\/maps\/(?:place|search)\/([^/@]+)/);
  const raw = m ? decode(m[1].replace(/\+/g, " ")) : (u.searchParams.get("query") ?? u.searchParams.get("q"));
  const text = raw?.replace(/\s+/g, " ").trim();
  if (!text || COORD_TEXT.test(text)) return null;
  return text.slice(0, 80);
}

const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";
const COORD_PATTERNS = [
  // the place pin itself
  new RegExp(`!3d${NUM}!4d${NUM}`),
  new RegExp(`[?&](?:q|query|ll|destination)=${NUM}(?:,|%2C)\\s*${NUM}`, "i"),
  // the map's centre
  new RegExp(`@${NUM},${NUM}`),
];

/** Pin for the new stop when the Maps link spells it out (short maps.app.goo.gl links don't). */
export function coordsFromLink(link: string): LatLng | null {
  if (ideaSource(link) !== "maps") return null;
  for (const re of COORD_PATTERNS) {
    const m = link.match(re);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/** Most upvoted first; newest first on a tie. */
export function sortIdeas(ideas: Idea[]): Idea[] {
  return [...ideas].sort((a, b) => b.votes.length - a.votes.length || b.createdAt - a.createdAt);
}

export function toggleUpvote(idea: Pick<Idea, "votes">, memberId: string): string[] {
  return idea.votes.includes(memberId) ? idea.votes.filter((v) => v !== memberId) : [...idea.votes, memberId];
}

function normTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function normLink(s: string): string {
  try {
    const u = new URL(cleanLink(s));
    return `${u.hostname.replace(/^(www|m)\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
  } catch {
    return s.trim().toLowerCase();
  }
}

/** Same link, or the same name — so a second paste upvotes instead of duplicating. */
export function findDuplicate(ideas: Idea[], title: string, link: string | null, exceptId?: string): Idea | undefined {
  const t = normTitle(title);
  const l = link ? normLink(link) : null;
  return ideas.find((i) => i.id !== exceptId && ((!!t && normTitle(i.title) === t) || (!!l && !!i.link && normLink(i.link) === l)));
}

/** The day the schedule still shows this idea on (someone may have moved or deleted the stop since). */
export function promotedDay(days: Day[], idea: Pick<Idea, "promoted">): number | null {
  const p = idea.promoted;
  if (!p) return null;
  if (p.kind === "stop") {
    const i = days.findIndex((d) => d.stops.some((s) => s.id === p.stopId));
    return i >= 0 ? i + 1 : null;
  }
  return days[p.day - 1]?.stay === p.value ? p.day : null;
}

/** Starting time in the Promote sheet; the group can change it. */
export function defaultIdeaTime(category: IdeaCategory): string {
  return category === "Food" ? "13:00" : category === "Stop" ? "11:00" : "10:00";
}

/**
 * Promote to Day: a Stay idea becomes that day's stay, anything else a stop at `time`.
 * Promoting again moves it — the same stop (keeping its tickets and photos), or the stay
 * (the old day gets its previous stay back unless someone changed it since).
 */
export function promoteIdea(days: Day[], idea: Idea, day: number, time: string, suggestedBy?: string): { days: Day[]; pin: IdeaPin } {
  let base = days;
  let carry: Stop | undefined;
  const old = idea.promoted;
  if (old?.kind === "stop") {
    carry = days.flatMap((d) => d.stops).find((s) => s.id === old.stopId);
    if (carry) base = days.map((d) => ({ ...d, stops: d.stops.filter((s) => s.id !== old.stopId) }));
  } else if (old?.kind === "stay") {
    base = undoPin(days, old) ?? days;
  }
  const i = day - 1;
  if (idea.category === "Stay") {
    const prev = base[i].stay ?? null;
    return { days: base.map((d, j) => (j === i ? { ...d, stay: idea.title } : d)), pin: { kind: "stay", day, prev, value: idea.title } };
  }
  const t = /^\d{2}:\d{2}$/.test(time) ? time : defaultIdeaTime(idea.category);
  const coords = idea.link ? coordsFromLink(idea.link) : null;
  const stop: Stop = carry
    ? { ...carry, time: t }
    : {
        id: newId(),
        time: t,
        place: idea.title,
        note: suggestedBy ? `Suggested by ${suggestedBy}` : "",
        chips: [{ text: "💡 Group idea", tone: "amber" }],
        ...(coords ? { coords } : {}),
      };
  return { days: base.map((d, j) => (j === i ? { ...d, stops: sortStops([...d.stops, stop]) } : d)), pin: { kind: "stop", day, stopId: stop.id } };
}

/**
 * Renaming a promoted idea renames what it put on the schedule — but only if the
 * schedule still shows the old name. Null when there's nothing to change.
 */
export function retitlePromoted(days: Day[], idea: Idea, title: string): { days: Day[]; pin: IdeaPin } | null {
  const p = idea.promoted;
  if (!p || title === idea.title) return null;
  if (p.kind === "stay") {
    if (days[p.day - 1]?.stay !== p.value) return null;
    return { days: days.map((d, j) => (j === p.day - 1 ? { ...d, stay: title } : d)), pin: { ...p, value: title } };
  }
  if (!days.some((d) => d.stops.some((s) => s.id === p.stopId && s.place === idea.title))) return null;
  return { days: days.map((d) => ({ ...d, stops: d.stops.map((s) => (s.id === p.stopId ? { ...s, place: title } : s)) })), pin: p };
}

const TO_POLL: Record<IdeaCategory, PollCategory> = { Stay: "Stay", Food: "Food", Sightseeing: "Activity", Stop: "Activity" };
const QUESTION: Record<IdeaCategory, string> = {
  Stay: "Which stay should we book?",
  Food: "Where should we eat?",
  Sightseeing: "Which spot should we visit?",
  Stop: "Where should we take a break?",
};

export interface PollDraft {
  question: string;
  category: PollCategory;
  options: { text: string; note: string }[];
  /** Ideas used as options, marked with the poll once it's created */
  ideaIds: string[];
}

/**
 * Make Poll: this idea plus up to 4 rivals from the same category (most upvoted first),
 * skipping ones already on the schedule or in a live poll.
 */
export function pollDraft(idea: Idea, ideas: Idea[], days: Day[], nameOf: (memberId: string) => string, livePollIds: string[] = []): PollDraft {
  const busy = (x: Idea) => promotedDay(days, x) !== null || (!!x.pollId && livePollIds.includes(x.pollId));
  const rivals = sortIdeas(ideas.filter((x) => x.id !== idea.id && x.category === idea.category && !busy(x))).slice(0, 4);
  const picks = [idea, ...rivals];
  const options = picks.map((x) => ({ text: x.title, note: `Idea from ${nameOf(x.memberId)}${x.votes.length ? ` · ${x.votes.length} upvote${x.votes.length === 1 ? "" : "s"}` : ""}` }));
  if (options.length < 2) options.push({ text: "", note: "" });
  return { question: QUESTION[idea.category], category: TO_POLL[idea.category], options, ideaIds: picks.map((x) => x.id) };
}

/** After the poll is saved: the drafted ideas whose name survived as an option (the user may have edited them). */
export function ideasInPoll(poll: Pick<Poll, "options">, ideas: Idea[], ideaIds: string[]): Idea[] {
  const names = new Set(poll.options.map((o) => normTitle(o.text)));
  return ideas.filter((i) => ideaIds.includes(i.id) && names.has(normTitle(i.title)));
}
