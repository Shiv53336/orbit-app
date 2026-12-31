"use client";

import { useMemo, type Ref } from "react";
import { hasDates, fmtTime, sortStops, tripPhase, dayDate } from "@/lib/dates";
import { ticketSays } from "@/lib/cutoff";
import { oneLine, todayOver } from "@/lib/homeTrip";
import { heldKm, settledLeg, tripTotals } from "@/lib/dayNumbers";
import { dayRoute, fmtKm, navigateUrl } from "@/lib/geo";
import { useNow, useOnline } from "@/lib/hooks";
import { liveStop } from "@/lib/liveStop";
import { sayDay } from "@/lib/planWords";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { switchTab } from "@/lib/router";
import { chipParts, chipToneFor, VAULT_STYLE } from "@/lib/theme";
import { isBigText } from "@/lib/textSize";
import { fmtClimbTime } from "@/lib/track";
import type { Stop, TripDoc } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { useDistanceUnit } from "@/lib/useDistanceUnit";
import { useTripSpot } from "@/lib/useTripSpot";
import { Kick, PaperButton, paperBtn, Ticket, type TicketHandle } from "../../paper";
import { Icon } from "../../ui/Icon";
import { useTripData } from "../TripContext";
import type { PlanActs } from "./acts";
import { Held } from "./Held";
import { hasStub, nextUp, nextWords, ticketWay, type NextUp } from "./late";
import { StopPic } from "./StopPic";
import { going } from "@/lib/skipped";

/** "3 days ago", "2 months ago": how long the trip has been over */
function ago(days: number): string {
  const [n, w] = days < 14 ? [days, "day"] : days < 60 ? [Math.round(days / 7), "week"] : days < 700 ? [Math.round(days / 30.4), "month"] : [Math.round(days / 365), "year"];
  return `${n} ${w}${n === 1 ? "" : "s"} ago`;
}

/**
 * The paper ticket over the picture, on every view of the Plan. During the trip it is where the group is or
 * goes next, with Navigate and Mark done (which tears it: `ticket`). Before it, the first stop; after it, what
 * is left to look back on; with nothing planned yet, the two quick ways to fill the plan.
 */
