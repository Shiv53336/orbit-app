"use client";

import { useRef, useState, type FormEvent } from "react";
import { canEditPlan, canManage, fmtAgo, guests } from "@/lib/agency";
import { leadsOf } from "@/lib/crew";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { greetName, NAME_MAX } from "@/lib/names";
import { repo } from "@/lib/repo";
import { nextColor } from "@/lib/repo/local";
import { blockUser, unblockUser, useBlocked } from "@/lib/safety";
import type { JoinRequest, Member, Trip } from "@/lib/types";
import { removeTraveller } from "../../agency/removal";
import { PaperButton } from "../../paper";
import { ReportSheet, type ReportTarget } from "../../safety/ReportSheet";
import { confirmAction } from "../../ui/Confirm";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { resetInvite } from "../actions";
import { radioKeys } from "../expenses/parts";
import { useTripData } from "../TripContext";
import { Face, FaceSign, InfoRow, OptRow, SheetTitle } from "./rows";

/** Everyone who asked to join, the oldest first, each with a yes and a no. */
export function JoinRequests() {
  const { trip, isOwner } = useTripData();
  const list = [...(trip.joinRequests ?? [])].sort((a, b) => a.requestedAt - b.requestedAt);
  if (!isOwner || !list.length) return null;
  return (
    <section aria-label={list.length === 1 ? "Someone wants to join" : `${list.length} people want to join`}>
      {list.map((r) => (
        <Ask key={r.userId} trip={trip} ask={r} />
      ))}
    </section>
  );
}

function Ask({ trip, ask }: { trip: Trip; ask: JoinRequest }) {
  const now = useNow(60_000);
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const answer = async (yes: boolean) => {
    setBusy(yes ? "yes" : "no");
    try {
      if (yes) await repo().approveJoinRequest(trip.id, ask.userId);
      else await repo().removeJoinRequest(trip.id, ask.userId);
      toast(yes ? `${ask.name} joined the trip` : `${ask.name} was not let in`);
    } catch (e) {
      toastError(`Couldn't ${yes ? "let them in" : "say no"}: ${(e as Error).message}`);
      setBusy(null);
    }
  };
  const ago = fmtAgo(ask.requestedAt, now.getTime());
  return (
    <div className="in-ask pp-card">
      <div className="in-ask-who">
        <Face member={{ name: ask.name, color: "violet" }} />
        <span>
          <b>{ask.name} wants to join</b>
          <small>Used your code {ago === "Just now" ? "just now" : ago === "Yesterday" ? "yesterday" : / ago$/.test(ago) ? ago : `on ${ago}`}</small>
          <small>{ask.email ?? "Profile on this device"}</small>
        </span>
      </div>
      <div className="pp-acts">
        <PaperButton tone="gold" loading={busy === "yes"} disabled={!!busy} aria-label={`Let ${ask.name} in`} onClick={() => void answer(true)}>
          Let them in
        </PaperButton>
        <PaperButton loading={busy === "no"} disabled={!!busy} aria-label={`No, don't let ${ask.name} in`} onClick={() => void answer(false)}>
          No
        </PaperButton>
      </div>
    </div>
  );
}

/** What someone may do on this trip, in a few words */
export function roleOf(trip: Trip, m: Member, hidden: boolean): string {
  if (hidden) return "Hidden by you";
  if (m.role === "owner") return "Runs the trip";
  // Picked by the agency to lead, but not a leader yet
  if (trip.agency?.toLead?.some((x) => x.member === m.id) && !(m.userId && canManage(trip, m.userId))) return m.userId ? "Picked as tour leader" : "Tour leader, not joined yet";
  if (!m.userId) return "Not joined yet";
  if (trip.agency && canManage(trip, m.userId)) return "Tour leader";
  return canEditPlan(trip, m.userId) ? "Can edit" : trip.agency ? "Can look at the plan" : "Can only look";
}

/** A long list is folded to this many, with a row to see the rest */
const SHOWN = 8;

