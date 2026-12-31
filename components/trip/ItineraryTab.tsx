"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { isLeftover } from "@/lib/leftoverImport";
import { getTripUI, interruptedImports, useTripUI, type PlanView, type TripUI } from "@/lib/ui-state";
import { landing, placeIn } from "@/lib/planScroll";
import { languageLabel, usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import { takeHeldShared, type SharedIn } from "@/lib/shareIn";
import { navigate } from "@/lib/router";
import { reducedMotion } from "../ui/motion";
import { toastError } from "../ui/Toast";
import type { TicketHandle } from "../paper";
import { ImportFlow } from "./ImportFlow";
import { AgencyBanner } from "../agency/AgencyBanner";
import { dropWaiting, openWaiting } from "../agency/newtrip/waiting";
import { WaitingCard } from "../agency/newtrip/WaitingCard";
import { AgencyPill } from "../agency/see/parts";
import { RateTicket, useRateAsk } from "../agency/see/RateTicket";
import { InviteGroupCard } from "./InviteGroupCard";
import { NotifyCard } from "./NotifyCard";
import { AddButton, Segmented, TabBody, TripHeader } from "./parts";
import { MapView } from "./MapView";
import { TodayMeetingPoint } from "./MeetingPoint";
import { ScheduleView, type PlanListHandle } from "./ScheduleView";
import { useTripData } from "./TripContext";
import { PlanAside } from "../desk/PlanAside";
import { NotesPanel } from "./plan/NotesPanel";
import { PlanTicket } from "./plan/PlanTicket";
import { usePlanSheets } from "./plan/usePlanSheets";
import "./plan.css";

export function ItineraryTab() {
  const { trip, docs, canEdit, user } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [en, setEn] = usePlanEnglish(trip);
  const [importing, setImporting] = useState<{ docId?: string; shared?: SharedIn; /** It is the itinerary that waited for this trip */ waited?: boolean } | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const planList = useRef<PlanListHandle>(null);
  const ticket = useRef<TicketHandle>(null);
  const smooth = (): ScrollBehavior => (reducedMotion() ? "auto" : "smooth");
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? phase.day : null;

  // Vault → "Import to Plan" lands here with the doc to read
  useEffect(() => {
    if (!ui.importDocId) return;
    setImporting({ docId: ui.importDocId });
    setUI({ importDocId: null });
  }, [ui.importDocId, setUI]);
  // The trip menu's "Import a plan", from any tab
  useEffect(() => {
    if (!ui.importOpen) return;
    // Something shared to Orbit from another app comes along (Android)
    setImporting({ shared: takeHeldShared(trip.id) ?? undefined });
    setUI({ importOpen: false, planView: "plan" });
  }, [ui.importOpen, setUI, trip.id]);
  // "Read it now" on an itinerary kept with this trip (agency/newtrip/WaitingCard)
  useEffect(() => {
    if (!ui.readWaiting) return;
    setUI({ readWaiting: false, planView: "plan" });
    void openWaiting(trip.id, user.id).then((shared) => (shared ? setImporting({ shared, waited: true }) : toastError("That file is not on this phone any more. Throw it away and import the itinerary again.")));
  }, [ui.readWaiting, setUI, trip.id, user.id]);
  const fromDoc = importing?.docId ? docs.find((d) => d.id === importing.docId) : undefined;

  /** A trip made only to import into (Home → Import a plan) goes again when nothing was imported, and so does its free-trip slot */
  function closeImport() {
    setImporting(null);
    if (!getTripUI(trip.id).nameFromPlan) return;
    // Orbit was closed since the trip was made, so there may be something in it by now. An empty one goes on Home, which asks the server first.
    if (interruptedImports.has(trip.id)) return isLeftover(trip, user.id) ? navigate({ name: "hub" }, { replace: true }) : setUI({ nameFromPlan: false });
    setUI({ nameFromPlan: false });
    // A Trip Pass was spent on it: keep the trip, or the pass would be gone for nothing
    if (trip.plan === "pass") return;
    navigate({ name: "hub" }, { replace: true });
    void repo()
      .deleteTrip(trip.id)
      .catch(() => undefined);
  }

  /** Where to scroll to once the next view is on the page: set later, the shorter page has already thrown it to the top */
  const landAt = useRef<number | null>(null);
  /** Leaves the view on show, remembering the place in it, and holds the tabs where they are for the next one. `back`: to where that one was left */
  function leaveFor(next: PlanView, back: boolean): TripUI["planPlace"] {
    const at = tabsRef.current;
    const page = at?.closest("main");
    const { planView: now, planPlace } = getTripUI(trip.id);
    if (!at || !page || next === now) return planPlace;
    const pinned = page.scrollTop + at.getBoundingClientRect().top - page.getBoundingClientRect().top - (parseFloat(getComputedStyle(at).scrollMarginTop) || 0);
    // The map is always whole, right under the tabs
    landAt.current = landing(page.scrollTop, pinned, back && next !== "map" ? (planPlace[next] ?? null) : null);
    return { ...planPlace, [now]: placeIn(page.scrollTop, pinned) };
  }
  /** Switch the sliding tabs and bring them into view, so the switch visibly lands */
  function show(view: PlanView, patch: Partial<TripUI> = {}) {
    setUI({ ...patch, planPlace: leaveFor(view, false), planView: view });
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ block: "start", behavior: smooth() }));
  }
  // During the trip the Map tab opens on today, once; "All" and any other day are a tap away
  const mapSeen = useRef(false);
  function pickView(v: PlanView) {
    const first = v === "map" && !mapSeen.current && today !== null && getTripUI(trip.id).mapDay === null;
    if (v === "map") mapSeen.current = true;
    setUI({ planPlace: leaveFor(v, true), planView: v, ...(first ? { mapDay: today } : {}) });
    // The map needs the room the header and the ticket take
    if (v === "map") requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ block: "start", behavior: smooth() }));
  }
  /** A day card's Map button, or the whole trip */
  function openMap(day: number | null) {
    mapSeen.current = true;
    show("map", { mapDay: day });
  }
  /** Bring a day, or one stop of it lit up for a moment, into view once it is drawn and unfolded */
  function bring(day: number, stopId?: string) {
    const what = stopId ? `[data-stop="${CSS.escape(stopId)}"]` : `[data-day="${day}"]`;
    bringTo(() => (planList.current?.open(day), document.querySelector<HTMLElement>(what)), !!stopId);
  }
  function bringTo(look: () => HTMLElement | null, light: boolean) {
    let tries = 0;
    const find = () => {
      const row = look();
      if (!row) return void (tries++ < 25 && setTimeout(find, 80));
      // The day card may still be unfolding: wait for it to settle before scrolling
      setTimeout(() => {
        row.scrollIntoView({ block: light ? "center" : "start", behavior: smooth() });
        if (!light) return;
        row.classList.add("stop-flash");
        setTimeout(() => row.classList.remove("stop-flash"), 2600);
      }, 320);
    };
    setTimeout(find, 80);
  }
  /** From the map: a day in the Days view on its own, or one stop of it */
  function showInPlan(day: number, stopId?: string) {
    show("plan", { day });
    if (stopId) bring(day, stopId);
  }
  /** A day or a stop in the whole list: after a stop is added or changed, or "See tomorrow" */
  function reveal(day: number, stopId?: string) {
    const at = getTripUI(trip.id).day;
    setUI({ planView: "plan", ...(typeof at === "number" && at !== day ? { day: "all" as const } : {}) });
    bring(day, stopId);
  }
  /** A stop was added or changed: shown where the person was. From Notes that is its note, not its day. */
  function saved(day: number, stopId: string) {
    if (getTripUI(trip.id).planView !== "notes") return reveal(day, stopId);
    bringTo(() => document.querySelector<HTMLElement>(`[data-note="${CSS.escape(stopId)}"]`), true);
  }
  /** The header's "Add": on the day that is open, else today, else Day 1; from another tab it opens on the plan. A day gone by is not one to add to. */
  function addStop() {
    const open = planList.current?.openDay() ?? (typeof ui.day === "number" ? ui.day : null);
    setUI({ planView: "plan", addStopDay: open && open >= (today ?? 1) && open <= trip.days.length ? open : (today ?? 1) });
  }

  // Photos live only in the bottom bar's Photos section; a stale "photos" view falls back to the days
  // With nothing planned there is nothing to put on a map or to note: only the days to fill, until the first stop is in
  const empty = !trip.days.some((d) => d.stops.length > 0);
  const bare = empty && !trip.agency;
  // After an agency trip its clients are asked how it was, in place of "That was the trip"
  const ask = useRateAsk();
  const rate = phase.phase === "done" ? ask : null;
  const view: PlanView = !bare && (ui.planView === "map" || ui.planView === "notes") ? ui.planView : "plan";
  useLayoutEffect(() => {
    const page = tabsRef.current?.closest("main");
    if (page && landAt.current !== null) page.scrollTop = landAt.current;
    landAt.current = null;
  }, [view]);
  // A finished trip is something to look back on: no "Add" there
  const add = canEdit && phase.phase !== "done" ? <AddButton onClick={addStop} label="Add a stop" /> : undefined;
  const { acts, sheets, addNote } = usePlanSheets({ ticket, reveal, saved, onMap: openMap, onImport: () => setImporting({}) });

  return (
    <>
      <TabBody>
        {/* An empty plan has one thing to say, and its ticket says it: no "Starts in 96 days" over the name */}
        {/* A client of an agency sees whose trip it is */}
        <TripHeader title="Plan" action={add} bars={today !== null} pill={trip.agency && !canEdit ? <AgencyPill agency={trip.agency} /> : empty && phase.phase === "upcoming" ? null : undefined} />
        <div data-plan-ticket className="pl-ticket">
          {rate ? <RateTicket look={rate.look} flat={false} /> : <PlanTicket acts={acts} ticket={ticket} />}
        </div>
        {/* Days / Map / Notes stay pinned under the folded header bar (its height includes the status bar) */}
        {bare ? (
          <div className="pt-1.5" />
        ) : (
          <>
            <div ref={tabsRef} className="pl-anchor" />
            <div className="pl-tabs">
              <PlanTabs value={view} onChange={pickView} />
            </div>
          </>
        )}
        <div key={view} id={`tp-panel-${view}`} role={bare ? undefined : "tabpanel"} aria-labelledby={bare ? undefined : `tp-tab-${view}`} className="pl-page animate-fade-up [animation-duration:0.22s]">
          {view === "plan" && (
            <>
              <div className="pl-top">
                {trip.agency && <WaitingCard className="mx-0 !mb-0" />}
                {/* A plan imported in another language keeps an English copy; each person picks which to read */}
                {trip.planLanguage && (
                  <Segmented
                    label="Language of the plan"
                    options={[
                      { key: "original", label: languageLabel(trip.planLanguage) },
                      { key: "en", label: "English" },
                    ]}
                    value={en ? "en" : "original"}
                    onChange={(v) => setEn(v === "en")}
                  />
                )}
                {today !== null && <TodayMeetingPoint day={today} onMap={() => openMap(today)} />}
                <AgencyBanner rateAbove={!!rate} />
                {/* During the trip today's plan comes first */}
                {today === null && <NotifyCard />}
              </div>
              <ScheduleView ref={planList} acts={acts} />
              <div className="pl-top">
                {today !== null && <NotifyCard />}
                <InviteGroupCard />
              </div>
            </>
          )}
          {/* One map: the real one when it loads, else the route sketch (MapView) */}
          {view === "map" && <MapView onPlan={showInPlan} />}
          {view === "notes" && <NotesPanel acts={acts} onAdd={addNote} />}
        </div>
      </TabBody>
      {/* A wide window: the map stays beside the days. PlanAside decides whether it fits; on a phone it renders nothing. */}
      <PlanAside show={view !== "map"}>
        <MapView onPlan={showInPlan} />
      </PlanAside>
      {sheets}

      {importing && canEdit && (!importing.docId || fromDoc) && <ImportFlow fromDoc={fromDoc} shared={importing.shared} onRead={importing.waited ? () => dropWaiting(trip.id) : undefined} onClose={closeImport} />}
    </>
  );
}

const VIEWS: { key: PlanView; label: string }[] = [
  { key: "plan", label: "Days" },
  { key: "map", label: "Map" },
  { key: "notes", label: "Notes" },
];

/** Days, Map, Notes: a real tab list, so the arrow keys move between them. */
function PlanTabs({ value, onChange }: { value: PlanView; onChange: (v: PlanView) => void }) {
  const box = useRef<HTMLDivElement>(null);
  function onKey(e: KeyboardEvent) {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = (VIEWS.findIndex((v) => v.key === value) + by + VIEWS.length) % VIEWS.length;
    onChange(VIEWS[next].key);
    box.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }
  return (
    <div ref={box} role="tablist" aria-label="Plan view" onKeyDown={onKey} className="pp-tabs">
      {VIEWS.map((v) => (
        <button key={v.key} type="button" role="tab" id={`tp-tab-${v.key}`} aria-controls={`tp-panel-${v.key}`} aria-selected={v.key === value} tabIndex={v.key === value ? 0 : -1} onClick={() => onChange(v.key)}>
          {v.label}
        </button>
      ))}
    </div>
  );
}
