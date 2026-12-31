"use client";

import { useState, useSyncExternalStore } from "react";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { PaperButton } from "../paper";
import { InviteScreen } from "./InviteScreen";
import { useTripData } from "./TripContext";

/** Faces that stand in one row on a 360 px phone, "+6" among them */
const FACES = 6;

/**
 * Top of the Plan while nobody else has joined the trip: the group's faces so far
 * (empty seats to fill) and one button to the QR / link invite screen. After that
 * screen closes it shows who joined. Hidden once the group is in, or when closed.
 */
export function InviteGroupCard() {
  const { trip } = useTripData();
  const [open, setOpen] = useState(false);
  /** Members when the invite screen was last opened: the card then says who came in since */
  const [before, setBefore] = useState<string[] | null>(null);
  const dismissed = useSyncExternalStore(
    subscribePrefs,
    () => !!getPrefs().inviteCardDismissed?.[trip.id],
    () => true,
  );
  const joined = trip.members.filter((m) => m.userId);
  const fresh = before ? joined.filter((m) => !before.includes(m.id)) : [];
  if (dismissed || (joined.length > 1 && !before)) return open ? <InviteScreen trip={trip} onClose={() => setOpen(false)} /> : null;

  function dismiss() {
    setPrefs({ inviteCardDismissed: { ...getPrefs().inviteCardDismissed, [trip.id]: true } });
  }
  function invite() {
    setBefore(joined.map((m) => m.id));
    setOpen(true);
  }
  const names = fresh.map((m) => m.name.split(/\s+/)[0]);
  // Up to three by name; of more, the first two and how many came with them
  const said = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names;
  const title = said.length ? `${said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : said[0]} joined` : "Invite your group";
  const seats = Math.max(0, 4 - joined.length);
  // One row of faces on the narrowest phone, the newest among them
  const faces = joined.length > FACES ? [...joined.filter((m) => !fresh.includes(m)), ...fresh].slice(0, FACES - 1) : joined;

  return (
    <section aria-labelledby={`invite-${trip.id}`} className="pp-card relative p-4 space-y-4">
      <div className="pr-8">
        <h2 id={`invite-${trip.id}`} className="t-title font-extrabold text-ink">
          {title}
        </h2>
        <p className="pl-p mt-1">{names.length ? "They can see the plan now. Invite the rest of your group." : "Everyone sees the same plan, photos and expenses."}</p>
      </div>
      {/* The empty seats are places to fill: a tap on the row invites, as the button does */}
      <button type="button" onClick={invite} aria-label={`${joined.length} in the group. Invite someone`} className="flex flex-wrap items-center gap-2 min-h-11 max-w-full text-left">
        {faces.map((m) => (
          <Avatar key={m.id} member={m} className="w-10 h-10 t-label animate-pop" />
        ))}
        {joined.length > faces.length && <span className="min-w-10 h-10 px-1.5 rounded-full bg-well text-ink t-label font-bold flex items-center justify-center">+{joined.length - faces.length}</span>}
        {Array.from({ length: seats }, (_, k) => (
          <span key={k} className="w-10 h-10 rounded-full border-[1.5px] border-dashed border-control text-muted flex items-center justify-center">
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.4} />
          </span>
        ))}
      </button>
      <PaperButton
        tone="navy"
        icon="qr"
        data-tip="invite"
        className="w-full"
        onClick={invite}
      >
        {names.length ? "Invite more" : "Invite with QR or link"}
      </PaperButton>
      <button type="button" onClick={dismiss} aria-label="Hide the invite card" className="absolute top-2 right-2 w-11 h-11 rounded-full text-muted hover:text-ink hover:bg-well flex items-center justify-center transition">
        <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
      </button>
      {open && <InviteScreen trip={trip} onClose={() => setOpen(false)} />}
    </section>
  );
}
