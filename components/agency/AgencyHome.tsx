"use client";

import { useMemo, useState, type FormEvent } from "react";
import { agencyTotals, agencyTrips, copyPlan, joinedCount, needsAttention, openAgencySetup, setHomeMode, tripAgency, type Agency } from "@/lib/agency";
import { fmtTripRange, sortTripsByPhase, toISODate, tripPhase } from "@/lib/dates";
import { useCollection, useMyTrips, useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import type { AppUser, CollectionMap, CollectionName, Trip } from "@/lib/types";
import { OrbitEditorSheet } from "../screens/NewOrbitSheet";
import { Button, buttonCls } from "../ui/Button";
import { TextField } from "../ui/Field";
import { Icon, type IconName } from "../ui/Icon";
import { MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AgencyLogo } from "./AgencyLogo";

type Phase = "live" | "upcoming" | "done";

/** One colour per state on the card's curved left edge, as on the Plan's day cards. Red marks something urgent. */
const EDGE: Record<Phase | "urgent", string> = { live: "border-l-success", upcoming: "border-l-gold-400", done: "border-l-control", urgent: "border-l-danger-solid" };

function Tile({ value, label, tone }: { value: number; label: string; tone?: string }) {
  return (
    <div className="flex-1 min-w-0 bg-card rounded-xl border border-line p-3">
      <p className={cn("t-headline tabular-nums", tone ?? "text-ink")}>{value}</p>
      <p className="t-label text-muted truncate">{label}</p>
    </div>
  );
}

function TripCard({ trip, now }: { trip: Trip; now: Date }) {
  const bookings = useCollection(trip.id, "bookings");
  const docs = useCollection(trip.id, "docs");
  const p = tripPhase(trip, now);
  const { joined, total } = joinedCount(trip);
  const first = p.phase === "done" ? undefined : needsAttention(trip, bookings, docs)[0];
  const when = p.phase === "live" ? `Day ${p.day} of ${trip.days.length} · ${fmtTripRange(trip)}` : p.phase === "upcoming" ? `${fmtTripRange(trip)} · ${p.inDays === 1 ? "starts tomorrow" : `starts in ${p.inDays} days`}` : `${fmtTripRange(trip)} · finished`;
  const people = total === 0 ? "No travellers yet" : joined === total ? `${total} traveller${total === 1 ? "" : "s"}` : `${joined} of ${total} joined`;
  const edge = first?.tone === "red" ? EDGE.urgent : EDGE[p.phase];
  return (
    <button
      type="button"
      onClick={() => navigate({ name: "trip", tripId: trip.id, tab: "manage" })}
      className={cn("w-full text-left bg-card rounded-2xl border border-line border-l-[5px] shadow-xs px-3 py-3.5 flex items-center gap-3", edge)}
    >
      <span className="flex-1 min-w-0 space-y-1">
        <span className="block t-title text-ink truncate">{trip.name}</span>
        <span className="block t-label text-muted truncate">{when}</span>
        <span className="flex items-center gap-3 t-label text-muted min-w-0">
          <span className="inline-flex items-center gap-1 shrink-0">
            <Icon name="users" className="w-4 h-4" strokeWidth={1.9} />
            {people}
          </span>
          {first ? (
            <span className={cn("font-semibold truncate", first.tone === "red" ? "text-danger" : "text-gold-800")}>{first.title}</span>
          ) : p.phase === "live" ? (
            <span className="font-semibold text-success inline-flex items-center gap-1.5 shrink-0">
              <span aria-hidden className="relative w-2 h-2 shrink-0">
                <span className="live-ring absolute inset-0 rounded-full bg-success" />
                <span className="live-dot absolute inset-0 rounded-full bg-success" />
              </span>
              On plan
            </span>
          ) : p.phase === "upcoming" ? (
            <span className="font-semibold text-success truncate">All set</span>
          ) : null}
        </span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
}

function Choice({ icon, title, text, tag, onClick }: { icon: IconName; title: string; text: string; tag?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="w-full min-h-[72px] p-3 rounded-xl border border-line bg-card flex items-center gap-3 text-left">
      <span aria-hidden className="w-11 h-11 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
        <Icon name={icon} className="w-[22px] h-[22px]" strokeWidth={1.9} />
      </span>
      <span className="flex-1 min-w-0">
        {tag && <span className="inline-block px-2 py-0.5 mb-0.5 rounded-lg bg-success-tint text-success t-label font-semibold">{tag}</span>}
        <span className="block t-body font-semibold text-ink">{title}</span>
        <span className="block t-label text-muted">{text}</span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
}

/** Reads a trip's list once (the lists are live subscriptions everywhere else). */
function readOnce<K extends CollectionName>(tripId: string, name: K): Promise<CollectionMap[K][]> {
  return new Promise((resolve) => {
    let done = false;
    let off: (() => void) | undefined;
    const finish = (items: CollectionMap[K][]) => {
      if (done) return;
      done = true;
      resolve(items);
      // The first answer can arrive before listen() returns
      setTimeout(() => off?.(), 0);
    };
    off = repo().listen(tripId, name, finish);
    setTimeout(() => finish([]), 6000);
  });
}

/** The same plan for new dates: stops, bookings to make and checklists come along; travellers, tickets and money don't. */
function CopyTripSheet({ user, agency, trips, onClose }: { user: AppUser; agency: Agency; trips: Trip[]; onClose: () => void }) {
  const [from, setFrom] = useState<string>(trips[0]?.id ?? "");
  const src = trips.find((t) => t.id === from);
  const [name, setName] = useState(src?.name ?? "");
  const [start, setStart] = useState(toISODate(new Date()));
  const [busy, setBusy] = useState(false);

  function pick(t: Trip) {
    setFrom(t.id);
    setName(t.name);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!src || !name.trim() || !start) return;
    setBusy(true);
    try {
      const { days, ids } = copyPlan(src.days);
      const created = await repo().createTrip(
        { name: name.trim(), startDate: start, dayCount: days.length, travelerNames: [], theme: src.theme, badge: src.badge?.kind === "icon" ? src.badge : undefined, days, destinations: src.destinations, agency: tripAgency(agency, user.id) },
        user,
      );
      if (src.planLanguage) await repo().updateTrip(created.id, { planLanguage: src.planLanguage });
      const [bookings, checklist] = await Promise.all([readOnce(src.id, "bookings"), readOnce(src.id, "checklist")]);
      const now = Date.now();
      await Promise.all([
        ...bookings.map((b, i) => repo().add(created.id, "bookings", { ...b, id: newId(), tripId: created.id, stopId: b.stopId ? (ids.get(b.stopId) ?? null) : null, booked: false, status: "open", docId: null, createdAt: now + i, createdBy: user.id })),
        ...checklist.map((c, i) => repo().add(created.id, "checklist", { ...c, id: newId(), tripId: created.id, stopId: c.stopId ? (ids.get(c.stopId) ?? null) : null, done: false, createdAt: now + i, createdBy: user.id })),
      ]);
      toast(`Created “${created.name}” from ${src.name}`);
      onClose();
      navigate({ name: "trip", tripId: created.id, tab: "manage" });
    } catch (err) {
      toastError((err as Error).message || "Couldn't copy that trip");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Copy an earlier trip"
      footer={
        <Button type="submit" form="copy-trip" size="lg" full disabled={!src || !name.trim() || !start} loading={busy}>
          Create trip
        </Button>
      }
    >
      <form id="copy-trip" onSubmit={submit} className="space-y-4">
        <div className="space-y-2" role="radiogroup" aria-label="Trip to copy">
          <p className="t-label font-semibold text-muted">Copy from</p>
          {trips.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={t.id === from}
              onClick={() => pick(t)}
              className={cn("w-full min-h-14 px-3.5 py-2.5 rounded-xl border text-left flex items-center gap-3", t.id === from ? "border-orbit-600 bg-orbit-50" : "border-line bg-card")}
            >
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink truncate">{t.name}</span>
                <span className="block t-label text-muted">
                  {fmtTripRange(t)} · {t.days.length} day{t.days.length === 1 ? "" : "s"}
                </span>
              </span>
              {t.id === from && <Icon name="check" className="w-4 h-4 text-orbit-700 shrink-0" strokeWidth={2.6} />}
            </button>
          ))}
        </div>
        <TextField id="copy-name" label="Name of the new trip" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <TextField id="copy-start" label="First day" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
        <p className="t-label text-muted">Copies the plan, the bookings to make and the checklists. Travellers, tickets and photos start empty.</p>
      </form>
    </Sheet>
  );
}

export function AgencyHome({ user, agency }: { user: AppUser; agency: Agency }) {
  const all = useMyTrips(user.id);
  const now = useNow(60_000);
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState<"import" | "blank" | null>(null);
  const [copying, setCopying] = useState(false);
  const [menu, setMenu] = useState(false);

  const trips = useMemo(() => sortTripsByPhase(agencyTrips(all ?? [], user.id), now), [all, user.id, now]);
  const totals = useMemo(() => agencyTotals(trips, now), [trips, now]);
  const by = (phase: Phase) => trips.filter((t) => tripPhase(t, now).phase === phase);
  const live = by("live");
  const upcoming = by("upcoming");
  const past = by("done");
  const stamp = useMemo(() => tripAgency(agency, user.id), [agency, user.id]);

  const section = (title: string, list: Trip[]) =>
    list.length > 0 && (
      <section className="space-y-2" aria-label={title}>
        <h2 className="t-label font-semibold text-muted px-0.5">{title}</h2>
        {list.map((t) => (
          <TripCard key={t.id} trip={t} now={now} />
        ))}
      </section>
    );

  return (
    <section className="flex-1 flex flex-col overflow-hidden bg-warmbg">
      <header className="px-4 pt-3 pb-3 safe-top flex items-center gap-3 shrink-0">
        <AgencyLogo name={agency.name} logo={agency.logo} />
        <div className="flex-1 min-w-0">
          <h1 className="t-headline text-ink truncate">{agency.name}</h1>
          <p className="t-label text-muted truncate">Agency{agency.city ? ` · ${agency.city}` : ""}</p>
        </div>
        <button type="button" onClick={() => setMenu(true)} aria-label="Agency menu" className="w-11 h-11 rounded-full bg-card border border-line text-ink flex items-center justify-center shrink-0">
          <Icon name="more" className="w-5 h-5" strokeWidth={2.6} />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar px-4 pb-4 space-y-3">
        <div className="flex gap-2">
          <Tile value={totals.live} label="Live now" tone={totals.live ? "text-success" : undefined} />
          <Tile value={totals.upcoming} label="Coming up" />
          <Tile value={totals.travellers} label="Travellers" />
        </div>
        <button type="button" onClick={() => setAdding(true)} className={buttonCls({ variant: "primary", size: "lg", full: true })}>
          <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={2.6} />
          New client trip
        </button>

        {all === null ? (
          <div className="space-y-2">
            {[0, 1].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-card border border-line animate-pulse" />
            ))}
          </div>
        ) : trips.length === 0 ? (
          <div className="bg-card rounded-2xl border border-line p-5 text-center space-y-1">
            <p className="t-title text-ink">No client trips yet</p>
            <p className="t-label text-muted">Start with the itinerary you already send clients. It becomes their day-by-day plan.</p>
          </div>
        ) : (
          <>
            {section("Live now", live)}
            {section("Coming up", upcoming)}
            {section("Finished", past)}
          </>
        )}
      </div>

      <div className="shrink-0 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-card border-t border-line flex justify-center">
        <button type="button" onClick={() => setHomeMode(user.id, "own")} className="min-h-11 px-3 t-body font-semibold text-orbit-700">
          Switch to my own trips
        </button>
      </div>

      {adding && (
        <Sheet open onClose={() => setAdding(false)} title="New client trip">
          <div className="space-y-3">
            <p className="t-body text-muted">Start from what you already have.</p>
            <Choice
              icon="file"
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
                  setCopying(true);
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
          </div>
        </Sheet>
      )}
      {creating && <OrbitEditorSheet user={user} agency={stamp} thenImport={creating === "import"} onClose={() => setCreating(null)} />}
      {copying && <CopyTripSheet user={user} agency={agency} trips={trips} onClose={() => setCopying(false)} />}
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
