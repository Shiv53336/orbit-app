"use client";

import { useMemo, useState } from "react";
import { addPlaces, type ArrangeMode } from "@/lib/arrange";
import { tripPhase } from "@/lib/dates";
import { daysWords } from "@/lib/newTrip";
import { dropStops } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { placeScene } from "@/lib/silhouette";
import { tripMinutes } from "@/lib/tripClock";
import type { LatLng, Trip } from "@/lib/types";
import type { Sight } from "@/lib/wikiPlaces";
import { PaperButton } from "../paper";
import { SightCards } from "../screens/newtrip/StepSee";
import { TwoWays, WaitingCards } from "../screens/newtrip/pieces";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { useSights } from "./useSights";

/**
 * "Pick your places": well-known places around the trip's destination, each with its drawing, to tick and add as
 * stops, and who puts them on the days: Orbit, or the person by hand from the first day. Opened from an empty plan.
 */
export function PlacePicker({ trip, place, range, onClose }: { trip: Trip; place: { title: string; at: LatLng }; range?: { from: number; to: number }; onClose: () => void }) {
  const { list: sights, failed, retry } = useSights(place.title, place.at);
  const [picked, setPicked] = useState<Sight[]>([]);
  const [mode, setMode] = useState<ArrangeMode>("spread");
  const [busy, setBusy] = useState(false);

  /** Places already on the plan show as added (matched by name) */
  const inPlan = useMemo(() => new Set(trip.days.flatMap((d) => d.stops.map((st) => st.place.toLowerCase()))), [trip.days]);
  const open = useMemo(() => (sights ?? []).filter((s) => !inPlan.has(s.title.toLowerCase())), [sights, inPlan]);
  const n = picked.length;
  // A trip with several places: this place's own days
  const from = range?.from ?? 1;
  const dayCount = range ? range.to - range.from + 1 : trip.days.length;
  const all = open.length > 0 && n === open.length;
  const toggle = (s: Sight) => setPicked((p) => (p.some((x) => x.title === s.title) ? p.filter((x) => x.title !== s.title) : [...p, s]));

  async function add() {
    setBusy(true);
    try {
      // In the order they were ticked, so "do it myself" keeps the person's own order
      const now = new Date();
      const phase = tripPhase(trip, now);
      const r = addPlaces(trip.days, picked, dayCount > 1 ? mode : "day1", range, phase.phase === "live" ? { day: phase.day, nowMin: tripMinutes(trip, now) } : null);
      await repo().updateTrip(trip.id, { days: r.days }, trip);
      if (r.added) toast(`Added ${r.added} ${r.added === 1 ? "place" : "places"} to your plan`, { label: "Undo", run: () => void dropStops(trip.id, r.ids) });
      else toast("Those places are already in your plan");
      onClose();
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={
          <>
            <span className="block t-headline">{range ? `Pick places in ${place.title}` : "Pick your places"}</span>
            {range && <span className="block t-label font-semibold text-muted mt-0.5">{daysWords(range.from, range.to)}</span>}
          </>
        }
        footer={
          <div className="pp-acts">
            <PaperButton className="!flex-none px-5" onClick={onClose}>
              Not now
            </PaperButton>
            <PaperButton tone="navy" loading={busy} disabled={!n} onClick={() => void add()}>
              {n ? `Add ${n} ${n === 1 ? "place" : "places"}` : "Tick what you like"}
            </PaperButton>
          </div>
        }
      >
        <div className="flex items-center justify-between gap-3">
          <p className="t-body text-muted min-w-0">Well-known places around {place.title}.</p>
          {open.length > 1 && (
            <button type="button" onClick={() => setPicked(all ? [] : open)} className="pp-quiet shrink-0">
              {all ? "Clear" : "Tick all"}
            </button>
          )}
        </div>

        {!sights && !failed && <WaitingCards label="Finding places" />}

        {failed && (
          <div className="nt-box" role="alert">
            <div className="nt-sorry">
              <b>Couldn&apos;t load places</b>
              <p>Check your connection and try again.</p>
              <PaperButton className="w-full" onClick={retry}>
                Try again
              </PaperButton>
            </div>
          </div>
        )}

        {sights && !sights.length && <p className="nt-note !mx-0">No well-known places found near {place.title}. Add your stops yourself, or import a plan.</p>}

        {!!sights?.length && (
          <>
            <div>
              <SightCards list={sights} picked={picked.map((s) => s.title)} onToggle={toggle} scene={placeScene({ name: place.title, coords: place.at })} inPlan={(s) => inPlan.has(s.title.toLowerCase())} />
            </div>
            {dayCount > 1 && (
              <div>
                <h3 className="nt-h !mt-0">Who plans the days?</h3>
                <TwoWays
                  label="Who plans the days"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { key: "spread", title: "Orbit, day by day", sub: `Places near each other go on the same day, over ${range ? daysWords(range.from, range.to).toLowerCase() : `your ${dayCount} days`}.` },
                    { key: "day1", title: "I'll do it myself", sub: `Puts them all on day ${from}, to move where you like.` },
                  ]}
                />
              </div>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}