/** Who is going. Tapping someone shows what can be done about them; the last row adds a name without an account. */
export function Travellers({ onInvite }: { onInvite: () => void }) {
  const data = useTripData();
  const { trip, me, user, isOwner, photos, expenses, payments } = data;
  const blocked = useBlocked(user.id);
  const [all, setAll] = useState(false);
  const [one, setOne] = useState<Member | null>(null);
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Member | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  // As it is by the time a question is answered: somebody may have joined meanwhile
  const latest = useRef(trip);
  latest.current = trip;

  // One count everywhere: on an agency trip its clients, with the leaders beside them and not among them
  const n = trip.agency ? guests(trip).length : trip.members.length;
  const leaders = leadsOf(trip).length;
  const people = `${n} ${n === 1 ? "traveller" : "travellers"}`;
  // You first, then as the list stands
  const list = [...trip.members].sort((a, b) => Number(b.id === me.id) - Number(a.id === me.id));
  const shown = all || list.length <= SHOWN + 1 ? list : list.slice(0, SHOWN);
  const hidden = (m: Member) => !!m.userId && blocked.includes(m.userId);

  const referenced = (id: string) =>
    expenses.some((e) => e.paidBy === id || e.splitAmong.includes(id)) || payments.some((p) => p.from === id || p.to === id) || photos.some((p) => p.uploaderMemberId === id);

  async function remove(m: Member) {
    // On an agency's list the name itself is counted: at roll call, in payments and rooms
    if (trip.agency) return void (await removeTraveller(data, m));
    if (!m.userId) {
      if (referenced(m.id)) return toast(`${m.name} has expenses, payments or photos here, so they can't be removed`);
      if (!(await confirmAction({ title: `Remove ${m.name}?`, message: "They'll no longer appear in splits for this trip.", confirmLabel: "Remove", danger: true }))) return;
      if (latest.current.members.some((x) => x.id === m.id && x.userId)) return toast(`${m.name} has just joined, so they are still on the trip`);
      try {
        await repo().updateTrip(trip.id, { members: trip.members.filter((x) => x.id !== m.id) }, trip);
        toast(`${m.name} was removed`);
      } catch (e) {
        toastError(`Couldn't remove ${m.name}: ${(e as Error).message}`);
      }
      return;
    }
    if (!(await confirmAction({ title: `Remove ${m.name} from this trip?`, message: "They lose access right away. Their name stays on old expenses and photos.", confirmLabel: "Remove", danger: true }))) return;
    try {
      await repo().removeMember(trip.id, m.userId);
      toast(`${m.name} was removed from ${trip.name}`);
      // They still have the old link, which would let them straight back in
      if ((trip.joinPolicy ?? "open") !== "approval") await resetInvite(trip, { title: "Get a new code too?", message: `${m.name} can join again with the old one. People already on the trip stay.` });
    } catch (e) {
      toastError(`Couldn't remove ${m.name}: ${(e as Error).message}`);
    }
  }

  /** On a friends' trip whoever runs it says who may change the plan. Kept on the trip, so everyone's app goes by it. */
  async function mayEdit(m: Member, edit: boolean) {
    const rest = (trip.lookers ?? []).filter((id) => id !== m.userId);
    try {
      await repo().updateTrip(trip.id, { lookers: edit ? rest : [...rest, m.userId!] }, trip);
      toast(edit ? `${greetName(m.name)} can edit the trip now` : `${greetName(m.name)} can only look at the plan now`);
    } catch (e) {
      toastError(`Couldn't change that: ${(e as Error).message}`);
    }
  }

  async function letRun(m: Member) {
    const them = greetName(m.name);
    if (!(await confirmAction({ title: `Let ${them} run the trip?`, message: `${them} can then change its name and dates, let people in, remove them and delete the trip. You stay on it as a traveller. Only ${them} can give it back to you.`, confirmLabel: `Let ${them} run it` }))) return;
    try {
      await repo().handOverTrip(trip.id, m.userId!);
      toast(`${them} runs the trip now`);
    } catch (e) {
      toastError(`Couldn't hand the trip over: ${(e as Error).message}`);
    }
  }

  const then = (run: () => void) => () => {
    setOne(null);
    run();
  };
  const name = one ? greetName(one.name) : "";

  return (
    <section aria-labelledby="in-people">
      <h2 id="in-people" className="in-head">
        {people}
      </h2>
      <div className="in-box pp-card">
        {shown.map((m) => {
          // Yourself, and a name nobody has joined as when you don't run the trip: nothing to do there
          const can = m.id !== me.id && (!!m.userId || isOwner);
          return <InfoRow key={m.id} face={<Face member={m} />} title={m.id === me.id ? "You" : m.name} sub={roleOf(trip, m, hidden(m))} onClick={can ? () => setOne(m) : undefined} />;
        })}
        {shown.length < list.length && <InfoRow face={<FaceSign icon="users" />} title={trip.agency ? "See everyone" : `See all ${list.length}`} sub={trip.agency ? `${people}${leaders ? `, ${leaders} tour ${leaders === 1 ? "leader" : "leaders"}` : ""}` : `${list.length - shown.length} more`} onClick={() => setAll(true)} />}
        {/* An agency's list is kept by the people who run the trip; the server refuses anyone else's change to it */}
        {canEditPlan(trip, user.id) && <InfoRow face={<FaceSign icon="plus" />} title="Add a name" sub="Someone who doesn't use Orbit" onClick={() => setAdding(true)} />}
      </div>

      <Sheet open={!!one} onClose={() => setOne(null)} title={<SheetTitle sub={one ? roleOf(trip, one, hidden(one)) : undefined}>{one?.name}</SheetTitle>}>
        {one?.userId && isOwner && !trip.agency && (
          <div className="mb-2">
            <p id="in-can" className="in-lab">
              What {name} can do
            </p>
            <div className="in-seg" role="radiogroup" aria-labelledby="in-can" onKeyDown={radioKeys}>
              {[true, false].map((edit) => {
                const on = canEditPlan(trip, one.userId!) === edit;
                return (
                  <button key={String(edit)} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => !on && void mayEdit(one, edit)}>
                    {edit ? "Edit the trip" : "Only look"}
                  </button>
                );
              })}
            </div>
            <p className="pp-note mt-2">{canEditPlan(trip, one.userId) ? "Stops, days, photos, expenses and to-do." : "Sees the plan and can't change it. Photos, expenses and to-do stay open to them."}</p>
          </div>
        )}
        {one && (
          <div className="in-opts">
            {one.userId && isOwner && !trip.agency && <OptRow icon="check" title={`Let ${name} run the trip`} sub="You stay on it as a traveller" onClick={then(() => void letRun(one))} />}
            {!one.userId && <OptRow icon="share" title={`Invite ${name}`} sub="They join with the code and take this name" onClick={then(onInvite)} />}
            {!one.userId && isOwner && <OptRow icon="pencil" title="Change the name" sub="Expenses and lists follow" onClick={then(() => setRenaming(one))} />}
            {one.userId &&
              (hidden(one) ? (
                <OptRow icon="image" title={`Show ${name}'s photos and files again`} onClick={then(() => (unblockUser(user.id, one.userId!), toast(`${name}'s photos and files are back`)))} />
              ) : (
                <OptRow icon="lock" title={`Hide ${name}'s photos and files`} sub="Only for you. They aren't told." onClick={then(() => (blockUser(user.id, one.userId!), toast(`You won't see ${name}'s photos and files`)))} />
              ))}
            {one.userId && <OptRow icon="flag" title={`Report ${name}`} onClick={then(() => setReport({ kind: "member", tripId: trip.id, targetId: one.userId!, targetUserId: one.userId, targetName: one.name, summary: one.name, title: `Report ${one.name}` }))} />}
            {isOwner && <OptRow icon="trash" title="Remove from trip" red onClick={then(() => void remove(one))} />}
          </div>
        )}
      </Sheet>
      {adding && <NameSheet onClose={() => setAdding(false)} />}
      {renaming && <NameSheet member={renaming} onClose={() => setRenaming(null)} />}
      {report && <ReportSheet target={report} onClose={() => setReport(null)} />}
    </section>
  );
}

