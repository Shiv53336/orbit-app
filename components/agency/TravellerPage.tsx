"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { guests, roomsOf, ticketsFor } from "@/lib/agency";
import { toISODate } from "@/lib/dates";
import { stayNames } from "@/lib/groups/hotel";
import { roomIn, staysOf } from "@/lib/groups/rooming";
import { twinNotes } from "@/lib/groups/twins";
import { useNow } from "@/lib/hooks";
import { formatMoney } from "@/lib/money";
import { NAME_MAX } from "@/lib/names";
import { standing } from "@/lib/pay/plan";
import { recordOf, tidyPhone } from "@/lib/people";
import type { TravellerRecord } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { PaperButton } from "../paper";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { paperOf } from "@/lib/paperAsked";
import { reducedMotion } from "../ui/motion";
import { LinkSheet } from "./Linking";
import { TripLeaders } from "./leaders/LeadSheet";
import { PaymentsSheet } from "./pay/PaymentsPage";
import { PersonPay } from "./pay/PersonPay";
import { useAskId } from "./people/AskSheet";
import { BarAction, Face, Field, HeldUp, MenuLine, SheetTitle, nameLine, useSentLog, type SentLog } from "./people/parts";
import { saveRecord, useLatest } from "./people/records";
import { paidByLeaver, removeTraveller } from "./removal";
import { TravellerSafety } from "./safety/SafetyEntry";
import { firstName } from "./kit";
import { outgoing, sendInvite, useDevice, useDialCountries, useShares } from "./share";

/**
 * One traveller, held up like the card in the Vault: whether their photo ID came in, how to reach them, food, room
 * and money. A tour leader has the same card without the ID and the money: they are the agency's own people.
 */
