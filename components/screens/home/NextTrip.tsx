"use client";

import { useRef, useState, type ReactNode } from "react";
import { canEditPlan, sharesBookings } from "@/lib/agency";
import { bookingStatus, statusPatch } from "@/lib/bookings";
import { linesFor, tickLine } from "@/lib/checklist";
import { dayDate, hasDates, ticketDay, tripPhase } from "@/lib/dates";
import { useLoadedCollection } from "@/lib/hooks";
import { firstEmptyDay, plannedWords, prepLines, type PrepLine } from "@/lib/homeTrip";
import { repo } from "@/lib/repo";
import { shareLabel } from "@/lib/share";
import type { AppUser, BookingStatus, Trip } from "@/lib/types";
import { PaperButton, PaperHead, PaperRow, Ticket, useTripPicture } from "../../paper";
import { shareInvite } from "../../trip/actions";
import { PersonPlus } from "../../trip/info/rows";
import { Icon } from "../../ui/Icon";
import { toastError } from "../../ui/Toast";
import { TripHero } from "./TripHero";
import { openTrip } from "./open";

/** The next trip while nothing is live: the days until it, its dates, and the one step that helps it most. */
export function NextTrip({ trip, now, user, greeting, onMenu, onDates, children }: { trip: Trip; now: Date; user: AppUser; greeting: ReactNode; onMenu: () => void; onDates: () => void; children?: ReactNode }) {
  const picture = useTripPicture(trip);
  const phase = tripPhase(trip, now);
  const left = phase.phase === "upcoming" ? phase.inDays : 0;
  const total = trip.days.length;
  const planned = trip.days.filter((d) => d.stops.length).length;
  const empty = canEditPlan(trip, user.id) ? firstEmptyDay(trip) : null;
  const from = ticketDay(dayDate(trip, 1));
  const to = ticketDay(dayDate(trip, total));
  const open = !hasDates(trip);
  const dates = open ? (
    <span>
      <small>Dates</small>
      <b>Not picked yet</b>
    </span>
  ) : (
    <>
      <span>
        <small>From</small>
        <b>{from}</b>
      </span>
      <i aria-hidden />
      <span>
        <small>To</small>
        <b>{to}</b>
      </span>
    </>
  );
  return (
    <>
      <TripHero trip={trip} picture={picture} greeting={greeting} pill="Next trip" sub={open ? "No dates yet" : `${total} ${total === 1 ? "day" : "days"}`} onMenu={onMenu} />
      <Ticket
        label="Next trip"
        stub={
          <div className="pp-acts">
            {/* A trip with nothing in it opens on the plan's own start page (sights to pick, import); otherwise straight on the day that is empty */}
            <PaperButton tone="gold" onClick={() => openTrip(trip, empty && !empty.blank ? { addStopDay: empty.day } : {})}>
              {empty ? `Plan day ${empty.day}` : "Open the plan"}
            </PaperButton>
            <PaperButton onClick={() => void shareInvite(trip)}>
              <PersonPlus />
              {shareLabel("Invite", "Copy invite")}
            </PaperButton>
          </div>
        }
      >
        <div className="hm-count">
          <strong>{open ? total : left}</strong>
          <span>
            {(open ? total : left) === 1 ? "day" : "days"} {open ? "long" : "to go"}
            <small>{plannedWords(planned, total)}</small>
          </span>
        </div>
        {trip.ownerId === user.id ? (
          <button type="button" className="hm-leg" onClick={onDates} aria-label={open ? "No dates yet. Pick dates" : `From ${from} to ${to}. Change dates`}>
            {dates}
            {open && <em>Pick dates</em>}
          </button>
        ) : (
          <div className="hm-leg">{dates}</div>
        )}
      </Ticket>
      {children}
      <BeforeYouGo trip={trip} user={user} />
    </>
  );
}

/** How many lines Home shows; the rest are on the trip's To-do */
const SHOWN = 5;

/**
 * What is still open on the trip's own To-do, bookings first, to tick right here. A line ticked here stays, crossed
 * out, until Home is left, so a wrong tap can be taken back. Nothing shows when the trip has no open to-dos.
 */
function BeforeYouGo({ trip, user }: { trip: Trip; user: AppUser }) {
  const bookings = useLoadedCollection(trip.id, "bookings");
  const checklist = useLoadedCollection(trip.id, "checklist");
  /** Ticked here, with where a booking stood before */
  const [ticked, setTicked] = useState<Record<string, BookingStatus>>({});
  const order = useRef(new Map<string, number>());
  if (!bookings || !checklist) return null;
  // On an agency trip the bookings are the agency's own work list: its clients see the checklists only
  const runs = sharesBookings(trip, user.id);
  const mine = linesFor(trip, checklist, user.id, runs);
  const lines = prepLines(runs ? bookings : [], mine);
  const open = lines.filter((l) => !l.done || l.id in ticked);
  if (!open.length) return null;
  // Ticking a line must not move it
  for (const l of open) if (!order.current.has(l.id)) order.current.set(l.id, order.current.size);
  const shown = [...open].sort((a, b) => order.current.get(a.id)! - order.current.get(b.id)!).slice(0, SHOWN);
  const done = lines.filter((l) => l.done).length;
  const left = lines.length - done;

  function toggle(l: PrepLine) {
    const was = ticked[l.id];
    const booking = bookings!.find((b) => b.id === l.id);
    if (!l.done) setTicked((t) => ({ ...t, [l.id]: booking ? bookingStatus(booking) : "open" }));
    const save = l.kind === "booking" ? repo().update(trip.id, "bookings", l.id, statusPatch(l.done ? (was ?? "open") : "booked")) : tickLine(trip, mine.find((c) => c.id === l.id)!, user.id, !l.done);
    save.catch((e) => toastError(`Couldn't save it: ${(e as Error).message}`));
  }

  return (
    <section className="pp-blk hm-prep" aria-labelledby={`prep-${trip.id}`}>
      <PaperHead id={`prep-${trip.id}`} title="Before you go" side={done === lines.length ? "All done" : `${done} of ${lines.length} done`} />
      <ul className="hm-todo">
        {shown.map((l) => (
          <li key={l.id}>
            <button type="button" aria-pressed={l.done} onClick={() => toggle(l)}>
              <i aria-hidden>
                <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} />
              </i>
              <span dir="auto">{l.text}</span>
              {l.urgent && <b>Urgent</b>}
            </button>
          </li>
        ))}
      </ul>
      {/* The ones ticked just now still stand here, but they are not to do any more */}
      {open.length > shown.length && <PaperRow onClick={() => openTrip(trip, undefined, "todo")}>{left === 1 ? "See the last one on To-do" : `See all ${left} on To-do`}</PaperRow>}
    </section>
  );
}
