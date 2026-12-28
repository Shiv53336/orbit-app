"use client";

import { useRef, useState, type FormEvent } from "react";
import { copyExtras, copyPlan } from "@/lib/agency";
import { PaymentRequired, reserveTrip, tripMade, useEntitlement } from "@/lib/billing";
import { fmtDateRange, toISODate, tripEndISO } from "@/lib/dates";
import { newId } from "@/lib/ids";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import type { AppUser, CollectionMap, CollectionName, Trip, TripAgency } from "@/lib/types";
import { PaywallSheet } from "../screens/PaywallSheet";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { TripCover } from "../ui/TripCover";
import { cn } from "../ui/cn";
import { AgencyInput, EYEBROW } from "./kit";

/** Reads a trip's list once (the lists are live subscriptions everywhere else). */
function readOnce<K extends CollectionName>(tripId: string, name: K): Promise<{ items: CollectionMap[K][]; late: boolean }> {
  return new Promise((resolve) => {
    let done = false;
    let off: (() => void) | undefined;
    const finish = (items: CollectionMap[K][], late = false) => {
      if (done) return;
      done = true;
      resolve({ items, late });
      // The first answer can arrive before listen() returns
      setTimeout(() => off?.(), 0);
    };
    off = repo().listen(tripId, name, (items) => finish(items));
    // A slow connection gets time, and a list that never came is said to be missing (`late`): after six
    // seconds it used to count as empty, and the copy went out without its bookings with no word of it
    setTimeout(() => finish([], true), 20_000);
  });
}

/**
 * The same plan for new dates: stops, bookings to make and checklists come along;
 * travellers, tickets and money don't. Opened from Home ("Copy an earlier trip"),
 * from a finished trip's card, and as "Copy as template" on a trip's Manage tab.
 */
export function CopyTripSheet({ user, stamp, trips, from: initial, onClose }: { user: AppUser; stamp: TripAgency; trips: Trip[]; from?: string; onClose: () => void }) {
  const [from, setFrom] = useState<string>(initial && trips.some((t) => t.id === initial) ? initial : (trips[0]?.id ?? ""));
  const src = trips.find((t) => t.id === from);
  const [name, setName] = useState(src?.name ?? "");
  const [start, setStart] = useState(toISODate(new Date()));
  const [busy, setBusy] = useState(false);
  // A copied trip is a new trip: after the agency's free one, it needs a Big Group Pass
  const [paywall, setPaywall] = useState(false);
  const entitlement = useEntitlement(user.id);
  const form = useRef<HTMLFormElement>(null);

  function pick(t: Trip) {
    setFrom(t.id);
    setName(t.name);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!src || !name.trim() || !start) return;
    setBusy(true);
    try {
      const { days, ids } = copyPlan(src.days);
      const slot = await reserveTrip(user.id, true);
      const created = await repo().createTrip(
        { ...slot, name: name.trim(), startDate: start, dayCount: days.length, travelerNames: [], theme: src.theme, badge: src.badge?.kind === "icon" ? src.badge : undefined, days, destinations: src.destinations, agency: stamp },
        user,
      );
      tripMade(user.id, true);
      if (src.planLanguage) await repo().updateTrip(created.id, { planLanguage: src.planLanguage }, created);
      // The price plan, contacts, hotels and notes come along too (lib/agency.ts copyExtras)
      const extras = copyExtras(src, start);
      if (Object.keys(extras).length) await repo().updateTrip(created.id, extras, created).catch(() => toastError("The price, contacts and hotels could not be copied. Add them on the new trip."));
      const [b, c] = await Promise.all([readOnce(src.id, "bookings"), readOnce(src.id, "checklist")]);
      const [bookings, checklist] = [b.items, c.items];
      if (b.late || c.late) toastError(`${b.late && c.late ? "The bookings and checklists" : b.late ? "The bookings" : "The checklists"} of ${src.name} could not be loaded, so they were not copied. Check your connection and add them on the new trip.`);
      const now = Date.now();
      await Promise.all([
        ...bookings.map((b, i) => repo().add(created.id, "bookings", { ...b, id: newId(), tripId: created.id, stopId: b.stopId ? (ids.get(b.stopId) ?? null) : null, booked: false, status: "open", docId: null, createdAt: now + i, createdBy: user.id })),
        ...checklist.map((c, i) => repo().add(created.id, "checklist", { ...c, id: newId(), tripId: created.id, stopId: c.stopId ? (ids.get(c.stopId) ?? null) : null, done: false, createdAt: now + i, createdBy: user.id })),
      ]);
      toast(`Created “${created.name}” from ${src.name}`);
      onClose();
      navigate({ name: "trip", tripId: created.id, tab: "manage" });
    } catch (err) {
      if (err instanceof PaymentRequired) return setPaywall(true);
      toastError((err as Error).message || "Couldn't copy that trip");
    } finally {
      setBusy(false);
    }
  }

  const stops = (t: Trip) => t.days.reduce((n, d) => n + d.stops.length, 0);

  return (
    <>
    <Sheet
      open
      onClose={onClose}
      title="Copy an earlier trip"
      footer={
        <Button type="submit" form="copy-trip" size="lg" full disabled={!src || !name.trim() || !start} loading={busy}>
          <Icon name="copy" className="w-[18px] h-[18px]" strokeWidth={2.2} />
          Copy trip
        </Button>
      }
    >
      <form ref={form} id="copy-trip" onSubmit={submit} className="space-y-4">
        <div className="space-y-2" role="radiogroup" aria-label="Trip to copy">
          <p className={EYEBROW}>Trip to copy</p>
          {trips.map((t) => {
            const on = t.id === from;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => pick(t)}
                className={cn("press w-full min-h-16 p-2.5 pr-3.5 rounded-2xl border-[1.5px] text-left flex items-center gap-3 transition-colors", on ? "border-navy bg-orbit-50 dark:border-orbit-600" : "border-line bg-card")}
              >
                <TripCover trip={t} className="w-12 h-12 rounded-xl shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block t-body font-semibold text-ink truncate">{t.name}</span>
                  <span className="block t-label text-muted truncate">
                    {fmtDateRange(t.startDate, tripEndISO(t))} · {t.days.length} day{t.days.length === 1 ? "" : "s"}, {stops(t)} stop{stops(t) === 1 ? "" : "s"}
                  </span>
                </span>
                {on && <Icon name="check" className="w-4 h-4 text-orbit-700 shrink-0" strokeWidth={2.6} />}
              </button>
            );
          })}
        </div>
        <AgencyInput id="copy-name" label="Name of the new trip" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <AgencyInput id="copy-start" label="First day" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
        <p className="flex items-start gap-2.5 px-3.5 py-3 rounded-2xl bg-orbit-50 border border-orbit-100 t-label font-semibold text-orbit-700">
          <Icon name="info" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.2} />
          <span>Copies the plan, the bookings to make and the checklists. Travellers, tickets and photos start empty.</span>
        </p>
      </form>
    </Sheet>
    {paywall && (
      <PaywallSheet
        user={user}
        reason="new-trip"
        big
        entitlement={entitlement}
        onClose={() => setPaywall(false)}
        onDone={() => {
          setPaywall(false);
          form.current?.requestSubmit();
        }}
      />
    )}
    </>
  );
}
