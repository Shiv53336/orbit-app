"use client";

/** Sending tickets that were kept back, and who has one: the two sheets behind the wallet. */
import { useState } from "react";
import { guests } from "@/lib/agency";
import { lacking, type TicketSet } from "@/lib/groups/ticketSets";
import { twinNotes } from "@/lib/groups/twins";
import { recordOf } from "@/lib/people";
import type { Member } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { firstName } from "../kit";
import { sendInvite, useDevice, useDialCountries } from "../share";
import { FIRST_ROWS, Face, SheetTitle, SoftButton, many, nameLine } from "./parts";
import { quietNote, readerWords, readersOf, sendDocs, useStopTimes } from "./tickets";

/** Who gets it now and who gets it later, said once before anything is sent. Each ticket can be kept back. */
export function SendSheet({ sets, onClose }: { sets: TicketSet[]; onClose: () => void }) {
  const { trip } = useTripData();
  const when = useStopTimes(trip);
  const [kept, setKept] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const going = sets.filter((s) => !kept.includes(s.id));
  const group = going.some((s) => s.who === "all");
  const readers = group ? guests(trip) : trip.members.filter((m) => going.some((s) => s.for.includes(m.id)));
  const now = readers.filter((m) => m.userId).length;
  const later = readers.length - now;
  const it = going.length === 1 && going[0].docs.length === 1 ? "it" : "them";
  const to = !readers.length ? "everyone" : readers.length === 1 ? firstName(readers[0].name) : readerWords(readers, trip);
  const quiet = quietNote(
    going.flatMap((s) => s.docs),
    trip,
  );

  async function send() {
    setBusy(true);
    try {
      const undo = await sendDocs(
        trip,
        going.flatMap((s) => s.docs),
      );
      toast(readers.length ? `Sent to ${to}` : "Everyone who joins will get it", {
        label: "Undo",
        run: () =>
          void undo().then(
            () => toast("Taken back. Only you can see them now."),
            (e: Error) => toastError(e.message || "Couldn't take them all back"),
          ),
      });
      onClose();
    } catch (e) {
      toastError((e as Error).message || "Couldn't send. Try again.");
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>{sets.length === 1 ? `Send ${sets[0].title}` : `Send ${many(going.length, "ticket")}`}</SheetTitle>}
      footer={
        <PaperButton tone="navy" icon="send" className="w-full" disabled={!going.length} loading={busy} onClick={() => void send()}>
          Send to {to}
        </PaperButton>
      }
    >
      {sets.length > 1 && (
        <div className="tx-lines" role="group" aria-label="Tickets to send">
          {sets.map((s) => {
            const on = !kept.includes(s.id);
            return (
              <button key={s.id} type="button" role="checkbox" aria-checked={on} onClick={() => setKept(on ? [...kept, s.id] : kept.filter((id) => id !== s.id))}>
                <i className="tx-tick" aria-hidden>
                  <Icon name="check" className="w-4 h-4" strokeWidth={3} />
                </i>
                <span>{s.title}</span>
                <b>{s.who === "one" ? firstName(readersOf(s, trip)[0]?.name ?? "") : when(s.stopId).day}</b>
              </button>
            );
          })}
        </div>
      )}
      <p className="tv-p">
        {!going.length
          ? "Tick what to send. The rest stays with you."
          : !readers.length
            ? "Everyone who joins this trip will find it in their Vault."
            : !later
              ? readers.length === 1
                ? `${firstName(readers[0].name)} gets ${it} in Orbit now.`
                : `All ${readers.length} get ${it} in Orbit now.`
              : now
                ? `${now} get ${it} in Orbit now. The other ${later} get ${it} when they join.`
                : `Waits in Orbit until ${readers.length === 1 ? `${firstName(readers[0].name)} joins` : "they join"}.`}
        {going.length > 1 && group && going.some((s) => s.who !== "all") ? " A ticket for one traveller goes to them alone." : ""}
      </p>
      {quiet && <p className="tv-tint">{quiet}</p>}
    </Sheet>
  );
}

/** Who can open it, who gets it when they join, and who has none. A pass for each person opens from here too. */
export function WhoHasSheet({ set, onAdd, onOpen, onClose }: { set: TicketSet; onAdd: (m: Member) => void; onOpen: (memberId: string) => void; onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const countries = useDialCountries(trip);
  const [whole, setWhole] = useState(false);
  const twins = twinNotes(trip);
  const none = lacking(set, trip).flatMap((id) => trip.members.find((m) => m.id === id) ?? []);
  const readers = readersOf(set, trip);
  const waiting = readers.filter((m) => !m.userId);
  const ok = readers.length - waiting.length;
  const each = set.who !== "all" ? [...readers].sort((a, b) => a.name.localeCompare(b.name)) : [];
  const row = (m: Member, sub: string, action: React.ReactNode) => (
    <div key={m.id} className="tv-row">
      <Face name={m.name} />
      <span className="flex-1 min-w-0">
        <b className="tv-name">{m.name}</b>
        <span className="tv-sub">{[sub, twins.get(m.id)].filter(Boolean).join(", ")}</span>
      </span>
      {action}
    </div>
  );

  return (
    <Sheet open onClose={onClose} title={<SheetTitle>{none.length ? "Who has no ticket" : "Who has it"}</SheetTitle>}>
      {none.length > 0 && (
        <div className="pp-card tv-in">
          {none.map((m) =>
            row(
              m,
              "No ticket yet",
              <SoftButton solid onClick={() => onAdd(m)} aria-label={`Add a ticket for ${m.name}`}>
                Add
              </SoftButton>,
            ),
          )}
        </div>
      )}
      {waiting.length > 0 && (
        <div>
          <p className="tv-label">Get it when they join</p>
          <div className="pp-card tv-in">
            {waiting.slice(0, whole ? undefined : FIRST_ROWS).map((m) =>
              row(
                m,
                "Not joined yet",
                <SoftButton onClick={() => void sendInvite(trip, device, recordOf(trip, m.id).phone, countries)} aria-label={`Invite ${m.name}`}>
                  Invite
                </SoftButton>,
              ),
            )}
          </div>
        </div>
      )}
      <p className="tx-ok">
        {ok > 0 && <Icon name="check" className="w-5 h-5" strokeWidth={2.4} />}
        {ok ? `${!none.length && !waiting.length && ok > 1 ? "All " : ""}${readerWords(readers.filter((m) => m.userId), trip)} can open it now` : "Nobody can open it yet"}
      </p>
      {each.length > 1 && (
        <div>
          <p className="tv-label">Their own tickets</p>
          <div className="pp-card tv-in">
            {each.slice(0, whole ? undefined : FIRST_ROWS).map((m) =>
              row(
                m,
                many(set.docs.filter((d) => d.forMemberId === m.id).length, "file"),
                <SoftButton onClick={() => onOpen(m.id)} aria-label={`Open the ticket for ${m.name}`}>
                  Open
                </SoftButton>,
              ),
            )}
          </div>
        </div>
      )}
      {!whole && Math.max(waiting.length, each.length > 1 ? each.length : 0) > FIRST_ROWS && (
        <button type="button" className="tv-more" onClick={() => setWhole(true)}>
          Show everyone
        </button>
      )}
    </Sheet>
  );
}

/** "Rahul and Kiran have no ticket yet" */
export const noneLine = (names: string[]) => `${nameLine(names)} ${names.length === 1 ? "has" : "have"} no ticket yet`;
