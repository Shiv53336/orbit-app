"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import type { ArrangeMode } from "@/lib/arrange";
import { PaymentRequired, paidPlansEnabled, reserveTrip, tripMade, useEntitlement } from "@/lib/billing";
import { MAX_TRIP_DAYS, NO_DATES, fmtSpan, spanDays } from "@/lib/dates";
import { toDestinations, type PlaceStay } from "@/lib/destinations";
import { haversineKm } from "@/lib/haversine";
import { useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { MAX_TRIP_NAME, autoTripName, countryOf, daysWithSights, daysWords, moveDay, placeCase, shareDays, typedPlace } from "@/lib/newTrip";
import { placesNearby } from "@/lib/nearPlaces";
import { repo } from "@/lib/repo";
import { defaultDays } from "@/lib/repo/local";
import { navigate } from "@/lib/router";
import { placeScene, sceneFile } from "@/lib/silhouette";
import type { AppUser, Trip, TripAgency } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { sameName } from "@/lib/whichPlace";
import { cachedPlace, placeKey, type Sight } from "@/lib/wikiPlaces";
import { artFor, PaperButton, RoundButton, Ticket } from "../../paper";
import { usePlaceSearch } from "../../trip/usePlaceSearch";
import { useStaySpots } from "../../trip/useStaySpots";
import type { DayRange } from "../../ui/RangeCalendar";
import { Icon } from "../../ui/Icon";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import type { TripDraft } from "../NewOrbitSheet";
import { PaywallSheet } from "../PaywallSheet";
import { FullPage } from "./FullPage";
import { MoreOptions } from "./MoreOptions";
import { StepSee, type SeePlace } from "./StepSee";
import { StepWhen } from "./StepWhen";
import { StepWhere, fromHit, type NewPlace, type WaitingPlace } from "./StepWhere";
import { TripReady } from "./TripReady";
import { themeOf, useBadgeDraft } from "./badge";
import { blankTrip, forgetTrip, hasWork, keepTrip, keptKey, keptTrip, sameStart, type TripInMaking } from "./kept";
import { MoreRow, Stamps, StepPicture, firstHit } from "./pieces";
import { useQuiet } from "./useQuiet";
import "./newtrip.css";

/** A place picked in step 1: what the trip keeps of it, and what the steps show with it */
export interface TripPlace extends PlaceStay {
  /** Where it is ("Kyoto Prefecture, Japan") */
  detail?: string;
  /** A country, a state or an island */
  wide?: boolean;
  /** Added before there was a list for it (typed on Home, with no signal, or faster than the search): it may be half a name or several places', until that is known */
  asTyped?: boolean;
}

/** "Did you mean …?" */
interface Asked {
  typed: NewPlace;
  meant: NewPlace;
  /** The place on the route it is about */
  id?: string;
  several?: boolean;
}

export type Step = "where" | "when" | "see";
const ASK: Record<Step, string> = { where: "Where are you going?", when: "When are you going?", see: "What do you want to see?" };
const many = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * A new trip, in three steps over a picture of the place: where, when, what to see. The ticket on top fills in
 * as it goes. Nothing is saved until "Create trip"; then the finished ticket offers the plan and the invite.
 * Closed half way, it is all there the next time (kept.ts).
 * An agency that brings its itinerary as a file (`thenImport`) skips the sights: the file has the stops.
 */
export function NewTripFlow({ user, draft: asked, agency, thenImport, onImport, onClose }: { user: AppUser; draft?: TripDraft; agency?: TripAgency; thenImport: boolean; onImport?: () => void; onClose: () => void }) {
  const online = useOnline();
  /** The server gives a new trip its plan, so without a connection it can be filled in but not made */
  const needsSignal = !online && paidPlansEnabled();
  const steps: Step[] = thenImport ? ["where", "when"] : ["where", "when", "see"];
  // Where it starts: with what was filled in before it was closed, unless somebody comes with another place now
  const key = keptKey(user.id, !!agency);
  const [open] = useState(() => {
    const before = keptTrip(key);
    const start = !before || (asked && !sameStart(before.draft, asked)) ? blankTrip(asked) : before;
    return { start, blank: blankTrip(start.draft), other: before && before !== start ? before : null };
  });
  const { start } = open;
  /** Nothing filled in: what "Start over" goes back to, and what tells whether there is anything to keep */
  const [blank, setBlank] = useState(start === keptTrip(key) ? open.blank : start);
  const draft = blank.draft;
  const [step, setStep] = useState<Step>(steps.includes(start.step) ? start.step : steps[steps.length - 1]);
  const at = steps.indexOf(step);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Trip | null>(null);
  const { hush, settle, onClickCapture } = useQuiet();
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  const [range, setRange] = useState<DayRange>(start.range);

  // ---- Where ----
  const [stays, setStays] = useState<TripPlace[]>(start.stays);
  const [daysByHand, setDaysByHand] = useState(start.daysByHand);
  /** What was typed on the ticket; null: the name follows the places */
  const [typed, setTyped] = useState<string | null>(start.typed);
  const name = typed ?? autoTripName(stays);
  // A trip that has a name and no place yet: the name may be one ("Goa with friends"), and is looked up as it always was
  const [named, setNamed] = useState("");
  useEffect(() => {
    const q = stays.length ? "" : (typed ?? "").trim();
    const t = setTimeout(() => setNamed(q.length >= 3 ? q : ""), q ? 700 : 0);
    return () => clearTimeout(t);
  }, [typed, stays.length]);
  /** The nearest place before it on the route that is on the map */
  const before = (i: number) => stays.slice(0, i).findLast((s) => s.coords)?.coords ?? null;
  const looked = useMemo(() => (stays.length ? stays.map((s, i) => (s.asTyped ? { ...s, near: before(i) } : s)) : named ? [{ name: named, tripName: true }] : []), [stays, named]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The first place that was added before there was a list, looked up in the one it missed */
  const late = stays.findIndex((s) => s.asTyped && !s.coords);
  const brought = stays[late] as TripPlace | undefined;
  const { hits: like, answered, failed: lost, retry: searchAgain } = usePlaceSearch(brought?.name ?? "", brought ? before(late) : null, online);
  const found = brought && answered ? typedPlace(brought.name, like, undefined, before(late)) : null;
  /** Where the places are that came without a pin, and the place a name alone may stand for */
  const { spots, looks, retry: lookAgain } = useStaySpots(looked, online);
  const main = stays.length ? null : (spots[0] ?? null);
  /** Places a short way from the route, to tick */
  const nearby = useMemo(() => placesNearby(stays.map((s, i) => ({ name: s.name, country: countryOf(s.detail) || undefined, coords: s.coords ?? spots[i]?.at ?? null }))), [stays, spots.map((s) => s?.title).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Each place's scene: the one its trip will show */
  const scenes = stays.map((s, i) => placeScene({ name: s.name, coords: s.coords ?? spots[i]?.at }));

  // ---- When ----
  const suggested = range.from === blank.range.from && range.to === blank.range.to;
  const [unsure, setUnsure] = useState(start.unsure);
  /** The suggested dates count as the trip's only once they have been seen */
  const [dated, setDated] = useState(start.dated);
  const days = Math.min(MAX_TRIP_DAYS, range.to ? spanDays(range.from, range.to) : 1);
  /** The days there are to share. Between two taps on the calendar there is no length yet: it stays as it was */
  const total = range.to ? days : Math.max(1, stays.reduce((n, s) => n + s.days, 0));
  function changeRange(next: DayRange) {
    setError(null);
    if (next.to) setStays(shareDays(stays, spanDays(next.from, next.to), daysByHand));
    setRange(next);
  }
  function changeUnsure(on: boolean) {
    // Between two taps on the calendar there is no length: then it is one day
    if (on && !range.to) changeRange({ from: range.from, to: range.from });
    setError(null);
    setUnsure(on);
  }

  // ---- What to see ----
  const [picked, setPicked] = useState<Record<string, Sight[]>>(start.picked);
  const [mode, setMode] = useState<ArrangeMode>(start.mode);
  /** The sights were shown here (or there are none), so an empty plan needn't open the same list again */
  const seenSights = useRef(false);
  /** "Days 1 to 2", and for a place the route comes back to "Days 1 to 2 and day 5" */
  const daysIn = (i: number) => {
    const words = toDestinations(stays).flatMap((d, j) => (stays[j].name === stays[i].name ? [daysWords(d.fromDay, d.toDay)] : []));
    return [words[0], ...words.slice(1).map((w) => w.toLowerCase())].join(" and ");
  };
  const places: SeePlace[] = stays.length
    ? toDestinations(stays).map((d, i) => ({ id: d.id, name: d.name, look: stays[i].coords ? null : stays[i].asTyped && online && !spots[i] ? (lost ? "failed" : "looking") : looks[i], at: (stays[i].wide ? spots[i]?.at : null) ?? stays[i].coords ?? spots[i]?.at ?? null, scene: scenes[i], again: stays.findIndex((s) => s.name === d.name) < i, days: stays.length > 1 ? daysIn(i) : undefined }))
    : main
      ? [{ id: "name", name: main.title, at: main.at, scene: placeScene({ name: name || main.title, coords: main.at }) }]
      : [];
  /** Ticked sights of the places that are on the route now */
  const sights = places.reduce((n, p) => n + (picked[p.id]?.length ?? 0), 0);

  // ---- More options ----
  const badge = useBadgeDraft({ start: null, icon: draft?.icon, color: draft?.color, before: start.badge });
  /** null: as every trip of this kind starts */
  const [approveSet, setApprove] = useState<boolean | null>(start.approve);
  const approve = approveSet ?? !!agency;
  const group = useMemo(() => draft?.travelers ?? [], [draft?.travelers]);
  const [coming, setComing] = useState(start.coming);
  const [more, setMore] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const entitlement = useEntitlement(user.id);

  // ---- Kept while the app is open ----
  const now: TripInMaking = { draft, step, stays, daysByHand, typed, range, unsure, dated, picked, mode, approve: approveSet, coming, badge: badge.choice };
  const work = hasWork(now, blank);
  const kept = useRef(start === keptTrip(key));
  const over = useRef(false);
  useEffect(() => {
    if (over.current) return;
    if (work) keepTrip(key, now);
    // Emptied by hand: nothing to come back to. Another trip that was kept before stays until this one has something in it
    else if (kept.current) forgetTrip(key);
    if (work) kept.current = true;
  });
  /** Fills the form with a trip in the making */
  function fill(t: TripInMaking, empty: TripInMaking) {
    setBlank(empty);
    setStays(t.stays);
    setDaysByHand(t.daysByHand);
    setTyped(t.typed);
    setRange(t.range);
    setUnsure(t.unsure);
    setDated(t.dated);
    setPicked(t.picked);
    setMode(t.mode);
    setApprove(t.approve);
    setComing(t.coming);
    badge.restore(t.badge);
    seenSights.current = false;
    gap.current = null;
    setError(null);
    setHalf(null);
    setStep(steps.includes(t.step) ? t.step : steps[steps.length - 1]);
    scroller.current?.scrollTo({ top: 0 });
    scroller.current?.querySelector<HTMLElement>("[data-page-head]")?.focus({ preventScroll: true });
  }
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  function startOver() {
    const was = now;
    const wasBlank = blank;
    // The last trip's group and the suggested dates stay; a place that came along is one of the things to clear
    const empty = blankTrip(draft && { ...draft, name: "", place: undefined });
    fill(empty, empty);
    hush();
    toast("All cleared", {
      label: "Undo",
      run: () => {
        keepTrip(key, was);
        if (alive.current && !over.current) fill(was, wasBlank);
      },
    });
  }
  // Opened for another place while a trip was half made: that one is a tap away, not gone
  useEffect(() => {
    const other = open.other;
    if (!other) return;
    toast(`${other.typed ?? (autoTripName(other.stays) || "The trip you started")} is still here`, { label: "Go back to it", run: () => alive.current && !over.current && fill(other, blankTrip(other.draft)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- The ticket ----
  const ticket = useRef<HTMLDivElement>(null);
  const pictures = places.map((p) => [sceneFile(p.scene)]);
  /** A place was added: its stamp comes down on the ticket, and the ticket gives a little */
  const count = useRef(stays.length);
  useLayoutEffect(() => {
    const grew = stays.length > count.current;
    count.current = stays.length;
    if (!grew || reducedMotion()) return;
    navigator.vibrate?.(12);
    const all = ticket.current?.querySelectorAll<HTMLElement>("[data-stamp]");
    if (!all?.length || stays.length > 3) return;
    all[all.length - 1].animate?.([{ transform: "translateY(-46px) scale(1.7) rotate(14deg)", opacity: 0 }, { transform: "scale(.93)", opacity: 1, offset: 0.7 }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.4,0,.6,1)" });
    ticket.current?.animate?.([{ transform: "none" }, { transform: "translateY(3px)" }, { transform: "none" }], { duration: 200, delay: 220 });
  }, [stays.length]);

  /** Typed in step 1 and not tapped: "Next" takes it along */
  const waiting = useRef<WaitingPlace | null>(null);
  /** Half a name, or one that `several` places have: "Did you mean Sintra?" stands over the buttons until it is answered, or something else is typed. `id`: it is on the route already */
  const [half, setHalf] = useState<Asked | null>(null);
  function ask(q: Asked) {
    setError(null);
    setHalf(q);
    // "Next" is "Yes" now: the second tap of a double tap is not an answer
    settle();
  }
  function answer(p: NewPlace) {
    const id = half?.id;
    setHalf(null);
    if (id) nowKnown(id, p);
    // Half the name of the place that was added last: it is there
    else if (stays[stays.length - 1]?.name !== p.name) addPlace(p);
    if (step === "where") go("when");
    else settle();
  }
  /** Which place it is: what a list would have said when it was added */
  function nowKnown(id: string, p: NewPlace) {
    const was = spots[stays.findIndex((s) => s.id === id)]?.at;
    // Sights that were ticked for another place of that name
    if (was && p.coords && haversineKm(was, p.coords) > 150) setPicked(({ [id]: _gone, ...rest }) => rest);
    setStays((list) => list.map((s) => (s.id === id ? { ...s, ...p, asTyped: undefined } : s)));
  }
  // The list came after "Next": the same rule as if it had been there. Step 1 itself asks when somebody goes on
  useEffect(() => {
    if (!brought || !answered || half || busy || made) return;
    if (found?.hit ? step === "where" && !work : step === "where") return;
    if (found?.meant) ask({ typed: { name: brought.name, coords: null }, meant: fromHit(found.meant), id: brought.id, several: found.several });
    else nowKnown(brought.id, found?.hit ? fromHit(found.hit) : { name: brought.name, coords: null });
  });
  /** What stands in the search box when step 1 shows: a name that was typed on Home and is another place's too */
  const [words, setWords] = useState("");
  /** Where on the route that place was: the one that is picked instead goes there */
  const gap = useRef<{ name: string; at: number } | null>(null);
  /** Not that one of the places with this name: the others are in the list */
  function another() {
    if (half?.id) {
      gap.current = { name: half.typed.name, at: stays.findIndex((s) => s.id === half.id) };
      removePlace(half.id);
      if (step !== "where") go("where");
      setWords(half.typed.name);
    } else {
      setHalf(null);
      firstHit()?.focus();
    }
    // "Next" is where that button was
    settle();
  }
  function addPlace(p: NewPlace) {
    setError(null);
    setHalf(null);
    // What was under the finger is somewhere else now
    hush();
    const to = gap.current && sameName(p.name, gap.current.name) ? gap.current.at : stays.length;
    gap.current = null;
    setStays((list) => shareDays([...list.slice(0, to), { id: newId(), days: 1, ...p, name: p.coords ? p.name : placeCase(p.name) }, ...list.slice(to)], total, daysByHand));
    scroller.current?.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  }
  function removePlace(id: string) {
    hush();
    setHalf(null);
    setStays((list) =>
      shareDays(
        list.filter((s) => s.id !== id),
        total,
        daysByHand,
      ),
    );
    setPicked(({ [id]: _gone, ...rest }) => rest);
  }
  const earlier = (i: number) =>
    setStays((list) => {
      const next = [...list];
      next.splice(i - 1, 0, ...next.splice(i, 1));
      return shareDays(next, total, daysByHand);
    });
  const toggleSight = (id: string, s: Sight) =>
    setPicked((p) => {
      const was = p[id] ?? [];
      return { ...p, [id]: was.some((x) => x.title === s.title) ? was.filter((x) => x.title !== s.title) : [...was, s] };
    });

  function go(to: Step) {
    setError(null);
    // Not answered: it is asked again there, or on the way on
    setHalf(null);
    setWords("");
    if (to === "when") setDated(true);
    setStep(to);
    // The same button is another one now: the second tap of a double tap is not for it
    settle();
  }
  // Each step starts at its top, with its question read out
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    scroller.current?.scrollTo({ top: 0 });
    scroller.current?.querySelector<HTMLElement>("[data-page-head]")?.focus({ preventScroll: true });
  }, [step]);

  function moreDone() {
    setMore(false);
    // That button lay right over "Create trip"
    settle();
  }

  function back() {
    if (busy) return;
    if (made || at === 0) onClose();
    else go(steps[at - 1]);
  }
  function next() {
    if (step === "where") {
      if (waiting.current) {
        const { place, meant, several } = waiting.current;
        if (meant) return ask({ typed: place, meant, several });
        addPlace(place);
        return go("when");
      }
      if (brought && found?.meant) return ask({ typed: { name: brought.name, coords: null }, meant: fromHit(found.meant), id: brought.id, several: found.several });
      // The well-known one of that name, with its pin
      if (brought && found?.hit) nowKnown(brought.id, fromHit(found.hit));
      if (!stays.length && !name.trim()) return setError("Pick a place first, or give your trip a name.");
      return go("when");
    }
    if (step === "when") {
      // One day picked and nothing more: a trip of one day
      if (!range.to) changeRange({ from: range.from, to: range.from });
      if (stays.length > (range.to ? days : 1)) return setError(`${many(stays.length, "place")} need at least ${stays.length} days.`);
      if (steps.length > 2) return go("see");
    }
    void create();
  }

  async function create() {
    if (needsSignal) return setError("You're offline. Connect to the internet to create the trip. What you filled in stays here.");
    setBusy(true);
    setError(null);
    try {
      // Free, except a client trip after the agency's first (lib/plans.ts). The server reserves the id with its plan.
      let slot: Awaited<ReturnType<typeof reserveTrip>>;
      try {
        slot = await reserveTrip(user.id, !!agency);
      } catch (err) {
        if (err instanceof PaymentRequired) {
          setPaywall(true);
          return;
        }
        throw err;
      }
      const cover = await badge.store();
      const n = range.to ? days : 1;
      // A place added by its name gets the pin that was found for it
      const pinned: PlaceStay[] = stays.map((s, i) => ({ id: s.id, name: s.name, coords: s.coords ?? spots[i]?.at ?? null, days: s.days }));
      // One place too: the trip's picture is of the place, whatever the trip is called, on everyone's phone
      const destinations = pinned.length ? toDestinations(pinned) : undefined;
      const several = pinned.length > 1;
      const chosen = Object.fromEntries(places.map((p) => [p.id, picked[p.id] ?? []]));
      const trip = await repo().createTrip(
        {
          ...slot,
          name: (name.trim() || "My trip").slice(0, MAX_TRIP_NAME),
          startDate: unsure ? NO_DATES : range.from,
          dayCount: n,
          ...(sights ? { days: daysWithSights(defaultDays(n), pinned, chosen, mode) } : {}),
          travelerNames: coming,
          theme: themeOf(badge.color),
          badge: cover,
          destinations,
          ...(agency ? { agency } : {}),
        },
        user,
      );
      tripMade(user.id, !!agency);
      // Made: the next New trip starts empty
      over.current = true;
      if (kept.current) forgetTrip(key);
      track("trip_created", { plan: slot.plan ?? "none", places: destinations?.length ?? 1, days: n });
      if (approve !== ((trip.joinPolicy ?? "open") === "approval"))
        await repo()
          .updateTrip(trip.id, { joinPolicy: approve ? "approval" : "open" }, trip)
          .catch(() => toastError("Couldn't save who can join. You can set it in Trip info."));
      if (thenImport) {
        patchTripUI(trip.id, { importOpen: true });
        return openPlan(trip);
      }
      // No list of sights could be shown (no signal): the plan offers it once there is one
      if (!several && !sights && !seenSights.current && (pinned.length || cachedPlace(placeKey(trip.name)))) patchTripUI(trip.id, { pickPlaces: true });
      hush(600);
      setMade(trip);
    } catch (err) {
      toastError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function openPlan(trip: Trip) {
    onClose();
    navigate({ name: "trip", tripId: trip.id, tab: "itinerary" });
  }

  const onSeen = useCallback(() => {
    seenSights.current = true;
  }, []);
  const moreLine = ["Cover", group.length ? `${many(coming.length, "traveller")} on the list` : "", approve ? "you approve who joins" : "who can join"].filter(Boolean).join(", ");
  const moreRow = (
    <MoreRow
      line={moreLine}
      onClick={() => {
        setMore(true);
        // The second tap would land on the dimmed page above the sheet and close it again
        hush();
      }}
    />
  );
  // Only a name so far: the place it may stand for is drawn, but none is chosen yet
  const where = stays.map((s) => s.name).join(", ") || (main ? `With a picture of ${main.title}` : "Your trip starts with a place");

  if (made)
    return (
      <FullPage labelledBy="nt-title" onBack={onClose} onClickCapture={onClickCapture}>
        <TripReady trip={made} pictures={pictures.length ? pictures : [[artFor(made)]]} spread={mode === "spread"} onOpen={() => openPlan(made)} onHome={onClose} />
      </FullPage>
    );

  return (
    <FullPage labelledBy="nt-title" onBack={back} onClickCapture={onClickCapture}>
      <div ref={scroller} className="nt-scroll" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 22)}>
        <div className={cn("pp-bar nt-bar", scrolled && "pp-bar-on")}>
          <RoundButton label={at ? "Back" : "Close"} icon="chevronLeft" onClick={back} />
          <p className="pp-bar-title">{agency ? "New client trip" : "New trip"}</p>
          <span className="nt-step">
            {at + 1} of {steps.length}
          </span>
        </div>
        <div className="pp-hero nt-hero">
          <StepPicture sources={pictures[0] ?? ["/art/hills.jpg"]} />
          <div className="pp-hero-text">
            <h2 id="nt-title" data-page-head tabIndex={-1} className={cn("nt-ask", step === "where" && "nt-ask-first")}>
              {ASK[step]}
            </h2>
            <div className="pp-days" aria-hidden>
              {steps.map((s, i) => (
                <i key={s} style={{ "--p": i <= at ? "100%" : "0%" } as React.CSSProperties} />
              ))}
            </div>
          </div>
        </div>
        <div ref={ticket}>
          <Ticket
            label="Your trip"
            className="nt-tk"
            stub={
              <p className="nt-facts" aria-live="polite">
                <b>{!dated ? "No dates yet" : unsure ? `${many(days, "day")}, dates to pick` : range.to ? fmtSpan(range.from, range.to) : `From ${fmtSpan(range.from, range.from)}`}</b>
                {dated && !unsure && range.to && <span>{many(days, "day")}</span>}
                {sights > 0 && <span>{many(sights, "sight")}</span>}
              </p>
            }
          >
            <label className="nt-naming">
              <NameField value={name} onChange={(v) => (setTyped(v), setError(null))} onLeave={() => setTyped((t) => (t?.trim() ? t : null))} />
              <span className="nt-where">{where}</span>
            </label>
            <Stamps pictures={pictures} />
          </Ticket>
        </div>
        <div className="nt-body">
          {needsSignal && (
            <p className="nt-note nt-offline" role="status">
              <Icon name="wifiOff" className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
              You&apos;re offline. You can fill this in now, but the trip can only be made once you&apos;re connected.
            </p>
          )}
          {step === "where" && <StepWhere key={words} start={words} stays={stays} placed={stays.map((s, i) => !!(s.coords || spots[i]))} nearby={nearby} arts={scenes.map(sceneFile)} online={online} hint={draft?.hint} waiting={waiting} onTyping={() => setHalf(null)} onAdd={addPlace} onRemove={removePlace} onEarlier={earlier} onImport={onImport} onStartOver={work ? startOver : undefined} />}
          {step === "when" && (
            <StepWhen
              range={range}
              onRange={changeRange}
              unsure={unsure}
              // A client trip is sold with its dates
              onUnsure={agency ? undefined : changeUnsure}
              note={!range.to ? "Now tap the last day." : `${suggested ? `${draft?.datesHint ?? "Suggested dates: tap to change them."} ` : ""}Not sure yet? You can change the dates any time.`}
              stays={stays}
              arts={scenes.map(sceneFile)}
              onDays={(i, by) => {
                setDaysByHand(true);
                setStays((list) => {
                  const d = moveDay(
                    list.map((s) => s.days),
                    i,
                    by,
                  );
                  return list.map((s, j) => ({ ...s, days: d[j] }));
                });
              }}
              more={at === steps.length - 1 ? moreRow : undefined}
            />
          )}
          {step === "see" && (
            <StepSee places={places} online={online} picked={picked} onToggle={toggleSight} mode={mode} onMode={setMode} days={days} onLookAgain={() => (lookAgain(), searchAgain())} onSeen={onSeen} more={moreRow} />
          )}
        </div>
      </div>
      <div className="pp-dock nt-dock">
        {error && (
          <p className="nt-err" role="alert">
            {error}
          </p>
        )}
        {half && (
          <>
            <p className="nt-mean" role="alert">
              <b>Did you mean {half.meant.name}?</b>
              {(half.meant.detail || (half.several && half.meant.wide)) && <span>{half.meant.detail ?? "The country"}</span>}
            </p>
            {half.several ? <PaperButton onClick={another}>No, another one</PaperButton> : <PaperButton onClick={() => answer(half.typed)}>Keep “{half.typed.name}”</PaperButton>}
          </>
        )}
        {at > 0 && !half && <PaperButton className="nt-back" icon="chevronLeft" aria-label="Back" disabled={busy} onClick={back} />}
        <PaperButton tone="navy" loading={busy} onClick={half ? () => answer(half.meant) : next}>
          {half ? `Yes, ${half.meant.name}` : busy ? "Creating your trip" : at === steps.length - 1 ? (thenImport ? "Create and import" : "Create trip") : step === "where" ? "Next: dates" : "Next: sights"}
        </PaperButton>
      </div>
      {more && <MoreOptions badge={badge} of={{ name: name.trim() || "My trip", days: [], destinations: toDestinations(stays.map((s, i) => ({ ...s, coords: s.coords ?? spots[i]?.at ?? null }))) }} approve={approve} onApprove={setApprove} group={group} coming={coming} onComing={setComing} agency={agency} onDone={moreDone} onClose={() => setMore(false)} />}
      {paywall && (
        <PaywallSheet
          user={user}
          reason="new-trip"
          big={!!agency}
          entitlement={entitlement}
          onClose={() => setPaywall(false)}
          onDone={() => {
            setPaywall(false);
            // Bought a pass or Pro: create the trip the person was making
            void create();
          }}
        />
      )}
    </FullPage>
  );
}

/** The trip's name, typed right on the ticket. It grows with a long name instead of cutting it. */
function NameField({ value, onChange, onLeave }: { value: string; onChange: (v: string) => void; onLeave: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "0";
      el.style.height = `${el.scrollHeight + 2}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value]);
  return (
    <textarea
      ref={field}
      rows={1}
      maxLength={MAX_TRIP_NAME}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\s*\n\s*/g, " "))}
      onBlur={onLeave}
      onKeyDown={(e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
      enterKeyHint="done"
      autoComplete="off"
      placeholder="Name your trip"
      aria-label="Trip name"
      className={cn("nt-name", value.length > 15 && "nt-name-long")}
    />
  );
}
