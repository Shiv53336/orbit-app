"use client";

import { Fragment, useState, type ReactNode } from "react";
import { canManage, fmtAgo, guests, latestUpdate, roomsOf, UPDATE_LABEL } from "@/lib/agency";
import { toISODate, tripPhase } from "@/lib/dates";
import { leadersOf } from "@/lib/feedback";
import { roomIn } from "@/lib/groups/rooming";
import { useBlobUrl, useCollection, useNow } from "@/lib/hooks";
import { greetName } from "@/lib/names";
import { paperOf, type PaperWords } from "@/lib/paperAsked";
import { standing } from "@/lib/pay/plan";
import { recordOf, whatsappUrl } from "@/lib/people";
import { switchTab } from "@/lib/router";
import { notYetClients } from "@/lib/toLead";
import { papersOf, papersRow, seenAs } from "@/lib/travellerView";
import type { Member, Trip, TripAgency, TripDoc } from "@/lib/types";
import { thisDevice } from "@/lib/share";
import { useTripUI } from "@/lib/ui-state";
import { TripThumb } from "../paper";
import { useTripData } from "../trip/TripContext";
import { Icon } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { AgencyLogo } from "./AgencyLogo";
import { MyPayment } from "./pay/MyPayment";
import { formStand, SafetyCard, SafetyRow } from "./safety/SafetyEntry";
import { useSafety } from "./safety/useSafety";
import { LookingAs, OnlyALook, pickedOn } from "./see/Look";
import { KnowList, RowPic, SeeBox, SeeRow, type Known } from "./see/parts";
import { RateTicket, useRateAsk } from "./see/RateTicket";

/** Opens the chat with the agency, where the photo is added: Orbit itself never gets it. With no number to write to, says what to do. */
async function sendPaper(agency: TripAgency, tripName: string, paper: PaperWords) {
  const text = `Hello, here is my ${paper.one} for ${tripName}.`;
  const url = agency.phone ? whatsappUrl(agency.phone, text, [], thisDevice() === "computer") : null;
  if (url) window.open(url, "_blank", "noopener");
  else toast(`Send ${paper.please} to ${agency.name} in your chat with them`);
}

/** "Asha", "Asha and Ravi", "Asha, Ravi and Meera" */
const and = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * What an agency has set up for its travellers, inside their Plan under the trip's own ticket. Before the trip:
 * its latest message, what is still to do (pay, sign), then what is theirs (room, tickets, tour leader, who to call)
 * and what is good to know. During it the same without the list to do first. After it: how was the trip?
 *
 * A traveller's phone gets only their own part of the payments and answers (lib/agencyPrivate.ts), and nothing here
 * reads another traveller's. Whoever runs the trip sees on their own Plan what everyone gets; with "See it as a
 * traveller" they see one traveller's rows as that traveller does (see/Look.tsx), and can change nothing.
 * `rateAbove`: the Plan already shows <RateTicket> as the trip's own ticket. `children`: where the group meets today,
 * under the message, which is the one thing nobody may miss.
 */
export function AgencyBanner({ rateAbove, children }: { rateAbove?: boolean; children?: ReactNode }) {
  const { trip } = useTripData();
  // A part of its own, so a trip among friends never opens a safety file it does not have
  return trip.agency ? (
    <Banner agency={trip.agency} rateAbove={rateAbove}>
      {children}
    </Banner>
  ) : (
    children
  );
}

