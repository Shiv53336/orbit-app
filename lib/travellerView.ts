import type { Member, TripDoc } from "./types";

/**
 * The words on a traveller's own rows, on a trip an agency runs (components/agency/AgencyBanner.tsx), and whose rows
 * the agency looks at with "See it as a traveller".
 */

/** The papers of the trip this traveller has: what is for everyone and what is for them. `own`: also what they keep for themselves. */
export function papersOf<D extends Pick<TripDoc, "forMemberId" | "visibility">>(docs: D[], memberId: string, own: boolean): D[] {
  return docs.filter((d) => (d.visibility === "private" ? own : !d.forMemberId || d.forMemberId === memberId));
}

const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * "3 tickets". A ticket with only its number and no file is a ticket too. `coming`: before the trip
 * a traveller with none is told who will add them. null: nothing to say.
 */
export function papersRow(papers: Pick<TripDoc, "category">[], agency: string, coming: boolean): { title: string; text: string; open: boolean } | null {
  const tickets = papers.filter((d) => d.category === "Tickets & Darshan").length;
  const others = papers.length - tickets;
  if (tickets) return { title: many(tickets, "ticket"), text: others ? `And ${many(others, "other paper")}` : "In your Vault", open: true };
  if (coming) return { title: "Tickets", text: `${agency} will add them here${others ? `. ${many(others, "other paper")} in your Vault` : ""}`, open: others > 0 };
  return others ? { title: many(others, "paper"), text: "In your Vault", open: true } : null;
}

/** "Sign the safety form" for "Safety form"; a title that is not called a form is kept as the agency wrote it. */
export function signWords(title: string): string {
  // "Risk form" reads on in lower case; "GOA form" and "Dr. Rao's form" keep their capitals
  const low = /^\p{Lu}\p{Ll}+(?=\s\p{Ll})/u.test(title) ? title[0].toLowerCase() + title.slice(1) : title;
  return /\bform$/i.test(title.trim()) ? `Sign the ${low}` : `Sign: ${title}`;
}

/** Whose rows to show first: a traveller who is in the app, since the others see nothing yet. null when nobody has joined. */
export function seenAs(people: Member[], picked: string | null): Member | null {
  const joined = people.filter((m) => m.userId);
  return joined.find((m) => m.id === picked) ?? joined[0] ?? null;
}
