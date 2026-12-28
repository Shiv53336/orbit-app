"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { UPDATE_LABEL, agencyTrips, feedbackSummary, joinedCount, needsAttention, nowAndNext, payState, ticketsFor, travellers, tripAgency, updateMessage, useAgencyState, withUpdate, type Attention } from "@/lib/agency";
import { needRoom } from "@/lib/groups/rooming";
import { fmtDuration, fmtMonthDay, fmtTime, minutesOf, parseISODate, toISODate, tripPhase } from "@/lib/dates";
import { useMyTrips, useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { nextColor } from "@/lib/members";
import { formatMoney } from "@/lib/money";
import { notifyTrip } from "@/lib/push";
import { tripClock } from "@/lib/tripClock";
import { repo } from "@/lib/repo";
import { switchTab } from "@/lib/router";
import { findsPerson } from "@/lib/names";
import { EMPTY_RECORD, idsMissing, readPeople, recordOf } from "@/lib/people";
import { patchTripUI, useTripUI } from "@/lib/ui-state";
import { UPDATE_KINDS, type AppUser, type Member, type Trip, type UpdateKind } from "@/lib/types";
import { DocSheet, type DocPreset } from "../trip/DocSheet";
import { useTripData } from "../trip/TripContext";
import { Segmented, TabBody, TripHeader } from "../trip/parts";
import { Button } from "../ui/Button";
import { TextArea } from "../ui/Field";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { CopyTripSheet } from "./CopyTripSheet";
import { EveryoneHereRow } from "./EveryoneHere";
import { AgencyPage, AttentionCard, DOCK_BTN, CARD, CHOICE, EYEBROW, LinkRow, Progress, Slab, TopAction, firstName, initials } from "./kit";
import { LinkHints } from "./Linking";
import { PersonPicker, useListSearch } from "./People";
import { outgoing, sendInvite, shareOut, useDevice, useDialCountries, useShares } from "./share";
import { TravellerPage } from "./TravellerPage";
import { RollCard } from "./RollCard";
import { SafetyEntry } from "./safety/SafetyEntry";
import { FeedbackSheet, InfoSheet, PackSheet, PaymentsSheet, RollCallSheet, RoomingSheet } from "./TripTools";
import { GroupsRow, GroupsSheet } from "./groups/GroupsRow";


/** One of the four big buttons for the whole group: the icon on top, a short name under it */
function QuickAction({ icon, label, gold, onClick }: { icon: IconName; label: string; gold?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press group min-h-[84px] px-0.5 py-1 flex flex-col items-center gap-[7px] text-center">
      <span aria-hidden className={cn("w-[52px] h-[52px] rounded-full flex items-center justify-center shrink-0 shadow-lift dark:border dark:border-line", gold ? "bg-gold-50 text-gold-800" : "bg-card text-ink")}>
        <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
      </span>
      <span className="t-caption font-semibold text-ink leading-tight">{label}</span>
    </button>
  );
}

/** "Pooja, Rohan, Leela and 4 more" */
function nameList(list: Member[], max = 5): string {
  const shown = list.slice(0, max).map((m) => firstName(m.name));
  return shown.join(", ") + (list.length > max ? ` and ${list.length - max} more` : "");
}

/** The trip's agency stamp for a copy: the owner's current details, or what this trip carries. */
function useStamp(user: AppUser, trip: Trip) {
  const { agency } = useAgencyState(user.id);
  return useMemo(() => {
    if (agency) return tripAgency(agency, user.id);
    const a = trip.agency!;
    return { ownerId: user.id, name: a.name, ...(a.city ? { city: a.city } : {}), ...(a.phone ? { phone: a.phone } : {}), ...(a.logo ? { logo: a.logo } : {}) };
  }, [agency, user.id, trip.agency]);
}

/** "Copy as template": the agency's own trips, this one first. Mounted only while open, so Manage doesn't follow every trip. */
function CopyAsTemplate({ onClose }: { onClose: () => void }) {
  const { trip, user } = useTripData();
  const all = useMyTrips(user.id);
  const stamp = useStamp(user, trip);
  const trips = useMemo(() => {
    const mine = agencyTrips(all ?? [], user.id).filter((t) => t.id !== trip.id);
    return [trip, ...mine];
  }, [all, user.id, trip]);
  return <CopyTripSheet user={user} stamp={stamp} trips={trips} from={trip.id} onClose={onClose} />;
}

/** The agency's own tab on a client trip: who has joined, what still needs doing, and what to send the group. */
export function ManageTab() {
  const { trip, bookings, docs, user } = useTripData();
  const [people, setPeople] = useState<Show | null>(null);
  const [updating, setUpdating] = useState<UpdateKind | null>(null);
  const [tickets, setTickets] = useState(false);
  const [copying, setCopying] = useState(false);
  const [upload, setUpload] = useState<DocPreset | null>(null);
  const [tool, setTool] = useState<null | "roll" | "rooms" | "pack" | "info" | "pay" | "feedback" | "groups">(null);
  const now = useNow(60_000);
  const device = useDevice();
  const shares = useShares();
  const [ui, setUI] = useTripUI(trip.id);
  // Agency home's "Do today" says which tool to open
  useEffect(() => {
    if (!ui.manageOpen) return;
    if (ui.manageOpen === "roll" || ui.manageOpen === "pay") setTool(ui.manageOpen);
    else setPeople(ui.manageOpen === "ids" ? "ids" : "out");
    setUI({ manageOpen: null });
  }, [ui.manageOpen, setUI]);

  const owner = trip.agency?.ownerId === user.id;
  const { joined, total } = joinedCount(trip);
  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? trip.days[phase.day - 1] : null;
  // The time where the trip is: the desk may be in another country (lib/tripClock.ts)
  const there = tripClock(trip, now);
  const hhmm = `${String(there.getHours()).padStart(2, "0")}:${String(there.getMinutes()).padStart(2, "0")}`;
  const going = today ? nowAndNext(today.stops, hhmm) : null;
  const stays = trip.stays ?? [];
  const unplaced = needRoom(trip);
  const pay = useMemo(() => payState(trip, toISODate(now)), [trip, now]);
  const fb = useMemo(() => feedbackSummary(trip), [trip]);
  const info = (trip.info ?? []).length;
  const leaders = trip.agency?.leaders?.length ?? 0;
  const contacts = (trip.contacts ?? []).length;
  const attention = useMemo(() => needsAttention(trip, bookings, docs), [trip, bookings, docs]);
  const pct = total ? Math.round((joined / total) * 100) : 0;
  const notYet = travellers(trip).filter((m) => !m.userId);
  const fmt = (n: number) => formatMoney(n, trip.pay?.currency ?? "INR");
  // When the overdue money was due: the earliest date missed (with one price and one date, that date)
  const missed = pay.overdue.flatMap((r) => r.askBy ?? []).sort()[0];
  const dueLabel = missed ? fmtMonthDay(parseISODate(missed)) : null;
  const overdueSum = pay.overdue.reduce((n, r) => n + r.late, 0);
  const payers = pay.full.length + pay.pending.length + pay.overdue.length;

  function open(a: Attention) {
    if (a.key === "join") setPeople("out");
    else if (a.key === "tickets") setTickets(true);
    else switchTab(trip.id, "todo");
  }
  const ATT_ICON: Record<Attention["key"], IconName> = { urgent: "alert", book: "calendar", join: "users", tickets: "ticket" };
  const items = attention.length + (pay.overdue.length ? 1 : 0);
  /** "10:30 · 1h 30m" for what is on now (until the next stop), "1:00 PM · in 2h 20m" for what comes next */
  const stopNote = (label: "Now" | "Next", time: string) => {
    const nowMin = minutesOf(hhmm);
    if (label === "Now") {
      const until = going?.next?.time ? minutesOf(going.next.time) - minutesOf(time) : 0;
      return until > 0 ? `${fmtTime(time)} · ${fmtDuration(until)}` : fmtTime(time);
    }
    const inMin = minutesOf(time) - nowMin;
    return inMin > 0 ? `${fmtTime(time)} · in ${fmtDuration(inMin)}` : fmtTime(time);
  };

  return (
    <>
      <TabBody>
        <TripHeader title="Manage" variant="hero" />
        <div className="relative z-30 -mt-6 rounded-t-3xl bg-warmbg px-4 pt-4 space-y-3">
          {today && <RollCard now={now} place={going?.now?.place} onOpen={() => setTool("roll")} />}
          {today && (
            <div className="grid grid-cols-2 gap-2.5">
              <RunButton icon="bell" label="Send update" onClick={() => setUpdating("time")} />
              <RunButton icon="timer" label="Running late" onClick={() => setUpdating("late")} />
              <RunButton icon="bed" label="Rooming list" onClick={() => setTool("rooms")} />
              <RunButton icon="phone" label="Emergency" danger onClick={() => setTool("pack")} />
            </div>
          )}

          {today && <EveryoneHereRow onRollCall={() => setTool("roll")} />}
          {!today && <section aria-labelledby="mg-joined" className={cn(CARD, "p-4 space-y-2.5")}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="mg-joined" className="t-title font-bold text-ink tabular-nums">
                {total === 0 ? "No travellers yet" : `${joined} of ${total} joined`}
              </h2>
              {total > 0 && <span className="t-label font-bold text-muted tabular-nums">{pct}%</span>}
            </div>
            <p className="t-caption font-medium text-muted -mt-1.5">{notYet.length ? `Still to join: ${nameList(notYet)}` : total ? "Everyone on your list is in the app" : "Add names from your list, or share the invite and they appear as they join."}</p>
            <Progress value={joined} total={total} height="h-1.5" label={`${joined} of ${total} travellers have joined`} />
            <button type="button" onClick={() => void sendInvite(trip, device)} className="press -mb-2 -ml-1 min-h-11 px-1 t-label font-bold text-orbit-600 dark:text-orbit-300 inline-flex items-center gap-1.5">
              <Icon name={shares ? "share" : "copy"} className="w-4 h-4" strokeWidth={2.2} />
              {shares ? "Share the invite" : "Copy the invite"}
            </button>
          </section>}

          {today && phase.phase === "live" && (
            <section aria-label="Running the trip" className="space-y-2">
              <Slab title="Running the trip" note={`Now ${fmtTime(hhmm)}`} />
              {going?.now || going?.next ? (
                <div className={cn(CARD, "grid grid-cols-2 divide-x divide-line overflow-hidden")}>
                  {(
                    [
                      ["Now", going.now],
                      ["Next", going.next],
                    ] as const
                  ).map(([label, stop]) => (
                    <div key={label} className="p-3.5 min-w-0">
                      <p className="t-caption font-semibold text-muted flex items-center gap-1.5">
                        {label === "Now" && <span aria-hidden className="w-[7px] h-[7px] rounded-full bg-success text-success chip-pulse" />}
                        {label}
                      </p>
                      <p className="t-body font-semibold text-ink mt-1.5 line-clamp-2 break-words">{stop?.place ?? (label === "Now" ? "Not started yet" : "Nothing after this")}</p>
                      {stop?.time && <p className="t-caption font-medium text-muted tabular-nums mt-0.5">{stopNote(label, stop.time)}</p>}
                    </div>
                  ))}
                </div>
              ) : (
                <div className={cn(CARD, "px-4 py-3")}>
                  <p className="t-body font-semibold text-ink">{today.title || `Day ${phase.day}`}</p>
                  <p className="t-label text-muted">No times on today&apos;s stops yet</p>
                </div>
              )}
              {today.stay && (
                <div className={cn(CARD, "overflow-hidden divide-y divide-line")}>
                  {today.stay && (
                    <div className="min-h-12 px-4 py-2 flex items-center gap-3">
                      <Icon name="bed" className="w-4 h-4 text-muted shrink-0" strokeWidth={2} />
                      <span className="t-label font-semibold text-muted shrink-0">Tonight</span>
                      <span className="flex-1 min-w-0 t-body text-ink truncate">{today.stay}</span>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          <section aria-label="Needs attention" className="space-y-2">
            <Slab title="Needs attention" note={items ? `${items} item${items === 1 ? "" : "s"}` : undefined} />
            {items > 0 ? (
              <div className={cn(CARD, "stagger overflow-hidden divide-y divide-line")}>
                {pay.overdue.length > 0 && (
                  <div style={{ "--i": 0 } as React.CSSProperties}>
                    <AttentionCard
                      tone="red"
                      icon="alert"
                      title={`${pay.overdue.length} traveller${pay.overdue.length === 1 ? " is" : "s are"} overdue on payment`}
                      text={`${dueLabel ? `Due ${dueLabel} · ` : ""}${fmt(overdueSum)} still to come in`}
                      onClick={() => setTool("pay")}
                    />
                  </div>
                )}
                {attention.map((a, i) => (
                  <div key={a.key} style={{ "--i": i + 1 } as React.CSSProperties}>
                    <AttentionCard tone={a.tone} icon={ATT_ICON[a.key]} title={a.title} text={a.key === "join" ? "They won't see updates until they join" : a.text} onClick={() => open(a)} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-success-line bg-success-tint px-4 min-h-[52px] flex items-center gap-2.5">
                <Icon name="check" className="w-4 h-4 text-success shrink-0" strokeWidth={2.8} />
                <p className="t-body font-semibold text-success">Nothing needs attention</p>
              </div>
            )}
          </section>

          <section aria-label="For the whole group" className="space-y-2">
            <Slab title="For the whole group" />
            <div className="grid grid-cols-4 gap-1">
              <QuickAction icon="send" label="Send update" onClick={() => setUpdating("time")} />
              <QuickAction icon="ticket" label="Share tickets" onClick={() => setTickets(true)} />
              <QuickAction icon="flag" label="Roll call" onClick={() => setTool("roll")} />
              {owner ? <QuickAction icon="copy" label="Copy as template" gold onClick={() => setCopying(true)} /> : <QuickAction icon="pencil" label="Edit plan" onClick={() => switchTab(trip.id, "itinerary")} />}
            </div>
          </section>

          {/* What is kept about the travellers, then what is about the trip itself */}
          <section aria-label="Travellers" className="space-y-2">
            <Slab title="Travellers" />
            <div className={cn(CARD, "overflow-hidden divide-y divide-line")}>
              <LinkRow icon="users" title="Traveller list" text={total ? `${total} on the list · ${joined} joined` : "Add names or share the invite"} onClick={() => setPeople("all")} />
              <LinkRow
                icon="wallet"
                title="Payments"
                text={trip.pay ? (pay.due ? `${fmt(pay.received)} of ${fmt(pay.received + pay.due)} received${pay.overdue.length ? ` · ${pay.overdue.length} overdue` : ""}` : `Everyone has paid in full · ${pay.full.length} of ${payers}`) : "Who has paid, who still owes"}
                onClick={() => setTool("pay")}
              />
              <GroupsRow onClick={() => setTool("groups")} />
              <LinkRow icon="bed" title="Rooming" text={stays.length ? (unplaced ? `${unplaced} still ${unplaced === 1 ? "needs" : "need"} a room` : "Everyone has a room") : "Who shares with whom, ready for the hotel"} onClick={() => setTool("rooms")} />
              <SafetyEntry />
            </div>
          </section>

          <section aria-label="Trip details" className="space-y-2">
            <Slab title="Trip details" />
            <div className={cn(CARD, "overflow-hidden divide-y divide-line")}>
              {owner && <LinkRow icon="pencil" title="Edit plan" text="Everyone sees the change at once" onClick={() => switchTab(trip.id, "itinerary")} />}
              <LinkRow icon="info" title="Good to know" text={info ? `${info} section${info === 1 ? "" : "s"} on every traveller's Plan` : "Meeting point, what to carry, dress code"} onClick={() => setTool("info")} />
              <LinkRow
                icon="idCard"
                title="Leader's pack"
                text={leaders || contacts ? [leaders ? `${leaders} tour leader${leaders === 1 ? "" : "s"}` : "", contacts ? `${contacts} contact${contacts === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") : "Tour leader, driver, hotel desk, emergency numbers"}
                onClick={() => setTool("pack")}
              />
              <LinkRow icon="star" title="Feedback" text={fb.answered ? `${fb.avg.overall.toFixed(1)} stars · ${fb.answered} of ${fb.total} answered` : "Travellers rate the trip on the last day"} onClick={() => setTool("feedback")} />
              <LinkRow
                icon="device"
                title="See it as a traveller"
                text="What your clients see on this trip"
                onClick={() => {
                  // The trip as a client gets it: no editing, no Manage, no agency work list (TripScreen)
                  patchTripUI(trip.id, { asTraveller: true });
                  switchTab(trip.id, "itinerary");
                }}
              />
            </div>
          </section>
        </div>
      </TabBody>

      {tool === "roll" && <RollCallSheet place={going?.now?.place} onClose={() => setTool(null)} />}
      {tool === "rooms" && <RoomingSheet onClose={() => setTool(null)} />}
      {tool === "groups" && <GroupsSheet onClose={() => setTool(null)} />}
      {tool === "pack" && <PackSheet onClose={() => setTool(null)} />}
      {tool === "info" && <InfoSheet edit onClose={() => setTool(null)} />}
      {tool === "pay" && <PaymentsSheet onClose={() => setTool(null)} />}
      {tool === "feedback" && (
        <FeedbackSheet
          onClose={() => setTool(null)}
          onCopy={
            owner
              ? () => {
                  setTool(null);
                  setCopying(true);
                }
              : undefined
          }
        />
      )}
      {copying && <CopyAsTemplate onClose={() => setCopying(false)} />}
      {people && <TravellersPage start={people} onClose={() => setPeople(null)} />}
      {updating && <UpdateSheet start={updating} onClose={() => setUpdating(null)} />}
      {tickets && (
        <TicketsSheet
          onClose={() => setTickets(false)}
          onPick={(preset) => {
            setTickets(false);
            setUpload(preset);
          }}
        />
      )}
      {upload && <DocSheet doc={null} preset={upload} onClose={() => setUpload(null)} />}
    </>
  );
}

/** The four things a tour leader reaches for during the day */
function RunButton({ icon, label, danger, onClick }: { icon: IconName; label: string; danger?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn("press min-h-12 px-3 rounded-2xl border border-control/60 bg-card t-body font-semibold inline-flex items-center justify-center gap-2", danger ? "text-danger" : "text-ink")}>
      <Icon name={icon} className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
      {label}
    </button>
  );
}

type Show = "all" | "in" | "out" | "owes" | "ids";

/** Names pasted from the agency's list: they are on the trip at once and join with the invite. */
function AddPeopleSheet({ onClose }: { onClose: () => void }) {
  const { trip } = useTripData();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const read = useMemo(
    () =>
      readPeople(
        text,
        trip.members.map((m) => m.name),
      ),
    [text, trip.members],
  );
  const fresh = read.people;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!fresh.length) return;
    setBusy(true);
    try {
      const members: Member[] = [...trip.members];
      const people = { ...trip.people };
      for (const p of fresh) {
        const id = newId();
        members.push({ id, name: p.name, color: nextColor(members), userId: null, role: "member" });
        if (p.phone) people[id] = { ...EMPTY_RECORD, phone: p.phone };
      }
      await repo().updateTrip(trip.id, { members, ...(fresh.some((p) => p.phone) ? { people } : {}) }, trip);
      toast(`Added ${fresh.length} traveller${fresh.length === 1 ? "" : "s"}`);
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't add those names");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Add travellers"
      footer={
        <Button type="submit" form="add-names" size="lg" full disabled={!fresh.length} loading={busy}>
          {fresh.length ? `Add ${fresh.length} traveller${fresh.length === 1 ? "" : "s"}` : "Add travellers"}
        </Button>
      }
    >
      <form id="add-names" onSubmit={add} className="space-y-3">
        <p className="t-label font-semibold text-muted">They are on your list straight away. Each one joins the app with the invite and takes their name.</p>
        <TextArea
          id="names"
          label="Names and mobile numbers, one person on each line"
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Paste from your list or sheet:\nSunita Kale, 98220 11111\nVikram Nair"}
          helper={fresh.length ? `${fresh.length} new name${fresh.length === 1 ? "" : "s"} found, ${fresh.filter((p) => p.phone).length} with a mobile number.` : "Only your agency and the tour leader see the numbers."}
          autoFocus
        />
        {/* What was read, by name, so a line read wrongly is seen before it is added; and everyone left out, with the reason */}
        {fresh.length > 0 && (
          <p className="t-label text-ink/80">
            <span className="font-semibold text-ink">Will add: </span>
            {fresh
              .slice(0, 12)
              .map((p) => p.name)
              .join(", ")}
            {fresh.length > 12 ? ` and ${fresh.length - 12} more` : ""}
          </p>
        )}
        {read.skipped.length > 0 && (
          <p className="t-label text-ink/80" role="status">
            <span className="font-semibold text-ink">Left out: </span>
            {read.skipped.map((s) => `${s.name} (${s.why === "on_trip" ? "already on the trip" : "twice in this list"})`).join(", ")}. Add a mobile number to tell two people with the same name apart.
          </p>
        )}
      </form>
    </Sheet>
  );
}

/** Everyone on the agency's list: who is in the app, who still needs the invite, who still owes, and what tickets each has. */
function TravellersPage({ start, onClose }: { start: Show; onClose: () => void }) {
  const { trip, docs } = useTripData();
  const [show, setShow] = useState<Show>(start);
  const [viewing, setViewing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const now = useNow(60_000);
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const all = travellers(trip);
  const search = useListSearch(all.length, `Search ${all.length} travellers by name or number`);
  const out = all.filter((m) => !m.userId);
  const inn = all.filter((m) => m.userId);
  const pay = useMemo(() => (trip.pay ? payState(trip, toISODate(now)) : null), [trip, now]);
  const fmt = (n: number) => formatMoney(n, trip.pay?.currency ?? "INR");
  const owing = new Map<string, { owes: number; late: boolean }>();
  for (const r of pay?.overdue ?? []) owing.set(r.member.id, { owes: r.owes, late: true });
  for (const r of pay?.pending ?? []) owing.set(r.member.id, { owes: r.owes, late: false });
  const paid = new Set(pay?.full.map((r) => r.member.id) ?? []);
  const staff = trip.agency?.leaders ?? [];

  const noId = new Set(idsMissing(trip).map((m) => m.id));
  const group = show === "ids" ? all.filter((m) => noId.has(m.id)) : show === "in" ? inn : show === "out" ? out : show === "owes" ? all.filter((m) => owing.has(m.id)) : all;
  const list = search.query ? group.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone)) : group;

  /** Where their money stands, in a word on the right: green, red when overdue, gold while due */
  const payNote = (m: Member) => {
    if (!pay) return null;
    const o = owing.get(m.id);
    if (o) return <span className={cn("t-caption font-bold tabular-nums", o.late ? "text-danger" : "text-gold-800")}>{o.late ? "Overdue" : `${fmt(o.owes)} due`}</span>;
    if (paid.has(m.id)) return <span className="t-caption font-bold text-success">Paid</span>;
    return null;
  };

  const filters: { key: Show; label: string; n: number }[] = [
    { key: "all", label: "All", n: all.length },
    { key: "in", label: "Joined", n: inn.length },
    { key: "out", label: "Not joined", n: out.length },
    ...(pay ? [{ key: "owes" as const, label: "Still owes", n: owing.size }] : []),
    { key: "ids", label: "ID missing", n: noId.size },
  ];

  return (
    <>
      <AgencyPage
        title="Travellers"
        backLabel="Back to Manage"
        onClose={onClose}
        action={<TopAction label="Add" aria="Add travellers" onClick={() => setAdding(true)} />}
        dock={
          <button type="button" onClick={() => void sendInvite(trip, device)} className={DOCK_BTN}>
            <Icon name={shares ? "share" : "copy"} className="w-[18px] h-[18px]" strokeWidth={2.2} />
            {shares ? "Share the invite on WhatsApp" : "Copy the invite"}
          </button>
        }
      >
        <p className="t-label font-semibold text-muted mt-0.5 mb-2.5 truncate">
          {trip.name} · {all.length === 0 ? "no travellers yet" : `${all.length} on the list, ${inn.length} joined`}
        </p>
        <div role="group" aria-label="Which travellers" className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 py-0.5 mb-3">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={show === f.key}
              aria-label={`${f.label}, ${f.n}`}
              onClick={() => setShow(f.key)}
              className={cn("press shrink-0 min-h-11 px-[13px] rounded-full border t-label font-bold transition-colors duration-200 motion-reduce:transition-none", show === f.key ? "bg-navy border-navy text-white dark:bg-orbit-600 dark:border-orbit-600" : "bg-card border-line text-muted")}
            >
              {f.label}
            </button>
          ))}
        </div>
        <LinkHints />
        {search.box && <div className="mb-3">{search.box}</div>}
        {all.length === 0 ? (
          <div className={cn(CARD, "p-4 text-center space-y-1")}>
            <p className="t-title text-ink">No travellers yet</p>
            <p className="t-label text-muted">Add their names from your list, or share the invite and they appear here as they join.</p>
          </div>
        ) : list.length === 0 ? (
          <div className={cn(CARD, "px-4 py-3")}>
            <p className="t-body font-semibold text-ink">{search.query && group.length ? "No one by that name here" : show === "owes" ? "Nobody owes anything" : show === "out" ? "Everyone has joined" : show === "ids" ? "Every ID has come in" : "Nobody here yet"}</p>
          </div>
        ) : (
          <div className={cn(CARD, "overflow-hidden divide-y divide-line stagger")} key={show}>
            {list.map((m, i) => {
              const t = ticketsFor(m.id, docs);
              const tix = t.own + t.shared;
              const phone = recordOf(trip, m.id).phone;
              // Their own WhatsApp chat when the number says where it is from; else the share sheet, or a copy on a computer
              const way = m.userId ? null : outgoing(phone, "", countries, device).way;
              return (
                <div key={m.id} style={{ "--i": Math.min(i, 12) } as React.CSSProperties} className="relative min-h-[62px] pl-3.5 pr-3 py-2.5 flex items-center gap-3">
                  <span aria-hidden className={cn("w-9 h-9 rounded-full flex items-center justify-center t-caption font-bold shrink-0", m.userId ? "bg-orbit-100 text-orbit-600 dark:text-orbit-700" : "bg-well text-muted")}>
                    {initials(m.name)}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                      {/* The whole row opens their record; Remind sits on top of it */}
                      <button type="button" onClick={() => setViewing(m.id)} className="text-left t-body font-semibold text-ink break-words min-w-0 after:absolute after:inset-0 after:content-['']">
                        {m.name}
                      </button>
                      {m.userId && staff.includes(m.userId) && <span className="shrink-0 px-[7px] rounded-full bg-gold-50 text-gold-800 t-caption font-bold">Tour leader</span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                      <span className="inline-flex items-center gap-1.5 t-caption font-medium text-muted">
                        <span aria-hidden className={cn("w-1.5 h-1.5 rounded-full shrink-0", m.userId ? "bg-success" : "bg-gold-500")} />
                        {m.userId ? "Joined" : "Not joined yet"}
                      </span>
                      {m.userId && tix > 0 && (
                        <span className="inline-flex items-center gap-1 t-caption font-medium text-muted" aria-label={`${tix} ticket${tix === 1 ? "" : "s"}`}>
                          <Icon name="ticket" className="w-3.5 h-3.5" strokeWidth={2} />
                          {tix}
                        </span>
                      )}
                      {phone && (
                        <span className="inline-flex items-center gap-1 t-caption font-medium text-muted tabular-nums">
                          <Icon name="phone" className="w-3 h-3" strokeWidth={2} />
                          {phone}
                        </span>
                      )}
                      {!m.userId && payNote(m)}
                    </span>
                  </span>
                  {m.userId ? (
                    <span className="shrink-0 text-right">{payNote(m)}</span>
                  ) : (
                    <span className="relative z-[1] flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => void sendInvite(trip, device, phone, countries)} aria-label={way === "copy" ? `Copy the invite for ${m.name}` : `Send ${m.name} the invite`} className="press min-h-11 px-3 rounded-xl bg-orbit-50 text-orbit-700 t-label font-extrabold">
                        {way === "copy" ? "Copy invite" : "Remind"}
                      </button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </AgencyPage>
      {viewing && <TravellerPage memberId={viewing} onClose={() => setViewing(null)} />}
      {adding && <AddPeopleSheet onClose={() => setAdding(false)} />}
    </>
  );
}

const UPDATE_EXAMPLE: Record<UpdateKind, string> = {
  time: "e.g., The bus leaves the hotel at 5:30 AM tomorrow, not 6:00.",
  meeting: "e.g., Hotel lobby at 8:15. The bus leaves at 8:30 sharp.",
  late: "e.g., The bus is 20 minutes late. Please wait in the lobby.",
  note: "e.g., Carry your passport tomorrow: the gate checks it.",
};

/** A message from the agency that sits at the top of every traveller's Plan. */
function UpdateSheet({ start, onClose }: { start: UpdateKind; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [kind, setKind] = useState<UpdateKind>(start);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const device = useDevice();
  const shares = useShares();
  const { joined, total } = joinedCount(trip);
  const valid = text.trim().length >= 3;

  async function send(share: boolean) {
    if (!valid) return;
    setBusy(true);
    try {
      await repo().updateTrip(trip.id, { updates: withUpdate(trip.updates, kind, text, user.id, Date.now()) }, trip);
      notifyTrip(trip.id, "update");
      if (share) {
        const r = await shareOut(device, { title: `${trip.name}: ${UPDATE_LABEL[kind].toLowerCase()}`, text: updateMessage(trip, kind, text) });
        if (r === "copied") toast("Update sent. Message copied: paste it in your group");
        else toast("Update sent");
      } else toast(joined ? `Update sent to ${joined} traveller${joined === 1 ? "" : "s"}` : "Update saved on the trip");
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't send the update");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Send update"
      footer={
        <div className="space-y-2">
          <Button size="lg" full disabled={!valid} loading={busy} onClick={() => void send(false)}>
            <Icon name="send" className="w-4 h-4" strokeWidth={2.2} />
            {joined ? (joined === total ? "Send update to everyone" : `Send to ${joined} traveller${joined === 1 ? "" : "s"}`) : "Save on the trip"}
          </Button>
          <Button variant="secondary" size="lg" full disabled={!valid || busy} onClick={() => void send(true)}>
            {shares ? "Send and share on WhatsApp" : "Send and copy the message"}
          </Button>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(false);
        }}
        className="space-y-3"
      >
        <p className={EYEBROW}>Kind of update</p>
        <div className="flex flex-wrap gap-1.5 -mt-1" role="radiogroup" aria-label="Kind of update">
          {UPDATE_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={k === kind}
              onClick={() => setKind(k)}
              className={CHOICE(k === kind)}
            >
              {UPDATE_LABEL[k]}
            </button>
          ))}
        </div>
        <TextArea id="up-text" label="Message" rows={4} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder={UPDATE_EXAMPLE[kind]} autoFocus />
        <p className="t-label text-muted">
          {joined === 0
            ? "Nobody has joined the app yet: share it on WhatsApp so they hear about it. It also waits at the top of the trip for when they join."
            : `Everyone sees it at once, at the top of their Plan${joined === total ? "" : ` (the ${joined} who have joined)`}.${total > joined ? ` Share it on WhatsApp to reach the other ${total - joined}.` : ""}`}
        </p>
      </form>
    </Sheet>
  );
}

/** Who the tickets are for, before the usual upload sheet opens. */
function TicketsSheet({ onClose, onPick }: { onClose: () => void; onPick: (preset: DocPreset) => void }) {
  const { trip } = useTripData();
  const all = travellers(trip);
  const [who, setWho] = useState<"all" | "one">("all");
  const [memberId, setMemberId] = useState(all[0]?.id ?? "");
  const one = all.find((m) => m.id === memberId);

  return (
    <Sheet
      open
      onClose={onClose}
      title="Share tickets"
      footer={
        <Button size="lg" full disabled={who === "one" && !one} onClick={() => onPick(who === "one" && one ? { category: "Tickets & Darshan", forMemberId: one.id, forName: one.name } : { category: "Tickets & Darshan" })}>
          <Icon name="upload" className="w-4 h-4" strokeWidth={2.2} />
          {who === "one" && one ? `Choose files for ${firstName(one.name)}` : "Choose files"}
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted">{who === "all" ? "A group ticket lands in every traveller's Vault. You can pick several files and link them to a stop." : "Only this traveller and you see it in the app. It waits for them if they haven't joined yet."}</p>
        <p className={EYEBROW}>Who is it for</p>
        <Segmented
          label="Who is it for"
          value={who}
          onChange={setWho}
          options={[
            { key: "all", label: "Everyone" },
            { key: "one", label: "One traveller" },
          ]}
        />
        {who === "one" &&
          (all.length ? (
            <PersonPicker people={all} value={memberId} onChange={setMemberId} label="Traveller" note={(m) => (m.userId ? null : <span className={cn("font-semibold shrink-0", m.id === memberId ? "opacity-80" : "text-muted")}> · not joined</span>)} />
          ) : (
            <p className="t-label text-gold-800">Add travellers first, then share a ticket with one of them.</p>
          ))}
      </div>
    </Sheet>
  );
}
