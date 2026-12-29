"use client";

import { useMemo, useState } from "react";
import { useAgencyState } from "@/lib/agency";
import { andList, clashWith, crewState, leadOn, leadsOf, overlap, type CrewLeader, type TripLead } from "@/lib/crew";
import { fmtSpan, hasDates, tripPhase, tripSpan } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import type { AppUser, Trip } from "@/lib/types";
import { PageAction, PaperButton, PaperPage, Ticket, TripThumb, type TripPicture } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { Chev, Face, Glyph, SheetEnd, SheetTitle, Tick, drawing, many } from "../manage/bits";
import { LEADER_CAN, canSend, firstName, inviteLeader, saveLeads, useCrew, type Told } from "./actions";
import { ConfirmButtons, askWho, whoCame } from "./ConfirmLeader";
import { LeaderBadge } from "./LeaderBadge";
import { LeaderForm } from "./LeaderForm";
import { LeadSheet } from "./LeadSheet";
import { useSamePerson } from "./SamePerson";
import { useDevice } from "../share";

const HILLS: TripPicture = { sources: ["/art/hills.jpg"], photo: false };
const span = tripSpan;

/**
 * The agency's tour leaders: one list for all its trips. The ticket says what is missing (an account to confirm, a
 * trip nobody leads, a leader on two trips at once), and under it the leaders or the trips. Opened over a trip or
 * over the agency's Home: it reads the agency's own trips itself.
 */
