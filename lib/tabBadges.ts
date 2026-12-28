import type { Booking, Member, Photo } from "./types";
import { isUrgent } from "./todo";

/** What a bottom tab shows: a number, a dot, or nothing; `say` is what screen readers hear. */
export interface TabBadge {
  count?: number;
  dot?: boolean;
  say: string;
}

/**
 * One "needs you" signal per tab (UX-30). Only To-do shows a number: the urgent bookings that still have to
 * be made, which are the red cards on that tab. Everything else to book waits inside the tab without nagging.
 * Photos shows a dot when someone else's photos need a day; your own are a card inside the tab. Vault shows
 * nothing: its "no ticket here" cards stay inside the tab.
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
  bookings: Pick<Booking, "booked" | "status" | "tag">[];
}): { todo: TabBadge | null; photos: TabBadge | null } {
  const urgent = bookings.filter(isUrgent).length;
  const fromOthers = new Set(photos.filter((p) => p.day === null && p.uploaderMemberId !== meMemberId).map((p) => p.uploaderMemberId));
  const firstName = (id: string) => members.find((m) => m.id === id)?.name.trim().split(/\s+/)[0];
  const only = fromOthers.size === 1 ? firstName([...fromOthers][0]) : undefined;
  return {
    todo: urgent ? { count: urgent, say: `${urgent} urgent ${urgent === 1 ? "booking" : "bookings"} to make` } : null,
    photos: fromOthers.size ? { dot: true, say: only ? `${only}'s photos need a day` : "Photos from others need a day" } : null,
  };
}
