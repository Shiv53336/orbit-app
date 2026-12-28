"use client";

import { useEffect, useMemo, useState } from "react";
import { agencyTrips, feedbackSummary, joinedCount, needsAttention, nowAndNext, payState, travellers, tripAgency, useAgencyState, type Attention } from "@/lib/agency";
import { needRoom } from "@/lib/groups/rooming";
import { fmtDuration, fmtMonthDay, fmtTime, minutesOf, parseISODate, toISODate, tripPhase } from "@/lib/dates";
import { useMyTrips, useNow } from "@/lib/hooks";
import { formatMoney } from "@/lib/money";
import { tripClock } from "@/lib/tripClock";
import { switchTab } from "@/lib/router";
import { patchTripUI, useTripUI } from "@/lib/ui-state";
import { type AppUser, type Member, type Trip, type UpdateKind } from "@/lib/types";
import { DocSheet, type DocPreset } from "../trip/DocSheet";
import { useTripData } from "../trip/TripContext";
import { TabBody, TripHeader } from "../trip/parts";
import { Icon, type IconName } from "../ui/Icon";
import { cn } from "../ui/cn";
import { CopyTripSheet } from "./CopyTripSheet";
import { EveryoneHereRow } from "./EveryoneHere";
import { AttentionCard, CARD, LinkRow, Progress, Slab, firstName } from "./kit";
import { sendInvite, useDevice, useShares } from "./share";
import { TravellersPage, type Show } from "./TravellersPage";
import { TicketsSheet } from "./TicketsSheet";
import { UpdateSheet } from "./UpdateSheet";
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
        <TripHeader title="Manage" />
        <div className="relative z-10 bg-warmbg px-4 pt-4 space-y-3">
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