export function LeadersPage({ user, onClose, backLabel = "Back" }: { user: AppUser; onClose: () => void; backLabel?: string }) {
  const crewing = useCrew(user);
  const { crew, trips, saveCrew, loading } = crewing;
  const { agency } = useAgencyState(user.id);
  const [tab, setTab] = useState<"who" | "trips">("who");
  const [choosing, setChoosing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [forLeader, setForLeader] = useState<string | null>(null);
  const now = useNow(60_000);
  const name = agency?.name ?? trips[0]?.agency?.name ?? "Your agency";
  const state = useMemo(() => crewState(trips, crew), [trips, crew]);
  const none = !crew.length;
  const n = crew.length;
  const choose = trips.find((t) => t.id === choosing) ?? null;
  const open = crew.find((l) => l.id === openId) ?? null;
  const tripsFor = crew.find((l) => l.id === forLeader) ?? null;

  return (
    <>
      <PaperPage
        className="ag-page"
        title="Tour leaders"
        onClose={onClose}
        backLabel={backLabel}
        picture={HILLS}
        pill={name}
        heading={none ? "Tour leaders" : many(n, "tour leader")}
        sub={none ? "The people who travel with your groups" : trips.length ? `For ${many(trips.length, "trip")}` : "No trips coming up"}
        action={
          none ? undefined : (
            <PageAction onClick={() => setAdding(true)} label="Add a tour leader">
              Add
            </PageAction>
          )
        }
      >
        <LeadersTicket loading={loading} user={user} crewing={crewing} state={state} onAdd={() => setAdding(true)} onChoose={setChoosing} />
        {!none && (
          <>
            <div className="mg-tabs">
              <div className="pp-tabs" role="group" aria-label="What to show">
                <button type="button" aria-pressed={tab === "who"} onClick={() => setTab("who")}>
                  Leaders, {n}
                </button>
                <button type="button" aria-pressed={tab === "trips"} onClick={() => setTab("trips")}>
                  Trips, {trips.length}
                </button>
              </div>
            </div>
            <div className="pp-card mg-box">
              {tab === "who"
                ? crew.map((l) => {
                    const doing = whatNow(l, trips, crew, now);
                    return (
                      <button key={l.id} type="button" onClick={() => setOpenId(l.id)} className="mg-row press">
                        <Face name={l.name} big />
                        <span className="mg-row-t">
                          <b>{l.name}</b>
                          <small className={doing.sorry ? "mg-sorry" : undefined}>{doing.text}</small>
                        </span>
                        {doing.pill ? <span className={`mg-pill mg-${doing.tone}`}>{doing.pill}</span> : <Chev />}
                      </button>
                    );
                  })
                : trips.map((t) => {
                    const leads = leadsOf(t, crew);
                    const toDo = leads.filter((l) => l.state === "joined" || l.state === "asked").length;
                    return (
                      <button key={t.id} type="button" onClick={() => setChoosing(t.id)} className="mg-row press">
                        <span className="mg-row-pic" aria-hidden>
                          <TripThumb trip={t} className="w-full h-full" />
                        </span>
                        <span className="mg-row-t">
                          <b>{t.name}</b>
                          <small>{leads.length ? andList(leads.map((l) => firstName(l.name))) : span(t)}</small>
                        </span>
                        {!leads.length ? <span className="mg-pill mg-warn">No leader</span> : toDo ? <span className="mg-pill mg-info">To confirm</span> : <Chev />}
                      </button>
                    );
                  })}
              {tab === "trips" && !trips.length && <p className="mg-p mg-say">No trips coming up.</p>}
            </div>
          </>
        )}
        <p className="mg-foot">Each leader sees only the trips you choose.</p>
      </PaperPage>

      {open && <LeaderBadge leader={open} crewing={crewing} user={user} agency={{ name, logo: agency?.logo }} onTrips={() => setForLeader(open.id)} onClose={() => setOpenId(null)} />}
      {tripsFor && <TripsSheet leader={tripsFor} crewing={crewing} onClose={() => setForLeader(null)} />}
      {adding && (
        <LeaderForm
          crew={crew}
          onClose={() => setAdding(false)}
          onSave={(next, leader) => {
            // It has said why not: what was typed stays on screen
            if (!saveCrew(next)) return;
            setAdding(false);
            // The invite is for a trip, so the next question is which ones
            if (trips.length) setForLeader(leader.id);
          }}
        />
      )}
      {choose && <LeadSheet trip={choose} user={user} crew={crewing} onClose={() => setChoosing(null)} />}
    </>
  );
}

/** What a leader is doing, in a line: the trip they are on, the next one, or that they wait for something */
function whatNow(l: CrewLeader, trips: Trip[], crew: CrewLeader[], now: Date): { text: string; pill?: string; tone?: "good" | "warn" | "info"; sorry?: boolean } {
  const mine = trips.flatMap((t) => {
    const lead = leadOn(t, l, crew);
    return lead ? [{ t, lead }] : [];
  });
  if (!mine.length) return { text: "No trip yet" };
  const confirm = mine.find((x) => x.lead.state === "joined" || x.lead.state === "asked");
  if (confirm) return { text: `${confirm.lead.state === "asked" ? "Asks to join" : "Joined"} ${confirm.t.name}`, pill: "To confirm", tone: "info" };
  const clash = mine.map((x) => ({ a: x.t, b: clashWith(l, x.t, trips) })).find((x) => x.b);
  if (clash) return { text: `${clash.a.name} and ${clash.b!.name} on the same days`, sorry: true };
  const { t, lead } = mine[0];
  const live = tripPhase(t, now).phase === "live";
  const text = live ? t.name : `${t.name}, ${hasDates(t) ? fmtSpan(t.startDate, t.startDate) : "no dates yet"}`;
  if (lead.state === "waiting") return { text, pill: "Invited", tone: "warn" };
  return live ? { text, pill: "On a trip", tone: "good" } : { text };
}

/** The ticket: the one thing about the leaders that needs the agency now. */
function LeadersTicket({
  loading,
  user,
  crewing,
  state,
  onAdd,
  onChoose,
}: {
  loading: boolean;
  user: AppUser;
  crewing: ReturnType<typeof useCrew>;
  state: ReturnType<typeof crewState<Trip>>;
  onAdd: () => void;
  onChoose: (tripId: string) => void;
}) {
  const { crew, trips } = crewing;
  const ask = state.confirm[0];
  const gap = state.without[0];
  if (!crew.length)
    return (
      <Ticket
        label="Your first tour leader"
        stub={
          <PaperButton tone="gold" className="w-full" onClick={onAdd}>
            <Glyph name="userPlus" />
            Add the first one
          </PaperButton>
        }
      >
        <div className="mg-side">
          <div>
            <h2 className="pp-tk-title">Who leads your trips?</h2>
            <p className="pp-note">Add as many as you need.</p>
          </div>
          <span className="mg-pic84" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={drawing("m-lead")} alt="" />
          </span>
        </div>
      </Ticket>
    );
  if (loading)
    return (
      <Ticket label="Tour leaders">
        <div className="h-[54px]" aria-hidden />
      </Ticket>
    );
  if (ask) return <AskTicket key={`${ask.trip.id}:${ask.lead.key}`} trip={ask.trip} lead={ask.lead} crewing={crewing} />;
  if (gap)
    return (
      <Ticket
        live
        label="A trip with no leader"
        stub={
          <div className="pp-acts">
            <PaperButton tone="gold" onClick={() => onChoose(gap.id)}>
              <Glyph name="flag" />
              Choose
            </PaperButton>
            <PaperButton icon="plus" onClick={onAdd}>
              Add leader
            </PaperButton>
          </div>
        }
      >
        <div className="mg-side">
          <div>
            <h2 className="pp-tk-title">{gap.name} has no leader</h2>
            <p className="pp-note">
              {span(gap)}
              {state.without.length > 1 ? `, and ${many(state.without.length - 1, "more trip", "more trips")}` : ""}
            </p>
          </div>
          <TripThumb trip={gap} className="mg-pic84" />
        </div>
      </Ticket>
    );
  if (state.clash) {
    const { leader, a, b } = state.clash;
    return (
      <Ticket
        live
        label="Two trips at once"
        stub={
          <div className="pp-acts">
            <PaperButton tone="gold" onClick={() => onChoose(b.id)}>
              <Glyph name="flag" />
              Change {b.name}
            </PaperButton>
            <PaperButton onClick={() => onChoose(a.id)}>Change {a.name}</PaperButton>
          </div>
        }
      >
        <div className="mg-side">
          <div>
            <h2 className="pp-tk-title">{firstName(leader.name)} is on two trips at once</h2>
            <p className="pp-note">
              {a.name}, {span(a)}. {b.name}, {span(b)}.
            </p>
          </div>
        </div>
      </Ticket>
    );
  }
  return (
    <Ticket
      live
      label="Every trip has a leader"
      stub={
        <PaperButton tone="gold" className="w-full" onClick={onAdd}>
          <Glyph name="userPlus" />
          Add tour leader
        </PaperButton>
      }
    >
      <div className="mg-side">
        <span className="mg-okring" aria-hidden>
          <Icon name="check" className="w-7 h-7" strokeWidth={2.6} />
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="pp-tk-title">{trips.length ? "Every trip has a leader" : "Your leaders are ready"}</h2>
          <p className="pp-note">
            {trips.length ? `${many(trips.length, "trip")}, ${many(crew.length, "leader")}.` : "Choose who leads when you make the next trip."}
            {state.waiting ? ` ${state.waiting === 1 ? "1 invite is" : `${state.waiting} invites are`} still waiting.` : ""}
          </p>
        </div>
      </div>
    </Ticket>
  );
}

function AskTicket({ trip, lead, crewing }: { trip: Trip; lead: TripLead; crewing: ReturnType<typeof useCrew> }) {
  return (
    <Ticket live label={`${lead.name} joined`} stub={<ConfirmButtons trip={trip} lead={lead} crew={crewing} />}>
      <div className="mg-side">
        <div>
          <h2 className="pp-tk-title">{whoCame(lead)}</h2>
          <p className="pp-note">
            {trip.name}. {askWho(lead)}
          </p>
          <p className="pp-note">{LEADER_CAN}</p>
        </div>
        <Face name={lead.name} big />
      </div>
    </Ticket>
  );
}

/** The trips one leader leads: tick them. Each new one is an invite of its own, because each trip has its own link. */
function TripsSheet({ leader, crewing, onClose }: { leader: CrewLeader; crewing: ReturnType<typeof useCrew>; onClose: () => void }) {
  const { crew, trips } = crewing;
  const same = useSamePerson();
  const [on, setOn] = useState<string[]>(() => trips.filter((t) => leadOn(t, leader, crew)).map((t) => t.id));
  const [asked, setAsked] = useState<{ trip: Trip }[] | null>(null);
  const [off, setOff] = useState(false);
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const now = useNow(60_000);
  const device = useDevice();
  const first = firstName(leader.name);
  const sends = !!trips[0] && canSend(trips[0], leader.phone, device);
  const add = trips.filter((t) => on.includes(t.id) && !leadOn(t, leader, crew));
  const drop = trips.filter((t) => !on.includes(t.id) && leadOn(t, leader, crew));
  const losing = drop.filter((t) => leadOn(t, leader, crew)?.state === "leads");
  const need = add.filter((t) => !(leader.uid && t.members.some((m) => m.userId === leader.uid)));

  async function save(leave: "leave" | "stay") {
    // A client on one of them may be called the same: ask before anyone stops being one
    const people = await same.ask(add.map((trip) => ({ trip, leader })));
    if (!people) return;
    setBusy(true);
    const invites: { trip: Trip }[] = [];
    let told: Told | undefined;
    let list = crew;
    for (const t of [...add, ...drop]) {
      const lead = leadOn(t, leader, crew);
      const done = await saveLeads(t, add.includes(t) ? [leader] : [], !add.includes(t) && lead ? [lead] : [], { off: leave, same: people[t.id], crewing: { ...crewing, crew: list } });
      if (done) list = done.crew;
      if (done?.invite.length) invites.push({ trip: done.trip });
      // The note that is on the screen, with its Undo: a copied invite is said in it, not over it
      told = done?.told ?? told;
    }
    setBusy(false);
    if (invites.length === 1) {
      onClose();
      await inviteLeader(invites[0].trip, leader, device, told);
    } else if (invites.length) setAsked(invites);
    else onClose();
  }

  if (same.sheet) return same.sheet;
  if (asked)
    return (
      <Sheet open onClose={onClose} title={<SheetTitle>Send {first} the invites</SheetTitle>}>
        <div className="space-y-3.5">
          <p className="mg-say">Each trip has its own invite.</p>
          <div className="pp-card mg-list">
            {asked.map(({ trip }) => (
              <div key={trip.id} className="mg-p">
                <TripThumb trip={trip} />
                <span className="mg-row-t">
                  <b>{trip.name}</b>
                  <small>{span(trip)}</small>
                </span>
                <button
                  type="button"
                  className={`mg-do press ${sent.includes(trip.id) ? "mg-do-ok" : "mg-do-navy"}`}
                  aria-label={`${sends ? "Send" : "Copy"} the invite to ${trip.name}`}
                  onClick={() => {
                    setSent((s) => [...s, trip.id]);
                    void inviteLeader(trip, leader, device);
                  }}
                >
                  {sent.includes(trip.id) ? (sends ? "Sent" : "Copied") : sends ? "Send" : "Copy"}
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
  if (off)
    return (
      <Sheet
        open
        onClose={() => setOff(false)}
        title={
          <SheetTitle>
            {first} no longer leads {andList(losing.map((t) => t.name))}
          </SheetTitle>
        }
      >
        <div className="space-y-3.5">
          <p className="mg-say">Payments, phone numbers and roll call close for {first} there now. Off the trip they see nothing of it, and to come back they need the invite again.</p>
          <PaperButton tone="navy" className="w-full" loading={busy} onClick={() => void save("leave")}>
            Take {first} off the trip
          </PaperButton>
          <PaperButton className="w-full" disabled={busy} onClick={() => void save("stay")}>
            Keep as a traveller
          </PaperButton>
        </div>
      </Sheet>
    );
  return (
    <Sheet open onClose={onClose} guard={add.length + drop.length > 0} dirty={add.length + drop.length > 0} title={<SheetTitle>Trips for {first}</SheetTitle>}>
      <div className="pp-card mg-list">
        {trips.map((t) => {
          const lead = leadOn(t, leader, crew);
          const ticked = trips.find((x) => x.id !== t.id && on.includes(x.id) && overlap(x, t));
          const text = ticked
            ? `Same days as ${ticked.name}`
            : lead?.state === "waiting"
              ? "Waiting for them to join"
              : lead?.state === "asked"
              ? "Asks to join, let them in first"
              : lead && lead.state !== "leads"
                ? "Joined, you still have to confirm"
                : tripPhase(t, now).phase === "live"
                  ? "On now"
                  : span(t);
          return (
            <Tick
              key={t.id}
              on={on.includes(t.id)}
              left={<TripThumb trip={t} className="w-11 h-11" />}
              title={t.name}
              note={text}
              sorry={!!ticked}
              onClick={() => setOn((s) => (s.includes(t.id) ? s.filter((x) => x !== t.id) : [...s, t.id]))}
            />
          );
        })}
        {!trips.length && <p className="mg-p mg-say">No trips coming up. Make one, then choose {first} for it.</p>}
      </div>
      <SheetEnd>
        <PaperButton tone="navy" className="w-full" loading={busy} onClick={() => (losing.length ? setOff(true) : add.length || drop.length ? void save("stay") : onClose())}>
          {need.length ? (sends ? "Save and send the invite" : "Save and copy the invite") : "Done"}
        </PaperButton>
      </SheetEnd>
    </Sheet>
  );
}
