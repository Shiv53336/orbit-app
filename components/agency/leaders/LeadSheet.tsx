"use client";

import { useMemo, useState, type ReactNode } from "react";
import { guests, travellers } from "@/lib/agency";
import { andList, clashWith, leadsOf, tripList, type CrewLeader, type TripLead } from "@/lib/crew";
import { tripPhase } from "@/lib/dates";
import { recordOf } from "@/lib/people";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Sheet } from "../../ui/Sheet";
import { PersonPicker } from "../People";
import { Call, Face, Glyph, SheetEnd, SheetTitle, Tick } from "../manage/bits";
import { useDevice } from "../share";
import { LEADER_CAN, canSend, firstName, inviteLeader, promote, saveLeads, sayYes, useCrew, type Crew } from "./actions";
import { LeaderForm } from "./LeaderForm";
import { useSamePerson } from "./SamePerson";

/** A big group: two leaders, each counting their own people */
const BIG = 30;

const STATE_NOTE: Record<TripLead["state"], string> = { leads: "Leads this trip", joined: "Joined, you still have to confirm", asked: "Asks to join, let them in first", waiting: "Waiting for them to join" };

/**
 * Who leads this trip: tick one or more from the agency's own list. Nothing is saved until Done, so a wrong tap
 * takes nobody's rights away. Someone new to the trip gets the invite from here.
 */
