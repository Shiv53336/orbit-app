"use client";

import { useEffect, useRef } from "react";
import { hasDates, parseISODate, ticketDay, tripEndISO } from "@/lib/dates";
import { sightsLine } from "@/lib/newTrip";
import { shareLabel } from "@/lib/share";
import type { Trip } from "@/lib/types";
import { Facts, PaperButton, Ticket } from "../../paper";
import { shareInvite } from "../../trip/actions";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import { Stamps } from "./pieces";

/** The finished ticket: stamped, with the plan and the invite one tap away. */
export function TripReady({ trip, pictures, spread, onOpen, onHome }: { trip: Trip; pictures: string[][]; /** Orbit spread the sights over the days; else they wait to be moved */ spread: boolean; onOpen: () => void; onHome: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    if (reducedMotion()) return;
    navigator.vibrate?.([0, 430, 30]);
    const q = (s: string) => box.current?.querySelector(s);
    q(".pp-tk")?.animate?.([{ transform: "translateY(70px) scale(.94)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" });
    q(".nt-postmark")?.animate?.([{ transform: "scale(2.1) rotate(9deg)", opacity: 0 }, { transform: "scale(.95)", opacity: 1, offset: 0.72 }, { transform: "none", opacity: 0.88 }], { duration: 280, delay: 560, fill: "backwards", easing: "cubic-bezier(.5,0,.9,.5)" });
    q(".nt-stamps")?.animate?.([{ transform: "none" }, { transform: "translateY(3px)" }, { transform: "none" }], { duration: 180, delay: 770 });
  }, []);
  const made = new Date(trip.createdAt);
  // Everything here is read from the trip as it was saved
  const places = (trip.destinations ?? []).map((d) => d.name);
  const towns = new Set(places).size;
  const sights = trip.days.reduce((n, d) => n + d.stops.length, 0);
  return (
    <div className="nt-ready" ref={box}>
      <div>
        <h2 id="nt-title" data-page-head tabIndex={-1}>
          Your trip is ready
        </h2>
        <p>{sightsLine(trip.days, spread)}</p>
        <Ticket
          label={trip.name}
          stub={
            <Facts
              items={[
                { label: "Days", value: trip.days.length },
                ...(places.length ? [{ label: "Places", value: towns }] : []),
                { label: "Sights", value: sights },
              ]}
            />
          }
        >
          <div className="nt-ready-head">
            <div>
              <h3>{trip.name}</h3>
              {places.length > 0 && <p className="pp-note">{places.join(", ")}</p>}
            </div>
            <Stamps pictures={pictures} big>
              <svg className={cn("nt-postmark", (pictures.length > 2 || places.join(", ").length > 22 || trip.name.length > 28) && "nt-postmark-in")} viewBox="0 0 150 82" fill="none" stroke="currentColor" aria-hidden>
                <circle cx="41" cy="41" r="37" strokeWidth="3" />
                <circle cx="41" cy="41" r="26" strokeWidth="1.8" />
                <g fill="currentColor" stroke="none" fontFamily="inherit" fontWeight="800" textAnchor="middle">
                  <text x="41" y="39" fontSize="13">
                    {`${made.getDate()} ${made.toLocaleDateString("en-US", { month: "short" }).toUpperCase()}`}
                  </text>
                  <text x="41" y="53" fontSize="13">
                    {made.getFullYear()}
                  </text>
                </g>
                {[18, 33, 48, 63].map((y) => (
                  <path key={y} d={`M80 ${y}q9 -8 18 0t18 0t18 0t14 -1`} strokeWidth="3" />
                ))}
              </svg>
            </Stamps>
          </div>
          <div className="nt-leg">
            {hasDates(trip) ? (
              <>
                <div>
                  <span>From</span>
                  <b>{ticketDay(parseISODate(trip.startDate))}</b>
                </div>
                <hr aria-hidden />
                <div>
                  <span>To</span>
                  <b>{ticketDay(parseISODate(tripEndISO(trip)))}</b>
                </div>
              </>
            ) : (
              <div className="!text-left">
                <span>Dates</span>
                <b>Not picked yet</b>
              </div>
            )}
          </div>
        </Ticket>
        <div className="pp-acts">
          <PaperButton tone="gold" onClick={onOpen}>
            Open the plan
          </PaperButton>
          <PaperButton onClick={() => void shareInvite(trip)}>
            <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 20v-1a5 5 0 0 0-10 0v1M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M19 8v6M16 11h6" />
            </svg>
            {shareLabel("Invite", "Copy invite")}
          </PaperButton>
        </div>
        <button type="button" className="nt-quiet" onClick={onHome}>
          Go to Home
        </button>
      </div>
    </div>
  );
}
