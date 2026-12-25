import { leftToBook } from "./bookings";
import type { Booking, Member, Photo } from "./types";

/** What a bottom tab shows: a number, a dot, or nothing; `say` is what screen readers hear. */
export interface TabBadge {
  count?: number;
  dot?: boolean;
  say: string;
}

/**
 * One "needs you" signal per tab (UX-30). Only To-do shows a number (bookings to make).
 * Photos shows a dot when someone else's photos need a day; your own are a card inside the
 * tab. Vault shows nothing: a booking without a ticket is already counted in To-do, and
 * Vault's "needs a ticket" card stays inside the tab.
 */
export function tabBadges({
  meMemberId,
  members,
  photos,
  bookings,
}: {
  meMemberId: string;
  members: Pick<Member, "id" | "name">[];
  photos: Pick<Photo, "day" | "uploaderMemberId">[];
  bookings: Pick<Booking, "booked" | "tag">[];
}): { todo: TabBadge | null; photos: TabBadge | null } {
  const toBook = leftToBook(bookings as Booking[]).length;
  const fromOthers = new Set(photos.filter((p) => p.day === null && p.uploaderMemberId !== meMemberId).map((p) => p.uploaderMemberId));
  const firstName = (id: string) => members.find((m) => m.id === id)?.name.trim().split(/\s+/)[0];
  const only = fromOthers.size === 1 ? firstName([...fromOthers][0]) : undefined;
  return {
    todo: toBook ? { count: toBook, say: `${toBook} booking${toBook === 1 ? "" : "s"} to make` } : null,
    photos: fromOthers.size ? { dot: true, say: only ? `${only}'s photos need a day` : "Photos from others need a day" } : null,
  };
}