export function PlanTicket({ acts, ticket }: { acts: PlanActs; ticket: Ref<TicketHandle> }) {
  const { trip, docs, canEdit, roadsComing } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [, setUI] = useTripUI(trip.id);
  const unit = useDistanceUnit();
  const online = useOnline();
  const now = useNow();
  const phase = tripPhase(trip, now);
  const live = useMemo(() => liveStop(trip, now, canEdit), [trip, now, canEdit]);
  const empty = trip.days.every((d) => !d.stops.length);
  const place = useTripSpot(trip, online && empty);

  const firstDay = trip.days.findIndex((d) => going(d.stops).length > 0);
  const first = firstDay >= 0 ? sortStops(going(trip.days[firstDay].stops))[0] : null;
  const stop = live ? (live.stop ?? live.tomorrow) : phase.phase === "done" ? null : first;
  const pic = stop && <StopPic key={stop.id} stop={stop} className="pl-pic-tile pl-pic-big" />;

  // Nothing planned yet
  if (empty) {
    if (!canEdit)
      return (
        <Ticket label="The plan">
          <h2 className="pp-tk-title !mt-0">The plan is on its way</h2>
          <p className="pp-note">{trip.agency?.name ?? "The organiser"} is still putting it together. It shows here as soon as it&apos;s ready.</p>
        </Ticket>
      );
    // A trip to several places starts with the first of them
    const stay = trip.destinations && trip.destinations.length > 1 ? trip.destinations[0] : null;
    const range = stay ? { from: Math.max(1, stay.fromDay), to: Math.min(trip.days.length, Math.max(stay.fromDay, stay.toDay)) } : undefined;
    const at = place && { ...place, range };
    const n = trip.days.length;
    return (
      <Ticket
        label="Start the plan"
        stub={
          <div className="pp-acts">
            {at && (
              <PaperButton tone="gold" data-tip="start" onClick={() => acts.pick(at)}>
                Pick sights
              </PaperButton>
            )}
            <PaperButton tone={at ? "line" : "gold"} data-tip="import" onClick={acts.importPlan}>
              Import a plan
            </PaperButton>
            {!at && (
              <PaperButton tone="line" onClick={() => acts.addStop(1)}>
                Add a stop
              </PaperButton>
            )}
          </div>
        }
      >
        <h2 className="pp-tk-title !mt-0">Nothing planned yet</h2>
        <p className="pp-note">{at ? `Tick the sights you like and Orbit spreads them over your ${n === 1 ? "day" : `${n} days`}.` : "Bring in a PDF, a photo or a message with your plan, or add the first stop yourself."}</p>
      </Ticket>
    );
  }

  // The trip is over
  if (phase.phase === "done") {
    const total = tripTotals(trip);
    const facts = [`${trip.days.length} ${trip.days.length === 1 ? "day" : "days"}`, `${total.stops} ${total.stops === 1 ? "stop" : "stops"}`].join(", ");
    const far = heldKm(total, roadsComing.size > 0);
    return (
      <Ticket
        label="The trip is over"
        stub={
          <div className="pp-acts">
            <PaperButton tone="gold" icon="video" onClick={() => setUI({ videoOpen: true })}>
              Trip video
            </PaperButton>
            <PaperButton tone="line" icon="image" onClick={() => switchTab(trip.id, "photos")}>
              Photos
            </PaperButton>
          </div>
        }
      >
        <Kick tint={ago(phase.daysAgo)}>Finished</Kick>
        <h2 className="pp-tk-title">That was the trip</h2>
        <p className="pp-note">
          {facts}
          {total.known && total.km >= 1 && <Held wait={far.wait}>, {fmtKm(far.km, far.estimated, unit)}</Held>}
        </p>
      </Ticket>
    );
  }

  // Before the trip: where it starts
  if (phase.phase === "upcoming" && first) {
    // Counted to the stop's own day: the first days may still be empty
    const toFirst = phase.inDays + firstDay;
    const way = navigateUrl(first);
    return (
      <Ticket
        row
        label="First stop"
        stub={
          <div className="pp-acts">
            {way && (
              <a href={way} target="_blank" rel="noopener noreferrer" className={paperBtn("gold")}>
                <Icon name="navigate" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
                Navigate
              </a>
            )}
            <PaperButton tone="line" icon="map" className="whitespace-nowrap !px-2" onClick={() => acts.map(null)}>
              See the map
            </PaperButton>
          </div>
        }
      >
        <h2 className="flex-1 min-w-0">
        <button type="button" className="pl-tk-open" onClick={() => acts.openStop(first, firstDay + 1)}>
          {pic}
          <span className="pl-tk-body block">
            <Kick tint={!hasDates(trip) ? undefined : toFirst === 1 ? "tomorrow" : `in ${toFirst} days`}>First stop</Kick>
            <span className="pp-tk-title pl-tk-3">{stopPlace(first, en)}</span>
            <span className="pp-note block">
              {sayDay(dayDate(trip, firstDay + 1))}, {fmtTime(first.time)}
            </span>
          </span>
        </button>
        </h2>
      </Ticket>
    );
  }
  if (!live || phase.phase !== "live") return null;

  // The day's stops are all done, or there were none
  const day = phase.day;
  if (!live.stop) {
    const next = live.tomorrow;
    const last = day >= trip.days.length;
    return (
      <Ticket
        ref={ticket}
        row={!!next}
        live
        label="Today"
        stub={
          <div className="pp-acts">
            {!live.count && canEdit ? (
              <PaperButton tone="gold" icon="plus" onClick={() => acts.addStop(day)}>
                Add a stop
              </PaperButton>
            ) : !last ? (
              <PaperButton tone="gold" onClick={() => acts.showDay(day + 1)}>
                See tomorrow
              </PaperButton>
            ) : (
              <PaperButton tone="gold" icon="image" onClick={() => switchTab(trip.id, "photos")}>
                See the photos
              </PaperButton>
            )}
          </div>
        }
      >
        {pic}
        <div className="pl-tk-body">
          <Kick>{last ? "Last day" : "Today"}</Kick>
          <h2 className="pp-tk-title">{live.count ? todayOver(going(trip.days[day - 1].stops)) : "A free day"}</h2>
          <p className="pp-note">{next ? `Tomorrow at ${oneLine(fmtTime(next.time))}: ${stopPlace(next, en)}` : !last ? "Nothing is planned for tomorrow yet." : live.count ? "That was the last stop of the trip." : "Nothing is planned for the last day."}</p>
        </div>
      </Ticket>
    );
  }

  const s = live.stop;
  return (
    <LiveTicket
      stop={s}
      day={day}
      here={live.here}
      wait={live.wait}
      earlier={live.earlier}
      nowMin={live.nowMin}
      en={en}
      pic={pic}
      next={live.here ? nextUp(trip, now, en) : null}
      far={wayTo(trip.days[day - 1].stops, s, unit, roadsComing.has(day))}
      docs={docs.filter((d) => d.stopId === s.id)}
      acts={acts}
      canEdit={canEdit}
      ticket={ticket}
    />
  );
}

