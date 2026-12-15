"use client";

import { useMemo, useState } from "react";
import { agencyTotals, agencyTrips, feedbackSummary, joinedCount, needsAttention, openAgencySetup, payState, setHomeMode, tripAgency, type Agency } from "@/lib/agency";
import { fmtTripRange, sortTripsByPhase, toISODate, tripPhase } from "@/lib/dates";
import { useCollection, useMyTrips, useNow } from "@/lib/hooks";
import { navigate } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { OrbitEditorSheet } from "../screens/NewOrbitSheet";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { RollingNumber } from "../ui/SlidingTabs";
import { TripCover } from "../ui/TripCover";
import { cn } from "../ui/cn";
import { AgencyLogo } from "./AgencyLogo";
import { CopyTripSheet } from "./CopyTripSheet";
import { Chip, IconTile, NAVY_FILL, Slab } from "./kit";

type Phase = "live" | "upcoming" | "done";

const int = (n: number) => String(Math.round(n));

function Kpi({ value, label, live }: { value: number; label: string; live?: boolean }) {
  return (
    <div className="min-w-0 rounded-2xl bg-white/[0.07] border border-white/10 px-3 py-2.5">
      <RollingNumber value={value} format={int} className={cn("block t-headline font-extrabold", live && value ? "text-success-bright" : "text-white")} />
      <span className="block t-label font-bold text-hero-muted truncate">{label}</span>
    </div>
  );
}

/** A client trip: cover, dates, and chips for its state (live green, coming up gold, done red), who joined, money and what needs doing. */
function TripCard({ trip, now, index, onCopy }: { trip: Trip; now: Date; index: number; onCopy?: () => void }) {
  const bookings = useCollection(trip.id, "bookings");
  const docs = useCollection(trip.id, "docs");
  const p = tripPhase(trip, now);
  const { joined, total } = joinedCount(trip);
  const first = p.phase === "done" ? undefined : needsAttention(trip, bookings, docs)[0];
  const pay = trip.pay ? payState(trip, toISODate(now)) : null;
  const fb = p.phase === "done" ? feedbackSummary(trip) : null;
  const when = p.phase === "live" ? `Day ${p.day} of ${trip.days.length} · ${fmtTripRange(trip)}` : p.phase === "upcoming" ? `${fmtTripRange(trip)} · ${p.inDays === 1 ? "starts tomorrow" : `starts in ${p.inDays} days`}` : `${fmtTripRange(trip)} · finished`;
  const status =
    p.phase === "live" ? (
      <Chip tone="live" dot>
        Live
      </Chip>
    ) : p.phase === "upcoming" ? (
      <Chip tone="up" dot>
        Coming up
      </Chip>
    ) : (
      <Chip tone="done" dot>
        Done
      </Chip>
    );
  const paidCount = pay ? pay.full.length : 0;
  const payers = pay ? pay.full.length + pay.pending.length + pay.overdue.length : 0;

  return (
    <div className="flex items-stretch bg-card rounded-[20px] border border-line shadow-xs overflow-hidden" style={{ "--i": index } as React.CSSProperties}>
      <button type="button" onClick={() => navigate({ name: "trip", tripId: trip.id, tab: "manage" })} className="press flex-1 min-w-0 p-2.5 pr-3 flex items-center gap-3 text-left">
        <TripCover trip={trip} className="w-[62px] h-[62px] rounded-[15px] shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="block t-body font-bold text-ink truncate">{trip.name}</span>
          <span className="block t-label text-muted truncate">{when}</span>
          <span className="flex flex-wrap gap-1.5 mt-1.5">
            {status}
            {total === 0 ? <Chip tone="warn">No travellers yet</Chip> : <Chip tone={joined === total ? "ok" : "navy"}>{joined === total ? `${total} traveller${total === 1 ? "" : "s"}` : `${joined} of ${total} joined`}</Chip>}
            {fb && fb.answered > 0 && (
              <Chip tone="gold" icon="star">
                {fb.avg.overall.toFixed(1)} from {fb.answered}
              </Chip>
            )}
            {pay && payers > 0 && (p.phase !== "done" || paidCount < payers) && <Chip tone={pay.overdue.length ? "bad" : paidCount === payers ? "ok" : "warn"}>{paidCount === payers ? "Paid in full" : `${paidCount} of ${payers} paid`}</Chip>}
            {first && <Chip tone={first.tone === "red" ? "bad" : "warn"}>{first.title}</Chip>}
          </span>
        </span>
        {!onCopy && <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />}
      </button>
      {onCopy && (
        <button type="button" onClick={onCopy} aria-label={`Copy ${trip.name} as a new trip`} className="press shrink-0 self-center mr-2.5 min-h-11 px-3 rounded-xl bg-gold-50 text-gold-800 t-label font-extrabold inline-flex items-center gap-1.5">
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
          {tag && <span className="px-2 py-0.5 rounded-full bg-gold-400 text-ongold t-label font-extrabold">{tag}</span>}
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
      <div className="flex-1 overflow-y-auto no-scrollbar pb-[max(1rem,env(safe-area-inset-bottom))]">
        <header style={NAVY_FILL} className="relative overflow-hidden text-white px-[18px] pt-3 pb-11 safe-top rounded-b-[30px]">
          <span aria-hidden className="absolute -right-[70px] -top-[90px] w-60 h-60 rounded-full border-2 border-gold-400/20" />
          <div className="relative flex items-center gap-3 pt-2">
            <AgencyLogo name={agency.name} logo={agency.logo} className="w-12 h-12 rounded-[15px] t-title" />
            <div className="flex-1 min-w-0">
              <h1 className="t-headline font-extrabold text-white truncate">{agency.name}</h1>
              <p className="t-label font-semibold text-hero-muted truncate">{agency.city ? `${agency.city} · Agency` : "Agency"}</p>
            </div>
            <button type="button" onClick={() => setMenu(true)} aria-label="Agency settings" className="press w-11 h-11 rounded-full bg-white/10 text-white flex items-center justify-center shrink-0">
              <Icon name="settings" className="w-5 h-5" strokeWidth={2} />
            </button>
          </div>
          <div className="relative grid grid-cols-3 gap-2 mt-4">
            <Kpi value={totals.live} label="Live now" live />
            <Kpi value={totals.upcoming} label="Coming up" />
            <Kpi value={totals.travellers} label="Travellers" />
          </div>
        </header>

        <div className="relative z-[1] -mt-6 px-4">
          <Button variant="accent" size="lg" full onClick={() => setAdding(true)} className="shadow-deep">
            <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={2.6} />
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
            <p className="t-label font-semibold text-muted">Start from what you already have</p>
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
