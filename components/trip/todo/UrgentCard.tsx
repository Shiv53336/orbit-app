"use client";

import { useEffect, useRef } from "react";
import { bookingStatus } from "@/lib/bookings";
import { useNow } from "@/lib/hooks";
import type { PlacePhoto } from "@/lib/placePhoto";
import type { StopAt } from "@/lib/soon";
import { VAULT_STYLE } from "@/lib/theme";
import { neededBy } from "@/lib/todo";
import type { Booking } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { shortPlace } from "../placeName";
import { useTripData } from "../TripContext";
import { Pic } from "./bits";

/**
 * An urgent booking: a red card right under the ticket. `stamped`: it has just been booked, so BOOKED is stamped on
 * it, it slides away, and `onGone` gets the room it took up.
 */
export function UrgentCard({ booking: b, at, photo, stamped, onOpen, onBooked, onAttach, onGone }: { booking: Booking; at?: StopAt; photo?: PlacePhoto; stamped: boolean; onOpen: () => void; onBooked: () => void; onAttach: () => void; onGone: (height: number) => void }) {
  const { trip } = useTripData();
  const now = useNow(60_000);
  const card = useRef<HTMLElement>(null);
  const stamp = useRef<HTMLSpanElement>(null);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    if (!stamped) return;
    let alive = true;
    let leave: Animation | undefined;
    const done = () => {
      if (!alive) return;
      gone.current((card.current?.offsetHeight ?? 0) + 14);
      // Undone while it was leaving: the same card is still here, so it shows again
      requestAnimationFrame(() => leave?.cancel());
    };
    void (async () => {
      try {
        navigator.vibrate?.(20);
      } catch {
        /* no vibration here */
      }
      await stamp.current?.animate(
        [
          { transform: "rotate(2deg) scale(2.2)", opacity: 0 },
          { transform: "rotate(-9deg) scale(.94)", opacity: 1, offset: 0.75 },
          { transform: "rotate(-9deg)", opacity: 1 },
        ],
        { duration: 240, easing: "cubic-bezier(.5,0,.9,.5)" },
      ).finished;
      await new Promise((r) => setTimeout(r, 480));
      leave = card.current?.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(30px)" }], { duration: 200, easing: "ease-in", fill: "forwards" });
      await leave?.finished;
    })()
      .catch(() => {})
      .finally(done);
    return () => {
      alive = false;
    };
  }, [stamped]);

  const place = at ? shortPlace(at.stop.place) : "";
  const started = bookingStatus(b) === "progress";
  return (
    <article ref={card} className="td-urg">
      <button type="button" onClick={onOpen} className="td-urg-hd">
        <Pic photo={photo} icon={VAULT_STYLE[b.category]?.icon ?? "ticket"} />
        <span>
          <em>
            <Icon name="clock" className="w-4 h-4 shrink-0" strokeWidth={2.3} />
            {neededBy(trip, at, now)}
          </em>
          <b>{b.title}</b>
          {(place || started) && <small>{place && started ? `${place}, in progress` : place || "In progress"}</small>}
        </span>
      </button>
      <div className="pp-acts" inert={stamped}>
        <button type="button" onClick={onBooked} aria-label={`${b.title}: mark booked`} className="pp-btn td-urg-do">
          <Icon name="check" className="w-5 h-5 shrink-0" strokeWidth={2} />
          Mark booked
        </button>
        <button type="button" onClick={onAttach} aria-label={`${b.title}: attach a ticket`} className="pp-btn td-urg-more">
          <Icon name="paperclip" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          Attach
        </button>
      </div>
      {stamped && (
        <span ref={stamp} className="td-stamp" aria-hidden>
          BOOKED
        </span>
      )}
    </article>
  );
}
