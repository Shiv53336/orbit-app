/**
 * What travellers answered after an agency trip, worked out for the Feedback page: who answered, who can still be
 * asked, how the stars fell, and the messages that go out. For the agency and its tour leaders only: a traveller's
 * phone never holds anyone else's answers (lib/agencyPrivate.ts).
 */
import { FEEDBACK_QUESTIONS, guests, signOff, type FeedbackKey } from "./agency";
import { addDays, parseISODate, toISODate, tripEndISO } from "./dates";
import { dropTitles, greetName } from "./names";
import { csvCell } from "./pay/export";
import type { Member, Trip, TripFeedback } from "./types";

/** Days after the last one in which travellers can still answer: feedbackOpen() in lib/agency.ts */
export const ANSWER_DAYS = 14;
/** This many stars or fewer is a traveller to read and answer first */
export const LOW = 3;

export interface Answer {
  member: Member;
  f: TripFeedback;
  /** "Asha"; "Asha K." when another Asha is on the trip; "Asha Kulkarni" when that is not enough. For the agency's eyes only: publicName() is what may leave the app */
  who: string;
}

export interface Answers {
  /** Newest first */
  list: Answer[];
  /** Travellers in the app who have not answered: the ones who can be asked */
  waiting: Member[];
  /** Travellers with no account yet: the form is in the app, so they can't answer */
  noApp: Member[];
}

type FeedbackTrip = Pick<Trip, "members" | "agency" | "ownerId" | "feedback">;

export function answersOf(trip: FeedbackTrip): Answers {
  const people = guests(trip);
  const got = people.flatMap((member) => {
    const f = trip.feedback?.[member.id];
    return f && f.overall > 0 ? [{ member, f }] : [];
  });
  const names = callNames(people);
  const has = new Set(got.map((a) => a.member.id));
  return {
    list: got.map((a) => ({ ...a, who: names.get(a.member.id)! })).sort((a, b) => b.f.at - a.f.at),
    waiting: people.filter((m) => m.userId && !has.has(m.id)),
    noApp: people.filter((m) => !m.userId && !has.has(m.id)),
  };
}

/** The tour leaders who are on the trip in the app */
export function leadersOf(trip: Pick<Trip, "members" | "agency">): Member[] {
  return (trip.agency?.leaders ?? []).flatMap((uid) => trip.members.find((m) => m.userId === uid) ?? []);
}

/**
 * What to call each of these people so that no two are mixed up: the first name; with the last name's letter where
 * two share it; the whole name where even that is the same.
 */
export function callNames(people: Member[]): Map<string, string> {
  const first = people.map((m) => greetName(m.name));
  const short = people.map((m, i) => {
    const last = m.name.trim().split(/\s+/).at(-1) ?? "";
    return last && last !== first[i] ? `${first[i]} ${last[0].toUpperCase()}.` : first[i];
  });
  const count = (all: string[]) => {
    const n = new Map<string, number>();
    for (const x of all) n.set(x.toLowerCase(), (n.get(x.toLowerCase()) ?? 0) + 1);
    return (x: string) => n.get(x.toLowerCase()) ?? 0;
  };
  const firsts = count(first);
  const shorts = count(short);
  return new Map(people.map((m, i) => [m.id, firsts(first[i]) < 2 ? first[i] : shorts(short[i]) < 2 ? short[i] : m.name.trim().split(/\s+/).join(" ")]));
}

/** The last day a traveller can answer, as YYYY-MM-DD. */
export function lastAnswerDay(trip: Pick<Trip, "startDate" | "days">): string {
  return toISODate(addDays(parseISODate(tripEndISO(trip)), ANSWER_DAYS));
}

/** How the stars fell for one question, five first. People who left it empty are not in it. */
export function spread(list: Answer[], key: FeedbackKey): { stars: number; count: number }[] {
  return [5, 4, 3, 2, 1].map((stars) => ({ stars, count: list.filter((a) => a.f[key] === stars).length }));
}

