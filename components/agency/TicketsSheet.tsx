"use client";

import { useMemo, useState } from "react";
import { guests } from "@/lib/agency";
import { bookingStatus, needsTicket, ticketsOf } from "@/lib/bookings";
import { guestsJoined } from "@/lib/crew";
import { forEveryone, lacking, ticketKind, ticketSets, type TicketSet } from "@/lib/groups/ticketSets";
import { switchTab } from "@/lib/router";
import type { TripDoc } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { DocSheet, type DocPreset } from "../trip/DocSheet";
import { DocViewer } from "../trip/DocViewer";
import { useTripData } from "../trip/TripContext";
import { PageAction, PaperButton, PaperPage, Ticket } from "../paper";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { firstName } from "./kit";
import { AddTicket } from "./people/AddTicket";
import { HeldTicket } from "./people/HeldTicket";
import { OneEach } from "./people/OneEach";
import { SendSheet, WhoHasSheet } from "./people/TicketSheets";
import { HoldEscape, MenuLine, SheetTitle, SoftButton, datesOf, many } from "./people/parts";
import { kindArt, readerWords, readersOf, useStopTimes } from "./people/tickets";

/** Tickets the wallet shows before "Show the rest" */
const FIRST = 8;
const GOOD_TO_ADD = ["Train tickets", "Flight tickets", "Entry tickets", "Show tickets", "Bus booking"];
type Open = null | { is: "menu" } | { is: "add"; about: DocPreset } | { is: "files"; about: DocPreset; files: File[] } | { is: "upload"; preset: DocPreset } | { is: "edit" | "view"; doc: TripDoc } | { is: "send"; ids: string[] } | { is: "who"; id: string };

/**
 * The group's tickets as a wallet: what is ready to send, what each traveller has in their Vault and who has none.
 * `onPick` is what the screen behind did with the choice of who a ticket is for; the page opens the upload sheet
 * itself now, so that the person comes back to the wallet and sees the ticket in it.
 */
