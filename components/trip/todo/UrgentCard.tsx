"use client";

import { useEffect, useRef } from "react";
import { Icon } from "../../ui/Icon";
import { useTripData } from "../TripContext";
import { Pic } from "./bits";
import { Face } from "./Who";

/**
 * Something urgent: a red card right under the ticket. A booking is "Mark booked" and can have its ticket attached; a
 * thing on a list is "Mark done". `stamped`: it has just been done, so that is stamped on it, it slides away, and
 * `onGone` gets the room it took up. Undone meanwhile, the card is back at once.
 */
export function UrgentCard({ title, due, sub, art, who, done, stamped, onOpen, onDone, onAttach, onGone }: { title: string; /** "Needed by 9:00 AM" */ due: string; sub: string; art: string | null; who?: string | null; done: "booked" | "done"; stamped: boolean; onOpen: () => void; onDone: () => void; onAttach?: () => void; onGone: (height: number) => void }) {
  const { trip } = useTripData();
  const card = useRef<HTMLElement>(null);
  const stamp = useRef<HTMLSpanElement>(null);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    if (!stamped) return;
    let alive = true;
    let leave: Animation | undefined;
    const done = () => {
      if (alive) gone.current((card.current?.offsetHeight ?? 0) + 14);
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
      if (!alive) return;
      leave = card.current?.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(30px)" }], { duration: 200, easing: "ease-in", fill: "forwards" });
      await leave?.finished;
    })()
      .catch(() => {})
      .finally(done);
    return () => {
      alive = false;
      leave?.cancel();
    };
  }, [stamped]);

  return (
    <article ref={card} className="td-urg">
      <button type="button" onClick={onOpen} className="td-urg-hd">
        <span className="td-pic-who">
          <Pic art={art} />
          <Face trip={trip} id={who} />
        </span>
        <span>
          <em>
            <Icon name="clock" className="w-4 h-4 shrink-0" strokeWidth={2.3} />
            {due}
          </em>
          <b>{title}</b>
          {sub && <small>{sub}</small>}
        </span>
      </button>
      <div className="pp-acts" inert={stamped}>
        <button type="button" onClick={onDone} aria-label={`${title}: mark ${done}`} className="pp-btn td-urg-do">
          <Icon name="check" className="w-5 h-5 shrink-0" strokeWidth={2} />
          Mark {done}
        </button>
        {onAttach && (
          <button type="button" onClick={onAttach} aria-label={`${title}: attach a ticket`} className="pp-btn td-urg-more">
            <Icon name="paperclip" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
            Attach
          </button>
        )}
      </div>
      {stamped && (
        <span ref={stamp} className="td-stamp" aria-hidden>
          {done.toUpperCase()}
        </span>
      )}
    </article>
  );
}
