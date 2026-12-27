"use client";

/**
 * Roll call. On a trip with no buses it is the one list it has always been. On a trip split into buses each bus is
 * counted on its own: its leader opens straight onto their bus, marks everyone here and unticks the missing, and
 * the organiser sees every bus together with who is missing and a button to call them.
 *
 * Every tap is saved on the phone first, so a count works with no signal; when the phone is back its ticks join the
 * other leaders' (lib/groups/sync.ts).
 */
import { useState } from "react";
import { guests, roomsOf } from "@/lib/agency";
import { isBigGroup } from "@/lib/groups/bigSplit";
import { NO_GROUP, countsByGroup, groupStatus, myGroups, rollByGroup, rollSummary, tickAll, toggleTick, untickAll, withTicks, type GroupRoll } from "@/lib/groups/roll";
import { useOnline } from "@/lib/hooks";
import { findsPerson } from "@/lib/names";
import { ROLL_FRESH_MS, recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { Member, RollCall } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { RollingNumber } from "../../ui/SlidingTabs";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { useListSearch } from "../People";
import { CARD, Chip, GOLD_BAR, IconTile, Progress, firstName } from "../kit";
import { CallButton, Face, LINK, Note, Tick } from "./parts";

/** How long a roll call stays "the current one": after that, opening the sheet starts a fresh count. */
const ROLL_CALL_KEEP_MS = ROLL_FRESH_MS;
/** Missing people listed under a bus before "Show more" */
const SHOW_MISSING = 4;

const int = (n: number) => String(Math.round(n));
const groupKey = (g: GroupRoll) => g.group?.id ?? NO_GROUP;

/** Tells one saved state of the count from the next */
const stamp = (r: RollCall | null) => (r ? `${r.started ?? ""}:${r.at}:${r.here.length}` : "none");

/** The count in progress and how to save a tap on it. Shared by the one-list roll call and the one by bus. */
function useCount(place?: string) {
  const { trip, user } = useTripData();
  const stale = !trip.rollCall || Date.now() - trip.rollCall.at > ROLL_CALL_KEEP_MS;
  const [label, setLabel] = useState(stale ? (place ?? "") : (trip.rollCall?.label ?? ""));
  const [started, setStarted] = useState(!stale);
  // What this sheet last saved, shown until the trip itself shows it: a quick second tap builds on the first
  const [local, setLocal] = useState<{ rec: RollCall; over: string } | null>(null);
  const onTrip = trip.rollCall ?? null;
  const live = local && stamp(onTrip) === local.over ? local.rec : onTrip;
  // Before the first tap of a new count nobody is ticked, whatever the last count said
  const current: RollCall | null = started ? live : null;
  const here = current?.here ?? [];
  /** Every tap is saved, so a second leader or the office sees the same count */
  function save(next: string[], groupId?: string | null, from: RollCall | null = current) {
    const rec = withTicks(from, next, { label, by: user.id, at: Date.now(), groupId });
    setStarted(true);
    setLocal({ rec, over: stamp(onTrip) });
    void repo()
      .updateTrip(trip.id, { rollCall: rec }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save the roll call"));
  }
  return { trip, user, label, setLabel, started, current, here, save };
}

export function RollCallSheet({ place, onClose }: { place?: string; onClose: () => void }) {
  const { trip } = useTripData();
  return countsByGroup(trip) ? <BusRollCall place={place} onClose={onClose} /> : <PlainRollCall place={place} onClose={onClose} />;
}

/** One list for the whole trip: the roll call as it was before buses. */
function PlainRollCall({ place, onClose }: { place?: string; onClose: () => void }) {
  const { trip, label, setLabel, started, here, save } = useCount(place);
  const everyone = guests(trip);
  const isHere = new Set(here);
  const present = everyone.filter((m) => isHere.has(m.id));
  const missing = everyone.length - present.length;
  const ticked = present.map((m) => m.id);
  const search = useListSearch(everyone.length, `Search ${everyone.length} travellers`);
  const listed = everyone.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone));

  return (
    <Sheet
      open
      onClose={onClose}
      title="Roll call"
      snapPoints={["half", "full"]}
      initialSnap="full"
      footer={
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="lg" disabled={!missing} onClick={() => save(everyone.map((m) => m.id))}>
              Everyone is here
            </Button>
            <Button size="lg" onClick={onClose}>
              Done
            </Button>
          </div>
          <p className="t-label text-muted text-center">Names come from your list, app or no app.</p>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted">Count the group before the bus moves. Tap each person who is here.</p>
        <TextField id="rc-label" label="Where" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => started && save(ticked)} placeholder="e.g., Hotel lobby" />
        <div className="text-center space-y-2 py-1">
          <p className="flex items-baseline justify-center gap-1.5" aria-live="polite">
            <RollingNumber value={present.length} format={int} className="t-hero text-ink" />
            <span className="t-body font-bold text-muted">of {everyone.length} here</span>
          </p>
          <Progress value={present.length} total={everyone.length} fill={{ background: "var(--color-success)" }} label={`${present.length} of ${everyone.length} travellers are here`} />
          <p className={cn("t-label font-bold", missing ? "text-gold-800" : "text-success")}>{everyone.length === 0 ? "" : missing ? `${missing} missing` : "Everyone is here"}</p>
        </div>
        {everyone.length === 0 && <p className="t-label text-muted">Add travellers to the trip first: the roll call uses that list.</p>}
        <Offline />
        {search.box}
        {search.query && listed.length === 0 && <p className="t-label text-muted">No one by that name on this trip.</p>}
        <TickGrid people={listed} here={isHere} onToggle={(m) => save(toggleTick(ticked, m.id))} wrap={isBigGroup(everyone.length)} />
      </div>
    </Sheet>
  );
}

