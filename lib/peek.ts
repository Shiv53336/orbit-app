import { addDays, fmtSpan, hasDates, parseISODate, toISODate } from "./dates";
import { normalizeCode } from "./ids";
import { peekOf, type InvitePeek } from "./invites";

/** The trip behind an invite, before signing in. null: no such trip. Throws when the server can't be reached. */
export async function peekInvite(code: string): Promise<InvitePeek | null> {
  if (process.env.NEXT_PUBLIC_REPO_PROVIDER === "local") {
    const { repo } = await import("./repo");
    const t = await repo().findTripByCode(normalizeCode(code));
    return t ? peekOf(t) : null;
  }
  const { callFunction } = await import("./cloud");
  return (await callFunction<{ peek: InvitePeek | null }>("invite", { op: "peek", code: normalizeCode(code) }, 12_000)).peek;
}

/** "3 to 5 April", as on Home; "4 days, dates to pick" for a trip without dates */
export function peekDates(p: InvitePeek): string {
  if (!hasDates(p)) return `${p.dayCount} ${p.dayCount === 1 ? "day" : "days"}, dates to pick`;
  return fmtSpan(p.startDate, toISODate(addDays(parseISODate(p.startDate), Math.max(0, p.dayCount - 1))));
}

/** "Asha, Rohan and 3 others are going" */
export function peekPeople(p: InvitePeek): string {
  if (p.agency) return `Organised by ${p.agency}`;
  const [a, b] = p.people;
  if (!a) return "";
  if (p.peopleCount === 1) return `${a} invited you`;
  const rest = p.peopleCount - 2;
  return rest > 0 ? `${a}, ${b} and ${rest} other${rest === 1 ? "" : "s"} are going` : `${a} and ${b} are going`;
}
