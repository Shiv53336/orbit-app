"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import type { ArrangeMode } from "@/lib/arrange";
import { PaymentRequired, reserveTrip, tripMade, useEntitlement } from "@/lib/billing";
import { MAX_TRIP_DAYS, addDays, fmtSpan, spanDays, toISODate } from "@/lib/dates";
import { toDestinations, type PlaceStay } from "@/lib/destinations";
import { useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { MAX_TRIP_NAME, autoTripName, daysWithSights, daysWords, moveDay, placeCase, restay, stretchStays } from "@/lib/newTrip";
import { cachedPhoto, photoKey, rememberPhoto, type PlacePhoto, type Sight } from "@/lib/placePhoto";
import { repo } from "@/lib/repo";
import { defaultDays } from "@/lib/repo/local";
import { navigate } from "@/lib/router";
import type { AppUser, Trip, TripAgency } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { PaperButton, RoundButton, Ticket, artFor } from "../../paper";
import { PhotoCreditsSheet } from "../../trip/PhotoCredits";
import { useStayPhotos } from "../../trip/useStayPhotos";
import type { DayRange } from "../../ui/RangeCalendar";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import type { TripDraft } from "../NewOrbitSheet";
import { PaywallSheet } from "../PaywallSheet";
import { FullPage } from "./FullPage";
import { MoreOptions } from "./MoreOptions";
import { StepSee, type SeePlace } from "./StepSee";
import { StepWhen } from "./StepWhen";
import { StepWhere } from "./StepWhere";
import { TripReady } from "./TripReady";
import { themeOf, useBadgeDraft } from "./badge";
import { MoreRow, Stamps, StepPicture, placeSources } from "./pieces";
import "./newtrip.css";

/** A place picked in step 1: what the trip keeps of it, and what the steps show with it */
export interface TripPlace extends PlaceStay {
  /** Where it is ("Kyoto Prefecture, Japan") */
  detail?: string;
  /** A country, a state or an island */
  wide?: boolean;
  /** Orbit's drawing for it, when one was chosen by hand (the ideas) */
  art?: string;
}

type Step = "where" | "when" | "see";
const ASK: Record<Step, string> = { where: "Where are you going?", when: "When are you going?", see: "What do you want to see?" };
const many = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const artOf = (p: Pick<TripPlace, "name" | "art">) => (p.art ? `/art/${p.art}.jpg` : artFor({ name: p.name, days: [] }));

/**
 * A new trip, in three steps over a picture of the place: where, when, what to see. The ticket on top fills in
 * as it goes. Nothing is saved until "Create trip"; then the finished ticket offers the plan and the invite.
 * An agency that brings its itinerary as a file (`thenImport`) skips the sights: the file has the stops.
 */
export function NewTripFlow({ user, draft, agency, thenImport, onImport, onClose }: { user: AppUser; draft?: TripDraft; agency?: TripAgency; thenImport: boolean; onImport?: () => void; onClose: () => void }) {
  const online = useOnline();
  const steps: Step[] = thenImport ? ["where", "when"] : ["where", "when", "see"];
  const [step, setStep] = useState<Step>("where");
  const at = steps.indexOf(step);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ trip: Trip; sights: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  const [range, setRange] = useState<DayRange>(() => ({ from: draft?.start ?? toISODate(addDays(new Date(), 7)), to: draft?.end ?? toISODate(addDays(new Date(), 10)) }));
  const [first] = useState(range);

  // ---- Where ----
  const [stays, setStays] = useState<TripPlace[]>(() => (draft?.place?.trim() ? [{ id: newId(), name: placeCase(draft.place.trim()), coords: null, days: spanDays(range.from, range.to ?? range.from) }] : []));
  /** What was typed on the ticket; null: the name follows the places */
  const [typed, setTyped] = useState<string | null>(draft?.name || null);
  const name = typed ?? autoTripName(stays);
  // A trip that has a name and no place yet: the name may be one ("Goa with friends"), and is looked up as it always was
  const [named, setNamed] = useState("");
  useEffect(() => {
    const q = stays.length ? "" : (typed ?? "").trim();
    const t = setTimeout(() => setNamed(q.length >= 3 ? q : ""), q ? 700 : 0);
    return () => clearTimeout(t);
  }, [typed, stays.length]);
  const looked = useMemo(() => (stays.length ? stays : named ? [{ name: named }] : []), [stays, named]);
  const photos = useStayPhotos(looked, online);
  const main: PlacePhoto | null = photos[0] ?? null;

  // ---- When ----
  const suggested = range.from === first.from && range.to === first.to;
  /** The suggested dates count as the trip's only once they have been seen */
  const [dated, setDated] = useState(false);
  const days = Math.min(MAX_TRIP_DAYS, range.to ? spanDays(range.from, range.to) : 1);
  function changeRange(next: DayRange) {
    setError(null);
    if (next.to) {
      const n = spanDays(next.from, next.to);
      setStays((list) => (list.length > 1 ? stretchStays(list, Math.max(list.length, list.reduce((a, s) => a + s.days, 0)), n) : list.map((s) => ({ ...s, days: n }))));
    }
    setRange(next);
  }

  // ---- What to see ----
  const [picked, setPicked] = useState<Record<string, Sight[]>>({});
  const [mode, setMode] = useState<ArrangeMode>("spread");
  /** The sights were shown here (or there are none), so an empty plan needn't open the same list again */
  const seenSights = useRef(false);
  const places: SeePlace[] = stays.length
    ? toDestinations(stays).map((d, i) => ({ id: d.id, name: d.name, at: (stays[i].wide ? photos[i]?.at : null) ?? stays[i].coords ?? photos[i]?.at ?? null, art: artOf(stays[i]), days: stays.length > 1 ? daysWords(d.fromDay, d.toDay) : undefined }))
    : main?.at
      ? [{ id: "name", name: main.title, at: main.at, art: artOf({ name: main.title }) }]
      : [];
  const sights = places.reduce((n, p) => n + (picked[p.id]?.length ?? 0), 0);

  // ---- More options ----
  const badge = useBadgeDraft({ start: null, icon: draft?.icon, color: draft?.color, place: main, auto: true });
  const [approve, setApprove] = useState(!!agency);
  const group = useMemo(() => draft?.travelers ?? [], [draft?.travelers]);
  const [coming, setComing] = useState(group);
  const [more, setMore] = useState(false);
  const [credits, setCredits] = useState<PlacePhoto[] | null>(null);
  const [paywall, setPaywall] = useState(false);
  const entitlement = useEntitlement(user.id);

  // ---- The ticket ----
  const ticket = useRef<HTMLDivElement>(null);
  const pictures = stays.length ? stays.map((s, i) => placeSources(photos[i], artOf(s))) : main ? [placeSources(main, artOf({ name: main.title }))] : [];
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

  function addPlace(p: Omit<TripPlace, "id" | "days">) {
    setError(null);
    setStays((list) => restay(list, [...list, { id: newId(), days: 1, ...p, name: p.coords ? p.name : placeCase(p.name) }], Math.max(days, list.length + 1)));
    scroller.current?.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  }
  function removePlace(id: string) {
    setStays((list) =>
      restay(
        list,
        list.filter((s) => s.id !== id),
        days,
      ),
    );
    setPicked(({ [id]: _gone, ...rest }) => rest);
  }
  const earlier = (i: number) =>
    setStays((list) => {
      const next = [...list];
      next.splice(i - 1, 0, ...next.splice(i, 1));
      return next;
    });
  const toggleSight = (id: string, s: Sight) =>
    setPicked((p) => {
      const was = p[id] ?? [];
      return { ...p, [id]: was.some((x) => x.title === s.title) ? was.filter((x) => x.title !== s.title) : [...was, s] };
    });

  function go(to: Step) {
    setError(null);
    if (to === "when") setDated(true);
    setStep(to);
  }
  // Each step starts at its top, with its question read out
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    scroller.current?.scrollTo({ top: 0 });
    scroller.current?.querySelector<HTMLElement>("[data-page-head]")?.focus({ preventScroll: true });
  }, [step]);

  function back() {
    if (busy) return;
    if (made || at === 0) onClose();
    else go(steps[at - 1]);
  }
  function next() {
    if (step === "where") {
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
      // A place added by its name gets the pin its photo came with
      const pinned: PlaceStay[] = stays.map((s, i) => ({ id: s.id, name: s.name, coords: s.coords ?? photos[i]?.at ?? null, days: s.days }));
      const destinations = pinned.length > 1 ? toDestinations(pinned) : undefined;
      const chosen = Object.fromEntries(places.map((p) => [p.id, picked[p.id] ?? []]));
      const trip = await repo().createTrip(
        {
          ...slot,
          name: (name.trim() || "My trip").slice(0, MAX_TRIP_NAME),
          startDate: range.from,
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
      track("trip_created", { plan: slot.plan ?? "none", places: destinations?.length ?? 1, days: n });
      // Every screen looks a trip's picture up by its name: "Girls' week" is Kyoto on this phone too
      if (main && !destinations && !cachedPhoto(photoKey(trip.name))) rememberPhoto(photoKey(trip.name), main);
      if (approve !== ((trip.joinPolicy ?? "open") === "approval"))
        await repo()
          .updateTrip(trip.id, { joinPolicy: approve ? "approval" : "open" }, trip)
          .catch(() => toastError("Couldn't save who can join. You can set it in Trip info."));
      if (thenImport) {
        patchTripUI(trip.id, { importOpen: true });
        return openPlan(trip);
      }
      // No list of sights could be shown (no signal): the plan offers it once there is one
      if (!destinations && !sights && !seenSights.current && cachedPhoto(photoKey(trip.name))?.at) patchTripUI(trip.id, { pickPlaces: true });
      setMade({ trip, sights });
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
  const moreLine = [badge.kept || badge.shown ? "Cover photo" : "Cover icon", group.length ? `${many(coming.length, "traveller")} on the list` : "", approve ? "you approve who joins" : "who can join"].filter(Boolean).join(", ");
  const moreRow = <MoreRow line={moreLine} onClick={() => setMore(true)} />;
  const staysNames = stays.map((s) => s.name);
  const where = staysNames.join(", ") || main?.title || "Your trip starts with a place";

  if (made) {
    const all = photos.filter((p): p is PlacePhoto => !!p);
    return (
      <FullPage labelledBy="nt-title" onBack={onClose}>
        <TripReady trip={made.trip} places={staysNames.length ? staysNames : main ? [main.title] : []} pictures={pictures.length ? pictures : [["/art/hills.jpg"]]} sights={made.sights} spread={mode === "spread"} onOpen={() => openPlan(made.trip)} onHome={onClose} onCredits={all.length ? () => setCredits(all) : undefined} />
        {credits && <PhotoCreditsSheet photos={credits} onClose={() => setCredits(null)} />}
      </FullPage>
    );
  }

  return (
    <FullPage labelledBy="nt-title" onBack={back}>
      <div ref={scroller} className="nt-scroll" onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 22)}>
        <div className={cn("pp-bar nt-bar", scrolled && "pp-bar-on")}>
          <RoundButton label={at ? "Back" : "Close"} icon="chevronLeft" onClick={back} />
          <p className="pp-bar-title">{agency ? "New client trip" : "New trip"}</p>
          <span className="nt-step">
            {at + 1} of {steps.length}
          </span>
        </div>
        <div className="pp-hero nt-hero">
          <StepPicture sources={pictures[0] ? [...(main ? placeSources(main, "", 960).slice(0, 1) : []), ...pictures[0]] : ["/art/hills.jpg"]} />
          <div className="pp-hero-text">
            <h2 id="nt-title" data-page-head tabIndex={-1} className="nt-ask">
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
                <b>{!dated ? "No dates yet" : range.to ? fmtSpan(range.from, range.to) : `From ${fmtSpan(range.from, range.from)}`}</b>
                {dated && range.to && <span>{many(days, "day")}</span>}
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
          {step === "where" && <StepWhere stays={stays} photos={photos} arts={stays.map(artOf)} online={online} hint={draft?.hint} onAdd={addPlace} onRemove={removePlace} onEarlier={earlier} onImport={onImport} onCredits={setCredits} />}
          {step === "when" && (
            <StepWhen
              range={range}
              onRange={changeRange}
              note={!range.to ? "Now tap the last day." : `${suggested ? `${draft?.datesHint ?? "Suggested dates: tap to change them."} ` : ""}Not sure yet? You can change the dates any time.`}
              stays={stays}
              photos={photos}
              arts={stays.map(artOf)}
              onDays={(i, by) =>
                setStays((list) => {
                  const d = moveDay(
                    list.map((s) => s.days),
                    i,
                    by,
                  );
                  return list.map((s, j) => ({ ...s, days: d[j] }));
                })
              }
              onCredits={setCredits}
              more={at === steps.length - 1 ? moreRow : undefined}
            />
          )}
          {step === "see" && (
            <StepSee places={places} online={online} picked={picked} onToggle={toggleSight} mode={mode} onMode={setMode} days={days} placePhotos={photos.filter((p): p is PlacePhoto => !!p)} onSeen={onSeen} onCredits={setCredits} more={moreRow} />
          )}
        </div>
      </div>
      <div className="pp-dock nt-dock">
        {error && (
          <p className="nt-err" role="alert">
            {error}
          </p>
        )}
        {at > 0 && <PaperButton className="nt-back" icon="chevronLeft" aria-label="Back" disabled={busy} onClick={back} />}
        <PaperButton tone="navy" loading={busy} onClick={next}>
          {busy ? "Creating your trip" : at === steps.length - 1 ? (thenImport ? "Create and import" : "Create trip") : step === "where" ? "Next: dates" : "Next: sights"}
        </PaperButton>
      </div>
      {more && <MoreOptions badge={badge} name={name || "My trip"} approve={approve} onApprove={setApprove} group={group} coming={coming} onComing={setComing} agency={agency} onClose={() => setMore(false)} />}
      {credits && <PhotoCreditsSheet photos={credits} onClose={() => setCredits(null)} />}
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
