"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { addPlaces, type ArrangeMode } from "@/lib/arrange";
import { fetchPlacePhoto, fetchSights, photoKey, rememberPhoto, type PlacePhoto, type Sight } from "@/lib/placePhoto";
import { repo } from "@/lib/repo";
import type { LatLng, Trip } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { PhotoCreditsSheet } from "./PhotoCredits";

type Town = PlacePhoto & { at: LatLng };

/** Lists already fetched this session, so switching towns or reopening the picker is instant */
const seen = new Map<string, Sight[]>();
/** The towns each trip has looked at this session, so reopening the picker brings them back */
const townsOf = new Map<string, Town[]>();

const townKey = (t: Town) => `${t.title}@${t.at.lat.toFixed(2)},${t.at.lng.toFixed(2)}`;
const norm = (s: string) => s.trim().toLowerCase();

/**
 * "Pick your places": well-known places around a town, each with a photo, to
 * tick and add as stops. A trip can cover several towns: each one is a chip at
 * the top, and "Another place" finds a new one by name. Then one question:
 * plan the days for me, or put them on Day 1 to arrange by hand.
 *
 * `place` is the town the trip is named after, when it is named after one.
 */
export function PlacePicker({ trip, place, onClose }: { trip: Trip; place: Town | null; onClose: () => void }) {
  const [towns, setTowns] = useState<Town[]>(() => {
    const kept = townsOf.get(trip.id) ?? [];
    return place && !kept.some((t) => t.title === place.title) ? [place, ...kept] : kept;
  });
  const [active, setActive] = useState(0);
  const [lists, setLists] = useState<Record<string, Sight[]>>(() => Object.fromEntries(seen));
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** Ticked places in the order they were ticked, each with the town it came from */
  const [picked, setPicked] = useState<{ sight: Sight; town: string }[]>([]);
  const [step, setStep] = useState<"pick" | "days">("pick");
  const [credits, setCredits] = useState(false);
  const [busy, setBusy] = useState(false);
  // Finding another town by name
  const [adding, setAdding] = useState(towns.length === 0);
  const [query, setQuery] = useState("");
  const [finding, setFinding] = useState(false);
  const [notFound, setNotFound] = useState("");

  const town = towns[active] as Town | undefined;
  const key = town ? townKey(town) : "";
  const sights = town ? lists[key] : undefined;

  useEffect(() => {
    townsOf.set(trip.id, towns);
  }, [trip.id, towns]);

  // The trip's own town can be found a moment after the sheet opens: put it first, without moving what is on screen
  useEffect(() => {
    if (!place || towns.some((t) => t.title === place.title)) return;
    setTowns((t) => [place, ...t]);
    if (towns.length) setActive((a) => a + 1);
    else if (!query.trim()) setAdding(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.title]);

  useEffect(() => {
    if (!town || lists[key]) return;
    const ctrl = new AbortController();
    setFailed(null);
    fetchSights(town.at, town.title, ctrl.signal)
      .then((list) => {
        seen.set(key, list);
        setLists((l) => ({ ...l, [key]: list }));
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(key);
      });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const inPlan = useMemo(() => new Set(trip.days.flatMap((d) => d.stops.map((s) => norm(s.place)))), [trip.days]);
  const isPicked = (title: string) => picked.some((p) => p.sight.title === title);
  const open = (sights ?? []).filter((s) => !inPlan.has(norm(s.title)));
  const all = open.length > 0 && open.every((s) => isPicked(s.title));
  const n = picked.length;
  const dayCount = trip.days.length;
  const pickedTowns = new Set(picked.map((p) => p.town)).size;
  // A plan that already has stops keeps them: the new places go on the days with nothing planned
  const free = trip.days.filter((d) => !d.stops.length).length;
  const onFree = free > 0 && free < dayCount;
  const started = free < dayCount;

  const toggle = (sight: Sight) => setPicked((p) => (p.some((x) => x.sight.title === sight.title) ? p.filter((x) => x.sight.title !== sight.title) : [...p, { sight, town: town!.title }]));
  const toggleAll = () =>
    setPicked((p) => {
      const here = new Set(open.map((s) => s.title));
      return all ? p.filter((x) => !here.has(x.sight.title)) : [...p, ...open.filter((s) => !p.some((x) => x.sight.title === s.title)).map((sight) => ({ sight, town: town!.title }))];
    });

  async function find(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 3 || finding) return;
    setFinding(true);
    setNotFound("");
    try {
      const photo = await fetchPlacePhoto(q);
      if (!photo?.at) {
        setNotFound(`Couldn't find a place called “${q}”. Check the spelling, or try the nearest town.`);
        return;
      }
      rememberPhoto(photoKey(q), photo);
      const found = { ...photo, at: photo.at };
      const at = towns.findIndex((t) => t.title === found.title);
      if (at >= 0) setActive(at);
      else {
        setTowns((t) => [...t, found]);
        setActive(towns.length);
      }
      setQuery("");
      setAdding(false);
    } catch {
      setNotFound("Couldn't search right now. Check your internet connection and try again.");
    } finally {
      setFinding(false);
    }
  }

  async function add(mode: ArrangeMode) {
    setBusy(true);
    try {
      const r = addPlaces(trip.days, picked.map((p) => ({ title: p.sight.title, at: p.sight.at, group: p.town })), mode);
      await repo().updateTrip(trip.id, { days: r.days });
      toast(r.added ? `Added ${r.added} ${r.added === 1 ? "place" : "places"} to your plan.` : "Those places are already in your plan.");
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (step === "days") {
    return (
      <Sheet open onClose={onClose} title="Do you want a day-by-day plan?">
        <p className="t-body font-medium text-muted -mt-1">
          {n} {n === 1 ? "place" : "places"}
          {pickedTowns > 1 ? ` in ${pickedTowns} towns` : ""} · {onFree ? `${free} free ${free === 1 ? "day" : "days"}` : `${dayCount} days`}. You can change everything afterwards.
        </p>
        <div className="mt-4 flex flex-col gap-2.5">
          <button type="button" disabled={busy} onClick={() => add("spread")} className="w-full text-left p-4 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white transition disabled:opacity-60 flex items-center gap-3">
            <Icon name="sparkles" className="w-5 h-5 shrink-0" />
            <span className="min-w-0">
              <span className="block t-body font-extrabold">Plan the days for me</span>
              <span className="block t-caption font-medium text-white/80">
                {onFree
                  ? `They go on the ${free === 1 ? "day" : `${free} days`} with nothing planned${pickedTowns > 1 ? ", each town on its own days" : ""}. What you planned already stays as it is.`
                  : pickedTowns > 1
                    ? `Each town gets its own days, in the order you picked them, over your ${dayCount} days.`
                    : `Places near each other go on the same day, spread over your ${dayCount} days.`}
              </span>
            </span>
          </button>
          <button type="button" disabled={busy} onClick={() => add("day1")} className="w-full text-left p-4 rounded-2xl bg-card border border-line hover:border-orbit-400 text-ink transition disabled:opacity-60 flex items-center gap-3">
            <Icon name="pencil" className="w-5 h-5 shrink-0 text-muted" />
            <span className="min-w-0">
              <span className="block t-body font-extrabold">I&apos;ll do it myself</span>
              <span className="block t-caption font-medium text-muted">{n === 1 ? "It goes" : `All ${n} go`} on Day 1{started && trip.days[0].stops.length ? ", after what is already there" : ""}. Move {n === 1 ? "it" : "each one"} to the day and time you want.</span>
            </span>
          </button>
        </div>
        <button type="button" onClick={() => setStep("pick")} className="mt-3 w-full min-h-11 t-label font-bold text-muted hover:text-ink transition">
          Back to the list
        </button>
      </Sheet>
    );
  }

  const shownPhotos = (sights ?? []).map((s) => s.photo);

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title="Pick your places"
        headerExtra={
          open.length ? (
            <button type="button" onClick={toggleAll} className="min-h-9 px-3 rounded-full bg-well t-caption font-bold text-ink hover:bg-line transition">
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
              className="w-full min-h-12 rounded-full bg-orbit-600 hover:bg-orbit-700 text-white t-body font-extrabold transition disabled:opacity-40"
            >
              {n ? `Add ${n} ${n === 1 ? "place" : "places"}${pickedTowns > 1 ? ` from ${pickedTowns} towns` : ""}` : "Tick the places you want"}
            </button>
            <button type="button" onClick={onClose} className="w-full min-h-10 t-label font-bold text-muted hover:text-ink transition">
              Skip for now
            </button>
          </div>
        }
      >
        {/* The towns this trip covers: tap one to see its places, or find another */}
        <div className="-mt-1 mb-3 flex items-center gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Towns">
          {towns.map((t, i) => {
            const count = picked.filter((p) => p.town === t.title).length;
            const on = i === active && !adding;
            return (
              <button
                key={townKey(t)}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => {
                  setActive(i);
                  setAdding(false);
                }}
                className={cn("min-h-10 px-3.5 rounded-full border t-label font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition", on ? "bg-ink text-warmbg border-ink" : "bg-card text-ink border-line hover:border-orbit-400")}
              >
                {t.title}
                {count > 0 && <span className={cn("min-w-5 h-5 px-1 rounded-full t-caption font-extrabold inline-flex items-center justify-center", on ? "bg-warmbg text-ink" : "bg-orbit-600 text-white")}>{count}</span>}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setAdding(true)}
            aria-pressed={adding}
            className={cn("min-h-10 px-3.5 rounded-full border border-dashed t-label font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition", adding ? "border-orbit-600 text-orbit-700 bg-orbit-50" : "border-line text-orbit-700 hover:border-orbit-400")}
          >
            <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
            Another place
          </button>
        </div>

        {adding && (
          <form onSubmit={find} className="mb-3 rounded-2xl border border-line bg-card p-3">
            <label htmlFor="pick-town" className="block t-label font-bold text-ink">
              {towns.length ? "Where else are you going?" : "Where are you going?"}
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="pick-town"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Town or city name"
                autoComplete="off"
                autoFocus
                enterKeyHint="search"
                className="flex-1 min-w-0 min-h-11 px-3.5 rounded-xl border border-line bg-warmbg text-ink t-body font-medium outline-none focus:border-orbit-500"
              />
              <button type="submit" disabled={query.trim().length < 3 || finding} className="min-h-11 px-4 rounded-xl bg-orbit-600 hover:bg-orbit-700 text-white t-label font-extrabold transition disabled:opacity-40 shrink-0">
                {finding ? "Finding…" : "Find"}
              </button>
            </div>
            {notFound && (
              <p role="alert" className="mt-2 t-caption font-medium text-rose-700 dark:text-rose-300">
                {notFound}
              </p>
            )}
          </form>
        )}

        {town && !adding && (
          <>
            <p className="t-body font-medium text-muted mb-3">Well-known places around {town.title}. Tick the ones you want to see.</p>

            {!sights && failed !== key && (
              <ul className="space-y-2.5" aria-busy="true" aria-label="Finding places">
                {[0, 1, 2, 3].map((i) => (
                  <li key={i} className="h-[88px] rounded-2xl bg-well animate-pulse" />
                ))}
              </ul>
            )}

            {failed === key && (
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
                <p className="t-body font-bold text-ink">No well-known places found near {town.title}</p>
                <p className="t-caption font-medium text-muted mt-1">Add your stops there yourself from the plan, or try another place.</p>
              </div>
            )}

            {!!sights?.length && (
              <>
                <ul className="space-y-2.5">
                  {sights.map((s) => {
                    const added = inPlan.has(norm(s.title));
                    const on = !added && isPicked(s.title);
                    return (
                      <li key={s.title}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={on}
                          disabled={added}
                          onClick={() => toggle(s)}
                          className={cn("w-full text-left p-2.5 rounded-2xl border bg-card flex items-center gap-3 transition", on ? "border-orbit-600 ring-1 ring-orbit-600" : "border-line", added ? "opacity-60" : !on && "hover:border-orbit-400")}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={s.photo.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-[68px] h-[68px] rounded-xl object-cover bg-well shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block t-body font-extrabold text-ink leading-snug line-clamp-2">{s.title}</span>
                            {s.about && <span className="block t-caption font-medium text-muted leading-snug line-clamp-2 mt-0.5">{s.about}</span>}
                          </span>
                          {added ? (
                            <span className="px-2.5 py-1 rounded-full bg-well t-caption font-bold text-muted shrink-0">In plan</span>
                          ) : (
                            <span className={cn("w-7 h-7 rounded-full border-2 shrink-0 flex items-center justify-center transition", on ? "bg-orbit-600 border-orbit-600 text-white" : "border-line text-transparent")} aria-hidden>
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
          </>
        )}
      </Sheet>
      {credits && shownPhotos.length > 0 && <PhotoCreditsSheet photos={shownPhotos} onClose={() => setCredits(false)} />}
    </>
  );
}
