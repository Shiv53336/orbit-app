"use client";

import { useMemo, useState } from "react";
import { agencyTotals, agencyTrips, feedbackSummary, joinedCount, openAgencySetup, payState, setHomeMode, tripAgency, type Agency } from "@/lib/agency";
import { parseISODate, sortTripsByPhase, toISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { useMyTrips, useNow } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { OrbitEditorSheet } from "../screens/NewOrbitSheet";
import { Icon, type IconName } from "../ui/Icon";
import { MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { RollingNumber } from "../ui/SlidingTabs";
import { TripCover } from "../ui/TripCover";
import { AgencyLogo } from "./AgencyLogo";
import { CopyTripSheet } from "./CopyTripSheet";
import { DOCK_BTN, Dock, EYEBROW, IconTile } from "./kit";
import { cn } from "../ui/cn";

type Phase = "live" | "upcoming" | "done";

const int = (n: number) => String(Math.round(n));

/** One figure in the white summary card under the agency's name */
function Kpi({ value, label, live }: { value: number; label: string; live?: boolean }) {
  return (
    <div className="min-w-0 px-3.5 [&+&]:border-l [&+&]:border-line">
      <RollingNumber value={value} format={int} className="block t-headline font-bold text-ink leading-tight" />
      <span className="flex items-center gap-1.5 t-caption font-medium text-muted mt-0.5 min-w-0">
        {live && <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />}
        <span className="break-words min-w-0">{label}</span>
      </span>
    </div>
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
    <div className="relative bg-card rounded-[20px] shadow-lift dark:border dark:border-line p-3 flex items-start gap-3" style={{ "--i": index } as React.CSSProperties}>
      <span className="flex-1 min-w-0 pl-1">
        <span className={cn("inline-flex items-center gap-1.5 t-caption font-bold", p.phase === "live" ? "text-success" : p.phase === "upcoming" ? "text-gold-800" : "text-muted")}>
          {p.phase === "live" && <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current chip-pulse" />}
          {tag}
        </span>
        <button
          type="button"
          onClick={() => navigate({ name: "trip", tripId: trip.id, tab: "manage" })}
          className="block w-full mt-0.5 text-left t-body font-bold text-ink break-words after:absolute after:inset-0 after:rounded-[20px] after:content-['']"
        >
          {trip.name}
        </button>
        <span className="block t-caption font-medium text-muted mt-px">
          {shortRange(trip)}
          {total ? ` · ${total} traveller${total === 1 ? "" : "s"}` : ""}
        </span>
        <span className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
          {fb && fb.answered > 0 ? (
            <Meta icon="star">{`${fb.avg.overall.toFixed(1)} from ${fb.answered} rating${fb.answered === 1 ? "" : "s"}`}</Meta>
          ) : total === 0 ? (
            <Meta dot="bg-gold-500">No travellers yet</Meta>
          ) : (
            p.phase !== "done" && <Meta dot="bg-orbit-500">{`${joined}/${total} joined`}</Meta>
          )}
          {paid && <Meta dot={paid.dot}>{paid.text}</Meta>}
        </span>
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

export function AgencyHome({ user, agency }: { user: AppUser; agency: Agency }) {
  const all = useMyTrips(user.id);
  const now = useNow(60_000);
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState<"import" | "blank" | null>(null);
  const [copying, setCopying] = useState<{ from?: string } | null>(null);
  const [menu, setMenu] = useState(false);

  const trips = useMemo(() => sortTripsByPhase(agencyTrips(all ?? [], user.id), now), [all, user.id, now]);
  const totals = useMemo(() => agencyTotals(trips, now), [trips, now]);
  const by = (phase: Phase) => trips.filter((t) => tripPhase(t, now).phase === phase);
  const live = by("live");
  const upcoming = by("upcoming");
  const past = by("done");
  const stamp = useMemo(() => tripAgency(agency, user.id), [agency, user.id]);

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
            <TripCard key={t.id} trip={t} now={now} index={offset + i} onCopy={copy ? () => setCopying({ from: t.id }) : undefined} />
          ))}
        </div>
      </section>
    );

  return (
    <section className="relative flex-1 flex flex-col overflow-hidden bg-warmbg">
      <div className="flex-1 overflow-y-auto no-scrollbar pb-[calc(max(0.875rem,var(--safe-b))+6.5rem)]">
        <header className="px-4 pt-[max(1.125rem,calc(var(--safe-t)+0.75rem))]">
          <div className="flex items-center gap-3">
            <AgencyLogo name={agency.name} logo={agency.logo} className="w-[46px] h-[46px] rounded-[15px] t-title" />
            <div className="flex-1 min-w-0">
              <h1 className="t-headline font-bold text-ink break-words leading-tight">{agency.name}</h1>
              <p className="t-caption font-medium text-muted">{agency.city ? `${agency.city} · Travel agency` : "Travel agency"}</p>
            </div>
            <button type="button" onClick={() => setMenu(true)} aria-label="Agency settings" className="press w-11 h-11 rounded-full bg-card text-ink shadow-lift dark:border dark:border-line flex items-center justify-center shrink-0">
              <Icon name="settings" className="w-5 h-5" strokeWidth={1.9} />
            </button>
          </div>
          <div className="mt-4 py-3.5 grid grid-cols-3 bg-card rounded-[20px] shadow-lift dark:border dark:border-line">
            <Kpi value={totals.live} label="Live now" live />
            <Kpi value={totals.upcoming} label="Coming up" />
            <Kpi value={totals.travellers} label="Travellers" />
          </div>
        </header>

        <div className="px-4 pt-1 space-y-1">
          {all === null ? (
            <div className="space-y-2 pt-5" aria-hidden>
              {[0, 1].map((i) => (
                <div key={i} className="h-[100px] rounded-[20px] shimmer" />
              ))}
            </div>
          ) : trips.length === 0 ? (
            <div className="mt-5 bg-card rounded-[20px] shadow-lift p-5 text-center space-y-1">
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
            <button type="button" onClick={() => setHomeMode(user.id, "own")} className="press w-full min-h-[62px] px-3.5 py-3 rounded-[20px] border-[1.5px] border-dashed border-line flex items-center gap-3 text-left">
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
        <button type="button" onClick={() => setAdding(true)} className={DOCK_BTN}>
          <Icon name="plus" className="w-5 h-5" strokeWidth={2.4} />
          New client trip
        </button>
      </Dock>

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
          <p className="t-label text-muted mt-3 px-1">Changes to the name or logo show on new trips. Trips you already made keep what they had.</p>
        </Sheet>
      )}
    </section>
  );
}
