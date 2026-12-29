"use client";

import { useState } from "react";
import { fmtSpan, fmtTime, fmtWeekdayMonthDay, tripEndISO } from "@/lib/dates";
import { dayTotals } from "@/lib/dayNumbers";
import { dayRoute, fmtKm } from "@/lib/geo";
import { sampleDate, sampleTrip, type SampleTrip as Sample } from "@/lib/sampleTrip";
import { aroundOf, OWN_PIC, stopArt } from "@/lib/stopArt";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import type { Day, Stop, Trip } from "@/lib/types";
import { PaperButton, PaperHead, PaperPage, People, Ticket, useTripPicture } from "../../paper";
import { legWords } from "../../trip/plan/legWords";
import "../../trip/plan.css";

const art = (trip: Sample, s: Stop) => stopArt(s, aroundOf(trip)) ?? OWN_PIC;

/** One day of it, looking as a day does on the Plan. A tap opens and closes it; there is nothing to change here. */
function SampleDay({ trip, day, n, first }: { trip: Sample; day: Day; n: number; first: boolean }) {
  const [open, setOpen] = useState(first);
  const unit = useDistanceUnit();
  const date = sampleDate(trip, n);
  const [wd, dn] = [date.toLocaleDateString("en", { weekday: "short" }), date.getDate()];
  const route = dayRoute(day.stops);
  const total = dayTotals(day);
  return (
    <section className="pl-day" data-state="upcoming" aria-labelledby={`sample-h-${n}`}>
      <div className="pl-dh">
        <span className="pl-dt" aria-hidden>
          <span>{wd}</span>
          <b>{dn}</b>
        </span>
        <button type="button" className="pl-dx" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={`sample-b-${n}`}>
          <h3 id={`sample-h-${n}`}>
            <span className="sr-only">
              Day {n}, {fmtWeekdayMonthDay(date)}:{" "}
            </span>
            {day.title}
          </h3>
          <small>
            {day.stops.length} stops, {fmtKm(total.km, total.estimated, unit)}
          </small>
        </button>
        <span className="pl-dp" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={art(trip, day.stops[1])} alt="" draggable={false} decoding="async" />
        </span>
      </div>
      <div id={`sample-b-${n}`} className="fold" data-open={open} inert={!open}>
        <div className="fold-in">
          <ol className="pl-ls">
            {day.stops.map((s, i) => {
              const next = day.stops[i + 1];
              return (
                <li key={s.id} className="pl-stp">
                  <div className="pl-row">
                    <div className="pl-sb">
                      <span className="pl-im">
                        <span className="pl-pic" aria-hidden>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={art(trip, s)} alt="" draggable={false} decoding="async" />
                        </span>
                      </span>
                      <span>
                        <span className="pl-tm">{fmtTime(s.time)}</span>
                        <b>{s.place}</b>
                        <small>{s.note}</small>
                      </span>
                    </div>
                  </div>
                  {next && <div className="pl-km">{legWords(s, next, route.legs[i], unit)}</div>}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}

/** "Look at a sample trip": a finished plan to look through before making one. Only drawn; no trip is made of it. */
export function SampleTrip({ now, onStart, onClose }: { now: Date; onStart: () => void; onClose: () => void }) {
  const [trip] = useState(() => sampleTrip(now));
  const picture = useTripPicture(trip);
  const stops = trip.days.reduce((n, d) => n + d.stops.length, 0);
  return (
    <PaperPage
      title="Sample trip"
      onClose={onClose}
      picture={picture}
      pill="Sample trip"
      heading={trip.name}
      sub={fmtSpan(trip.startDate, tripEndISO(trip))}
      side={<People trip={trip as Trip} />}
      dock={
        <PaperButton tone="navy" onClick={onStart}>
          Start your own trip
        </PaperButton>
      }
    >
      <Ticket label="About this sample">
        <h2 className="pp-tk-title hm-first">
          {trip.days.length} days, {stops} stops
        </h2>
        <p className="pp-note">Every stop has its time, its place on the map and a note. In your own trip the group sees the same plan and splits the costs. This one is only to look at.</p>
      </Ticket>
      <div className="pp-blk">
        <PaperHead title="The plan" />
      </div>
      <div className="pl-page">
        {trip.days.map((d, i) => (
          <SampleDay key={d.title} trip={trip} day={d} n={i + 1} first={i === 0} />
        ))}
      </div>
    </PaperPage>
  );
}
