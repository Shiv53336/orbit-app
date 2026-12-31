"use client";

import { useEffect, useMemo, useState } from "react";
import { agencyTrips, feedbackSummary, latestUpdate, tripAgency, useAgencyState } from "@/lib/agency";
import { bookingStatus, sortBookings } from "@/lib/bookings";
import { guestsJoined, leadsOf } from "@/lib/crew";
import { fmtTime, hasDates, toISODate, tripPhase } from "@/lib/dates";
import { useMyTrips, useNow, useOnline } from "@/lib/hooks";
import { liveStop } from "@/lib/liveStop";
import { afterwards, driverOf, idStand, leadStand, nightStand, payStand, roomStand, ticketStand, tonight } from "@/lib/manage";
import { formatMoney, phoneCurrency } from "@/lib/money";
import { paperOf } from "@/lib/paperAsked";
import { repo } from "@/lib/repo";
import { switchTab } from "@/lib/router";
import type { AppUser, Trip, UpdateKind } from "@/lib/types";
import { patchTripUI, useTripUI } from "@/lib/ui-state";
import { PageAction } from "../paper";
import { DocSheet, type DocPreset } from "../trip/DocSheet";
import { useTripData } from "../trip/TripContext";
import { TabBody, TripHeader, useStopIndex } from "../trip/parts";
import { CopyTripSheet } from "./CopyTripSheet";
import { EveryoneHere } from "./EveryoneHere";
import { GroupsRow, GroupsSheet } from "./groups/GroupsRow";
import { useCrewOf, useMendLeads, type Crew } from "./leaders/actions";
import { ConfirmLeaders } from "./leaders/ConfirmLeader";
import { LeadersPage } from "./leaders/LeadersPage";
import { TripLeaders } from "./leaders/LeadSheet";
import { Call, Line, PicRow, drawing, many } from "./manage/bits";
import { HelpSheet, helpLine } from "./manage/HelpSheet";
import { InviteSheet } from "./manage/InviteSheet";
import { LateSheet } from "./manage/LateSheet";
import { WaitingCard } from "./newtrip/WaitingCard";
import { DoneTicket, JoinTicket, LiveTicket } from "./manage/Tickets";
import { TodayRoute } from "./manage/Today";
import { UrgentCard } from "./manage/UrgentCard";
import { MethodPic } from "./pay/MethodPic";
import { firstName } from "./kit";
import { SafetyEntry } from "./safety/SafetyEntry";
import { TicketsSheet } from "./TicketsSheet";
import { TravellersPage, type Show } from "./TravellersPage";
import { FeedbackSheet, InfoSheet, PackSheet, PaymentsSheet, RollCallSheet, RoomingSheet } from "./TripTools";
import { UpdateSheet } from "./UpdateSheet";

/** Tickets nobody has yet are worth a nudge from this many days before the trip */
const TICKETS_SOON = 7;
/** How long the last update stays on the screen it was sent from */
const LAST_SENT_MS = 12 * 60 * 60_000;

/** The trip's agency stamp for a copy: the owner's current details, or what this trip carries. */
function useStamp(user: AppUser, trip: Trip) {
  const { agency } = useAgencyState(user.id);
  return useMemo(() => {
    if (agency) return tripAgency(agency, user.id);
    const a = trip.agency!;
    return { ownerId: user.id, name: a.name, ...(a.city ? { city: a.city } : {}), ...(a.phone ? { phone: a.phone } : {}), ...(a.logo ? { logo: a.logo } : {}) };
  }, [agency, user.id, trip.agency]);
}

/** "Copy this trip": the agency's own trips, this one first. Mounted only while open, so Manage doesn't follow every trip. */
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

type Tool = "roll" | "rooms" | "contacts" | "help" | "info" | "pay" | "feedback" | "groups" | "late" | "invite" | "leads" | "leaders" | "map" | "copy" | "tickets";

/** The agency's own tab on a client trip. The owner's list of tour leaders is read only on the owner's phone. */
export function ManageTab() {
  const { trip, user } = useTripData();
  return trip.agency?.ownerId === user.id ? <OwnerManage /> : <Manage crew={null} />;
}