export function TravellerPage({ memberId, onClose, asked }: { memberId: string; onClose: () => void; /** When they were last asked for their ID, shared with the list behind */ asked?: SentLog }) {
  const data = useTripData();
  const { trip, docs } = data;
  const live = useLatest(trip);
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
  const [open, setOpen] = useState<null | "leads" | "leaving" | "pay">(null);
  const stamp = useRef<HTMLParagraphElement>(null);
  const now = useNow(60_000);
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const own = useSentLog(trip.id, "id");
  const log = asked ?? own;
  const askId = useAskId(log);
  const member = trip.members.find((m) => m.id === memberId);
  if (!member) return null;

  const paper = paperOf(trip);
  const rec = recordOf(trip, member.id);
  const rooms = roomsOf(trip, member.id);
  /** Only the paying travellers have payments, and only they are asked for an ID: the agency's own people are not */
  const isGuest = guests(trip).some((m) => m.id === member.id);
  const pay = trip.pay && isGuest ? standing(trip.pay, member.id, toISODate(now)) : null;
  const fmt = (n: number) => formatMoney(n, trip.pay?.currency ?? "INR");
  // Their chat, only when the number says which country it is from: never a guess (lib/phone.ts)
  const wa = outgoing(rec.phone, "", countries, device).url;
  const staff = [trip.agency?.ownerId, ...(trip.agency?.leaders ?? [])];
  /** Joined with the invite while names on the list are still waiting: they may be one of those names */
  const canLink = !!member.userId && !staff.includes(member.userId) && trip.members.some((m) => m.userId === null);
  // Only the trip's owner can take someone's access away; a name nobody has joined as can be taken off by a leader too
  const canRemove = !member.userId || data.isOwner;
  const tix = ticketsFor(member.id, docs);
  const said = log.of(member.id)?.how;
  const paid = paidByLeaver(data, member);
  const twin = twinNotes(trip).get(member.id);

  const save = (patch: Partial<TravellerRecord>, name?: string) => saveRecord(live.current, member.id, patch, name);

  async function received() {
    await save({ idReceived: true });
    if (reducedMotion()) return;
    // The stamp comes down on the card
    requestAnimationFrame(() =>
      stamp.current?.animate(
        [
          { transform: "rotate(-3deg) scale(2.3)", opacity: 0 },
          { transform: "rotate(8deg) scale(0.94)", opacity: 1, offset: 0.75 },
          { transform: "rotate(8deg)", opacity: 0.9 },
        ],
        { duration: 260, easing: "cubic-bezier(.5,0,.9,.5)" },
      ),
    );
  }

  async function remove(asked = false) {
    // Their money first: once they are off the list, what they paid is no longer in the payments
    if (paid > 0 && !asked) return setOpen("leaving");
    setOpen(null);
    if (await removeTraveller(data, member!, { asked })) onClose();
  }

  const hotels = stayNames(staysOf(trip));

  const facts: [string, ReactNode][] = [
    ["Mobile", rec.phone],
    ["Food", rec.food],
    ["Emergency", rec.emergency],
    ...(rooms.length
      ? rooms.map(({ stay, room, mates }): [string, ReactNode] => [
          rooms.length > 1 ? hotels.get(stay.id) || stay.hotel || "Room" : "Room",
          <>
            {room.no.trim() ? room.no : roomIn(stay, room)}
            {(room.kind.trim() || mates.length > 0) && <small>{[room.kind.trim(), mates.length ? `with ${nameLine(mates.map((x) => x.name))}` : ""].filter(Boolean).join(", ")}</small>}
          </>,
        ])
      : (trip.stays ?? []).length
        ? ([["Room", ""]] as [string, ReactNode][])
        : []),
    ...(tix.own + tix.shared ? ([
          [
            "Tickets",
            <>
              {tix.own + tix.shared}
              {tix.own > 0 && <small>{tix.own} just for them</small>}
            </>,
          ],
        ] as [string, ReactNode][]) : []),
    ...(pay ? ([["Payment", pay.owes > 0 ? `${fmt(pay.owes)} to pay` : pay.over > 0 ? `${fmt(pay.over)} to give back` : pay.price ? "Paid in full" : "Nothing to pay"]] as [string, ReactNode][]) : []),
  ];

  return (
    <>
      <HeldUp
        title="Traveller"
        onClose={onClose}
        foot={
          <div className="tv-bar">
            {wa ? (
              <BarAction icon="chat" href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${member.name}`}>
                WhatsApp
              </BarAction>
            ) : (
              <BarAction icon="chat" onClick={() => setEditing(true)} aria-label={rec.phone ? `Add the country code to ${member.name}'s number for WhatsApp` : `Add a mobile number for ${member.name}`}>
                WhatsApp
              </BarAction>
            )}
            {rec.phone ? (
              <BarAction icon="phone" href={`tel:${rec.phone}`} aria-label={`Call ${member.name}`}>
                Call
              </BarAction>
            ) : (
              <BarAction icon="phone" onClick={() => setEditing(true)} aria-label={`Add a mobile number for ${member.name}`}>
                Call
              </BarAction>
            )}
            <BarAction icon="pencil" onClick={() => setEditing(true)} aria-label={`Edit ${member.name}'s details`}>
              Edit
            </BarAction>
            {canRemove && (
              <BarAction icon="trash" onClick={() => void remove()} aria-label={`Remove ${member.name} from this trip`}>
                Remove
              </BarAction>
            )}
          </div>
        }
      >
        <div className="tv-held-in tv-held-more no-scrollbar">
          <div className="tv-held-first">
            <section aria-label={member.name} className="tv-card">
              <div className="tv-card-top">
                <div className="tv-band">
                  <div>
                    <h2>{isGuest ? paper.One : "Tour leader"}</h2>
                    <small>{trip.name}</small>
                  </div>
                  {!rec.idReceived && isGuest && <span className="tv-miss">Missing</span>}
                </div>
                <div className={cn("tv-id", isGuest && rec.idReceived && "tv-id-stamped")}>
                  <Face name={member.name} />
                  <div>
                    <strong>{member.name}</strong>
                    <span className="tv-sub">{[member.userId ? "In the app" : "Not joined yet", twin].filter(Boolean).join(", ")}</span>
                  </div>
                </div>
                {isGuest && rec.idReceived && (
                  <p ref={stamp} className="tv-stamp">
                    RECEIVED
                  </p>
                )}
                <dl className="tv-facts">
                  {facts.map(([k, v], i) => (
                    <div key={`${k}-${i}`}>
                      <dt>{k}</dt>
                      <dd className={cn(!v && "tv-no")}>{v || "Not added"}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="tv-card-foot">
                {!isGuest ? (
                  <PaperButton className="w-full" onClick={() => setOpen("leads")}>
                    Who leads this trip
                  </PaperButton>
                ) : rec.idReceived ? (
                  <PaperButton className="w-full" onClick={() => void save({ idReceived: false })}>
                    Mark as missing
                  </PaperButton>
                ) : (
                  <>
                    <div className="pp-acts">
                      <PaperButton tone="gold" icon="check" onClick={() => void received()}>
                        Received
                      </PaperButton>
                      <PaperButton icon="chat" onClick={() => void askId(member)} aria-label={said ? `${log.words(member.id, now)}. Ask ${member.name} again` : `Ask ${member.name} for their ${paper.one}`}>
                        {said ? "Ask again" : "Ask"}
                      </PaperButton>
                    </div>
                    {said && (
                      <p className="tv-asked" role="status">
                        {log.words(member.id, now)}.
                        {said !== "sent" && (
                          <button type="button" className="tv-lnk tv-said" onClick={() => log.mark(member.id, "sent")}>
                            I sent it
                          </button>
                        )}
                      </p>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>

          <div className="tv-under">
            {pay && (
              <section aria-label="Payment" className="pp-card p-4">
                <PersonPay memberId={member.id} />
              </section>
            )}
            <TravellerSafety memberId={member.id} />
            {!member.userId && (
              <button type="button" onClick={() => void sendInvite(trip, device, rec.phone, countries)} className="tv-night-link">
                {wa ? "Send the invite on WhatsApp" : shares ? "Send the invite" : "Copy the invite"}
              </button>
            )}
            {canLink && (
              <button type="button" onClick={() => setLinking(true)} className="tv-night-link">
                On your list under another name? Link them
              </button>
            )}
            <p className="tv-note">Only your agency and this trip&apos;s tour leaders can see this.{isGuest && " Orbit notes that an ID came in; don\u2019t type ID numbers here."}</p>
          </div>
        </div>
      </HeldUp>
      {editing && <EditSheet name={member.name} rec={rec} noCode={!!rec.phone && !wa} onSave={save} onClose={() => setEditing(false)} />}
      {open === "leads" && <TripLeaders onClose={() => setOpen(null)} />}
      {open === "pay" && <PaymentsSheet onClose={() => setOpen(null)} />}
      {open === "leaving" && (
        <Sheet open onClose={() => setOpen(null)} title={<SheetTitle>Remove {firstName(member.name)}?</SheetTitle>}>
          <p className="tv-p">
            {member.name} has paid {fmt(paid)}. Once they are removed, your payments no longer count it. If you give it back, write it in Payments first.{member.userId ? " They lose access right away." : ""}
          </p>
          <PaperButton tone="navy" icon="wallet" className="w-full" onClick={() => setOpen("pay")}>
            Open Payments
          </PaperButton>
          <div className="tv-menu">
            <MenuLine icon="trash" red onClick={() => void remove(true)}>
              Remove {firstName(member.name)} from this trip
            </MenuLine>
          </div>
        </Sheet>
      )}
      {linking && <LinkSheet joined={member} onClose={() => setLinking(false)} />}
    </>
  );
}

function EditSheet({ name: saved, rec, noCode, onSave, onClose }: { name: string; rec: TravellerRecord; /** There is a number, but its country can't be told */ noCode: boolean; onSave: (p: Partial<TravellerRecord>, name?: string) => Promise<unknown>; onClose: () => void }) {
  const [name, setName] = useState(saved);
  const [phone, setPhone] = useState(rec.phone);
  const [food, setFood] = useState(rec.food);
  const [emergency, setEmergency] = useState(rec.emergency);
  function submit(e: FormEvent) {
    e.preventDefault();
    void onSave({ phone: tidyPhone(phone), food: food.trim(), emergency: emergency.trim() }, name.trim().replace(/\s+/g, " ") || saved);
    onClose();
  }
  return (
    <Sheet
      open
      guard
      onClose={onClose}
      title={<SheetTitle>{saved}</SheetTitle>}
      footer={
        <PaperButton tone="navy" type="submit" form="traveller-edit" className="w-full">
          Save
        </PaperButton>
      }
    >
      <form id="traveller-edit" onSubmit={submit} className="space-y-4">
        <Field
          id="tr-phone"
          label="Mobile"
          type="tel"
          inputMode="tel"
          maxLength={24}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="With country code"
          autoFocus
          help={noCode ? "WhatsApp needs the country code to find this number. Put it in front, like +44." : undefined}
        />
        <Field id="tr-food" label="Food" maxLength={60} value={food} onChange={(e) => setFood(e.target.value)} placeholder="Veg, Jain, no nuts" />
        <Field id="tr-emergency" label="Emergency contact" maxLength={80} value={emergency} onChange={(e) => setEmergency(e.target.value)} placeholder="Name and number" />
        <Field id="tr-name" label="Full name" required maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} help="As it should read on the room list and in reminders." />
      </form>
    </Sheet>
  );
}
