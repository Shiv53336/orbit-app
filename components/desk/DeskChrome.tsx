"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { agencyTotals, openAgencySetup, setHomeMode, type Agency } from "@/lib/agency";
import { sortTripsByPhase } from "@/lib/dates";
import { needLabel } from "@/lib/clientTrip";
import { departureRows, deskShortcut, filterRows, sectionOf, type DeskSection } from "@/lib/desk";
import { useNow } from "@/lib/hooks";
import type { DoToday } from "@/lib/people";
import { navigate } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { AgencyLogo } from "../agency/AgencyLogo";
import { TODO_ICON, openDoToday, useNewTrip } from "../agency/AgencyHome";
import { useNeeds } from "../agency/home/Needs";
import { useNews } from "../agency/home/useNews";
import { LeadersPage } from "../agency/leaders/LeadersPage";
import { buttonCls } from "../ui/Button";
import { fieldCls } from "../ui/Field";
import { Icon, type IconName } from "../ui/Icon";
import { OVERLAY_ROOT_ID } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { DeparturesTable } from "./DeparturesTable";

type View = DeskSection | "today";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One entry on the rail. Below 1280 px the rail is icons only: the label is then the tooltip and the spoken name. */
function RailItem({ icon, label, count, nudge, active, onClick }: { icon: IconName; label: string; count?: number; /** A gold count: things waiting for the agency */ nudge?: boolean; active?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative w-full min-h-12 px-3 rounded-xl flex items-center justify-center xl:justify-start gap-3 t-body font-semibold transition-colors",
        active ? "bg-orbit-600 text-white" : "text-hero-muted hover:bg-white/10 hover:text-white",
      )}
    >
      <Icon name={icon} className="w-5 h-5 shrink-0" strokeWidth={2} />
      <span className="sr-only xl:not-sr-only xl:flex-1 xl:min-w-0 xl:text-left xl:truncate">{label}</span>
      {count !== undefined && count > 0 && (
        <span
          className={cn(
            "t-caption font-bold tabular-nums rounded-full flex items-center justify-center",
            nudge ? "bg-gold-400 text-ongold min-w-5 h-5 px-1.5" : "text-current opacity-80 px-1",
            // Icons only: the count sits on the icon's corner
            "absolute top-1.5 right-2 xl:static",
            !nudge && "hidden xl:flex",
          )}
        >
          <span className="sr-only">, </span>
          {count}
        </span>
      )}
    </button>
  );
}

/** A "Do today" line: what, on which trip, and the button that opens the right tool on it */
function TodoRow({ d, compact }: { d: DoToday; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3", compact ? "py-0" : "py-3")}>
      <span aria-hidden className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", d.urgent ? "bg-danger-tint text-danger" : compact ? "bg-card text-gold-800" : "bg-gold-50 text-gold-800")}>
        <Icon name={TODO_ICON[d.kind]} className="w-5 h-5" strokeWidth={2} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink">{d.title}</span>
        <span className="block t-label text-muted [overflow-wrap:anywhere]">{d.text}</span>
      </span>
      <button type="button" onClick={() => openDoToday(d)} aria-label={needLabel(d)} className={buttonCls({ variant: "secondary", size: "md", className: "shrink-0 min-h-12" })}>
        {d.action}
      </button>
    </div>
  );
}

/**
 * The agency's desk on a window 1024 px or wider: a rail with the agency's name and its sections, and the
 * section itself (the departures table, the finished trips, or everything to do today). The trip picked in
 * the table opens beside it: the shell places the ordinary trip screen there (components/AppShell.tsx).
 */
