"use client";

import { useMemo, useState, type ReactNode } from "react";
import { agencyTotals, agencyTrips, feedbackSummary, joinedCount, openAgencySetup, payState, setHomeMode, tripAgency, type Agency } from "@/lib/agency";
import { formatMoney } from "@/lib/money";
import { doToday, type DoToday } from "@/lib/people";
import { patchTripUI } from "@/lib/ui-state";
import { parseISODate, sortTripsByPhase, toISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { useMyTrips, useNow } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { OrbitEditorSheet } from "../screens/NewOrbitSheet";
import { Icon, type IconName } from "../ui/Icon";
import { MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { TripCover } from "../ui/TripCover";
import { AgencyLogo } from "./AgencyLogo";
import { CopyTripSheet } from "./CopyTripSheet";
import { DOCK_BTN, Dock, EYEBROW, GOLD_BAR, IconTile, Progress } from "./kit";
import { cn } from "../ui/cn";
import { DESK_MIN } from "@/lib/desk";
import { useMinWidth } from "../desk/useMinWidth";

type Phase = "live" | "upcoming" | "done";

export const TODO_ICON: Record<DoToday["kind"], IconName> = { roll: "flag", pay: "card", ids: "idCard", join: "users" };

/** Opens the right tool on the trip a "Do today" line is about (the phone's card and the desk's list both use it) */
export function openDoToday(d: DoToday) {
  patchTripUI(d.trip.id, { manageOpen: d.kind === "roll" ? "roll" : d.kind === "pay" ? "pay" : d.kind === "ids" ? "ids" : "people" });
  navigate({ name: "trip", tripId: d.trip.id, tab: "manage" });
}

/** The first thing an agency sees: what needs doing today, across every trip. Each row opens the right tool on its trip. */
function DoTodayCard({ list }: { list: DoToday[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 4);
  const go = openDoToday;
  return (
    <section aria-label="Do today" className="mt-4 bg-card rounded-card shadow-lift dark:border dark:border-line px-4 pt-3.5 pb-1">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="t-title font-bold text-ink">Do today</h2>
        <span className="t-label font-medium text-muted">{list.length ? `${list.length} thing${list.length === 1 ? "" : "s"}` : ""}</span>
      </div>
      {list.length === 0 ? (
        <p className="py-3 flex items-center gap-2 t-body font-semibold text-success">
          <Icon name="check" className="w-4 h-4 shrink-0" strokeWidth={2.8} />
          Nothing needs you right now
        </p>
      ) : (
        <div className="divide-y divide-line">
          {shown.map((d) => (
            <div key={d.key} className="py-3 flex items-center gap-3">
              <span aria-hidden className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", d.urgent ? "bg-danger-tint text-danger" : "bg-gold-50 text-gold-800")}>
                <Icon name={TODO_ICON[d.kind]} className="w-5 h-5" strokeWidth={2} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink">{d.title}</span>
                <span className="block t-label text-muted [overflow-wrap:anywhere]">{d.text}</span>
              </span>
              <button type="button" onClick={() => go(d)} aria-label={`${d.action}: ${d.title}, ${d.text}`} className="press shrink-0 min-h-11 px-3.5 rounded-xl border border-control bg-card text-ink t-label font-semibold">
                {d.action}
              </button>
            </div>
          ))}
          {list.length > 4 && (
            <button type="button" onClick={() => setAll((v) => !v)} className="w-full min-h-11 t-label font-semibold text-orbit-600">
              {all ? "Show fewer" : `Show ${list.length - 4} more`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** How many have joined or paid, in words and as a bar */
function Gauge({ text, value, total, gold }: { text: string; value: number; total: number; gold?: boolean }) {
  return (
    <span className="flex-1 min-w-0">
      <span className="block t-caption font-semibold text-muted tabular-nums">{text}</span>
      <Progress value={value} total={total} height="h-1.5" className="mt-1.5" fill={gold ? GOLD_BAR : undefined} label={text} />
    </span>
  );
}

/** A small coloured dot and its words, under a trip's name ("11/14 joined") */
function Meta({ dot, icon, children }: { dot?: string; icon?: IconName; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 t-caption font-semibold text-muted whitespace-nowrap">
      {dot && <span aria-hidden className={cn("w-1.5 h-1.5 rounded-full shrink-0", dot)} />}
      {icon && <Icon name={icon} className="w-3.5 h-3.5 text-gold-500 shrink-0" strokeWidth={2.2} />}
      {children}
    </span>
  );
}

/** "Dec 14 – 17" or "14–17 Dec", as the phone's language writes a short range */
function shortRange(trip: Trip): string {
  const start = parseISODate(trip.startDate);
  const end = parseISODate(tripEndISO(trip));
  const f = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
  if (trip.days.length <= 1) return f.format(start);
  return typeof f.formatRange === "function" ? f.formatRange(start, end) : `${f.format(start)} – ${f.format(end)}`;
}

/** A client trip, as in the mockup: where it stands, its name, dates and size, who joined and who paid, its photo on the right. */
function TripCard({ trip, now, index, onCopy }: { trip: Trip; now: Date; index: number; onCopy?: () => void }) {
  const p = tripPhase(trip, now);
  const { joined, total } = joinedCount(trip);
  const pay = trip.pay ? payState(trip, toISODate(now)) : null;
  const fb = p.phase === "done" ? feedbackSummary(trip) : null;
  const tag =
    p.phase === "live"
      ? `Day ${p.day} of ${trip.days.length}`
      : p.phase === "upcoming"
        ? p.inDays === 1
          ? "Tomorrow"
          : `In ${p.inDays} days`
        : `Finished ${parseISODate(tripEndISO(trip)).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  const leader = trip.members.find((m) => m.userId && trip.agency?.leaders?.includes(m.userId))?.name;
  const paidCount = pay ? pay.full.length : 0;
  const payers = pay ? pay.full.length + pay.pending.length + pay.overdue.length : 0;
  const somePaid = pay ? pay.full.length + pay.pending.filter((r) => r.paid > 0).length + pay.overdue.filter((r) => r.paid > 0).length > 0 : false;
  const paid =
    pay && payers > 0
      ? paidCount === payers
        ? { dot: "bg-success", text: "Paid in full" }
        : somePaid
          ? { dot: pay.overdue.length ? "bg-danger" : "bg-success", text: `${paidCount}/${payers} paid` }
          : { dot: "bg-gold-500", text: "Nothing paid yet" }
      : null;

  return (
    <div className="relative bg-card rounded-card shadow-lift dark:border dark:border-line p-3 flex items-start gap-3" style={{ "--i": index } as React.CSSProperties}>
      <span className="flex-1 min-w-0 pl-1">
        <span className={cn("inline-flex items-center gap-1.5 t-caption font-bold", p.phase === "live" ? "text-success" : p.phase === "upcoming" ? "text-gold-800" : "text-muted")}>
          {p.phase === "live" && <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current chip-pulse" />}
          {tag}
        </span>
        <button
          type="button"
          onClick={() => navigate({ name: "trip", tripId: trip.id, tab: "manage" })}
          className="block w-full mt-0.5 text-left t-body font-bold text-ink break-words after:absolute after:inset-0 after:rounded-card after:content-['']"
        >
          {trip.name}
        </button>
        <span className="block t-caption font-medium text-muted mt-px">
          {shortRange(trip)}
          {total ? ` · ${total} traveller${total === 1 ? "" : "s"}` : ""}
        </span>
        {p.phase !== "done" && <span className="block t-caption font-medium text-muted">{leader ? `Leader: ${leader}` : "No leader yet"}</span>}
        <span className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
          {fb && fb.answered > 0 ? (
            <Meta icon="star">{`${fb.avg.overall.toFixed(1)} from ${fb.answered} rating${fb.answered === 1 ? "" : "s"}`}</Meta>
          ) : total === 0 ? (
            <Meta dot="bg-gold-500">No travellers yet</Meta>
          ) : (
            p.phase === "done" && paid && <Meta dot={paid.dot}>{paid.text}</Meta>
          )}
        </span>
        {p.phase !== "done" && total > 0 && (
          <span className="flex gap-4 mt-1">
            <Gauge text={`${joined} of ${total} joined`} value={joined} total={total} />
            {pay && payers > 0 && <Gauge text={`${Math.round((pay.received / Math.max(1, pay.received + pay.due)) * 100)}% paid`} value={pay.received} total={pay.received + pay.due} gold />}
          </span>
        )}
        {onCopy && (
          <button
            type="button"
            onClick={onCopy}
            aria-label={`Copy ${trip.name} as a new trip`}
            className="press relative z-[1] mt-2 min-h-9 px-3 rounded-full bg-gold-50 text-gold-800 t-caption font-bold inline-flex items-center gap-1.5 before:absolute before:-inset-y-1 before:inset-x-0 before:content-['']"
          >
            <Icon name="copy" className="w-3.5 h-3.5" strokeWidth={2.2} />
            Copy as template
          </button>
        )}
      </span>
      <TripCover trip={trip} className="w-[76px] h-[76px] rounded-2xl shrink-0" />
    </div>
  );
}

function Choice({ icon, title, text, tag, onClick }: { icon: IconName; title: string; text: string; tag?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press w-full min-h-[72px] p-3 rounded-2xl border-[1.5px] border-line bg-card flex items-center gap-3 text-left">
      <IconTile icon={icon} big />
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-1.5 t-body font-bold text-ink">
          {title}
          {tag && <span className="px-[7px] rounded-full bg-gold-400 text-ongold t-label font-extrabold">{tag}</span>}
        </span>
        <span className="block t-label text-muted">{text}</span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
}

/**
 * Starting a client trip: the three ways in, then the trip form or the copy sheet. The phone's home and the
 * desk (components/desk) both start trips this way. `trips` are the agency's own, for "Copy an earlier trip".
 */
export function useNewTrip(user: AppUser, agency: Agency, trips: Trip[]): { start: () => void; copy: (from?: string) => void; sheets: ReactNode } {
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState<"import" | "blank" | null>(null);
  const [copying, setCopying] = useState<{ from?: string } | null>(null);
  const stamp = useMemo(() => tripAgency(agency, user.id), [agency, user.id]);
  const sheets = (
    <>
      {adding && (
        <Sheet open onClose={() => setAdding(false)} title="New client trip">
          <div className="space-y-2.5">
            <p className={EYEBROW}>Start from what you already have</p>
            <Choice
              icon="sparkles"
              tag="Fastest"
              title="Import my itinerary"
              text="PDF or pasted text becomes the day-by-day plan"
              onClick={() => {
                setAdding(false);
                setCreating("import");
              }}
            />
            {trips.length > 0 && (
              <Choice
                icon="copy"
                title="Copy an earlier trip"
                text="Same plan, new dates and travellers"
                onClick={() => {
                  setAdding(false);
                  setCopying({});
                }}
              />
            )}
            <Choice
              icon="pencil"
              title="Start blank"
              text="Pick places and build the days yourself"
              onClick={() => {
                setAdding(false);
                setCreating("blank");
              }}
            />
            <p className="t-label text-muted px-1 pt-1">Start with the itinerary you already send clients. It becomes their day-by-day plan.</p>
          </div>
        </Sheet>
      )}
      {creating && <OrbitEditorSheet user={user} agency={stamp} thenImport={creating === "import"} onClose={() => setCreating(null)} />}
      {copying && <CopyTripSheet user={user} stamp={stamp} trips={trips} from={copying.from} onClose={() => setCopying(null)} />}
    </>
  );
  return { start: () => setAdding(true), copy: (from) => setCopying({ from }), sheets };
}

function AgencyHomePhone({ user, agency }: { user: AppUser; agency: Agency }) {
  const all = useMyTrips(user.id);
  const now = useNow(60_000);
  const [menu, setMenu] = useState(false);

  const trips = useMemo(() => sortTripsByPhase(agencyTrips(all ?? [], user.id), now), [all, user.id, now]);
  const totals = useMemo(() => agencyTotals(trips, now), [trips, now]);
  const todo = useMemo(() => doToday(trips, now, (n, t) => formatMoney(n, t.pay?.currency ?? "INR")), [trips, now]);
  const by = (phase: Phase) => trips.filter((t) => tripPhase(t, now).phase === phase);
  const live = by("live");
  const upcoming = by("upcoming");
  const past = by("done");
  const newTrip = useNewTrip(user, agency, trips);

  // One running index across the sections, so the cards arrive one after another
  const section = (title: string, list: Trip[], offset: number, copy = false) =>
    list.length > 0 && (
      <section aria-label={title}>
        <div className="flex items-baseline justify-between gap-2 mx-0.5 mt-5 mb-2.5">
          <h2 className="t-title font-bold text-ink">{title}</h2>
          <span className="t-caption font-medium text-muted">{list.length}</span>
        </div>
        <div className="stagger space-y-2.5">
          {list.map((t, i) => (
            <TripCard key={t.id} trip={t} now={now} index={offset + i} onCopy={copy ? () => newTrip.copy(t.id) : undefined} />
          ))}
        </div>
      </section>
    );

  return (
    <section className="relative flex-1 flex flex-col overflow-hidden bg-warmbg">
      <div className="flex-1 overflow-y-auto no-scrollbar pb-[calc(max(0.875rem,var(--safe-b))+6.5rem)]">
        <header className="px-4 pt-[max(1.125rem,calc(var(--safe-t)+0.75rem))]">
          <div className="flex items-center gap-3">
            <AgencyLogo name={agency.name} logo={agency.logo} className="w-[46px] h-[46px] rounded-2xl t-title" />
            <div className="flex-1 min-w-0">
              <h1 className="t-headline font-bold text-ink break-words leading-tight">{agency.name}</h1>
              <p className="t-caption font-medium text-muted">{totals.live + totals.upcoming ? `${totals.live + totals.upcoming} trip${totals.live + totals.upcoming === 1 ? "" : "s"}, ${totals.travellers} traveller${totals.travellers === 1 ? "" : "s"}` : agency.city || "Travel agency"}</p>
            </div>
            <button type="button" onClick={() => setMenu(true)} aria-label="Agency settings" className="press w-11 h-11 rounded-full bg-card text-ink shadow-lift dark:border dark:border-line flex items-center justify-center shrink-0">
              <Icon name="settings" className="w-5 h-5" strokeWidth={1.9} />
            </button>
          </div>
          {live.length + upcoming.length > 0 && <DoTodayCard list={todo} />}
        </header>

        <div className="px-4 pt-1 space-y-1">
          {all === null ? (
            <div className="space-y-2 pt-5" aria-hidden>
              {[0, 1].map((i) => (
                <div key={i} className="h-[100px] rounded-card shimmer" />
              ))}
            </div>
          ) : trips.length === 0 ? (
            <div className="mt-5 bg-card rounded-card shadow-lift p-5 text-center space-y-1">
              <p className="t-title text-ink">No client trips yet</p>
              <p className="t-label text-muted">Start with the itinerary you already send clients. It becomes their day-by-day plan.</p>
            </div>
          ) : (
            <>
              {section("Live now", live, 0)}
              {section("Coming up", upcoming, live.length)}
              {section("Finished", past, live.length + upcoming.length, true)}
            </>
          )}

          <div className="pt-3">
            <button type="button" onClick={() => setHomeMode(user.id, "own")} className="press w-full min-h-[62px] px-3.5 py-3 rounded-card border-[1.5px] border-dashed border-line flex items-center gap-3 text-left">
              <IconTile icon="users" tone="white" />
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink">My own trips</span>
                <span className="block t-caption font-medium text-muted">Trips you take yourself, outside the agency</span>
              </span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </div>

      {/* The one main action, docked at the bottom over a soft fade, as in the mockup */}
      <Dock>
        <button type="button" onClick={newTrip.start} className={DOCK_BTN}>
          <Icon name="plus" className="w-5 h-5" strokeWidth={2.4} />
          New client trip
        </button>
      </Dock>

      {newTrip.sheets}
      {menu && (
        <Sheet open onClose={() => setMenu(false)} title={agency.name}>
          <MenuCard>
            <MenuRow
              icon="pencil"
              label="Agency details"
              sub="Name, logo, city and contact number"
              onClick={() => {
                setMenu(false);
                openAgencySetup(user.id, true);
              }}
            />
            <MenuRow
              icon="compass"
              label="My own trips"
              sub="Trips you take yourself, outside the agency"
              onClick={() => {
                setMenu(false);
                setHomeMode(user.id, "own");
              }}
            />
          </MenuCard>
          <p className="t-label text-muted mt-3 px-1">Changes to the name, number or logo show on new trips and on trips still to come or under way. Finished trips keep what they had.</p>
        </Sheet>
      )}
    </section>
  );
}

/**
 * The agency's home. On a window 1024 px or wider the desk (components/desk, drawn by the shell) is the
 * agency's home instead: its rail and departures table, so this screen steps aside.
 */
export function AgencyHome({ user, agency }: { user: AppUser; agency: Agency }) {
  const desk = useMinWidth(DESK_MIN);
  if (desk) return null;
  return <AgencyHomePhone user={user} agency={agency} />;
}