/** A name on the list with no account behind it: a new one, or `member`'s, put right. Bills and lists point at the person, not at the words, so they follow. */
function NameSheet({ member, onClose }: { member?: Member; onClose: () => void }) {
  const { trip } = useTripData();
  const [name, setName] = useState(member?.name ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const next = name.trim();
    if (!next) return setError("Type a name first.");
    if (next === member?.name) return onClose();
    if (trip.members.some((m) => m.id !== member?.id && m.name.toLowerCase() === next.toLowerCase())) return setError(`${next} is already in this trip.`);
    setBusy(true);
    try {
      const members = member ? trip.members.map((m) => (m.id === member.id ? { ...m, name: next } : m)) : [...trip.members, { id: newId(), name: next, color: nextColor(trip.members), userId: null, role: "member" as const }];
      await repo().updateTrip(trip.id, { members }, trip);
      toast(member ? `${member.name} is ${next} now` : `Added ${next}. They can take this name with the invite code`);
      onClose();
    } catch (err) {
      setBusy(false);
      toastError(`Couldn't ${member ? "change the name" : `add ${next}`}: ${(err as Error).message}`);
    }
  }
  return (
    <Sheet open onClose={onClose} guard={!!member} title={<SheetTitle>{member ? "Change the name" : "Add a name"}</SheetTitle>}>
      <form onSubmit={save} className="space-y-3.5">
        {!member && <p className="in-p">For splitting costs with someone who doesn&apos;t use Orbit. If they join later, the name becomes theirs.</p>}
        <input
          autoFocus
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          maxLength={NAME_MAX}
          placeholder="Name"
          aria-label={member ? "Their name" : "Name of someone to add"}
          aria-invalid={!!error}
          aria-describedby={error ? "in-name-err" : undefined}
          className="in-field"
        />
        {error && (
          <p id="in-name-err" role="alert" className="in-err">
            {error}
          </p>
        )}
        <PaperButton type="submit" tone="navy" loading={busy} className="in-full">
          {member ? "Save" : "Add"}
        </PaperButton>
      </form>
    </Sheet>
  );
}