export function LeadSheet({ trip, user, crew: { crew, trips, saveCrew }, onAll, onClose }: { trip: Trip; user: AppUser; crew: Crew; /** Opens the page with all the leaders */ onAll?: () => void; onClose: () => void }) {
  const leads = useMemo(() => leadsOf(trip, crew), [trip, crew]);
  const me = trip.members.find((m) => m.userId === user.id);
  const self: CrewLeader = useMemo(() => ({ id: `u-${user.id}`, name: me?.name ?? user.name, phone: "", uid: user.id, at: 0 }), [me?.name, user.id, user.name]);
  const leadFor = (l: CrewLeader) => leads.find((x) => x.crew === l.id || (!!l.uid && x.uid === l.uid)) ?? null;
  const [on, setOn] = useState<string[]>(() => [...crew, self].filter((l) => leadFor(l)).map((l) => l.id));
  const [step, setStep] = useState<"pick" | "new" | "here" | "send" | "off">("pick");
  const [sending, setSending] = useState<CrewLeader[]>([]);
  const [sent, setSent] = useState<string[]>([]);
  const [here, setHere] = useState("");
  /** A picked leader who joined under a name nobody could guess: the owner points at their account */
  const [asWho, setAsWho] = useState<TripLead | null>(null);
  const [busy, setBusy] = useState(false);
  const same = useSamePerson();
  const device = useDevice();
  const sends = (l: Pick<CrewLeader, "phone">) => canSend(trip, l.phone, device);

  const picked = [...crew, self].filter((l) => on.includes(l.id) && !leadFor(l));
  const dropped = [...crew, self].filter((l) => !on.includes(l.id)).flatMap((l) => leadFor(l) ?? []);
  // Who on this trip could lead it and is on nobody's list yet: someone who joined as a traveller
  const others = travellers(trip).filter((m) => m.userId && !leads.some((l) => l.account?.id === m.id) && !crew.some((l) => l.uid === m.userId));
  /** Only those who lead it now: one who was invited and never joined has nothing to lose */
  const off = dropped.filter((d) => d.state === "leads" && d.uid !== user.id);
  const offNames = andList(off.map((d) => firstName(d.name)));

  /** Saves the ticks. The invite for one new leader goes with the same tap; for several each has a button. */
  async function save(list: CrewLeader[], how: "leave" | "stay", alsoCrew?: CrewLeader[]) {
    // A client may be called the same: ask before anyone stops being one
    const people = await same.ask(list.map((leader) => ({ trip, leader })));
    if (!people) return;
    setBusy(true);
    const done = await saveLeads(trip, list, dropped, { off: how, same: people[trip.id], crewing: { crew: alsoCrew ?? crew, saveCrew, added: !!alsoCrew } });
    setBusy(false);
    if (!done) return;
    const need = done.invite.filter((l) => l.id !== self.id);
    if (need.length === 1) {
      onClose();
      await inviteLeader(done.trip, need[0], device, done.told);
    } else if (need.length) {
      setSending(need);
      setStep("send");
    } else onClose();
  }
  const finish = () => (offNames ? setStep("off") : void save(picked, "stay"));

  if (same.sheet) return same.sheet;
  if (step === "new") return <LeaderForm crew={crew} forTrip={trip.name} sends={(phone) => sends({ phone })} onClose={() => setStep("pick")} onSave={(next, leader) => void save([...picked, leader], "stay", next)} />;

  if (step === "send")
    return (
      <Sheet open onClose={onClose} title={<SheetTitle>Send them the invite</SheetTitle>}>
        <div className="space-y-3.5">
          <p className="mg-say">Each one joins with it. Then you confirm them here with one tap.</p>
          <div className="pp-card mg-list">
            {sending.map((l) => (
              <div key={l.id} className="mg-p">
                <Face name={l.name} />
                <span className="mg-row-t">
                  <b>{l.name}</b>
                  <small>{l.phone || "No number saved"}</small>
                </span>
                <button
                  type="button"
                  className={`mg-do press ${sent.includes(l.id) ? "mg-do-ok" : "mg-do-navy"}`}
                  aria-label={`${sends(l) ? "Send" : "Copy"} the invite for ${l.name}`}
                  onClick={() => {
                    setSent((s) => [...s, l.id]);
                    void inviteLeader(trip, l, device);
                  }}
                >
                  {sent.includes(l.id) ? (sends(l) ? "Sent" : "Copied") : sends(l) ? "Send" : "Copy"}
                </button>
              </div>
            ))}
          </div>
          <PaperButton tone="navy" className="w-full" onClick={onClose}>
            Done
          </PaperButton>
        </div>
      </Sheet>
    );

  if (step === "off")
    return (
      <Sheet
        open
        onClose={() => setStep("pick")}
        title={
          <SheetTitle>
            {offNames} no longer {off.length > 1 ? "lead" : "leads"} this trip
          </SheetTitle>
        }
      >
        <div className="space-y-3.5">
          <p className="mg-say">Payments, phone numbers and roll call close for them now. Do they leave {trip.name} too? Off the trip they see nothing of it, and to come back they need the invite again.</p>
          <PaperButton tone="navy" className="w-full" loading={busy} onClick={() => void save(picked, "leave")}>
            Take them off the trip
          </PaperButton>
          <PaperButton className="w-full" disabled={busy} onClick={() => void save(picked, "stay")}>
            Keep them as a traveller
          </PaperButton>
        </div>
      </Sheet>
    );

  if (step === "here") {
    const m = others.find((x) => x.id === here);
    const who = asWho ? firstName(asWho.name) : "";
    const back = () => {
      setAsWho(null);
      setHere("");
      setStep("pick");
    };
    return (
      <Sheet open onClose={back} title={<SheetTitle>{asWho ? `Which one is ${who}?` : "Someone on this trip"}</SheetTitle>}>
        <div className="space-y-3.5">
          <p className="mg-say">They have joined already. {LEADER_CAN}</p>
          <PersonPicker people={others} value={here} onChange={setHere} label={asWho ? `The account of ${asWho.name}` : "Make a tour leader"} phoneOf={(x) => recordOf(trip, x.id).phone} />
          <SheetEnd>
            <PaperButton
              tone="navy"
              className="w-full"
              disabled={!m}
              onClick={() => {
                if (m && asWho) void sayYes(trip, { ...asWho, account: m, state: "joined" }, crew, saveCrew);
                else if (m) void promote(trip, m, crew, saveCrew, recordOf(trip, m.id).phone);
                onClose();
              }}
            >
              {m ? `Make ${firstName(m.name)} a leader` : "Pick a person"}
            </PaperButton>
          </SheetEnd>
        </div>
      </Sheet>
    );
  }

  const note = (l: CrewLeader): { text: string; sorry?: boolean } => {
    const at = leadFor(l);
    const clash = clashWith(l, trip, trips);
    if (clash) return { text: `Also on ${clash.name} then`, sorry: true };
    if (at) return { text: STATE_NOTE[at.state], sorry: at.state === "joined" || at.state === "asked" };
    const other = trips.filter((t) => t.id !== trip.id && leadsOf(t, crew).some((x) => x.crew === l.id || (!!l.uid && x.uid === l.uid)));
    return { text: other.length ? `Leads ${tripList(other.map((t) => t.name))}` : "Free" };
  };
  const need = picked.filter((l) => l.id !== self.id && !(l.uid && trip.members.some((m) => m.userId === l.uid)));
  const big = tripPhase(trip, new Date()).phase === "live" || guests(trip).length >= BIG;
  const toggle = (id: string) => setOn((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Sheet open onClose={onClose} guard={picked.length + dropped.length > 0} dirty={picked.length + dropped.length > 0} title={<SheetTitle>Who leads {trip.name}?</SheetTitle>}>
      <div className="space-y-3">
        <p className="mg-say">{big ? "For a big group, choose two. Each one can count their own bus." : "Choose one or more."}</p>
        <div className="pp-card mg-list">
          {crew.map((l) => {
            const n = note(l);
            return <Tick key={l.id} on={on.includes(l.id)} left={<Face name={l.name} />} title={l.name} note={n.text} sorry={n.sorry} onClick={() => toggle(l.id)} />;
          })}
          <Tick on={on.includes(self.id)} left={<Face name={self.name} />} title={self.name} note="You" onClick={() => toggle(self.id)} />
        </div>
        <div>
          {others.length > 0 &&
            leads
              .filter((l) => l.state === "waiting")
              .map((l) => (
                <TextRow
                  key={l.key}
                  onClick={() => {
                    setAsWho(l);
                    setStep("here");
                  }}
                >
                  <Glyph name="chat" /> {firstName(l.name)} joined under another name
                </TextRow>
              ))}
          {others.length > 0 && (
            <TextRow onClick={() => setStep("here")}>
              <Glyph name="userPlus" /> Someone already on this trip
            </TextRow>
          )}
          {onAll && (
            <TextRow onClick={onAll}>
              <Glyph name="flag" /> All tour leaders
            </TextRow>
          )}
        </div>
      </div>
      <SheetEnd>
        <div className="pp-acts">
          <PaperButton tone="navy" loading={busy} onClick={finish}>
            {need.length === 1 ? `Save, invite ${firstName(need[0].name)}` : need.length ? `Save, invite ${need.length}` : "Done"}
          </PaperButton>
          <PaperButton icon="plus" onClick={() => setStep("new")}>
            New leader
          </PaperButton>
        </div>
      </SheetEnd>
    </Sheet>
  );
}

function TextRow({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mg-o press">
      {children}
    </button>
  );
}

/** For a tour leader of the trip: who else leads it, and their numbers. Choosing is the agency's. */
function LeadsList({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const leads = leadsOf(trip);
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Who leads {trip.name}</SheetTitle>}>
      <div className="space-y-3">
        <div className="pp-card mg-list">
          {leads.map((l) => (
            <div key={l.key} className="mg-p">
              <Face name={l.name} />
              <span className="mg-row-t">
                <b>{l.name}</b>
                <small>{l.state === "leads" ? "Tour leader" : l.state === "joined" ? `Joined, ${trip.agency?.name ?? "the agency"} still has to confirm` : "Not joined yet"}</small>
              </span>
              <Call phone={l.member ? recordOf(trip, l.member.id).phone : ""} who={l.name} label="Call" />
            </div>
          ))}
          {!leads.length && <p className="mg-p mg-say">Nobody yet.</p>}
        </div>
        <p className="mg-hint">{trip.agency?.name ?? "The agency"} chooses who leads.</p>
      </div>
    </Sheet>
  );
}

/** "Who leads this trip?" for the trip on screen: the agency chooses, a tour leader sees who else leads. */
export function TripLeaders({ onAll, onClose }: { onAll?: () => void; onClose: () => void }) {
  const { trip, user } = useTripData();
  return trip.agency?.ownerId === user.id ? <ChooseLeaders onAll={onAll} onClose={onClose} /> : <LeadsList trip={trip} onClose={onClose} />;
}

function ChooseLeaders({ onAll, onClose }: { onAll?: () => void; onClose: () => void }) {
  const { trip, user } = useTripData();
  const crew = useCrew(user);
  return crew.loading ? null : <LeadSheet trip={trip} user={user} crew={crew} onAll={onAll} onClose={onClose} />;
}