export function TicketsSheet({ onClose }: { onClose: () => void; onPick?: (preset: DocPreset) => void }) {
  const { trip, docs, bookings, user } = useTripData();
  const when = useStopTimes(trip);
  const [open, setOpen] = useState<Open>(null);
  /** The ticket held up, by the id of one of its documents: it stays up while it is sent or changed */
  const [held, setHeld] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const { joined, total } = guestsJoined(trip);
  const sets = useMemo(() => ticketSets(docs, trip, user.id), [docs, trip, user.id]);
  const sorted = [...sets].sort((a, b) => Number(a.sent) - Number(b.sent) || when(a.stopId).sort.localeCompare(when(b.stopId).sort) || a.docs[0].createdAt - b.docs[0].createdAt);
  /** For someone who has left the trip: nobody gets these until they are given to someone else */
  const left = sorted.filter((s) => s.gone);
  const unsent = sorted.filter((s) => !s.sent && !s.gone);
  const short = sorted.filter((s) => lacking(s, trip).length);
  const none = !sets.length;
  const byDoc = (id: string | null) => (id ? (sets.find((s) => s.docs.some((d) => d.id === id)) ?? null) : null);
  const heldSet = byDoc(held);
  // Bookings that have no ticket here: booked already, or still to book. Optional ones are not chased.
  const waiting = bookings.filter((b) => b.category === "Tickets & Darshan" && b.tag !== "Optional" && !ticketsOf(b, docs).length && (needsTicket(b, docs) || bookingStatus(b) !== "booked"));

  const close = () => setOpen(null);
  const add = (about: DocPreset = {}) => () => setOpen({ is: "add", about });
  const shown = whole ? sorted : sorted.slice(0, FIRST);
  /** Which cards take the other colour of their kind: every second one, so that two trains are not the same card */
  const other = new Set<string>();
  const seen = new Map<string, number>();
  for (const s of sorted) {
    const kind = ticketKind(s.title);
    const n = seen.get(kind) ?? 0;
    if (n % 2) other.add(s.id);
    seen.set(kind, n + 1);
  }

  function label(s: TicketSet): { text: string; className?: string; lock?: boolean } {
    const no = lacking(s, trip).length;
    if (s.gone) return { text: "Left the trip", className: "tx-few" };
    if (!s.sent) return { text: "Not sent", className: "tx-not" };
    if (no) return { text: `${no} missing`, className: "tx-few" };
    if (s.who === "one") return { text: firstName(readersOf(s, trip)[0]?.name ?? ""), lock: true };
    return { text: forEveryone(s, trip) ? "Everyone" : many(readersOf(s, trip).length, "person", "people") };
  }

  const lost = short.length ? lacking(short[0], trip) : [];
  const lostName = trip.members.find((m) => m.id === lost[0])?.name ?? "";
  /** A ticket some have and most do not: then nobody can say that everyone has theirs */
  const partly = sets.find((s) => s.who === "each" && !forEveryone(s, trip));
  const have = partly ? guests(trip).filter((m) => partly.for.includes(m.id)).length : 0;
  const everyone = !partly && sets.some((s) => forEveryone(s, trip));
  const getters = trip.members.filter((m) => sets.some((s) => s.for.includes(m.id)));
  const files = sets.length === 1 ? "1 ticket" : sets.length === 2 ? "Both tickets" : `All ${sets.length} tickets`;

  return (
    <>
      <PaperPage
        className="tv-page ag-page"
        title="Tickets"
        backLabel="Back to Manage"
        onClose={onClose}
        trip={trip}
        pill={<span className="truncate max-w-[70vw]">{trip.name}</span>}
        heading={none ? "Tickets" : many(sets.length, "ticket")}
        sub={datesOf(trip)}
        action={none ? undefined : <PageAction label="Add a ticket" onClick={add()}>Add</PageAction>}
        onMenu={() => setOpen({ is: "menu" })}
        menuLabel="More for tickets"
      >
        <Ticket
          live
          label="Tickets so far"
          stub={
            none || (!unsent.length && !short.length && !left.length) ? (
              <PaperButton tone="gold" icon="plus" className="w-full" onClick={add()}>
                {none ? "Add the first one" : "Add ticket"}
              </PaperButton>
            ) : (
              <div className="pp-acts">
                {unsent.length ? (
                  <PaperButton tone="gold" icon="send" onClick={() => setOpen({ is: "send", ids: unsent.map((s) => s.id) })}>
                    Send {unsent.length === 1 ? "it" : unsent.length}
                  </PaperButton>
                ) : short.length ? (
                  <PaperButton tone="gold" onClick={() => setOpen({ is: "who", id: short[0].id })}>
                    Add {lost.length === 1 ? "it" : lost.length}
                  </PaperButton>
                ) : (
                  <PaperButton tone="gold" onClick={() => setHeld(left[0].id)}>
                    {left.length === 1 ? "Open it" : "Open the first"}
                  </PaperButton>
                )}
                <PaperButton icon="plus" onClick={add()}>
                  Add ticket
                </PaperButton>
              </div>
            )
          }
        >
          {none ? (
            <>
              <h2 className="tv-h">No tickets yet</h2>
              <p className="pp-note">Add a train, flight or entry ticket. Travellers can open it even with no internet.</p>
            </>
          ) : unsent.length ? (
            <div className="tv-side">
              <div>
                <h2 className="tv-h">{unsent.length === 1 ? `${unsent[0].title} is ready to send` : `${unsent.length} tickets ready to send`}</h2>
                <p className="pp-note">Only you can see {unsent.length === 1 ? "it" : "them"} now</p>
              </div>
              <Pic src="/art/tix-ticket.jpg" />
            </div>
          ) : short.length ? (
            <div className="tv-side">
              <div>
                <h2 className="tv-h">{lost.length === 1 ? `${firstName(lostName)} has no ticket` : `${lost.length} people have no ticket`}</h2>
                <p className="pp-note">{[short[0].title, when(short[0].stopId).day].filter(Boolean).join(", ")}</p>
              </div>
              <Pic src={kindArt(short[0].title)} />
            </div>
          ) : left.length ? (
            <div className="tv-side">
              <div>
                <h2 className="tv-h">{left.length === 1 ? "One ticket has no traveller" : `${left.length} tickets have no traveller`}</h2>
                <p className="pp-note">{left.length === 1 ? "The one it was for has left. Give it to someone else, or remove it." : "The ones they were for have left. Give them to someone else, or remove them."}</p>
              </div>
              <Pic src={kindArt(left[0].title)} />
            </div>
          ) : (
            <div className="tv-sq">
              <i aria-hidden>
                <Icon name="check" className="w-7 h-7" strokeWidth={2.6} />
              </i>
              <div>
                <h2 className="tv-h">{everyone ? "Everyone has theirs" : `${many(sets.length, "ticket")} shared`}</h2>
                <p className="pp-note">
                  {partly
                    ? `${partly.title}: ${have} of ${many(total, "traveller")} ${have === 1 ? "has" : "have"} one.`
                    : !everyone
                    ? `For ${sets.length === 1 && sets[0].who === "one" ? `${readersOf(sets[0], trip)[0]?.name ?? "one person"} only` : readerWords(getters, trip)}, ready with no internet.`
                    : joined === total
                      ? `${files}, ready with no internet.`
                      : joined
                        ? `${files}. ${joined} can open ${sets.length === 1 ? "it" : "them"} now, ${total - joined} when they join.`
                        : `${files}. They can open ${sets.length === 1 ? "it" : "them"} when they join.`}
                </p>
              </div>
            </div>
          )}
        </Ticket>

        <div>
          {waiting.slice(0, 3).map((b) => {
            const booked = bookingStatus(b) === "booked";
            return (
              <div key={b.id} className={cn("tx-open", booked && "tx-booked")}>
                <span>
                  <b className="tv-name">{b.title}</b>
                  <small>{booked ? "Booked, but no ticket here" : bookingStatus(b) === "progress" ? "Partly booked" : "Not booked yet"}</small>
                </span>
                <SoftButton onClick={add({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id })} aria-label={`Add the ticket for ${b.title}`}>
                  Add ticket
                </SoftButton>
              </div>
            );
          })}
          {waiting.length > 3 && (
            <button
              type="button"
              className="tv-more"
              onClick={() => {
                onClose();
                switchTab(trip.id, "todo");
              }}
            >
              {many(waiting.length - 3, "more booking")} in To-do
            </button>
          )}

          {none ? (
            <>
              <h2 className="tx-head">Good to add</h2>
              <div className="tx-sug">
                {GOOD_TO_ADD.map((title) => (
                  <button key={title} type="button" onClick={add({ title })}>
                    <Icon name="plus" className="w-4 h-4" strokeWidth={2.2} />
                    {title}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className="tx-head">{!unsent.length && !left.length ? "In their Vault" : unsent.length === sets.length ? "Ready to send" : "All tickets"}</h2>
              <div className="tx-wal">
                {shown.map((s) => {
                  const tag = label(s);
                  const at = when(s.stopId).text;
                  const sub = at || (s.docs.length === 1 && s.docs[0].code ? s.docs[0].code : "For the whole trip");
                  return (
                    <button key={s.id} type="button" onClick={() => setHeld(s.id)} className={cn("tx-card tx-k", `tx-k-${ticketKind(s.title)}`, other.has(s.id) && "tx-alt")} aria-label={`${s.title}, ${sub}, ${tag.lock ? `only for ${tag.text}` : tag.text}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={kindArt(s.title)} alt="" />
                      <span>
                        <b>{s.title}</b>
                        <small>{sub}</small>
                      </span>
                      <em className={tag.className}>
                        {tag.lock && <Icon name="lock" className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />}
                        <span>{tag.text}</span>
                      </em>
                    </button>
                  );
                })}
                <div className="tx-pocket">
                  <b>
                    <Icon name={unsent.length ? "lock" : "check"} className="w-[18px] h-[18px]" strokeWidth={2.2} />
                    {!unsent.length ? (left.length === sets.length ? "Nobody has them now" : "In each traveller's Vault") : unsent.length === sets.length ? "Not sent yet" : `${unsent.length} not sent yet`}
                  </b>
                  <span>{unsent.length ? `Only you can see ${unsent.length === 1 ? "it" : "them"}` : left.length === sets.length ? "" : "Opens with no internet"}</span>
                </div>
              </div>
              {shown.length < sorted.length && (
                <button type="button" className="tv-more mt-2" onClick={() => setWhole(true)}>
                  Show the other {sorted.length - shown.length}
                </button>
              )}
            </>
          )}
        </div>
        <p className="tv-foot">A ticket for one traveller is seen only by them and by the people who run the trip.</p>
      </PaperPage>

      {heldSet && (
        <HeldTicket
          key={heldSet.id}
          set={heldSet}
          onClose={() => setHeld(null)}
          onSend={() => setOpen({ is: "send", ids: [heldSet.id] })}
          onWho={() => setOpen({ is: "who", id: heldSet.id })}
          onEdit={(doc) => setOpen({ is: "edit", doc })}
        />
      )}
      {open?.is === "menu" && (
        <Sheet open onClose={close} title={<SheetTitle>Tickets</SheetTitle>}>
          <div className="tv-menu">
            <MenuLine icon="plus" onClick={add()}>
              Add ticket
            </MenuLine>
            <MenuLine
              icon="lock"
              note="Every paper of this trip, hotels too"
              onClick={() => {
                onClose();
                switchTab(trip.id, "vault");
              }}
            >
              Open the Vault
            </MenuLine>
            <MenuLine
              glyph="eye"
              onClick={() => {
                // The trip as a client gets it: no editing, no Manage (TripScreen)
                patchTripUI(trip.id, { asTraveller: true });
                onClose();
                switchTab(trip.id, "vault");
              }}
            >
              See it as a traveller
            </MenuLine>
          </div>
        </Sheet>
      )}
      {open?.is === "add" && <AddTicket about={open.about} onClose={close} onPick={(preset) => setOpen({ is: "upload", preset })} onFiles={(f) => setOpen({ is: "files", about: open.about, files: f })} />}
      {open?.is === "files" && <OneEach files={open.files} about={open.about} onClose={close} onDone={close} />}
      {open?.is === "upload" && <DocSheet doc={null} preset={open.preset} onClose={close} />}
      {open?.is === "edit" && <DocSheet doc={open.doc} onClose={close} />}
      {open?.is === "view" && (
        <>
          <HoldEscape />
          <DocViewer doc={open.doc} onClose={close} onEdit={(doc) => setOpen({ is: "edit", doc })} />
        </>
      )}
      {open?.is === "send" && <SendSheet sets={sorted.filter((s) => open.ids.includes(s.id))} onClose={close} />}
      {open?.is === "who" && byDoc(open.id) && (
        <WhoHasSheet
          set={byDoc(open.id)!}
          onClose={close}
          onAdd={(m) => {
            const s = byDoc(open.id)!;
            setOpen({ is: "upload", preset: { title: s.title, category: s.docs[0].category, stopId: s.stopId, forMemberId: m.id, forName: m.name, ...(s.docs[0].bookingId ? { bookingId: s.docs[0].bookingId } : {}) } });
          }}
          onOpen={(id) => {
            const doc = byDoc(open.id)!.docs.find((d) => d.forMemberId === id);
            if (doc) setOpen({ is: "view", doc });
          }}
        />
      )}
    </>
  );
}

function Pic({ src }: { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" width={84} height={84} className="tx-pic" />;
}