/** With no signal the count still works: say so, so the leader does not wait for a bar that is not coming. */
function Offline() {
  const online = useOnline();
  if (online) return null;
  return (
    <p role="status" className="flex items-start gap-2.5 px-3.5 py-3 rounded-2xl bg-gold-50 border border-gold-200 t-label font-bold text-gold-800">
      <Icon name="wifiOff" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.2} />
      <span>No signal. Keep counting: your ticks are saved on this phone and join the others when it is back.</span>
    </p>
  );
}

function TickGrid({ people, here, onToggle, wrap }: { people: Member[]; here: Set<string>; onToggle: (m: Member) => void; /** Long names run onto a second line instead of being cut: "Abdul Rahman bin…" is six people on one bus */ wrap?: boolean }) {
  const { trip } = useTripData();
  const room = (m: Member) => {
    const r = roomsOf(trip, m.id);
    return r.length === 1 && r[0].room.no ? `Room ${r[0].room.no}` : undefined;
  };
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {people.map((m) => {
        const on = here.has(m.id);
        const r = room(m);
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(m)}
            className={cn("press min-h-12 px-3 py-1.5 rounded-xl border-[1.5px] flex items-center gap-2 text-left transition-colors duration-200", on ? "bg-success-tint border-success-line text-success" : "bg-card border-line text-ink")}
          >
            <Tick on={on} />
            <span className="min-w-0">
              <span className={cn("block t-label font-bold", wrap ? "[overflow-wrap:anywhere]" : "truncate")}>{m.name}</span>
              {r && <span className="block t-label text-muted truncate">{r}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// By bus
// ---------------------------------------------------------------------------

function BusRollCall({ place, onClose }: { place?: string; onClose: () => void }) {
  const { trip, user, label, setLabel, started, current, here, save } = useCount(place);
  const roll = rollByGroup({ ...trip, rollCall: current });
  const mine = myGroups(trip, user.id);
  const owner = trip.agency?.ownerId === user.id;
  // A bus leader lands on their own bus; the organiser lands on all of them
  const [openKey, setOpenKey] = useState<string | null>(!owner && mine.length === 1 ? mine[0].id : null);
  const open = roll.groups.find((g) => groupKey(g) === openKey) ?? null;
  const done = roll.total > 0 && roll.here === roll.total;

  const all = (g: GroupRoll) => save(tickAll(here, g.missing), groupKey(g));
  function again(g: GroupRoll) {
    const before = here;
    save(untickAll(here, [...g.here, ...g.missing]), groupKey(g));
    toast(`${g.name}: starting from nobody`, { label: "Undo", run: () => save(before, groupKey(g)) });
  }
  function fresh() {
    save([], null, null);
    toast("A new count has started");
  }

  if (open)
    return (
      <BusCount
        g={open}
        here={here}
        onToggle={(m) => save(toggleTick(here, m.id), groupKey(open))}
        onAll={() => all(open)}
        onAgain={() => again(open)}
        onBack={() => setOpenKey(null)}
        onClose={onClose}
        total={rollSummary(roll)}
      />
    );

  // The bus the footer offers: mine when it is not complete, else the first one with someone missing
  const next = mine.map((g) => roll.groups.find((r) => r.group?.id === g.id)).find((g) => g?.missing.length) ?? roll.groups.find((g) => g.missing.length) ?? null;

  return (
    <Sheet
      open
      onClose={onClose}
      title="Roll call"
      snapPoints={["half", "full"]}
      initialSnap="full"
      footer={
        <div className="flex gap-2">
          {next && (
            <button type="button" onClick={() => setOpenKey(groupKey(next))} className="press flex-1 min-w-0 min-h-[54px] px-4 rounded-2xl bg-gold-400 text-ongold t-body font-bold inline-flex items-center justify-center gap-2">
              <Icon name="flag" className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
              <span className="truncate">Count {next.name}</span>
            </button>
          )}
          <Button variant={next ? "secondary" : "primary"} size="lg" className={cn("min-h-[54px]", !next && "flex-1")} onClick={onClose}>
            Done
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <section aria-label="Everyone" className="rounded-card bg-hero text-white p-4 space-y-3">
          <p aria-live="polite">
            <RollingNumber value={roll.here} format={int} className="t-hero tabular-nums" /> <span className="t-title text-white/80">of {roll.total} here</span>
          </p>
          <p className="t-label text-white/80 -mt-2 [overflow-wrap:anywhere]">{label.trim() || "Count each bus before it moves"}</p>
          <Progress value={roll.here} total={roll.total} fill={GOLD_BAR} track="bg-white/15" height="h-2" label={rollSummary(roll)} />
        </section>

        <TextField id="rc-label" label="Where" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => started && save(here)} placeholder="e.g., Hotel lobby" />
        <Offline />

        {roll.groups.map((g) => (
          <BusCard key={groupKey(g)} g={g} mine={mine.some((x) => x.id === g.group?.id)} onOpen={() => setOpenKey(groupKey(g))} onHere={(m) => save(toggleTick(here, m.id), groupKey(g))} />
        ))}

        {done && <Note>Everyone is on board.</Note>}
        {started && roll.here > 0 && (
          <button type="button" onClick={fresh} className={cn(LINK, "w-full justify-center")}>
            Start a new count
          </button>
        )}
        <p className="t-label text-muted text-center">Names come from your list, app or no app. Tour leaders are not counted.</p>
      </div>
    </Sheet>
  );
}

/** One bus on the organiser's screen: its count, its leader, and who is missing with a way to call them. */
function BusCard({ g, mine, onOpen, onHere }: { g: GroupRoll; mine: boolean; onOpen: () => void; onHere: (m: Member) => void }) {
  const { trip } = useTripData();
  const [all, setAll] = useState(false);
  const status = groupStatus(g);
  // Before a bus is counted its whole list is "missing": that is a list for the count screen, not for this card
  const counting = g.here.length > 0 || !!g.counted;
  const shown = counting ? (all ? g.missing : g.missing.slice(0, SHOW_MISSING)) : [];
  const where = (m: Member) => {
    const r = roomsOf(trip, m.id);
    if (r.length !== 1) return m.userId ? "" : "Not in the app";
    const { room, stay } = r[0];
    return [room.no ? `Room ${room.no}` : "", stay.hotel].filter(Boolean).join(", ");
  };
  return (
    <section aria-label={g.name} className={cn(CARD, "overflow-hidden")}>
      <button type="button" onClick={onOpen} className="press w-full min-h-[72px] p-3.5 flex items-center gap-3 text-left">
        <IconTile icon={g.group ? "car" : "users"} tone="gold" big />
        <span className="flex-1 min-w-0">
          <span className="block t-title font-bold text-ink break-words">{g.name}</span>
          <span className="block t-label text-muted">{g.group ? (g.leader ? `Leader: ${g.leader.name}${mine ? " (you)" : ""}` : "No leader yet") : "Counted by the organiser"}</span>
        </span>
        <span className="flex flex-col items-end gap-1 shrink-0">
          <span className="t-title font-extrabold text-ink tabular-nums">
            {g.here.length} / {g.total}
          </span>
          <Chip tone={status.tone === "ok" ? "ok" : status.tone === "warn" ? "warn" : "navy"} icon={status.tone === "ok" ? "check" : undefined}>
            {status.text}
          </Chip>
        </span>
      </button>
      {shown.length > 0 && (
        <div className="border-t border-line divide-y divide-line">
          {shown.map((m) => (
            <div key={m.id} className="pl-3.5 pr-3 py-2.5 flex items-center gap-3">
              <Face name={m.name} />
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink break-words">{m.name}</span>
                {where(m) && <span className="block t-label text-muted">{where(m)}</span>}
              </span>
              <CallButton phone={recordOf(trip, m.id).phone} who={m.name} />
              <button type="button" onClick={() => onHere(m)} aria-label={`${m.name} is here`} className="press w-12 h-12 rounded-full bg-success-tint text-success flex items-center justify-center shrink-0">
                <Icon name="check" className="w-[18px] h-[18px]" strokeWidth={2.6} />
              </button>
            </div>
          ))}
          {g.missing.length > SHOW_MISSING && (
            <button type="button" onClick={() => setAll((v) => !v)} className="w-full min-h-12 t-label font-semibold text-orbit-600">
              {all ? "Show fewer" : `Show ${g.missing.length - SHOW_MISSING} more`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** One bus being counted, on its leader's phone. */
function BusCount({ g, here, total, onToggle, onAll, onAgain, onBack, onClose }: { g: GroupRoll; here: string[]; /** The whole trip in a line */ total: string; onToggle: (m: Member) => void; onAll: () => void; onAgain: () => void; onBack: () => void; onClose: () => void }) {
  const { trip } = useTripData();
  const people = [...g.here, ...g.missing].sort((a, b) => a.name.localeCompare(b.name));
  const search = useListSearch(people.length, `Search ${people.length} people on ${g.name}`);
  const listed = people.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone));
  const isHere = new Set(here);
  // Once most are ticked, the few who are not get a row each with a call button
  const few = g.here.length > 0 && g.missing.length > 0 && g.missing.length <= 8;
  return (
    <Sheet
      open
      onClose={onClose}
      title={g.name}
      snapPoints={["half", "full"]}
      initialSnap="full"
      footer={
        <div className="grid grid-cols-2 gap-2">
          {g.missing.length ? (
            <Button variant="secondary" size="lg" onClick={onAll}>
              Everyone is here
            </Button>
          ) : (
            <Button variant="secondary" size="lg" onClick={onAgain} disabled={!g.total}>
              Count again
            </Button>
          )}
          <Button size="lg" onClick={onBack}>
            Done
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <button type="button" onClick={onBack} className={LINK}>
          <Icon name="chevronLeft" className="w-4 h-4" strokeWidth={2.4} />
          All buses
        </button>
        <div className="text-center space-y-2">
          <p className="flex items-baseline justify-center gap-1.5" aria-live="polite">
            <RollingNumber value={g.here.length} format={int} className="t-hero text-ink" />
            <span className="t-body font-bold text-muted">of {g.total} here</span>
          </p>
          <Progress value={g.here.length} total={g.total} fill={{ background: "var(--color-success)" }} label={`${g.here.length} of ${g.total} on ${g.name} are here`} />
          <p className={cn("t-label font-bold", g.missing.length ? "text-gold-800" : "text-success")}>{g.total === 0 ? "Nobody is on this bus yet" : g.missing.length ? `${g.missing.length} missing` : `Everyone on ${g.name} is here`}</p>
          <p className="t-label text-muted">Whole trip: {total}</p>
        </div>
        <p className="t-label font-semibold text-muted">Tap “Everyone is here”, then untick anyone who is missing. Or tap each person as they board.</p>
        <Offline />

        {few && (
          <section aria-label="Not here yet" className={cn(CARD, "overflow-hidden divide-y divide-line border-l-[5px] border-l-gold-400")}>
            <h3 className="pl-4 pr-3 min-h-12 flex items-center t-title text-ink">Not here yet</h3>
            {g.missing.map((m) => (
              <div key={m.id} className="pl-4 pr-3 py-2.5 flex items-center gap-3">
                <span className="flex-1 min-w-0 t-body font-semibold text-ink break-words">{m.name}</span>
                <CallButton phone={recordOf(trip, m.id).phone} who={m.name} label={`Call ${firstName(m.name)}`} />
              </div>
            ))}
          </section>
        )}

        {search.box}
        {search.query && listed.length === 0 && <p className="t-label text-muted">No one by that name on this bus.</p>}
        <TickGrid people={listed} here={isHere} onToggle={onToggle} wrap />
        {g.missing.length > 0 && g.here.length > 0 && (
          <button type="button" onClick={onAgain} className={cn(LINK, "w-full justify-center")}>
            Count {g.name} again from nobody
          </button>
        )}
      </div>
    </Sheet>
  );
}