function Banner({ agency, rateAbove, children }: { agency: TripAgency; rateAbove?: boolean; children?: ReactNode }) {
  const { trip, user, me, docs, photos } = useTripData();
  const [ui] = useTripUI(trip.id);
  const now = useNow(60_000);
  const safety = useSafety();
  const [picked, setPicked] = useState(() => pickedOn(trip.id));
  const rate = useRateAsk();
  const mine = canManage(trip, user.id);
  const look = mine && ui.asTraveller;
  /** Whose rows these are: their own, or in the preview the traveller being looked at */
  const seen = look ? seenAs(guests(trip), picked) : null;
  const who: Member = look ? (seen ?? { id: "nobody", name: "Your traveller", color: "indigo", userId: null, role: "member" }) : me;
  const phase = tripPhase(trip, now).phase;
  const over = phase === "done";
  const update = latestUpdate(trip);
  const notes: Known[] = (trip.info ?? []).filter((s) => s.title.trim() && s.text.trim());

  // ---- to do: their payment and the safety form. Each part shows itself, here is only where and in what order
  const own: { key: string; ok: boolean; row: ReactNode }[] = [];
  // Not for a leader the agency has picked and not confirmed yet: they are no client, and owe nothing
  const asks = look || (!mine && !notYetClients(trip).has(me.id));
  if (trip.pay && asks) {
    const part = <MyPayment />;
    own.push({ key: "pay", ok: standing(trip.pay, who.id, toISODate(now)).owes === 0, row: look ? <OnlyALook who={who}>{part}</OnlyALook> : <div className="see-slot">{part}</div> });
  }
  if (safety.form && asks) {
    const stand = formStand(safety.form, safety.signed, safety.unsent, who.id);
    own.push({
      key: "form",
      ok: stand.ok,
      row: <div className="see-slot">{look ? <SafetyRow form={safety.form} agency={agency.name} stand={stand} onTap={() => toast("Only a look. Your traveller taps this on their own phone")} /> : <SafetyCard />}</div>,
    });
  }
  // The paper the agency waits for. Known only once the agency's phone has said so (lib/pay/copies.ts)
  const rec = asks && phase !== "done" ? (look ? recordOf(trip, who.id) : trip.people?.[who.id]) : undefined;
  if (rec) {
    const paper = paperOf(trip);
    own.push({
      key: "paper",
      ok: rec.idReceived,
      row: (
        <div className="see-slot">
          <SeeRow pic={<RowPic name="id" />} title={rec.idReceived ? `${paper.One} received` : `Send your ${paper.one}`} text={rec.idReceived ? `${agency.name} has it` : `${agency.name} waits for ${paper.please}`}>
            {rec.idReceived ? (
              <span className="see-tick" role="img" aria-label="Done">
                <Icon name="check" className="w-[17px] h-[17px]" strokeWidth={3} />
              </span>
            ) : (
              <button type="button" className="see-do see-go" onClick={() => (look ? toast("Only a look. Your traveller taps this on their own phone") : void sendPaper(agency, trip.name, paper))}>
                Send
              </button>
            )}
          </SeeRow>
        </div>
      ),
    });
  }
  own.sort((a, b) => Number(a.ok) - Number(b.ok));
  const left = own.filter((o) => !o.ok).length;
  const slots = own.map((o) => <Fragment key={o.key}>{o.row}</Fragment>);

  // ---- theirs
  const rooms = mine && !look ? [] : roomsOf(trip, who.id);
  const roomLine = ({ stay, room, mates }: (typeof rooms)[number]) => [stay.hotel, mates.length ? `with ${and(mates.map((m) => m.name))}` : room.no ? room.kind : "", stay.when].filter(Boolean).join(", ");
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
        {children}
        <SeeBox label={`Trip by ${agency.name}`}>{agencyRow(leaders.length ? `Your travellers see this name, and ${and(leaders.map((m) => greetName(m.name)))} as tour leader${leaders.length === 1 ? "" : "s"}` : "Your travellers see this name")}</SeeBox>
        {known}
      </div>
    );

  const as = look && seen && <LookingAs who={seen} people={guests(trip)} onPick={setPicked} />;
  const foot = look && <p className="see-end">{seen ? greetName(seen.name) : "Each traveller"} sees only this, never what others paid or sent.</p>;

  if (over) {
    // Rooms and notes are for looking back now: folded away under the rest
    const kept: Known[] = [...rooms.map((r) => ({ id: `room-${r.stay.id}`, title: "Your room", text: `${roomIn(r.stay, r.room)}, ${roomLine(r)}` })), ...notes];
    return (
      <div className="see">
        {as}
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
        {foot}
      </div>
    );
  }

  const before = phase === "upcoming";
  const todo = own.length > 0 && (
    <SeeBox title={before ? "Before you go" : left ? "Still to do" : undefined} label="Payment, papers and form" side={`${own.length - left} of ${own.length} done`}>
      {slots}
    </SeeBox>
  );
  return (
    <div className="see">
      {as}
      {message}
      {children}
      {before && todo}
      <SeeBox title="Yours">
        {rooms.map((r) => (
          <SeeRow key={r.stay.id} pic={<RowPic name="room" />} title={roomIn(r.stay, r.room)} text={roomLine(r)} />
        ))}
        {/* A day out has no night: no room to wait for */}
        {rooms.length === 0 && trip.days.length > 1 && before && <SeeRow pic={<RowPic name="room" />} title="Your room" text={`${agency.name} will add it here`} />}
        {look ? <TheirPapers who={who} before={before} /> : <Papers list={papersOf(docs, me.id, true)} before={before} />}
        {leaders.length > 0 && <SeeRow pic={<RowPic name="lead" />} title={leaders.length === 1 ? leaders[0].name : and(leaders.map((m) => greetName(m.name)))} text={leaders.length === 1 ? "Your tour leader" : "Your tour leaders"} />}
        {agencyRow(tel ? "Call with any question" : "Runs your trip")}
      </SeeBox>
      {!before && todo}
      {known}
      {rate && !rateAbove && <RateTicket look={rate.look} />}
      {foot}
    </div>
  );
}

/** Their tickets, and how many other papers are in the Vault with them */
function Papers({ list, before }: { list: TripDoc[]; before: boolean }) {
  const { trip } = useTripData();
  const row = papersRow(list, trip.agency?.name ?? "", before);
  if (!row) return null;
  return (
    <SeeRow pic={<RowPic name="tkt" />} title={row.title} text={row.text}>
      {row.open && (
        <button type="button" className="see-do" onClick={() => switchTab(trip.id, "vault")} aria-label="Open your Vault">
          Open
        </button>
      )}
    </SeeRow>
  );
}

/**
 * In the preview: the papers of the traveller being looked at. From the whole list, which whoever runs the trip may
 * read: the screens of the preview only get what is for everyone and what this phone's owner added.
 */
function TheirPapers({ who, before }: { who: Member; before: boolean }) {
  const { trip } = useTripData();
  const all = useCollection(trip.id, "docs");
  return <Papers list={papersOf(all, who.id, false)} before={before} />;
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
