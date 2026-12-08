"use client";

import { useEffect, useMemo, useState } from "react";
import { addPlaces, type ArrangeMode } from "@/lib/arrange";
import { fetchSights, type PlacePhoto, type Sight } from "@/lib/placePhoto";
import { repo } from "@/lib/repo";
import type { LatLng, Trip } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { PhotoCreditsSheet } from "./PhotoCredits";

/** Lists already fetched this session, so reopening the picker is instant */
const seen = new Map<string, Sight[]>();

/**
 * "Pick your places": well-known places around the trip's destination, each
 * with a photo, to tick and add as stops. Then one question: plan the days for
 * me, or put them on Day 1 to arrange by hand. Opened from an empty plan.
 */
export function PlacePicker({ trip, place, range, onClose }: { trip: Trip; place: PlacePhoto & { at: LatLng }; range?: { from: number; to: number }; onClose: () => void }) {
  const key = `${place.title}@${place.at.lat.toFixed(2)},${place.at.lng.toFixed(2)}`;
  const [sights, setSights] = useState<Sight[] | null>(seen.get(key) ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [step, setStep] = useState<"pick" | "days">("pick");
  const [credits, setCredits] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (seen.has(key)) return;
    const ctrl = new AbortController();
    setFailed(false);
    fetchSights(place.at, place.title, ctrl.signal)
      .then((list) => {
        seen.set(key, list);
        setSights(list);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  /** Places already on the plan show as added (matched by name) */
  const inPlan = useMemo(() => new Set(trip.days.flatMap((d) => d.stops.map((st) => st.place.toLowerCase()))), [trip.days]);
  const chosen = useMemo(() => (sights ?? []).filter((s) => picked.includes(s.title)), [sights, picked]);
  const n = chosen.length;
  // A trip with several places: this place's own days
  const from = range?.from ?? 1;
  const dayCount = range ? range.to - range.from + 1 : trip.days.length;
  const daysText = range ? (range.from === range.to ? `Day ${range.from}` : `Days ${range.from}–${range.to}`) : `your ${dayCount} days`;
  const all = !!sights?.length && n === sights.length;
  const toggle = (title: string) => setPicked((p) => (p.includes(title) ? p.filter((t) => t !== title) : [...p, title]));

  async function add(mode: ArrangeMode) {
    setBusy(true);
    try {
      // In the order they were ticked, so "do it myself" keeps the person's own order
      const places = picked.map((t) => chosen.find((s) => s.title === t)).filter((s): s is Sight => !!s);
      const r = addPlaces(trip.days, places, mode, range);
      await repo().updateTrip(trip.id, { days: r.days });
      toast(r.added ? `Added ${r.added} ${r.added === 1 ? "place" : "places"} to your plan.` : "Those places are already in your plan.");
      onClose();
    } catch (e) {
      toastError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (step === "days") {
    return (
      <Sheet open onClose={onClose} title="Do you want a day-by-day plan?">
        <p className="t-body font-medium text-muted -mt-1">
          {n} {n === 1 ? "place" : "places"} · {range ? daysText : `${dayCount} days`}. You can change everything afterwards.
        </p>
        <div className="mt-4 flex flex-col gap-2.5">
          <button type="button" disabled={busy} onClick={() => add("spread")} className="w-full text-left p-4 rounded-2xl bg-orbit-600 hover:bg-primary-hover text-white transition disabled:opacity-45 flex items-center gap-3">
            <Icon name="sparkles" className="w-5 h-5 shrink-0" />
            <span className="min-w-0">
              <span className="block t-body font-bold">Plan the days for me</span>
              <span className="block t-caption font-medium text-white/80">Places near each other go on the same day, spread over {daysText}.</span>
            </span>
          </button>
          <button type="button" disabled={busy} onClick={() => add("day1")} className="w-full text-left p-4 rounded-2xl bg-card border border-line hover:border-orbit-400 text-ink transition disabled:opacity-45 flex items-center gap-3">
            <Icon name="pencil" className="w-5 h-5 shrink-0 text-muted" />
            <span className="min-w-0">
              <span className="block t-body font-bold">I&apos;ll do it myself</span>
              <span className="block t-caption font-medium text-muted">All {n} go on Day {from}. Move each one to the day and time you want.</span>
            </span>
          </button>
        </div>
        <button type="button" onClick={() => setStep("pick")} className="mt-3 w-full min-h-11 t-label font-bold text-muted hover:text-ink transition">
          Back to the list
        </button>
      </Sheet>
    );
  }

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={range ? `Pick places in ${place.title}` : "Pick your places"}
        headerExtra={
          sights?.length ? (
            <button type="button" onClick={() => setPicked(all ? [] : sights.map((s) => s.title))} className="min-h-9 px-3 rounded-full bg-well t-caption font-bold text-ink hover:bg-line transition">
              {all ? "Clear" : "Select all"}
            </button>
          ) : undefined
        }
        footer={
          <div className="flex flex-col gap-1">
            <button
              type="button"
              disabled={!n || busy}
              onClick={() => (dayCount > 1 ? setStep("days") : add("day1"))}
              className={buttonCls({ variant: "primary", size: "lg", full: true })}
            >
              {n ? `Add ${n} ${n === 1 ? "place" : "places"}` : "Tick the places you want"}
            </button>
            <button type="button" onClick={onClose} className="w-full min-h-10 t-label font-bold text-muted hover:text-ink transition">
              Skip for now
            </button>
          </div>
        }
      >
        <p className="t-body font-medium text-muted -mt-1 mb-3">Well-known places around {place.title}. Tick the ones you want to see.</p>

        {!sights && !failed && (
          <ul className="space-y-2.5" aria-busy="true" aria-label="Finding places">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="h-[88px] rounded-2xl bg-well animate-pulse" />
            ))}
          </ul>
        )}

        {failed && (
          <div className="rounded-2xl border border-line bg-card p-4 text-center">
            <p className="t-body font-bold text-ink">Couldn&apos;t load places</p>
            <p className="t-caption font-medium text-muted mt-1">Check your internet connection and try again.</p>
            <button type="button" onClick={() => setAttempt((a) => a + 1)} className="mt-3 min-h-10 px-4 rounded-full bg-well t-label font-bold text-ink hover:bg-line transition">
              Try again
            </button>
          </div>
        )}

        {sights && !sights.length && (
          <div className="rounded-2xl border border-line bg-card p-4 text-center">
            <p className="t-body font-bold text-ink">No well-known places found near {place.title}</p>
            <p className="t-caption font-medium text-muted mt-1">Add your stops yourself, or import a plan.</p>
          </div>
        )}

        {!!sights?.length && (
          <>
            <ul className="space-y-2.5">
              {sights.map((s) => {
                const on = picked.includes(s.title);
                const added = inPlan.has(s.title.toLowerCase());
                return (
                  <li key={s.title}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on || added}
                      aria-disabled={added || undefined}
                      onClick={() => !added && toggle(s.title)}
                      className={cn("w-full text-left p-2.5 rounded-2xl border bg-card flex items-center gap-3 transition", on ? "border-orbit-600 ring-1 ring-orbit-600" : "border-line hover:border-orbit-400")}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={s.photo.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-[68px] h-[68px] rounded-xl object-cover bg-well shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block t-body font-bold text-ink leading-snug line-clamp-2">{s.title}</span>
                        {s.about && <span className="block t-caption font-medium text-muted leading-snug line-clamp-2 mt-0.5">{s.about}</span>}
                      </span>
                      {added ? (
                        <span className="shrink-0 px-2 py-0.5 rounded-full bg-well text-muted t-caption font-bold">In your plan</span>
                      ) : (
                        <span className={cn("w-7 h-7 rounded-full border-2 shrink-0 flex items-center justify-center transition", on ? "bg-orbit-600 border-orbit-600 text-white" : "border-control text-transparent")} aria-hidden>
                          <Icon name="check" className="w-4 h-4" strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" onClick={() => setCredits(true)} className="mt-3 w-full min-h-11 flex items-center justify-center gap-2 t-caption font-medium text-muted hover:text-ink transition">
              <Icon name="camera" className="w-4 h-4" strokeWidth={1.9} />
              Photos and descriptions from Wikipedia · <span className="font-bold text-orbit-700">Credits</span>
            </button>
          </>
        )}
      </Sheet>
      {credits && sights && <PhotoCreditsSheet photos={sights.map((s) => s.photo)} onClose={() => setCredits(false)} />}
    </>
  );
}
