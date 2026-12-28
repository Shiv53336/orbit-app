"use client";

import { useRef, useState } from "react";
import { bookingStatus, statusPatch } from "@/lib/bookings";
import { dayDate, fmtMonthDay } from "@/lib/dates";
import { dayOfStop } from "@/lib/ops";
import { repo } from "@/lib/repo";
import type { Booking } from "@/lib/types";
import { guests } from "@/lib/agency";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { reducedMotion } from "../../ui/motion";
import { toast, toastError } from "../../ui/Toast";
import { drawing, many, type Drawing } from "./bits";

/** The drawing that fits what has to be booked */
function pictureOf(b: Booking): Drawing {
  if (/\b(train|rail|express)\b/i.test(b.title)) return "s-train";
  if (/\b(bus|coach|car|cab|taxi|jeep|van)\b/i.test(b.title)) return "m-bus";
  if (b.category === "Hotels & Stays") return "m-room";
  return "m-tkt";
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One booking that can't wait, in red: mark it booked, or attach the ticket. The others are a tap away on To-do. */
export function UrgentCard({ booking, more, onAttach, onMore }: { booking: Booking; /** How many other urgent ones there are */ more: number; onAttach: () => void; onMore: () => void }) {
  const { trip } = useTripData();
  const root = useRef<HTMLElement>(null);
  const stamp = useRef<HTMLSpanElement>(null);
  const [booked, setBooked] = useState(false);
  const day = dayOfStop(trip, booking.stopId);
  const people = guests(trip).length;

  /** The stamp comes down, the card folds away, and only then is it saved: there is nothing to look at after that. */
  async function markBooked() {
    setBooked(true);
    const was = statusPatch(bookingStatus(booking));
    try {
      if (!reducedMotion()) {
        await wait(30);
        stamp.current?.animate(
          [
            { transform: "scale(2.2) rotate(4deg)", opacity: 0 },
            { transform: "scale(.94) rotate(-9deg)", opacity: 1, offset: 0.7 },
            { transform: "rotate(-9deg)", opacity: 1 },
          ],
          { duration: 300, easing: "cubic-bezier(.4,0,.6,1)" },
        );
        await wait(820);
        await root.current
          ?.animate(
            [
              { opacity: 1, transform: "none" },
              { opacity: 0, transform: "translateY(-10px) scale(.98)" },
            ],
            { duration: 220, easing: "ease-in", fill: "forwards" },
          )
          .finished.catch(() => undefined);
      }
      await repo().update(trip.id, "bookings", booking.id, statusPatch("booked"));
      toast(`${booking.title} is booked`, {
        label: "Undo",
        run: () =>
          void repo()
            .update(trip.id, "bookings", booking.id, was)
            .catch((e: Error) => toastError(e.message || "Couldn't undo it")),
      });
    } catch (e) {
      root.current?.getAnimations().forEach((a) => a.cancel());
      setBooked(false);
      toastError((e as Error).message || "Couldn't save the booking");
    }
  }

  return (
    <section ref={root} className="mg-urg" aria-label={`Urgent booking: ${booking.title}`}>
      <button type="button" onClick={onMore} className="mg-urg-h" aria-label={`${booking.title}, urgent. Open it on To-do`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={drawing(pictureOf(booking))} alt="" width={62} height={62} draggable={false} />
        <span>
          <em>
            <Icon name="clock" className="w-4 h-4" strokeWidth={2.3} />
            {day ? `Needed for ${fmtMonthDay(dayDate(trip, day))}` : "Urgent"}
          </em>
          <b>{booking.title}</b>
          <small>{[booking.status === "progress" ? "In progress" : "To book", people ? many(people, "traveller") : ""].filter(Boolean).join(", ")}</small>
        </span>
      </button>
      <div className="pp-acts">
        <button type="button" className="pp-btn mg-urg-w" disabled={booked} onClick={() => void markBooked()}>
          <Icon name="check" className="w-5 h-5" strokeWidth={2} />
          Mark booked
        </button>
        <button type="button" className="pp-btn mg-urg-g" disabled={booked} onClick={onAttach}>
          <Icon name="paperclip" className="w-5 h-5" strokeWidth={1.9} />
          Attach
        </button>
      </div>
      {more > 0 && (
        <button type="button" onClick={onMore} className="mg-urg-more">
          {more === 1 ? "1 more urgent booking" : `${more} more urgent bookings`}
        </button>
      )}
      {booked && (
        <span ref={stamp} className="mg-stamp" aria-hidden>
          BOOKED
        </span>
      )}
    </section>
  );
}
