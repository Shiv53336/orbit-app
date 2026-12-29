"use client";

import { useEffect, useRef, useState } from "react";
import { seatsTaken } from "@/lib/clientTrip";
import { fmtMonthDay, hasDates, tripEndISO } from "@/lib/dates";
import { useTrip, useWaitingPlan } from "@/lib/hooks";
import { formatMoney } from "@/lib/money";
import type { Trip, TripPay } from "@/lib/types";
import { planCalled, startOf, type WaitingNow } from "@/lib/waitingPlan";
import { Facts, PaperButton, Ticket, useTripPicture } from "../../paper";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../../ui/Sheet";
import { reducedMotion } from "../../ui/motion";
import { useOverlayStatusIcons } from "../../ui/statusIcons";
import { FromTo } from "../home/TodayTicket";
import { sendInvite, useDevice, useShares } from "../share";
import { Stamp } from "./Stamp";
import { sayHere } from "./waiting";

/** The round mark a post office prints over a stamp, with the day the trip was made */
function Postmark({ at }: { at: Date }) {
  return (
    <svg className="ah-postmark" viewBox="0 0 150 82" fill="none" stroke="currentColor" aria-hidden>
      <circle cx="41" cy="41" r="37" strokeWidth="3" />
      <circle cx="41" cy="41" r="26" strokeWidth="1.8" />
      <g fill="currentColor" stroke="none" fontFamily="inherit" fontWeight="800" textAnchor="middle" fontSize="13">
        <text x="41" y="39">
          {fmtMonthDay(at).toUpperCase()}
        </text>
        <text x="41" y="53">
          {at.getFullYear()}
        </text>
      </g>
      {[18, 33, 48, 63].map((y) => (
        <path key={y} d={`M80 ${y}q9 -8 18 0t18 0t18 0t14 -1`} strokeWidth="3" />
      ))}
    </svg>
  );
}

/** What the itinerary that came with the trip is doing: being read into it, read, or still waiting */
function ItineraryNote({ plan }: { plan: WaitingNow }) {
  const called = planCalled(plan);
  if (plan.reading) return <>Orbit is reading {called} into the trip. You can go on, it keeps reading.</>;
  return (
    <>
      {plan.problem ? `Orbit could not read ${called} yet. ${plan.problem} ` : `${plan.kind === "text" ? startOf(called) : called} is kept on this phone. `}
      It waits on the trip&apos;s Plan, where you can read it.
    </>
  );
}

/** The trip is made: its ticket is stamped, and one gold button sends the invite. */
export function ReadyTicket({ trip: made, pay, notes, uid, onOpen, onHome }: { trip: Trip; pay: TripPay | null; /** What could not be saved with the trip, in plain words */ notes: string[]; uid: string; onOpen: () => void; onHome: () => void }) {
  // Its days fill in here while the itinerary is read
  const trip = useTrip(made.id) ?? made;
  const waiting = useWaitingPlan(made.id, uid);
  const [came] = useState(waiting && { called: planCalled(waiting), pdf: waiting.kind === "pdf" });
  // It says here what became of the itinerary, so no message at the bottom repeats it
  useEffect(() => sayHere(made.id), [made.id]);
  useEscape(true, onHome);
  useOverlayStatusIcons("light");
  const picture = useTripPicture(trip);
  const device = useDevice();
  const shares = useShares();
  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLHeadingElement>(null);
  // Like every full page: the screen behind takes no taps and no focus while this one is open
  useEffect(() => {
    const behind: Element[] = [];
    for (let el = document.getElementById(OVERLAY_ROOT_ID)?.previousElementSibling; el; el = el.previousElementSibling) if (!el.hasAttribute("inert")) behind.push(el);
    behind.forEach((el) => el.setAttribute("inert", ""));
    return () => behind.forEach((el) => el.removeAttribute("inert"));
  }, []);
  useEffect(() => {
    head.current?.focus({ preventScroll: true });
    const find = (s: string) => root.current?.querySelector<Element>(s) ?? null;
    const ticket = find(".pp-tk");
    if (reducedMotion() || !ticket?.animate) return;
    // The ticket rises, then the postmark comes down on the stamp and the stamp gives a little
    ticket.animate(
      [
        { transform: "translateY(70px) scale(.94)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
    find(".ah-postmark")?.animate([{ transform: "scale(2.1) rotate(9deg)", opacity: 0 }, { transform: "scale(.95)", opacity: 1, offset: 0.72 }, { transform: "none", opacity: 0.88 }], { duration: 280, delay: 560, fill: "backwards", easing: "cubic-bezier(.5,0,.9,.5)" });
    find(".ah-stamps")?.animate([{ transform: "none" }, { transform: "translateY(3px)" }, { transform: "none" }], { duration: 180, delay: 770 });
  }, []);
  const people = trip.members.filter((m) => m.userId === null).length;
  const stops = trip.days.reduce((n, d) => n + d.stops.length, 0);
  return (
    <Overlay>
      <div ref={root} role="dialog" aria-modal="true" aria-labelledby="ah-ready" className="ah-page ah-ready">
        <div>
          <h1 id="ah-ready" ref={head} tabIndex={-1}>
            Your client trip is ready
          </h1>
          <p>Share one invite, and everyone sees the plan.</p>
          <Ticket
            stub={
              <Facts
                items={[
                  // One day stands for a length nobody knows yet
                  { label: "Days", value: waiting && !stops && trip.days.length === 1 ? (waiting.reading ? "Reading" : "Not read") : trip.days.length },
                  trip.agency?.seats && !people ? { label: "Seats", value: trip.agency.seats } : { label: "Travellers", value: people ? seatsTaken(people, trip.agency?.seats) : "None yet" },
                  pay ? { label: "Price each", value: formatMoney(pay.price, pay.currency) } : { label: "Stops", value: stops || "None yet" },
                ]}
              />
            }
          >
            <div className="ah-ready-name">
              <div>
                <h2>{trip.name}</h2>
                <p className="pp-note">{trip.agency?.name}</p>
              </div>
              <div className="ah-stamps">
                <Stamp picture={picture} />
                <Postmark at={new Date(trip.createdAt)} />
              </div>
            </div>
            {hasDates(trip) ? (
              <FromTo start={trip.startDate} end={tripEndISO(trip)} />
            ) : (
              <div className="ah-leg">
                <div>
                  <span>Dates</span>
                  <b>Still to pick</b>
                </div>
              </div>
            )}
          </Ticket>
          {came && (
            <p role="status" className="ah-ready-note">
              {waiting ? <ItineraryNote plan={waiting} /> : `${stops} stop${stops === 1 ? "" : "s"} from ${came.called} ${stops === 1 ? "is" : "are"} in the plan. Check them before you share the invite.${came.pdf ? " The PDF goes in the trip's Vault, where everyone on the trip can open it." : ""}`}
            </p>
          )}
          {notes.length > 0 && (
            <div role="alert" className="ah-ready-note">
              {notes.map((n) => (
                <p key={n}>{n}</p>
              ))}
            </div>
          )}
          <div className="pp-acts">
            <PaperButton tone="gold" icon={shares ? "users" : "copy"} onClick={() => void sendInvite(trip, device)}>
              {shares ? "Invite travellers" : "Copy invite"}
            </PaperButton>
            <PaperButton onClick={onOpen}>Open trip</PaperButton>
          </div>
          <button type="button" onClick={onHome} className="ah-home">
            Go to Home
          </button>
        </div>
      </div>
    </Overlay>
  );
}