function OwnerManage() {
  const { trip, user } = useTripData();
  const own = useMemo(() => [trip], [trip]);
  const crew = useCrewOf(user, own);
  useMendLeads(trip, crew.crew);
  return <Manage crew={crew} />;
}

/** Who is in, what is urgent, and where the group's papers stand; on the days of the trip, the day itself first. */
function Manage({ crew }: { crew: Crew | null }) {
  const { trip, bookings, docs, user, pendingRequests, openSettings } = useTripData();
  const [people, setPeople] = useState<Show | null>(null);
  const [updating, setUpdating] = useState<{ kind?: UpdateKind } | null>(null);
  const [upload, setUpload] = useState<DocPreset | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const now = useNow(60_000);
  const stops = useStopIndex();
  const [ui, setUI] = useTripUI(trip.id);
  // Agency home's "Do today" says which tool to open
  useEffect(() => {
    if (!ui.manageOpen) return;
    if (ui.manageOpen === "roll" || ui.manageOpen === "pay" || ui.manageOpen === "feedback") setTool(ui.manageOpen);
    else setPeople(ui.manageOpen === "ids" ? "ids" : "out");
    setUI({ manageOpen: null });
  }, [ui.manageOpen, setUI]);

  const owner = !!crew;
  const phase = tripPhase(trip, now);
  const day = phase.phase === "live" ? phase.day : 0;
  const live = day ? liveStop(trip, now) : null;
  const done = phase.phase === "done";
  const { joined, total, out } = guestsJoined(trip);
  const fmt = (n: number) => formatMoney(n, trip.pay?.currency ?? "INR");
  const close = () => setTool(null);
  const toDo = () => switchTab(trip.id, "todo");

  const open = useMemo(() => (done ? [] : sortBookings(bookings, stops).filter((b) => bookingStatus(b) !== "booked")), [bookings, stops, done]);
  const urgent = open.filter((b) => b.tag === "Urgent");
  const others = open.filter((b) => b.tag !== "Urgent" && b.tag !== "Optional").length;
  const last = latestUpdate(trip);
  const lead = leadStand(trip, crew?.crew);
  // Someone who asks to join and may be a tour leader has a card of their own
  const asking = pendingRequests - (crew ? leadsOf(trip, crew.crew).filter((l) => l.state === "asked").length : 0);
  const fb = useMemo(() => feedbackSummary(trip), [trip]);
  const info = (trip.info ?? []).length;
  const contacts = (trip.contacts ?? []).length;
  const night = day ? tonight(trip, trip.days[day - 1]) : null;
  const driver = day ? driverOf(trip.contacts) : null;
  const sentBy = last ? (last.by === user.id ? "You" : firstName(trip.members.find((m) => m.userId === last.by)?.name ?? "Your team")) : "";

  const pay = payStand(trip, toISODate(now), fmt);
  const ids = idStand(trip);
  const paper = paperOf(trip);
  // Once the trip is over, rooms and tickets are for looking back, and nothing of them is left to do
  const over = (s: ReturnType<typeof roomStand>) => (done ? afterwards(s) : s);
  const tickets = over(ticketStand(trip, docs, phase.phase === "upcoming" && phase.inDays <= TICKETS_SOON));
  const rooms = over(roomStand(trip));
  // Drawn when the signal comes back too, and then the message is no longer only here
  useOnline();
  const lastWaits = !!last && last.by === user.id && joined > 0 && repo().unsent(trip.id);
  const notes = <MethodPic kind="cash" currency={trip.pay?.currency ?? phoneCurrency()} />;

  return (
    <>
      <TabBody>
        <TripHeader
          title="Manage"
          bars={!!day}
          pill={phase.phase !== "upcoming" ? undefined : !hasDates(trip) ? "No dates yet" : phase.inDays === 1 ? "Tomorrow" : `In ${phase.inDays} days`}
          action={
            <PageAction icon="send" label="Send an update" tip="update" onClick={() => setUpdating({})}>
              Update
            </PageAction>
          }
        />

        {live ? (
          <LiveTicket live={live} day={day} now={now} onRoll={() => setTool("roll")} onLate={() => setTool("late")} />
        ) : done ? (
          <DoneTicket onFeedback={() => setTool("feedback")} onCopy={owner ? () => setTool("copy") : undefined} />
        ) : (
          <JoinTicket onRemind={() => setTool("invite")} onAdd={() => setPeople("all")} onUpdate={() => setUpdating({})} />
        )}

        {last && !done && now.getTime() - last.at < LAST_SENT_MS && (
          <section className="mg-last" aria-label="Last update">
            <small>
              {lastWaits ? "Waits for a signal. Not sent yet" : `${sentBy} sent this at ${fmtTime(clockOf(last.at))}`}
            </small>
            <p>{last.text}</p>
          </section>
        )}

        <WaitingCard />
        {crew && <ConfirmLeaders trip={trip} crew={crew} docs={docs} />}
        {asking > 0 && (
          <section className="mg-ask" aria-label="Requests to join">
            <div>
              <p>
                <b>{asking === 1 ? "1 person asks to join" : `${asking} people ask to join`}</b>
                <small>They see nothing of the trip until you let them in.</small>
              </p>
              <button type="button" onClick={openSettings} className="mg-do mg-do-navy press">
                Open
              </button>
            </div>
          </section>
        )}

        {urgent[0] && (
          <UrgentCard key={urgent[0].id} booking={urgent[0]} more={urgent.length - 1} onAttach={() => setUpload({ title: urgent[0].title, category: urgent[0].category, stopId: urgent[0].stopId, bookingId: urgent[0].id })} onMore={toDo} />
        )}

        {day > 0 && (
          <>
            <TodayRoute day={day} next={live?.stop ?? null} />
            <section aria-label="For today" className="pp-card mg-box">
              <div className="mg-box-h">
                <h2>For today</h2>
              </div>
              {night && (
                <PicRow
                  pic="m-room"
                  title="Rooms tonight"
                  stand={{ text: `${night.hotel}${night.rooms ? `, ${many(night.rooms, "room")}` : ""}`, ...nightStand(trip, night.stay) }}
                  onClick={() => setTool("rooms")}
                />
              )}
              {driver && (
                <div className="mg-row">
                  <span className="mg-row-pic" aria-hidden>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={drawing("m-bus")} alt="" draggable={false} />
                  </span>
                  <span className="mg-row-t">
                    <b>{driver.name}</b>
                    {driver.note && <small>{driver.note}</small>}
                  </span>
                  <Call phone={driver.phone} who={driver.name} label="Call" />
                </div>
              )}
              <PicRow pic="m-sos" title="Emergency help" stand={{ text: helpLine(trip, day - 1) }} onClick={() => setTool("help")} />
            </section>
          </>
        )}

        {/* On the days of the trip these stand in the quiet list below: the day comes first */}
        {!day && (
          <section aria-label="The group" className="pp-card mg-box" style={!urgent[0] ? { marginTop: 20 } : undefined}>
            <div className="mg-box-h">
              <h2>The group</h2>
              <span>{total ? many(total, "traveller") : "No names yet"}</span>
            </div>
            {/* Money can still be owed after the trip. A paper that never came in no longer matters: Travellers has who */}
            <PicRow picture={notes} tip="pay" title="Payments" stand={pay} onClick={() => setTool("pay")} />
            {!done && <PicRow pic="m-id" title={paper.More} stand={ids} onClick={() => setPeople("ids")} />}
            {(!done || !!trip.stays?.length) && <PicRow pic="m-room" title="Rooms" stand={rooms} onClick={() => setTool("rooms")} />}
            {(!done || docs.length > 0) && <PicRow pic="m-tkt" title="Tickets" stand={tickets} onClick={() => setTool("tickets")} />}
            {(!done || lead.text !== "Nobody yet") && <PicRow pic="m-lead" title={lead.title} stand={over(lead)} onClick={() => setTool("leads")} />}
          </section>
        )}

        <section aria-label="More for this trip" className="mg-more">
          <div className="mg-sec">
            <h2>More for this trip</h2>
          </div>
          <div className="pp-card mg-box">
            <Line icon="users" title="Travellers" note={!total ? undefined : day ? `${joined} of ${total} joined` : `${total} on the list`} onClick={() => setPeople("all")} />
            {day > 0 && (
              <>
                <Line icon="wallet" title="Payments" stand={pay} onClick={() => setTool("pay")} />
                <Line icon="idCard" title={paper.More} stand={ids} onClick={() => setPeople("ids")} />
                <Line icon="ticket" title="Tickets" stand={tickets} onClick={() => setTool("tickets")} />
                <Line glyph="flag" title={lead.title} stand={lead} onClick={() => setTool("leads")} />
              </>
            )}
            {others > 0 && <Line icon="calendar" title="Bookings" note={`${others} to make`} onClick={toDo} />}
            {day > 0 && !night && <Line icon="bed" title="Rooms" stand={rooms} onClick={() => setTool("rooms")} />}
            {day > 0 && <Line icon="map" title="Who is here, on a map" onClick={() => setTool("map")} />}
            {phase.phase === "upcoming" && total > 0 && <Line glyph="flag" title="Roll call" onClick={() => setTool("roll")} />}
            <GroupsRow onClick={() => setTool("groups")} />
            <div className="mg-line-wrap">
              <SafetyEntry />
            </div>
            <Line icon="info" title="Good to know" note={info ? many(info, "part") : undefined} onClick={() => setTool("info")} />
            <Line icon="phone" title="Contacts and emergency" note={contacts ? many(contacts, "contact") : undefined} onClick={() => setTool("contacts")} />
            {!done && <Line icon="star" title="Feedback" note={fb.answered ? `${fb.avg.overall.toFixed(1)} from ${fb.answered}` : "Asked on the last day"} onClick={() => setTool("feedback")} />}
            <Line
              glyph="eye"
              title="See it as a traveller"
              onClick={() => {
                // The trip as a client gets it: no editing, no Manage, no agency work list (TripScreen)
                patchTripUI(trip.id, { asTraveller: true });
                switchTab(trip.id, "itinerary");
              }}
            />
            {owner && !done && <Line icon="copy" title="Copy this trip" onClick={() => setTool("copy")} />}
            {owner && <Line icon="trash" title="Cancel or delete this trip" danger onClick={openSettings} />}
          </div>
        </section>
      </TabBody>

      {tool === "roll" && <RollCallSheet place={live?.stop?.place} onClose={close} />}
      {tool === "rooms" && <RoomingSheet onClose={close} />}
      {tool === "groups" && <GroupsSheet onClose={close} />}
      {tool === "contacts" && <PackSheet onLeaders={() => setTool("leads")} onClose={close} />}
      {tool === "help" && <HelpSheet dayIdx={Math.max(0, day - 1)} onEdit={() => setTool("contacts")} onClose={close} />}
      {tool === "info" && <InfoSheet edit onClose={close} />}
      {tool === "pay" && <PaymentsSheet onClose={close} />}
      {tool === "feedback" && <FeedbackSheet onClose={close} onCopy={owner ? () => setTool("copy") : undefined} />}
      {tool === "copy" && <CopyAsTemplate onClose={close} />}
      {tool === "map" && <EveryoneHere onRollCall={() => setTool("roll")} onClose={close} />}
      {tool === "invite" && <InviteSheet people={out} first={!joined} onClose={close} />}
      {tool === "late" && (
        <LateSheet
          day={day}
          onMessage={() => {
            close();
            setUpdating({ kind: "late" });
          }}
          onClose={close}
        />
      )}
      {tool === "leads" && <TripLeaders onAll={owner ? () => setTool("leaders") : undefined} onClose={close} />}
      {tool === "leaders" && <LeadersPage user={user} backLabel="Back to Manage" onClose={close} />}
      {people && <TravellersPage start={people} onClose={() => setPeople(null)} />}
      {updating && <UpdateSheet start={updating.kind} onClose={() => setUpdating(null)} />}
      {tool === "tickets" && (
        <TicketsSheet
          onClose={close}
          onPick={(preset) => {
            close();
            setUpload(preset);
          }}
        />
      )}
      {upload && <DocSheet doc={null} preset={upload} onClose={() => setUpload(null)} />}
    </>
  );
}

/** The time of day a moment was, on this phone's clock, as "HH:mm" */
function clockOf(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
