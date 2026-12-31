"use client";

/**
 * Roll call: tap people as they come and the bus fills up. On a trip split into buses each bus is counted on its
 * own: its leader opens straight onto their bus, and the organiser sees every bus together with who is missing.
 *
 * Every tap is saved on the phone first, so a count works with no signal; when the phone is back its ticks join the
 * other leaders' (lib/groups/sync.ts). Each count is also kept in the safety file (safety/useSafety.ts).
 */
import { going } from "@/lib/skipped";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { fmtTime, tripPhase } from "@/lib/dates";
import { NO_GROUP, beginCount, carriesOn, countsByGroup, groupStatus, myGroups, rollByGroup, rollSummary, setAway, tickAll, toggleTick, undoCount, untickAll, withTicks, type GroupRoll } from "@/lib/groups/roll";
import { nameFit } from "@/lib/groups/nameFit";
import { SEATS_MAX, doneByLeaving, labelFor, seatOrder, shortNames } from "@/lib/groups/seats";
import { useNow, useOnline } from "@/lib/hooks";
import { liveStop } from "@/lib/liveStop";
import { currentMeetingPoint } from "@/lib/location/meetingPoint";
import { meetingFor, noteLine } from "@/lib/manage";
import { findsPerson } from "@/lib/names";
import { currentTrip, patchStopNow } from "@/lib/ops";
import { ROLL_FRESH_MS, recordOf } from "@/lib/people";
import { stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import type { Member, RollCall, Stop, Trip } from "@/lib/types";
import { PageAction, PaperButton, PaperPage, Ticket } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { reducedMotion } from "../../ui/motion";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { EveryoneHere } from "../EveryoneHere";
import { SearchBox } from "../People";
import { firstName } from "../kit";
import { TripLeaders } from "../leaders/LeadSheet";
import { Face, Glyph, Option, PicRow, SheetTitle, many } from "../manage/bits";
import { HelpSheet } from "../manage/HelpSheet";
import { LateSheet } from "../manage/LateSheet";
import { PackSheet } from "../PackSheet";
import { UpdateSheet } from "../UpdateSheet";
import { GroupsSheet } from "./GroupsSheet";
import { MissingSheet } from "./MissingSheet";
import { RollBus } from "./RollBus";

/** From this many people the search box is always there; under it, it opens from the magnifier. */
const SEARCH_OPEN = 40;
const ALL = "all";
/** A stop's note this short fits under the heading ("Meet in the hotel lobby at 9:45 AM") */
const NOTE_SHORT = 48;
/** As long as a count's name may be (the same as the field it can be typed in) */
const LABEL_MAX = 40;
const inShort = (place: string) => labelFor(place, LABEL_MAX);
const groupKey = (g: GroupRoll) => g.group?.id ?? NO_GROUP;

/** Tells one saved state of the count from the next */
const stamp = (r: RollCall | null) => (r ? `${r.started ?? ""}:${r.at}:${r.here.length}:${r.away?.length ?? 0}:${r.left ?? 0}` : "none");

/** The count in progress and how to save a tap on it. Every change gives back what takes it back again (Undo). */
function useCount(place: string, now: Date) {
  const { trip, user } = useTripData();
  const onTrip = trip.rollCall ?? null;
  // Once a count is going it stays on screen, also when another leader is the one who begins it
  const [seen, setSeen] = useState(false);
  const started = seen || carriesOn(onTrip, now.getTime(), ROLL_FRESH_MS);
  if (started !== seen) setSeen(started);
  const [typed, setTyped] = useState(place);
  // What this screen last saved, shown until the trip itself shows it: a quick second tap builds on the first
  const [local, setLocal] = useState<{ rec: RollCall; over: string } | null>(null);
  const live = local && stamp(onTrip) === local.over ? local.rec : onTrip;
  // Before the first tap of a new count nobody is ticked, whatever the last count said
  const current: RollCall | null = started ? live : null;
  const label = current?.label ?? typed;
  const tick = () => ({ label, by: user.id, at: Date.now() });
  const fresh = () => beginCount(live, tick());
  /** What the screen shows before the first tap: nobody here yet, and whoever is not coming today already out */
  const blank = useMemo(() => beginCount(live, { label: typed, by: user.id, at: now.getTime() }), [live, typed, user.id, now]);

  /** Takes one change back, from the count as it stands when Undo is tapped */
  const undo = (was: RollCall, done: RollCall) => async () => {
    try {
      const t = await currentTrip(trip.id);
      const rec = t && undoCount(was, done, t.rollCall, tick());
      if (rec) await repo().updateTrip(trip.id, { rollCall: rec }, t);
      else toast("A new count has begun since, so this one stays as it is");
    } catch (e) {
      toastError((e as Error).message || "Couldn't undo it");
    }
  };
  /** Saves against what was last saved, not against the trip this screen began from: only then is an untick a change */
  function put(was: RollCall, done: RollCall) {
    setSeen(true);
    setLocal({ rec: done, over: stamp(onTrip) });
    void repo()
      .updateTrip(trip.id, { rollCall: done }, { ...trip, rollCall: live })
      .catch((e: Error) => toastError(e.message || "Couldn't save the roll call"));
    return undo(was, done);
  }
  /** Every tap is saved, so a second leader or the office sees the same count */
  function save(here: string[], groupId?: string | null) {
    const was = current ?? fresh();
    return put(was, withTicks(was, here, { ...tick(), groupId }));
  }
  function saveAway(list: Member[], on: boolean) {
    const was = current ?? fresh();
    const ids = list.map((m) => m.id);
    return put(was, setAway(was, ids, on, tick()));
  }
  const again = () => put(current ?? blank, fresh());
  const leave = () => put(current ?? blank, { ...(current ?? blank), left: Date.now() });
  function rename(next: string) {
    setTyped(next);
    if (current) put(current, withTicks(current, current.here, { ...tick(), label: next }));
  }
  return { count: current ?? blank, going: !!current, label, rename, save, saveAway, again, leave };
}

type Tool = null | "missing" | "menu" | "where" | "late" | "help" | "numbers" | "say" | "groups" | "map" | "leaders";

export function RollCallSheet({ place, onClose }: { place?: string; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [en] = usePlanEnglish(trip);
  const now = useNow(30_000);
  const live = liveStop(trip, now);
  // The stop the group is at or going to: what this roll call is for, until the leader says otherwise
  const [stop] = useState<Stop | null>(() => live?.stop ?? null);
  const [here0] = useState(() => !!live?.here);
  const stopName = stop ? inShort(stopPlace(stop, en)) : inShort(place ?? "");
  const count = useCount(stopName, now);
  const { count: rec, label, save } = count;
  const here = rec.here;
  const roll = useMemo(() => rollByGroup({ ...trip, rollCall: rec }), [trip, rec]);
  const byBus = countsByGroup(trip);
  const owner = trip.agency?.ownerId === user.id;
  const mine = myGroups(trip, user.id);
  // A bus leader lands on their own bus; the organiser lands on everyone
  const [view, setView] = useState<string>(() => (byBus && !owner && mine.length === 1 ? mine[0].id : ALL));
  const group = view === ALL ? null : (roll.groups.find((g) => groupKey(g) === view) ?? null);
  const [tool, setTool] = useState<Tool>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const bus = useRef<SVGSVGElement>(null);
  const [leaving, setLeaving] = useState(false);

  // What is counted in this view: one bus, or everyone
  const at = group ?? { here: roll.groups.flatMap((g) => g.here), missing: roll.missing, away: roll.away, total: roll.total, name: "Everyone" };
  const people = useMemo(() => [...at.here, ...at.missing].sort((a, b) => a.name.localeCompare(b.name)), [at.here, at.missing]);
  const seats = useMemo(() => seatOrder(trip, people), [trip, people]);
  const names = useMemo(() => shortNames(people), [people]);
  const isHere = useMemo(() => new Set(here), [here]);
  const allIn = at.total > 0 && !at.missing.length;
  const everyoneIn = roll.total > 0 && !roll.missing.length;
  // On a trip with buses "Everyone" is the buses side by side; a list of names is one bus's
  const overview = byBus && !group;
  const listed = query ? people.filter((m) => findsPerson(query, m.name, recordOf(trip, m.id).phone)) : people;
  const gid = byBus ? (group ? groupKey(group) : null) : null;
  const busOf = (m: Member) => (byBus ? groupKey(roll.groups.find((g) => g.here.includes(m) || g.missing.includes(m) || g.away.includes(m)) ?? roll.groups[0]) : null);

  const point = meetingFor(trip, live, now);
  const heading = label.trim() || "Roll call";
  const onPlan = !!stop && label.trim() === stopName;
  const note = onPlan && !point ? noteLine(trip, dayOf(trip, now) + 1, stopNote(stop, en)) : "";
  const meet = point ? `${inShort(point.name)}${point.leavesAt ? ` at ${fmtTime(point.leavesAt)}` : ""}` : "";
  const time = onPlan && stop.time ? fmtTime(stop.time) : "";
  const sub = meet ? [time, meet].filter(Boolean).join(", ") : [time, note.length <= NOTE_SHORT ? note : ""].filter(Boolean).join(". ");

  function everyone() {
    const undo = save(tickAll(here, at.missing), gid);
    toast(group ? `Everyone on ${group.name} marked here` : "Everyone marked here", { label: "Undo", run: undo });
  }
  function again() {
    const undo = group ? save(untickAll(here, [...group.here, ...group.missing]), gid) : count.again();
    setTool(null);
    toast(group ? `${group.name}: starting from nobody` : "Count started again", { label: "Undo", run: undo });
  }
  function away(list: Member[]) {
    const undo = count.saveAway(list, true);
    setTool(null);
    toast(list.length === 1 ? `${firstName(list[0].name)} is not coming` : `${list.length} people are not coming`, { label: "Undo", run: undo });
  }

  /** Everyone is on: the bus drives off, the stop is ticked when it is behind the group, and the next count starts fresh. */
  async function letsGo() {
    if (!count.going || leaving) return;
    setLeaving(true);
    const svg = bus.current;
    if (svg && !reducedMotion()) {
      svg.closest("[data-paper-scroll]")?.scrollTo({ top: 0, behavior: "smooth" });
      await svg
        .animate([{ transform: "none" }, { transform: "translateX(-7px)", offset: 0.22, easing: "cubic-bezier(.5,0,.9,.4)" }, { transform: "translateX(115%)" }], { duration: 950, easing: "ease-out", fill: "forwards" })
        .finished.catch(() => undefined);
    }
    const undo = count.leave();
    const tick = onPlan && doneByLeaving(stop, here0);
    if (tick) void patchStopNow(trip.id, stop!.id, { done: true }).catch((e: Error) => toastError(e.message || "Couldn't tick off the stop"));
    const next = nextAfter(trip, now, tick ? stop!.id : null);
    onClose();
    toast(next ? `Next: ${inShort(stopPlace(next, en))}${next.time ? `, ${fmtTime(next.time)}` : ""}` : "Everyone is on board", {
      label: "Undo",
      run: async () => {
        await undo();
        if (tick) await patchStopNow(trip.id, stop!.id, { done: false }).catch((e: Error) => toastError(e.message || "Couldn't put the stop back"));
      },
    });
  }

  let stub: ReactNode;
  if (!roll.total)
    stub = (
      <PaperButton tone="gold" className="w-full" onClick={onClose}>
        Back to the trip
      </PaperButton>
    );
  else if (everyoneIn)
    stub = (
      <PaperButton tone="gold" className="w-full" disabled={leaving} onClick={() => void letsGo()}>
        <Glyph name="bus" />
        Let&apos;s go
      </PaperButton>
    );
  else if (allIn || !at.total)
    stub = (
      <PaperButton className="w-full" onClick={() => setView(ALL)}>
        See the whole group
      </PaperButton>
    );
  else
    stub = (
      <div className="pp-acts">
        {/* With buses the count begins on a bus, so the message is not the main thing yet */}
        <PaperButton tone={overview && !at.here.length ? undefined : "gold"} onClick={() => setTool(at.here.length ? "missing" : "say")}>
          <Glyph name={at.here.length ? "phone" : "chat"} />
          {at.here.length ? `${at.missing.length} missing` : "Message all"}
        </PaperButton>
        <PaperButton icon="check" onClick={everyone}>
          All here
        </PaperButton>
      </div>
    );

  return (
    <>
      <PaperPage
        title="Roll call"
        backLabel="Back to the trip"
        onClose={onClose}
        trip={trip}
        className="mg-roll ag-page"
        pill={<span className="max-w-[16rem] truncate">{trip.name}</span>}
        heading={heading}
        sub={sub || (roll.total ? `Counting ${many(roll.total, "traveller")}` : "")}
        action={
          <button type="button" className="pp-add" onClick={() => setTool("help")}>
            <Glyph name="phone" />
            <span>Help</span>
          </button>
        }
        onMenu={() => setTool("menu")}
        menuLabel="More for roll call"
      >
        <Ticket label="The count" stub={stub}>
          <div className="mg-count">
            <p aria-live="polite">
              {!at.total ? (
                <b className="mg-sm">{at.away.length ? "Nobody is coming" : "Nobody to count yet"}</b>
              ) : allIn ? (
                <b className={at.away.length || (group?.name.length ?? 0) > 12 ? "mg-sm" : undefined}>{group ? `${group.name} is all here` : "Everyone is here"}</b>
              ) : (
                <>
                  <b>{at.here.length}</b> of {at.total} are here
                </>
              )}
            </p>
            {at.away.length > 0 && <span className="mg-pill mg-info">{at.away.length} not coming</span>}
          </div>
          {!at.total ? (
            <p className="pp-note">
              {at.away.length ? "If someone comes after all, tap Coming below." : group ? "Nobody is on this bus yet. Add people in Buses and groups." : "Add travellers to the trip first. The roll call uses that list."}
            </p>
          ) : overview || people.length > SEATS_MAX ? (
            <div className={cn("mg-bar", allIn && "mg-bar-ok")} aria-hidden>
              <i style={{ transform: `scaleX(${at.total ? at.here.length / at.total : 0})` }} />
            </div>
          ) : (
            <RollBus ref={bus} people={seats} here={isHere} />
          )}
        </Ticket>

        <Offline />

        {byBus && roll.groups.length > 1 && (
          <div className="mg-who mg-chips" role="group" aria-label="Which bus">
            <button type="button" aria-pressed={!group} onClick={() => (setView(ALL), setQuery(""))} className="press">
              Everyone, {roll.total}
            </button>
            {roll.groups.map((g) => (
              <button key={groupKey(g)} type="button" aria-pressed={group === g} onClick={() => (setView(groupKey(g)), setQuery(""))} className="press">
                {g.name}, {g.total}
              </button>
            ))}
          </div>
        )}

        {overview ? (
          <section aria-label="Bus by bus">
            <div className="mg-sec">
              <h2>{at.here.length ? "Bus by bus" : "Pick a bus to start"}</h2>
            </div>
            <div className="pp-card mg-box" style={{ marginTop: 6 }}>
              {roll.groups.map((g) => {
                const s = groupStatus(g);
                const who = !g.group ? "no bus yet" : mine.some((x) => x.id === g.group?.id) ? "yours to count" : g.leader ? `with ${firstName(g.leader.name)}` : "no leader yet";
                return (
                  <PicRow
                    key={groupKey(g)}
                    pic="m-bus"
                    title={g.name}
                    stand={{ text: `${g.total || !g.away.length ? `${g.here.length} of ${g.total}` : many(g.away.length, "traveller")}, ${who}`, pill: s.text, tone: s.tone === "ok" ? "good" : s.tone === "warn" ? "warn" : "info" }}
                    arrow
                    onClick={() => setView(groupKey(g))}
                  />
                );
              })}
            </div>
            <p className="sr-only" aria-live="polite">
              {rollSummary(roll)}
            </p>
          </section>
        ) : (
          at.total > 0 && (
            <section aria-label={group ? `People on ${group.name}` : "Travellers"}>
              <div className="mg-sec">
                <h2>Tap people as they come</h2>
                {people.length > 12 && people.length < SEARCH_OPEN && (
                  <button
                    type="button"
                    aria-expanded={searching}
                    aria-label="Find a person"
                    className="mg-do mg-do-round press"
                    onClick={() => {
                      setQuery("");
                      setSearching((v) => !v);
                    }}
                  >
                    <Icon name={searching ? "x" : "search"} className="w-[18px] h-[18px]" strokeWidth={2} />
                  </button>
                )}
              </div>
              {(searching || people.length >= SEARCH_OPEN) && <SearchBox value={query} onChange={setQuery} label={`Search ${people.length} people`} placeholder={`Search ${people.length} names`} className="mx-4 mb-2" />}
              {query && !listed.length && <p className="mg-say px-5 py-2">No one by that name {group ? `on ${group.name}` : "on this trip"}.</p>}
              <div className={cn("mg-grid", people.length > 60 && "mg-grid-long")} role="group" aria-label="Travellers">
                {listed.map((m) => (
                  <button key={m.id} type="button" aria-pressed={isHere.has(m.id)} aria-label={m.name} onClick={() => save(toggleTick(here, m.id), gid)}>
                    <Face name={m.name} />
                    <u aria-hidden>
                      <Icon name="check" className="w-[13px] h-[13px]" strokeWidth={3.4} />
                    </u>
                    <span style={nameFit(names.get(m.id) ?? "")}>{names.get(m.id)}</span>
                  </button>
                ))}
              </div>
            </section>
          )
        )}

        {at.away.length > 0 && (
          <section aria-label="Not coming">
            <div className="mg-sec">
              <h2>Not coming today</h2>
            </div>
            <div className="pp-card mg-box" style={{ marginTop: 6 }}>
              {at.away.map((m) => (
                <div key={m.id} className="mg-p">
                  <Face name={m.name} />
                  <span className="mg-row-t">
                    <b>{m.name}</b>
                  </span>
                  <button type="button" className="mg-do press" aria-label={`${m.name} is coming after all`} onClick={() => count.saveAway([m], false)}>
                    Coming
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <p className="mg-foot">Every leader on the trip sees the same count. Names come from your list, in the app or not. Tour leaders are not counted.</p>
      </PaperPage>

      {tool === "missing" && at.missing.length > 0 && (
        <MissingSheet
          people={at.missing}
          label={label}
          onHere={(m) => {
            save(toggleTick(here, m.id), busOf(m));
            if (at.missing.length === 1) setTool(null);
          }}
          onAway={away}
          onClose={() => setTool(null)}
        />
      )}
      {tool === "say" && <UpdateSheet start="meeting" text={`Please come now${label.trim() ? `: ${label.trim()}` : ""}. We are counting everyone.`} onClose={() => setTool(null)} />}
      {tool === "menu" && (
        <Sheet open onClose={() => setTool(null)} title={<SheetTitle>Roll call</SheetTitle>}>
          <div>
            {live && (
              <Option icon="clock" onClick={() => setTool("late")}>
                Running late
              </Option>
            )}
            <Option icon="pin" onClick={() => setTool("where")}>
              Change the place
            </Option>
            {here.length > 0 && (
              <Option icon="minus" onClick={again}>
                {group ? `Start ${group.name} again` : "Start the count again"}
              </Option>
            )}
            {live && (
              <Option icon="map" onClick={() => setTool("map")}>
                See who is here on a map
              </Option>
            )}
            <Option glyph="bus" onClick={() => setTool("groups")}>
              {byBus ? "Buses and groups" : "Split into buses"}
            </Option>
            <Option glyph="flag" onClick={() => setTool("leaders")}>
              Tour leaders on this trip
            </Option>
          </div>
        </Sheet>
      )}
      {tool === "where" && (
        <WhereSheet
          label={label}
          stops={live ? going(trip.days[dayOf(trip, now)]?.stops ?? []).map((s) => inShort(stopPlace(s, en))) : []}
          point={live ? currentMeetingPoint(trip, now)?.name : undefined}
          onSave={(next) => {
            count.rename(next);
            setTool(null);
          }}
          onClose={() => setTool(null)}
        />
      )}
      {tool === "late" && live && <LateSheet day={dayOf(trip, now) + 1} onMessage={() => setTool("say")} onClose={() => setTool(null)} />}
      {tool === "help" && <HelpSheet dayIdx={Math.max(0, dayOf(trip, now))} onEdit={() => setTool("numbers")} onClose={() => setTool(null)} />}
      {tool === "numbers" && <PackSheet onClose={() => setTool(null)} />}
      {tool === "groups" && <GroupsSheet onClose={() => setTool(null)} />}
      {tool === "map" && <EveryoneHere onRollCall={() => setTool(null)} onClose={() => setTool(null)} />}
      {tool === "leaders" && <TripLeaders onClose={() => setTool(null)} />}
    </>
  );
}

/** The trip day it is, from 0, where the trip is */
function dayOf(trip: Trip, now: Date): number {
  const p = tripPhase(trip, now);
  return p.phase === "live" ? p.day - 1 : 0;
}

/** The stop after this one today, as the plan stands once `ticked` is done */
function nextAfter(trip: Trip, now: Date, ticked: string | null): Stop | null {
  const days = ticked ? trip.days.map((d) => ({ ...d, stops: d.stops.map((s) => (s.id === ticked ? { ...s, done: true } : s)) })) : trip.days;
  return liveStop({ ...trip, days }, now)?.stop ?? null;
}

/** With no signal the count still works: say so, so the leader does not wait for a bar that is not coming. */
function Offline() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="mg-last">
      <small className="flex items-center gap-2">
        <Icon name="wifiOff" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
        No signal
      </small>
      <p>Keep counting. Your taps are saved on this phone and join the others when it is back.</p>
    </div>
  );
}

/** What this count is for: a stop of today, the meeting point, or the leader's own words. */
function WhereSheet({ label, stops, point, onSave, onClose }: { label: string; stops: string[]; point?: string; onSave: (label: string) => void; onClose: () => void }) {
  const [text, setText] = useState(label);
  const ideas = [...new Set([...(point ? [point] : []), ...stops])].slice(0, 8);
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Where are you counting?</SheetTitle>}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(text.trim());
        }}
      >
        <input className="mg-field" aria-label="Place" maxLength={LABEL_MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="Hotel lobby" />
        {ideas.length > 0 && (
          <div className="mg-chips" role="group" aria-label="Today's places">
            {ideas.map((x) => (
              <button key={x} type="button" aria-pressed={x === text} onClick={() => setText(x)} className="press max-w-full">
                {x}
              </button>
            ))}
          </div>
        )}
        <PaperButton type="submit" tone="navy" className="w-full">
          Save
        </PaperButton>
      </form>
    </Sheet>
  );
}