/** Who gave this question three stars or fewer */
export function lowOn(list: Answer[], key: FeedbackKey): Answer[] {
  return list.filter((a) => a.f[key] > 0 && a.f[key] <= LOW);
}

/** Something on this answer went wrong for them, whatever they gave the trip as a whole */
export function hasLow(f: TripFeedback): boolean {
  return FEEDBACK_QUESTIONS.some((q) => f[q.key] > 0 && f[q.key] <= LOW);
}

/**
 * The words worth showing to others: the most stars for the trip, then for the stay, the food and the leader
 * together ("Food could be hotter" also comes with five stars for the trip), then the newest. Nobody who rated
 * anything three or lower is ever offered. null when there are none.
 */
export function bestReview(list: Answer[]): Answer | null {
  const rest = (f: TripFeedback) => f.stay + f.food + f.leader;
  return list.filter((a) => a.f.text.trim() && !hasLow(a.f)).sort((a, b) => b.f.overall - a.f.overall || rest(b.f) - rest(a.f) || b.f.at - a.f.at)[0] ?? null;
}

/**
 * The only name that leaves the app with someone's words: a first name, never a last name. A name that can't be cut
 * safely ("S. Kumar", "Dr. Whitfield") becomes "A traveller".
 */
export function publicName(name: string): string {
  const full = name.trim().split(/\s+/).join(" ");
  const call = greetName(full);
  if (call !== full) return call;
  return !full.includes(" ") && dropTitles(full) === full && full ? full : "A traveller";
}

/** One traveller's words, ready to post. */
export function reviewText(trip: Pick<Trip, "name" | "agency">, a: Pick<Answer, "member" | "f">): string {
  return [`“${a.f.text.trim()}”`, `${publicName(a.member.name)}, ${trip.name}, ${a.f.overall} of 5 stars`, ...(trip.agency?.name ? [trip.agency.name] : [])].join("\n");
}

/** To one traveller, or to the group when `name` is left out: please rate the trip. */
export function askText(trip: Pick<Trip, "name" | "agency">, name?: string): string {
  return `${name ? `Hi ${greetName(name)}, how` : "How"} was ${trip.name}? Open the trip in the Orbit app and tap “Rate the trip”. It takes a minute and helps us plan the next one.${trip.agency?.name ? `\n\n${trip.agency.name}` : ""}`;
}

/** The start of an answer to a traveller; whoever runs the trip finishes it in the chat. */
export function replyText(trip: Pick<Trip, "name" | "agency">, a: Pick<Answer, "member" | "f">): string {
  const hi = `Hi ${greetName(a.member.name)}, thank you for`;
  return `${hasLow(a.f) ? `${hi} telling us about ${trip.name}. We are sorry it was not all good, and we would like to hear more.` : `${hi} rating ${trip.name}. We are glad you came.`}${signOff(trip)}`;
}

/** May we show your words to others? The app promised the traveller that only the agency reads them. */
export function mayWeText(trip: Pick<Trip, "name" | "agency">, a: Pick<Answer, "member" | "f">): string {
  return `Hi ${greetName(a.member.name)}, thank you for your words about ${trip.name}:\n\n“${a.f.text.trim()}”\n\nMay we show them to other travellers, with your first name only?${signOff(trip)}`;
}

/** Every answer as a spreadsheet file (CSV), newest first. */
export function feedbackCsv(trip: FeedbackTrip & Pick<Trip, "name">): string {
  const row = (cells: (string | number)[]) => cells.map(csvCell).join(",");
  const lines = [row(["Traveller", ...FEEDBACK_QUESTIONS.map((q) => q.label), "In their words", "Date"]), ...answersOf(trip).list.map((a) => row([a.member.name, ...FEEDBACK_QUESTIONS.map((q) => a.f[q.key] || ""), a.f.text.trim(), toISODate(new Date(a.f.at))]))];
  // The mark at the front makes a spreadsheet read names in any script correctly
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
