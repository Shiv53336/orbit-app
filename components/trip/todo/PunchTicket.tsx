"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { percentDone, punchMarks } from "@/lib/todo";
import { PaperButton, Ticket } from "../../paper";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";

/**
 * The To-do ticket is a punch card: one mark per task, and a finished task is a hole through it.
 * `mine` is set by the screen when this person finishes something, so only their own tap punches with a bounce;
 * what others finish just shows.
 */
export function PunchTicket({ total, done, urgent, mine, listOnly }: { total: number; done: number; urgent: number; mine: RefObject<boolean>; /** This person sees no bookings (an agency's traveller), so nothing is said about them */ listOnly?: boolean }) {
  const marks = punchMarks({ total, done, urgent });
  const card = useRef<HTMLDivElement>(null);
  const before = useRef(done);
  useEffect(() => {
    const more = done > before.current;
    before.current = done;
    if (!more || !mine.current) return;
    mine.current = false;
    if (reducedMotion()) return;
    const hole = [...(card.current?.querySelectorAll<HTMLElement>(".td-hole") ?? [])].at(-1);
    if (!hole?.animate) return;
    const disc = document.createElement("b");
    hole.append(disc);
    try {
      navigator.vibrate?.(12);
    } catch {
      /* no vibration here */
    }
    hole.animate([{ transform: "scale(1)" }, { transform: "scale(1.32)" }, { transform: "scale(1)" }], { duration: 260, easing: "ease-out" });
    disc.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: "translate(5px,-9px) rotate(40deg)", opacity: 1, offset: 0.25 },
        { transform: "translate(20px,96px) rotate(300deg)", opacity: 0 },
      ],
      { duration: 640, easing: "cubic-bezier(.4,0,.8,.6)" },
    ).onfinish = () => disc.remove();
  }, [done, mine]);

  // More marks than fit on one row are shared out over the rows, so none is left alone on the last
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const share = () => {
      const mark = el.firstElementChild as HTMLElement | null;
      if (!mark || marks.length < 6) return el.style.removeProperty("--cols");
      const room = el.clientWidth - 8;
      const fit = Math.max(1, Math.floor(room / (mark.offsetWidth + 6)));
      el.style.setProperty("--cols", String(Math.ceil(marks.length / Math.ceil(marks.length / fit))));
    };
    share();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(share);
    ro.observe(el);
    return () => ro.disconnect();
  }, [marks.length]);

  const all = done === total;
  const pct = percentDone({ total, done });
  return (
    <Ticket
      label="How far along"
      live
      className="td-ticket"
      stub={
        <div ref={card} role="img" aria-label={`Punch card, ${done} of ${total} punched`} className={cn("td-marks", marks.length < 5 && "td-marks-few", marks.length > 5 && "td-marks-many", marks.length > 33 && "td-marks-small")}>
          {marks.map((m, i) => (
            <i key={i} className={m === "hole" ? "td-hole" : m === "urgent" ? "td-red" : undefined} />
          ))}
        </div>
      }
    >
      <div>
        <h2 className="pp-tk-title">{all ? (listOnly ? "Your list is done" : "Ready to go") : `${done} of ${total} done`}</h2>
        <p className="pp-note">{all ? (listOnly ? "The agency looks after the bookings." : "Booked, packed and in hand.") : urgent ? `${urgent} ${urgent === 1 ? "is" : "are"} urgent` : "Nothing urgent"}</p>
      </div>
      <div className="td-ring" style={{ "--v": `${pct}%` } as React.CSSProperties} aria-hidden>
        {pct}%
      </div>
    </Ticket>
  );
}

/** Nothing on the list yet: what this tab is for, and its first step. Once the trip is over there is none. */
export function StartTicket({ note, onAdd, over }: { note: string; onAdd: () => void; over?: boolean }) {
  if (over)
    return (
      <Ticket label="This trip is over" className="td-start">
        <h2 className="pp-tk-title">This trip is over</h2>
        <p className="pp-note">Nothing was put on its list.</p>
      </Ticket>
    );
  return (
    <Ticket
      label="Start your list"
      className="td-start"
      stub={
        <PaperButton tone="gold" onClick={onAdd} className="w-full">
          <Icon name="plus" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          Add the first one
        </PaperButton>
      }
    >
      <h2 className="pp-tk-title">Start your list</h2>
      <p className="pp-note">{note}</p>
    </Ticket>
  );
}