/** "3 km": how far a stop is from the one before it that day; "" for the first, when it isn't known, `wait` while its road is being fetched (`coming`) */
function wayTo(dayStops: Stop[], stop: Stop, unit: ReturnType<typeof useDistanceUnit>, coming: boolean): { text: string; wait: boolean } {
  const stops = sortStops(going(dayStops));
  const n = stops.findIndex((s) => s.id === stop.id);
  const way = dayRoute(stops).legs[n - 1];
  if (!way || way.suspect) return { text: "", wait: false };
  const far = heldKm(way, coming && !settledLeg(way, stops[n - 1], stop));
  return { text: fmtKm(far.km, far.estimated, unit), wait: far.wait };
}

function LiveTicket({ stop, day, here, wait, earlier, nowMin, en, pic, next, far, docs, acts, canEdit, ticket }: { stop: Stop; day: number; here: boolean; wait: number; earlier: boolean; nowMin: number; en: boolean; pic: React.ReactNode; next: NextUp | null; far: ReturnType<typeof wayTo>; docs: TripDoc[]; acts: PlanActs; canEdit: boolean; ticket: Ref<TicketHandle> }) {
  const { over, closes, kick } = ticketSays(stop, here, nowMin, canEdit, earlier);
  const place = stopPlace(stop, en);
  // One thing that can't wait stays in view: the booking to show at the gate, a closing time close by, a rule ("No phones")
  const pass = docs.find((d) => d.code) ?? docs[0];
  const rule = (stop.chips ?? []).find((c) => (c.tone ?? chipToneFor(c.text)) === "rose");
  // "Dinner, rest" with no pin is nowhere to navigate to
  const way = ticketWay(stop, here, over, next);
  const go = way.url && (
    <a key="go" href={way.url} target="_blank" rel="noopener noreferrer" className={paperBtn(way.main ? "gold" : "line")} aria-label={way.to && `Navigate to ${way.to}`}>
      <Icon name="navigate" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
      Navigate
    </a>
  );
  const doneFirst = over || (here && !way.main);
  const done = canEdit && (
    <PaperButton key="done" tone={doneFirst ? "gold" : "line"} icon="check" aria-label={`${over ? "Yes, done" : "Mark done"}: ${place}`} onClick={() => acts.toggleDone(stop)}>
      {over ? "Yes, done" : "Mark done"}
    </PaperButton>
  );
  return (
    <Ticket
      ref={ticket}
      row
      live
      className="pl-tk-live"
      label={here ? "Planned for now" : "Next stop"}
      stub={
        hasStub(way, canEdit, !!pass) && (
          <>
            {/* One gold button: the thing to do now. It is Navigate, until the stop looks over or nothing comes after it. */}
            <div className="pp-acts">{doneFirst ? [done, go] : [go, done]}</div>
            {pass && (
              <button type="button" onClick={() => acts.viewDoc(pass)} className="pl-tk-line">
                <Icon name={VAULT_STYLE[pass.category]?.icon ?? "ticket"} className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
                <span className="min-w-0 [overflow-wrap:anywhere]">{pass.code ? `Show booking ${pass.code}` : `Show ${pass.title}`}</span>
              </button>
            )}
          </>
        )
      }
    >
      <h2 className="flex-1 min-w-0">
      <button type="button" className="pl-tk-open" onClick={() => acts.openStop(stop, day)}>
        {pic}
        <span className="pl-tk-body block">
          {/* The minutes are not read out with the ticket, as on Home: they change all the time, and the time itself is on it too */}
          <Kick tint={here || earlier ? undefined : <span aria-hidden>{`in ${fmtClimbTime(wait)}`}</span>}>{kick}</Kick>
          <span className="pp-tk-title pl-tk-3">{place}</span>
          <span className="pp-note block">
            {/* The way there is news only while the group still has to go it */}
            {oneLine(fmtTime(stop.time))}
            {!here && !earlier && far.text && <Held wait={far.wait}>, {oneLine(far.text)}</Held>}
            {(closes || (rule && !pass)) && (
              <span className="pl-tk-warn block font-bold">{[closes ? `Closes ${fmtTime(stop.closesAt!)}` : "", rule && !pass ? chipParts(rule.text).label.trim() : ""].filter(Boolean).join(", ")}</span>
            )}
            {next && <span className="block font-bold text-ink">{nextWords(next, isBigText())}</span>}
          </span>
        </span>
      </button>
      </h2>
    </Ticket>
  );
}
