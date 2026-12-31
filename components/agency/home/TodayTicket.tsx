"use client";

import { guests } from "@/lib/agency";
import { guestsJoined } from "@/lib/crew";
import { ticketSays } from "@/lib/cutoff";
import { longDuration } from "@/lib/clientTrip";
import { fmtTime, fmtWeekdayMonthDay, hasDates, minutesOf, parseISODate, sortStops, tripEndISO, tripPhase, tripSpan } from "@/lib/dates";
import { liveStop } from "@/lib/liveStop";
import { stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import type { Trip } from "@/lib/types";
import { Facts, Kick, PaperButton, Ticket } from "../../paper";
import { sendInvite, useDevice, useShares } from "../share";
import { going } from "@/lib/skipped";

/** The trip that is on: where the group goes next, and one gold button, the roll call. */
export function LiveTicket({ trip, now, onRollCall, onOpen }: { trip: Trip; now: Date; onRollCall: () => void; onOpen: () => void }) {
  const [en] = usePlanEnglish(trip);
  const phase = tripPhase(trip, now);
  const at = liveStop(trip, now);
  const stops = phase.phase === "live" ? sortStops(going(trip.days[phase.day - 1]?.stops ?? [])) : [];
  const stop = at?.stop ?? null;
  const note = stop ? stopNote(stop, en) : at?.tomorrow ? `Tomorrow, ${fmtTime(at.tomorrow.time)}: ${stopPlace(at.tomorrow, en)}` : "";
  const people = guests(trip).length;
  const facts = [
    ...(stop ? [{ label: "Time", value: fmtTime(stop.time) }] : []),
    { label: "Travellers", value: people },
    ...(stops.length ? [{ label: stop ? "Stop" : "Stops today", value: stop ? `${stops.findIndex((s) => s.id === stop.id) + 1} of ${stops.length}` : stops.length }] : []),
  ];
  return (
    <Ticket
      label={`${trip.name}, today`}
      stub={
        <div className="pp-acts">
          <PaperButton tone="gold" icon="flag" onClick={onRollCall}>
            Roll call
          </PaperButton>
          <PaperButton onClick={onOpen}>Open trip</PaperButton>
        </div>
      }
    >
      {stop && at ? (
        <Kick tint={at.here ? undefined : `in ${longDuration(at.wait)}`}>{ticketSays(stop, at.here, at.nowMin, false).kick}</Kick>
      ) : (
        <Kick>Today</Kick>
      )}
      <h3 className="pp-tk-title">{stop ? stopPlace(stop, en) : at?.count ? "Today's plan is done" : "Nothing planned today"}</h3>
      {note && <p className="pp-note line-clamp-2">{note}</p>}
      <Facts items={facts} />
    </Ticket>
  );
}

const shortDay = (iso: string) => fmtWeekdayMonthDay(parseISODate(iso)).replace(",", "");

/** From ----- To, or one date for a day trip. */
export function FromTo({ start, end }: { start: string; end: string }) {
  return (
    <div className="ah-leg">
      <div>
        <span>{start === end ? "On" : "From"}</span>
        <b>{shortDay(start)}</b>
      </div>
      {start !== end && (
        <>
          <i aria-hidden />
          <div>
            <span>To</span>
            <b>{shortDay(end)}</b>
          </div>
        </>
      )}
    </div>
  );
}

/** Before the next trip: how many days are left, who has joined, and a button for whoever hasn't. */
export function CountdownTicket({ trip, now, onRemind, onOpen }: { trip: Trip; now: Date; onRemind: () => void; onOpen: () => void }) {
  const device = useDevice();
  const shares = useShares();
  const phase = tripPhase(trip, now);
  const days = phase.phase === "upcoming" ? phase.inDays : 0;
  const { joined, total } = guestsJoined(trip);
  const dated = hasDates(trip);
  const out = total - joined;
  return (
    <Ticket
      label={`${trip.name}, coming up`}
      stub={
        <div className="pp-acts">
          {total === 0 ? (
            <PaperButton tone="gold" icon={shares ? "share" : "copy"} onClick={() => void sendInvite(trip, device)}>
              {shares ? "Invite" : "Copy invite"}
            </PaperButton>
          ) : (
            out > 0 && (
              // Nobody has been asked before the first one joins: that is an invite, as on Manage
              <PaperButton tone="gold" onClick={onRemind} aria-label={joined ? `Remind the ${out} who ${out === 1 ? "hasn't" : "haven't"} joined` : `Invite ${out === 1 ? "your traveller" : `your ${out} travellers`}`}>
                {joined ? "Remind" : "Invite"} {out}
              </PaperButton>
            )
          )}
          <PaperButton tone={total > 0 && out === 0 ? "gold" : "line"} onClick={onOpen}>
            Open trip
          </PaperButton>
        </div>
      }
    >
      <div className="ah-count">
        {dated && <strong>{days}</strong>}
        <span>
          {!dated ? tripSpan(trip) : days === 1 ? "day to go" : "days to go"}
          <small>{total === 0 ? "No travellers yet" : out === 0 ? `All ${total} joined` : `${joined} of ${total} joined`}</small>
        </span>
      </div>
      {dated && <FromTo start={trip.startDate} end={tripEndISO(trip)} />}
    </Ticket>
  );
}