export function DeskChrome({ user, agency, trips, openId }: { user: AppUser; agency: Agency; /** The agency's own trips; null while they load */ trips: Trip[] | null; /** The trip open beside the table */ openId: string | null }) {
  const now = useNow(60_000);
  const [view, setView] = useState<View>("departures");
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);

  const sorted = useMemo(() => sortTripsByPhase(trips ?? [], now), [trips, now]);
  // The same list as the phone's Home, urgent bookings too
  const { needs: todo, watch } = useNeeds(sorted, now);
  const news = useNews(sorted, user.id, now);
  const [leaders, setLeaders] = useState(false);
  const rows = useMemo(() => departureRows(sorted, now, todo), [sorted, now, todo]);
  const totals = useMemo(() => agencyTotals(sorted, now), [sorted, now]);
  const newTrip = useNewTrip(user, agency, sorted);
  const coming = rows.filter((r) => sectionOf(r.phase) === "departures");
  const finished = rows.filter((r) => sectionOf(r.phase) === "finished");
  const inView = view === "finished" ? finished : coming;
  const shown = filterRows(inView, query);

  // A trip opened from somewhere else (a new trip, a link): the table moves to the section that trip is in
  const openPhase = rows.find((r) => r.id === openId)?.phase;
  useEffect(() => {
    if (openPhase) setView((v) => (v === "today" ? v : sectionOf(openPhase)));
  }, [openId, openPhase]);

  // "/" goes to the search box and "N" starts a trip, unless someone is typing or a sheet is open
  const start = useRef(newTrip.start);
  start.current = newTrip.start;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const typing = el instanceof HTMLElement && (el.isContentEditable || el.matches("input, textarea, select"));
      const dialogOpen = (document.getElementById(OVERLAY_ROOT_ID)?.childElementCount ?? 0) > 0;
      const what = deskShortcut(e, { typing, dialogOpen });
      if (!what) return;
      e.preventDefault();
      if (what === "new") start.current();
      else {
        setView((v) => (v === "today" ? "departures" : v));
        // After the search box is back on screen
        requestAnimationFrame(() => search.current?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Opening another trip while one is open replaces it, so Back goes to the table and not through every trip looked at */
  function open(id: string) {
    navigate({ name: "trip", tripId: id, tab: "manage" }, { replace: openId !== null });
  }

  const title = view === "today" ? "Do today" : view === "finished" ? "Finished" : "Departures";
  const summary =
    trips === null
      ? "Loading your trips"
      : view === "today"
        ? todo.length
          ? `${plural(todo.length, "thing")} across your trips`
          : "Nothing needs you right now"
        : view === "finished"
          ? finished.length
            ? `${plural(finished.length, "trip")} done`
            : "No finished trips yet"
          : [totals.live ? `${totals.live} live now` : "", `${totals.upcoming} coming up`, plural(totals.travellers, "traveller")].filter(Boolean).join(", ");

  return (
    <div className="flex-1 min-w-0 min-h-0 flex">
      <nav aria-label={`${agency.name}: sections`} className="desk-rail shrink-0 w-[4.75rem] xl:w-52 bg-hero text-white flex flex-col gap-1 px-2.5 xl:px-3 pt-5 pb-4 overflow-y-auto">
        <div className="flex items-center justify-center xl:justify-start gap-3 xl:px-1 pb-5" title={agency.name}>
          <AgencyLogo name={agency.name} logo={agency.logo} className="w-11 h-11 rounded-2xl t-title" />
          <div className="hidden xl:block min-w-0">
            <p className="t-body font-bold leading-tight break-words">{agency.name}</p>
            <p className="t-caption font-medium text-hero-muted">{agency.city || "Travel agency"}</p>
          </div>
        </div>
        <RailItem icon="calendar" label="Departures" count={coming.length} active={view === "departures"} onClick={() => setView("departures")} />
        <RailItem icon="clock" label="Do today" count={todo.length} nudge active={view === "today"} onClick={() => setView("today")} />
        <RailItem icon="check" label="Finished" count={finished.length} active={view === "finished"} onClick={() => setView("finished")} />
        <RailItem icon="flag" label="Tour leaders" onClick={() => setLeaders(true)} />
        <RailItem icon="bell" label="Notifications" count={news.unread} nudge onClick={news.open} />
        <div className="mt-auto pt-4 space-y-1">
          <RailItem icon="compass" label="My own trips" onClick={() => setHomeMode(user.id, "own")} />
          <RailItem icon="settings" label="Agency details" onClick={() => openAgencySetup(user.id, true)} />
        </div>
      </nav>

      <section aria-labelledby="desk-title" className="flex-1 min-w-0 bg-warmbg overflow-y-auto">
        <div className="@container/dep mx-auto w-full max-w-[72rem] px-6 pt-6 pb-10 space-y-4">
          <header className="flex flex-wrap items-center gap-x-3 gap-y-3">
            <div className="flex-1 min-w-[11rem]">
              <h1 id="desk-title" className="t-headline text-ink">
                {title}
              </h1>
              <p className="t-label text-muted" aria-live="polite">
                {summary}
              </p>
            </div>
            {view !== "today" && (
              <label className="relative flex-1 min-w-[12rem] max-w-[22rem]">
                <span className="sr-only">Search trips and travellers</span>
                <Icon name="search" className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-muted pointer-events-none" strokeWidth={2} />
                <input
                  ref={search}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    // Escape empties the box first, then lets go of it
                    if (e.key !== "Escape") return;
                    if (query) setQuery("");
                    else e.currentTarget.blur();
                  }}
                  // Short enough for the box beside an open trip; the label says it in full
                  placeholder="Trip or traveller"
                  className={cn(fieldCls, "min-h-12 pl-10 bg-card")}
                />
              </label>
            )}
            <button type="button" onClick={newTrip.start} className={buttonCls({ variant: "primary", size: "md", className: "min-h-12 shrink-0" })}>
              <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={2.4} />
              New client trip
            </button>
          </header>

          {trips === null ? (
            <div className="space-y-2" aria-hidden>
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[4.25rem] rounded-card shimmer" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="bg-card rounded-card shadow-lift dark:border dark:border-line p-8 text-center space-y-1">
              <p className="t-title text-ink">No client trips yet</p>
              <p className="t-label text-muted">Start with the itinerary you already send clients. It becomes their day-by-day plan.</p>
            </div>
          ) : view === "today" ? (
            <div className="bg-card rounded-card shadow-lift dark:border dark:border-line px-4 divide-y divide-line">
              {todo.length === 0 ? (
                <p className="py-4 flex items-center gap-2 t-body font-semibold text-success">
                  <Icon name="check" className="w-4 h-4 shrink-0" strokeWidth={2.8} />
                  Nothing needs you right now
                </p>
              ) : (
                todo.map((d) => <TodoRow key={d.key} d={d} />)
              )}
            </div>
          ) : (
            <>
              {/* The most pressing thing, above the table; the rest are one click away */}
              {view === "departures" && todo.length > 0 && !query && (
                <div className="rounded-card bg-gold-50 border border-gold-200 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="flex-1 min-w-[16rem]">
                    <TodoRow d={todo[0]} compact />
                  </div>
                  {todo.length > 1 && (
                    <button type="button" onClick={() => setView("today")} className="min-h-12 px-2 t-label font-semibold text-gold-800 hover:text-ink transition-colors">
                      and {todo.length - 1} more to do today
                    </button>
                  )}
                </div>
              )}
              {shown.length > 0 ? (
                <DeparturesTable rows={shown} openId={openId} onOpen={open} onCopy={view === "finished" ? newTrip.copy : undefined} label={title} />
              ) : (
                <div className="bg-card rounded-card shadow-lift dark:border dark:border-line p-8 text-center space-y-1">
                  <p className="t-title text-ink">{query ? "No trip or traveller matches" : view === "finished" ? "No finished trips yet" : "Nothing coming up"}</p>
                  <p className="t-label text-muted">{query ? "Check the spelling, or clear the search to see every trip." : view === "finished" ? "Trips move here the day after they end." : "Start a new client trip and it shows here."}</p>
                </div>
              )}
              {/* Only where a mouse says there is most likely a keyboard: not on a tablet held in the hand */}
              <p className="desk-keys t-label text-muted">Arrow keys move along the list and Enter opens a trip. Press / to search and N for a new trip.</p>
            </>
          )}
        </div>
      </section>

      {watch}
      {news.page}
      {leaders && <LeadersPage user={user} onClose={() => setLeaders(false)} />}
    </div>
  );
}
