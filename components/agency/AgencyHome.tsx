"use client";

import { useMemo, useState } from "react";
import { agencyTotals, agencyTrips, feedbackSummary, joinedCount, openAgencySetup, payState, setHomeMode, tripAgency, type Agency } from "@/lib/agency";
import { parseISODate, sortTripsByPhase, toISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { useMyTrips, useNow } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { OrbitEditorSheet } from "../screens/NewOrbitSheet";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { RollingNumber } from "../ui/SlidingTabs";
import { TripCover } from "../ui/TripCover";
import { AgencyLogo } from "./AgencyLogo";
import { CopyTripSheet } from "./CopyTripSheet";
import { Chip, EYEBROW, IconTile, NAVY_FILL, Slab } from "./kit";

type Phase = "live" | "upcoming" | "done";

const int = (n: number) => String(Math.round(n));

function Kpi({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-0 rounded-2xl bg-white/[0.07] border border-white/10 px-3 py-2.5">
      <RollingNumber value={value} format={int} className="block t-headline font-extrabold text-white" />
      <span className="block t-label font-bold text-hero-muted truncate">{label}</span>
    </div>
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

/** A client trip: cover, where it stands, and two chips: who joined and who paid (the rating once it's over). */
function TripCard({ trip, now, index, onCopy }: { trip: Trip; now: Date; index: number; onCopy?: () => void }) {
  const p = tripPhase(trip, now);
  const { joined, total } = joinedCount(trip);
  const pay = trip.pay ? payState(trip, toISODate(now)) : null;
  const fb = p.phase === "done" ? feedbackSummary(trip) : null;
  const when =
    p.phase === "live"
      ? `Day ${p.day} of ${trip.days.length} · ${shortRange(trip)}`
      : p.phase === "upcoming"
        ? `${shortRange(trip)} · ${p.inDays === 1 ? "starts tomorrow" : `first day in ${p.inDays} days`}`
        : `Finished ${parseISODate(tripEndISO(trip)).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
  const paidCount = pay ? pay.full.length : 0;
  const payers = pay ? pay.full.length + pay.pending.length + pay.overdue.length : 0;
  const somePaid = pay ? pay.full.length + pay.pending.filter((r) => r.paid > 0).length + pay.overdue.filter((r) => r.paid > 0).length > 0 : false;

  return (
    <div className="flex items-center bg-card rounded-[20px] border border-line shadow-xs overflow-hidden" style={{ "--i": index } as React.CSSProperties}>
      <button type="button" onClick={() => navigate({ name: "trip", tripId: trip.id, tab: "manage" })} className="press flex-1 min-w-0 py-2.5 pl-2.5 pr-3 flex items-center gap-3 text-left">
        <TripCover trip={trip} className="w-[62px] h-[62px] rounded-[15px] shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block t-body font-bold text-ink truncate">{trip.name}</span>
          <span className="block t-label font-semibold text-muted truncate">{when}</span>
          <span className="flex flex-wrap gap-1.5 mt-1.5">
            {fb && fb.answered > 0 ? (
              <Chip tone="gold" icon="star">
                {fb.avg.overall.toFixed(1)} from {fb.answered}
              </Chip>
            ) : total === 0 ? (
              <Chip tone="warn">No travellers yet</Chip>
            ) : (
              p.phase !== "done" && <Chip tone="navy">{`${joined} of ${total} joined`}</Chip>
            )}
            {pay && payers > 0 && (paidCount === payers ? <Chip tone="ok">Paid in full</Chip> : somePaid ? <Chip tone={pay.overdue.length ? "bad" : "ok"}>{`${paidCount} of ${payers} paid`}</Chip> : <Chip tone="warn">Nothing paid yet</Chip>)}
          </span>
        </span>
        {!onCopy && <Icon name="chevronRight" className="w-4 h-4 text-ink shrink-0" strokeWidth={2.4} />}
      </button>
      {onCopy && (
        <button type="button" onClick={onCopy} aria-label={`Copy ${trip.name} as a new trip`} className="press shrink-0 mr-3 min-h-11 px-3.5 rounded-[14px] bg-gold-50 text-gold-800 t-body font-extrabold inline-flex items-center gap-1.5">
          <Icon name="copy" className="w-4 h-4" strokeWidth={2.2} />
          Copy
        </button>
      )}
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
      <section className="space-y-2" aria-label={title}>
        <Slab title={title} note={list.length} />
        <div className="stagger space-y-2">
          {list.map((t, i) => (
            <TripCard key={t.id} trip={t} now={now} index={offset + i} onCopy={copy ? () => setCopying({ from: t.id }) : undefined} />
          ))}
        </div>
      </section>
    );

  return (
    <section className="flex-1 flex flex-col overflow-hidden bg-warmbg">
      <div className="flex-1 overflow-y-auto no-scrollbar pb-[max(1rem,var(--safe-b))]">
        <header style={NAVY_FILL} className="relative overflow-hidden text-white px-[18px] pt-[max(0.625rem,var(--safe-t))] pb-[26px] rounded-b-[30px]">
          <span aria-hidden className="absolute -right-[70px] -top-[90px] w-60 h-60 rounded-full border-2 border-gold-400/20" />
          <div className="relative flex items-center gap-3 pt-2.5">
            <AgencyLogo name={agency.name} logo={agency.logo} className="w-12 h-12 rounded-[15px] t-title" />
            <div className="flex-1 min-w-0">
              <h1 className="t-headline font-extrabold text-white truncate">{agency.name}</h1>
              <p className="t-body font-semibold text-hero-muted truncate">{agency.city ? `${agency.city} · Agency` : "Agency"}</p>
            </div>
            <button type="button" onClick={() => setMenu(true)} aria-label="Agency settings" className="press w-11 h-11 rounded-full bg-white/10 text-white flex items-center justify-center shrink-0">
              <Icon name="settings" className="w-5 h-5" strokeWidth={2} />
            </button>
          </div>
          <div className="relative grid grid-cols-3 gap-2 mt-4">
            <Kpi value={totals.live} label="Live now" />
            <Kpi value={totals.upcoming} label="Coming up" />
            <Kpi value={totals.travellers} label="Travellers" />
          </div>
        </header>

        <div className="relative z-[1] -mt-6 px-4">
          <Button variant="accent" size="lg" full onClick={() => setAdding(true)} className="min-h-14 rounded-[18px] t-title font-extrabold shadow-deep">
            <Icon name="plus" className="w-5 h-5" strokeWidth={2.6} />
            New client trip
          </Button>
        </div>

        <div className="px-4 pt-4 space-y-4">
          {all === null ? (
            <div className="space-y-2" aria-hidden>
              {[0, 1].map((i) => (
                <div key={i} className="h-[84px] rounded-[20px] shimmer" />
              ))}
            </div>
          ) : trips.length === 0 ? (
            <div className="bg-card rounded-[20px] border border-line p-5 text-center space-y-1">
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

          <button type="button" onClick={() => setHomeMode(user.id, "own")} className="press w-full min-h-[60px] px-3.5 py-3 rounded-2xl bg-well flex items-center gap-3 text-left">
            <IconTile icon="users" tone="white" />
            <span className="flex-1 min-w-0">
              <span className="block t-body font-bold text-ink">My own trips</span>
              <span className="block t-label text-muted">Trips you take yourself, outside the agency</span>
            </span>
            <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
          </button>
        </div>
      </div>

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
