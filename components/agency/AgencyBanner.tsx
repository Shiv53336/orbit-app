"use client";

import type { ReactNode } from "react";
import { canManage, fmtAgo, latestUpdate, roomsOf, ticketsFor, UPDATE_LABEL } from "@/lib/agency";
import { toISODate, tripPhase } from "@/lib/dates";
import { leadersOf } from "@/lib/feedback";
import { roomIn } from "@/lib/groups/rooming";
import { useBlobUrl, useNow } from "@/lib/hooks";
import { greetName } from "@/lib/names";
import { standing } from "@/lib/pay/plan";
import { switchTab } from "@/lib/router";
import { formKey } from "@/lib/safetyFile/form";
import { latestOf } from "@/lib/safetyFile/signed";
import type { Trip } from "@/lib/types";
import { useTripUI } from "@/lib/ui-state";
import { TripThumb } from "../paper";
import { useTripData } from "../trip/TripContext";
import { AgencyLogo } from "./AgencyLogo";
import { MyPayment } from "./pay/MyPayment";
import { SafetyCard } from "./safety/SafetyEntry";
import { useSafety } from "./safety/useSafety";
import { KnowList, RowPic, SeeBox, SeeRow, type Known } from "./see/parts";
import { RateTicket, useRateAsk } from "./see/RateTicket";

/** "Asha", "Asha and Ravi", "Asha, Ravi and Meera" */
const and = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * What an agency has set up for its travellers, inside their Plan under the trip's own ticket. Before the trip:
 * its latest message, what is still to do (pay, sign), then what is theirs (room, tickets, tour leader, who to call)
 * and what is good to know. During it the same without the list to do first. After it: how was the trip?
 *
 * A traveller's phone gets only their own part of the payments and answers (lib/agencyPrivate.ts), and nothing here
 * reads another traveller's. Whoever runs the trip sees on their own Plan what everyone gets; with "See it as a
 * traveller" the personal rows are there too, saying whose they are.
 * `rateAbove`: the Plan already shows <RateTicket> as the trip's own ticket.
 */
