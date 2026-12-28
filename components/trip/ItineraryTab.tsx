"use client";

import { useEffect, useRef, useState } from "react";
import { dayDate, fmtWeekdayMonthDay, sortStops, tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { getTripUI, useTripUI, type PlanView, type TripUI } from "@/lib/ui-state";
import { languageLabel, stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import { takeHeldShared, type SharedIn } from "@/lib/shareIn";
import { navigate } from "@/lib/router";
import { SlidingTabs, type SlidingTab } from "../ui/SlidingTabs";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import { ImportFlow } from "./ImportFlow";
import { AgencyBanner } from "../agency/AgencyBanner";
import { InviteGroupCard } from "./InviteGroupCard";
import { NotifyCard } from "./NotifyCard";
import { AddButton, PanelHead, Segmented, SOFT_CARD, TabBody, TripHeader } from "./parts";
import { MapView } from "./MapView";
import { TodayMeetingPoint } from "./MeetingPoint";
import { ScheduleView } from "./ScheduleView";
import { useTripData } from "./TripContext";
import { PlanAside } from "../desk/PlanAside";

export function ItineraryTab() {
  const { trip, docs, canEdit } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [en, setEn] = usePlanEnglish(trip);
  const [importing, setImporting] = useState<{ docId?: string; shared?: SharedIn } | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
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
    setImporting({ shared: takeHeldShared() ?? undefined });
    setUI({ importOpen: false, planView: "plan" });
  }, [ui.importOpen, setUI]);
  const fromDoc = importing?.docId ? docs.find((d) => d.id === importing.docId) : undefined;

  /** A trip made only to import into (Home → Import a plan) goes again when nothing was imported, and so does its free-trip slot */
  function closeImport() {
    setImporting(null);
    if (!getTripUI(trip.id).nameFromPlan) return;
    setUI({ nameFromPlan: false });
    // A Trip Pass was spent on it: keep the trip, or the pass would be gone for nothing
    if (trip.plan === "pass") return;
    navigate({ name: "hub" }, { replace: true });
    void repo()
      .deleteTrip(trip.id)
      .catch(() => undefined);
  }

  /** Switch the sliding tabs and bring them into view, so the switch visibly lands */
  function show(view: PlanView, patch: Partial<TripUI> = {}) {
    setUI({ ...patch, planView: view });
    requestAnimationFrame(() => tabsRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }
  /** A day card's Map button, or the whole trip */
  function openMap(day: number | null) {
    show("map", { mapDay: day });
  }
  /** From the map: a day in the Days view, or one stop of it, scrolled to and lit up for a moment */
  function showInPlan(day: number, stopId?: string) {
    show("plan", { day });
    if (!stopId) return;
    let tries = 0;
    const find = () => {
      const row = document.querySelector<HTMLElement>(`[data-stop="${CSS.escape(stopId)}"]`);
      if (!row) return void (tries++ < 25 && setTimeout(find, 80));
      // The day card may still be unfolding: wait for it to settle before scrolling
      setTimeout(() => {
        row.scrollIntoView({ block: "center", behavior: "smooth" });
        row.classList.add("stop-flash");
        setTimeout(() => row.classList.remove("stop-flash"), 2200);
      }, 320);
    };
    setTimeout(find, 80);
  }
  /** The header's "Add": a stop today, the picked day, or Day 1; from another tab it opens on the plan */
  function addStop() {
    setUI({ planView: "plan", addStopDay: today ?? (typeof ui.day === "number" ? ui.day : 1) });
  }

  // Photos live only in the bottom bar's Photos section; a stale "photos" view falls back to the days
  const view: PlanView = ui.planView === "map" || ui.planView === "notes" ? ui.planView : "plan";
  const tabs: SlidingTab<PlanView>[] = [
    { key: "plan", label: "Days", icon: "calendar" },
    { key: "map", label: "Map", icon: "pin" },
    { key: "notes", label: "Notes", icon: "file" },
  ];
  // An empty plan has its own buttons, and a finished trip is something to look back on: no "Add" there
  const hasStops = trip.days.some((d) => d.stops.length > 0);
  const add = canEdit && hasStops && phase.phase !== "done" ? <AddButton onClick={addStop} label="Add a stop" tone="photo" /> : undefined;

  return (
    <>
      <TabBody className={cn("trip-fold-scroller", today !== null && "trip-fold-live", today !== null && trip.name.length <= 22 && "trip-fold-low")}>
        <TripHeader title="Plan" variant="hero" action={add} short={today !== null} />
        <div className="relative z-20 -mt-8 rounded-t-[32px] bg-warmbg min-h-[60vh] px-4 pt-4 pb-2">
          {/* The chip tabs stay pinned under the folded header bar (its height includes the status bar) */}
          <div ref={tabsRef} className="sticky z-20 -mx-4 px-4 py-2 -my-2 bg-warmbg top-[calc(var(--safe-t)+60px)] scroll-mt-[calc(var(--safe-t)+60px)]">
            <SlidingTabs tabs={tabs} value={view} onChange={(v) => setUI({ planView: v })} label="Trip page" tone="chips" idPrefix="tp" />
          </div>

          <div key={view} id={`tp-panel-${view}`} role="tabpanel" aria-labelledby={`tp-tab-${view}`} className="pt-4 space-y-3 animate-fade-up [animation-duration:0.22s]">
            {view === "plan" && (
              <>
                {/* A plan imported in another language keeps an English copy; each person picks which to read */}
                {trip.planLanguage && (
                  <Segmented
                    options={[
                      { key: "original", label: languageLabel(trip.planLanguage) },
                      { key: "en", label: "English" },
                    ]}
                    value={en ? "en" : "original"}
                    onChange={(v) => setEn(v === "en")}
                  />
                )}
                {today !== null && <TodayMeetingPoint day={today} onMap={() => openMap(today)} />}
                <AgencyBanner />
                {/* During the trip today's plan comes first */}
                {today === null && <NotifyCard />}
                <ScheduleView onMap={openMap} onImport={() => setImporting({})} />
                {today !== null && <NotifyCard />}
                <InviteGroupCard />
              </>
            )}
            {/* One map: the real one when it loads, else the route sketch (MapView) */}
            {view === "map" && <MapView onPlan={showInPlan} />}
            {view === "notes" && <NotesPanel />}
          </div>
        </div>
      </TabBody>
      {/* A wide window: the map stays beside the days. PlanAside decides whether it fits; on a phone it renders nothing. */}
      <PlanAside show={view !== "map"}>
        <MapView onPlan={showInPlan} />
      </PlanAside>

      {importing && canEdit && (!importing.docId || fromDoc) && <ImportFlow fromDoc={fromDoc} shared={importing.shared} onClose={closeImport} />}
    </>
  );
}

/** Notes under the cover: every stop's note as a card, day by day */
function NotesPanel() {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const notes = trip.days.flatMap((d, i) =>
    sortStops(d.stops)
      .filter((s) => s.note?.trim())
      .map((s) => ({ s, n: i + 1 })),
  );
  const head = <PanelHead title="Trip notes" meta={notes.length > 0 ? `${notes.length} note${notes.length === 1 ? "" : "s"}` : undefined} />;
  if (!notes.length)
    return (
      <>
        {head}
        <div className={cn("p-6 text-center space-y-1.5", SOFT_CARD)}>
          <Icon name="file" className="w-7 h-7 mx-auto text-orbit-400" strokeWidth={1.6} />
          <p className="t-label font-semibold text-ink">No notes yet</p>
          <p className="t-caption text-muted">Notes you add to a stop, like what to carry or a dress code, show up here.</p>
        </div>
      </>
    );
  return (
    <>
      {head}
      <div className="space-y-2.5 stagger">
        {notes.map(({ s, n }, i) => (
          <article key={s.id} className={cn("px-3.5 py-3", SOFT_CARD)} style={{ ["--i" as string]: i }}>
            <div className="flex items-center justify-between gap-2">
              <p className="t-caption font-medium text-muted">
                {fmtWeekdayMonthDay(dayDate(trip, n))}
              </p>
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-orbit-50 dark:bg-surface text-orbit-600 dark:text-orbit-300 t-caption font-semibold">Day {n}</span>
            </div>
            <h3 className="t-label font-semibold text-ink mt-1">{stopPlace(s, en)}</h3>
            <p className="t-caption text-muted mt-0.5 whitespace-pre-line">{stopNote(s, en)}</p>
          </article>
        ))}
      </div>
    </>
  );
}
