"use client";

import { useState, useSyncExternalStore } from "react";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { InviteScreen } from "./InviteScreen";
import { useTripData } from "./TripContext";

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
  const names = fresh.map((m) => m.name.split(/\s+/)[0]);
  const title = names.length ? `${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]} joined` : "Invite your group";
  const seats = Math.max(0, 4 - joined.length);

  return (
    <section aria-labelledby={`invite-${trip.id}`} className="relative bg-card rounded-2xl border border-line shadow-xs p-4 space-y-4">
      <div className="pr-8">
        <h2 id={`invite-${trip.id}`} className="t-title text-ink">
          {title}
        </h2>
        <p className="t-label font-medium text-muted mt-1">{names.length ? "They can see the plan now. Invite the rest of your group." : "Everyone sees the same plan, photos and expenses."}</p>
      </div>
      <div className="flex items-center gap-2" aria-hidden>
        {joined.map((m) => (
          <Avatar key={m.id} member={m} className="w-10 h-10 t-label animate-pop" />
        ))}
        {Array.from({ length: seats }, (_, k) => (
          <span key={k} className="w-10 h-10 rounded-full border-[1.5px] border-dashed border-control text-muted flex items-center justify-center">
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.4} />
          </span>
        ))}
      </div>
      <button
        type="button"
        onClick={() => {
          setBefore(joined.map((m) => m.id));
          setOpen(true);
        }}
        className={buttonCls({ variant: "primary", size: "md", full: true })}
      >
        <Icon name="qr" className="w-4 h-4" strokeWidth={2.2} />
        {names.length ? "Invite more" : "Invite with QR or link"}
      </button>
      <button type="button" onClick={dismiss} aria-label="Hide the invite card" className="absolute top-2 right-2 w-11 h-11 rounded-full text-muted hover:text-ink hover:bg-well flex items-center justify-center transition">
        <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
      </button>
      {open && <InviteScreen trip={trip} onClose={() => setOpen(false)} />}
    </section>
  );
}