export function AgencyBanner({ rateAbove }: { rateAbove?: boolean } = {}) {
  const { trip, user, me, docs, photos } = useTripData();
  const [ui] = useTripUI(trip.id);
  const now = useNow(60_000);
  const safety = useSafety();
  const rate = useRateAsk();
  const agency = trip.agency;
  if (!agency) return null;
  const mine = canManage(trip, user.id);
  const look = mine && ui.asTraveller;
  const phase = tripPhase(trip, now).phase;
  const over = phase === "done";
  const update = latestUpdate(trip);
  const notes: Known[] = (trip.info ?? []).filter((s) => s.title.trim() && s.text.trim());

  // ---- to do: their payment and the safety form. Each part shows itself, here is only where and in what order
  const paying = !!trip.pay;
  const paid = paying && !mine && standing(trip.pay!, me.id, toISODate(now)).owes === 0;
  const form = safety.form;
  const signed = !!form && !mine && formKey(latestOf(safety.signed, me.id)?.form ?? { title: "", parts: [] }) === formKey(form);
  const own: { key: string; ok: boolean; row: ReactNode }[] = [
    ...(paying && (!mine || look) ? [{ key: "pay", ok: paid, row: look ? <SeeRow pic={<RowPic name="pay" />} title="Your payment" text="Each traveller sees only their own" /> : <MyPayment /> }] : []),
    ...(form && (!mine || look) ? [{ key: "form", ok: signed, row: look ? <SeeRow pic={<RowPic name="form" />} title={form.title} text="Each traveller signs it here" /> : <SafetyCard /> }] : []),
  ].sort((a, b) => Number(a.ok) - Number(b.ok));
  const left = own.filter((o) => !o.ok).length;
  const slots = own.map((o) => (
    <div key={o.key} className="see-slot">
      {o.row}
    </div>
  ));

  // ---- theirs
  const rooms = mine ? [] : roomsOf(trip, me.id);
  const roomLine = ({ stay, room, mates }: (typeof rooms)[number]) => [stay.hotel, mates.length ? `with ${and(mates.map((m) => m.name))}` : room.no ? room.kind : "", stay.when].filter(Boolean).join(", ");
  // Whoever runs the trip holds every traveller's ticket: in the preview only the ones for everyone are counted
  const tix = ticketsFor(me.id, docs);
  const tickets = tix.shared + (mine ? 0 : tix.own);
  const leaders = leadersOf(trip);
  const tel = agency.phone?.replace(/[^\d+]/g, "");
  const agencyRow = (text: string) => (
    <SeeRow pic={<AgencyLogo name={agency.name} logo={agency.logo} className="rounded-2xl t-body" />} title={agency.name} text={text}>
      {(!mine || look) && tel && (
        <a href={`tel:${tel}`} aria-label={`Call ${agency.name}`} className="see-do">
          Call
        </a>
      )}
    </SeeRow>
  );

  const message = update && (
    <section aria-label="Latest update" className="see-up">
      <small>{updateLine(trip, now.getTime())}</small>
      <p>{update.text}</p>
    </section>
  );
  const known = notes.length > 0 && (
    <section aria-label="Good to know">
      <div className="see-sec">
        <h2>Good to know</h2>
        {mine && !look && <span>Every traveller sees this</span>}
      </div>
      <KnowList items={notes} />
    </section>
  );

  // Their own Plan, for the people who run the trip: what everyone gets, and under whose name
  if (mine && !look)
    return (
      <div className="see">
        {message}
        <SeeBox label={`Trip by ${agency.name}`}>{agencyRow(leaders.length ? `Your travellers see this name, and ${and(leaders.map((m) => greetName(m.name)))} as tour leader${leaders.length === 1 ? "" : "s"}` : "Your travellers see this name")}</SeeBox>
        {known}
      </div>
    );

  if (over) {
    // Rooms and notes are for looking back now: folded away under the rest
    const kept: Known[] = [...rooms.map((r) => ({ id: `room-${r.stay.id}`, title: "Your room", text: `${roomIn(r.stay, r.room)}, ${roomLine(r)}` })), ...notes];
    return (
      <div className="see">
        {rate && !rateAbove && <RateTicket look={rate.look} />}
        <SeeBox label="From this trip">
          <SeeRow pic={<LastPhoto />} title="Photos" text={photos.length ? `${photos.length} from the group` : "None yet. Add yours"}>
            <button type="button" className="see-do" onClick={() => switchTab(trip.id, "photos")} aria-label="Open the photos">
              Open
            </button>
          </SeeRow>
          {slots}
          {agencyRow(leaders.length ? `Ran this trip, with ${and(leaders.map((m) => greetName(m.name)))}` : "Ran this trip")}
        </SeeBox>
        {rate && <p className="see-end">Only {agency.name} and its tour leaders see your answers.</p>}
        {message}
        {kept.length > 0 && (
          <section aria-label="Good to know">
            <div className="see-sec">
              <h2>Good to know</h2>
            </div>
            <KnowList items={kept} />
          </section>
        )}
      </div>
    );
  }

  const before = phase === "upcoming";
  const todo = own.length > 0 && (
    <SeeBox title={before ? "Before you go" : left && !look ? "Still to do" : undefined} label="Payment and form" side={look ? undefined : `${own.length - left} of ${own.length} done`}>
      {slots}
    </SeeBox>
  );
  return (
    <div className="see">
      {message}
      {before && todo}
      <SeeBox title="Yours">
        {rooms.map((r) => (
          <SeeRow key={r.stay.id} pic={<RowPic name="room" />} title={roomIn(r.stay, r.room)} text={roomLine(r)} />
        ))}
        {/* A day out has no night: no room to wait for */}
        {rooms.length === 0 && trip.days.length > 1 && (look || before) && <SeeRow pic={<RowPic name="room" />} title="Your room" text={look ? "Each traveller sees their own room and who shares it" : `${agency.name} will add it here`} />}
        {(tickets > 0 || before || look) && (
          <SeeRow
            pic={<RowPic name="tkt" />}
            title={tickets ? count(tickets, "ticket") : "Tickets"}
            text={look ? (tickets ? "For everyone. Each traveller sees their own here too" : "Each traveller sees their own tickets here") : tickets ? "In your Vault" : `${agency.name} will add them here`}
          >
            {tickets > 0 && (
              <button type="button" className="see-do" onClick={() => switchTab(trip.id, "vault")} aria-label="Open your tickets">
                Open
              </button>
            )}
          </SeeRow>
        )}
        {leaders.length > 0 && <SeeRow pic={<RowPic name="lead" />} title={leaders.length === 1 ? leaders[0].name : and(leaders.map((m) => greetName(m.name)))} text={leaders.length === 1 ? "Your tour leader" : "Your tour leaders"} />}
        {agencyRow(tel ? "Call with any question" : "Runs your trip")}
      </SeeBox>
      {!before && todo}
      {known}
      {rate && !rateAbove && <RateTicket look={rate.look} />}
      {look && <p className="see-end">Each traveller sees only their own, never what others paid or sent.</p>}
    </div>
  );
}

/** "From Shree Yatra Travels, yesterday", "Running late, from Mahesh, 5 min ago" */
function updateLine(trip: Trip, now: number): string {
  const u = latestUpdate(trip)!;
  // The travellers know the agency by its name, and a tour leader by theirs
  const by = u.by === trip.agency?.ownerId ? undefined : trip.members.find((m) => m.userId === u.by);
  const from = by ? greetName(by.name) : (trip.agency?.name ?? "");
  const when = fmtAgo(u.at, now).replace(/^(Just|Yesterday)/, (w) => w.toLowerCase());
  return u.kind === "note" ? `From ${from}, ${when}` : `${UPDATE_LABEL[u.kind]}, from ${from}, ${when}`;
}

/** The newest photo of the group, or the trip's own picture until there is one */
function LastPhoto() {
  const { trip, photos } = useTripData();
  const last = photos.reduce<(typeof photos)[number] | null>((a, p) => (!a || (p.takenAt ?? p.uploadedAt) > (a.takenAt ?? a.uploadedAt) ? p : a), null);
  const url = useBlobUrl(last?.thumbKey);
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="" width={46} height={46} /> : <TripThumb trip={trip} />;
}
