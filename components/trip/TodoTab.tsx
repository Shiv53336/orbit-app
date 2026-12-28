"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { STATUS_LABEL, bookingStatus, sortBookings, statusPatch, ticketsOf } from "@/lib/bookings";
import { tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { repo } from "@/lib/repo";
import { guessCategory, isUrgent, todoCount, todoHeading } from "@/lib/todo";
import type { Booking, BookingStatus, ChecklistItem, TripDoc, VaultCategory } from "@/lib/types";
import { PaperHead } from "../paper";
import { Icon } from "../ui/Icon";
import { reducedMotion, useFlip } from "../ui/motion";
import { toast } from "../ui/Toast";
import { DocSheet, type DocPreset } from "./DocSheet";
import { DocViewer } from "./DocViewer";
import { AddButton, TabBody, TripHeader, useStopIndex } from "./parts";
import { PhotoCreditsSheet } from "./PhotoCredits";
import { parsePick } from "./StopPicker";
import { AddSheet } from "./todo/AddSheet";
import { useStopPhotos } from "./todo/bits";
import { BookingRow } from "./todo/BookingRow";
import { BookingForm, BookingSheet, type BookingDraft } from "./todo/BookingSheets";
import { GroupCard } from "./todo/GroupCard";
import { ListCard } from "./todo/ListCard";
import { PunchTicket, StartTicket } from "./todo/PunchTicket";
import "./todo/todo.css";
import { UrgentCard } from "./todo/UrgentCard";
import { useTripData } from "./TripContext";

/** One tap to start the usual bookings; each opens the booking form filled in. */
const BOOKING_STARTERS: { label: string; title: string; category: VaultCategory }[] = [
  { label: "Place to stay", title: "Hotel stay", category: "Hotels & Stays" },
  { label: "Travel tickets", title: "Train or flight tickets", category: "Tickets & Darshan" },
  { label: "Timed entry", title: "Timed entry tickets", category: "Tickets & Darshan" },
  { label: "Ferry or cab", title: "Ferry or cab", category: "Car & Road" },
];

/** One tap to start a checklist with a couple of common items, which the group can edit or remove. */
const LIST_STARTERS: { label: string; list: string; items: string[] }[] = [
  { label: "ID and papers", list: "Documents", items: ["Photo ID for everyone", "Tickets saved offline"] },
  { label: "Packing", list: "Packing", items: ["Phone chargers and power bank", "Comfortable walking shoes"] },
  { label: "Medicines", list: "Medicines", items: ["Basic first-aid kit", "Everyone's regular medicines"] },
];

/** The group of the bookings among the lists; no list can have this name, as theirs are trimmed */
const BOOKINGS = " bookings";

/** Bookings to make and lists to tick, shared with the whole group. */
export function TodoTab() {
  // canEdit is false only for an agency's clients: bookings are the agency's, so they get the checklists alone
  const { trip, user, bookings: saved, checklist, docs, canEdit } = useTripData();
  const stops = useStopIndex();
  const now = useNow(60_000);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ booking: Booking | null; draft?: BookingDraft } | null>(null);
  const [attach, setAttach] = useState<DocPreset | null>(null);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [editDoc, setEditDoc] = useState<TripDoc | null>(null);
  const [credits, setCredits] = useState(false);
  /** An urgent booking that was just booked: its red card stays for the stamp, and only then does everything else count it */
  const [stamp, setStamp] = useState<{ id: string; undone?: boolean } | null>(null);
  const stamped = stamp?.id;
  // Undone during the stamp: the card stays red, without it, until the booking itself is open again
  useEffect(() => {
    if (!stamp?.undone) return;
    const b = saved.find((x) => x.id === stamp.id);
    if (!b || bookingStatus(b) !== "booked") setStamp(null);
  }, [stamp, saved]);
  /** The group something was just added to: it opens if it is folded */
  const [unfold, setUnfold] = useState<{ group: string; n: number }>({ group: "", n: 0 });
  const show = (group: string) => setUnfold((u) => ({ group, n: u.n + 1 }));
  const unfoldOf = (group: string) => (unfold.group === group ? unfold.n : 0);
  /** This person's own tap finished something: the punch card punches it (PunchTicket) */
  const mine = useRef(false);

  const bookings = useMemo(() => (stamped ? saved.map((b): Booking => (b.id === stamped ? { ...b, tag: "Urgent", ...statusPatch("open") } : b)) : saved), [saved, stamped]);
  // Once the trip is over nothing can still be urgent: what was left open stays in the list, without a red card (nor a number on the tab)
  const over = tripPhase(trip, now).phase === "done";
  // In the order of the trip, so a booking takes its place by day as soon as it is added; what is booked goes to the end
  const sorted = useMemo(() => sortBookings(bookings, stops), [bookings, stops]);
  const urgent = over ? [] : sorted.filter(isUrgent);
  const rows = sorted.filter((b) => over || !isUrgent(b)).sort((a, b) => Number(bookingStatus(a) === "booked") - Number(bookingStatus(b) === "booked"));
  const lists = useMemo(() => {
    const g = new Map<string, ChecklistItem[]>();
    for (const item of [...checklist].sort((a, b) => a.createdAt - b.createdAt)) g.set(item.group, [...(g.get(item.group) ?? []), item]);
    return [...g.entries()];
  }, [checklist]);
  const count = todoCount(bookings, checklist);
  const photos = useStopPhotos(sorted.map((b) => b.stopId), stops);

  const list = useRef<HTMLUListElement>(null);
  useFlip(list, [rows.map((b) => b.id).join("|")]);

  // The red card has gone: what was under it slides up into its place
  const below = useRef<HTMLDivElement>(null);
  const room = useRef(0);
  useLayoutEffect(() => {
    const h = room.current;
    room.current = 0;
    if (h && !reducedMotion()) below.current?.animate?.([{ transform: `translateY(${h}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
  }, [urgent.length]);

  function setStatus(b: Booking, status: BookingStatus) {
    const was = bookingStatus(b);
    if (status === was) return;
    if (status === "booked") {
      mine.current = true;
      if (isUrgent(b) && !over && !reducedMotion()) setStamp({ id: b.id });
    } else unstamp(b);
    void repo().update(trip.id, "bookings", b.id, statusPatch(status));
    // Only a booking that becomes booked, or stops being it, is worth a word; "In progress" shows on the row
    if (status === "booked" || was === "booked") toast(`${b.title}: ${STATUS_LABEL[status].toLowerCase()}`, {
        label: "Undo",
        run: () => {
          if (was !== "booked") unstamp(b);
          void repo().update(trip.id, "bookings", b.id, statusPatch(was));
        },
      });
  }
  function unstamp(b: Booking) {
    mine.current = false;
    setStamp((s) => (s?.id === b.id ? { ...s, undone: true } : s));
  }
  function setDone(id: string, done: boolean) {
    mine.current = done;
    void repo().update(trip.id, "checklist", id, { done });
  }
  function tick(item: ChecklistItem, done: boolean) {
    setDone(item.id, done);
    toast(`${item.text}: ${done ? "done" : "not done yet"}`, { label: "Undo", run: () => setDone(item.id, !done) });
  }
  /** Gives the new item's id. `after`: its place among several added at once. */
  function addItem(group: string, text: string, pick = "", after = 0): string {
    const { stopId, day } = parsePick(trip, pick);
    const item = { id: newId(), tripId: trip.id, group: group.trim().slice(0, 40), text: text.trim().slice(0, 120), done: false, ...(day ? { stopId, day } : {}), createdAt: Date.now() + after, createdBy: user.id };
    void repo().add(trip.id, "checklist", item);
    show(item.group);
    return item.id;
  }
  const takeOff = (ids: string[]) => ids.forEach((id) => void repo().remove(trip.id, "checklist", id));
  function addToList(group: string, text: string, pick?: string) {
    if (!text.trim()) return;
    const id = addItem(group, text, pick);
    toast(`${text.trim()} added`, { label: "Undo", run: () => takeOff([id]) });
  }
  async function addBooking(b: { title: string; tag: Booking["tag"]; stopId: string }) {
    const id = newId();
    await repo().add(trip.id, "bookings", { id, tripId: trip.id, title: b.title, tag: b.tag, category: guessCategory(b.title), stopId: b.stopId || null, ...statusPatch("open"), docId: null, createdAt: Date.now(), createdBy: user.id });
    show(BOOKINGS);
    toast(`${b.title} added`, { label: "Undo", run: () => void repo().remove(trip.id, "bookings", id) });
  }
  function startList(st: (typeof LIST_STARTERS)[number]) {
    const ids = st.items.map((it, i) => addItem(st.list, it, "", i));
    toast(`Started a ${st.list} list`, { label: "Undo", run: () => takeOff(ids) });
  }
  const attachTo = (b: Booking) => setAttach({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id });

  // One tap to start what is still missing: the usual bookings while there are none, the usual lists while there are none
  const ideas = [
    ...(canEdit && !bookings.length ? BOOKING_STARTERS.map((st) => ({ label: st.label, run: () => setForm({ booking: null, draft: { title: st.title, category: st.category } }) })) : []),
    ...(!lists.length ? LIST_STARTERS.map((st) => ({ label: st.label, run: () => startList(st) })) : []),
  ];
  const open = saved.find((b) => b.id === openId);

  return (
    <>
      <TabBody>
        <TripHeader title="To-do" bar={count.total ? (count.left ? `${count.left} left to do` : "All set") : undefined} pill={trip.name} heading={<span className="td-big">{todoHeading(count)}</span>} action={<AddButton onClick={() => setAdding(true)} label={canEdit ? "Add a booking or a checklist" : "Add to a checklist"} />} />
        {count.total ? <PunchTicket total={count.total} done={count.done} urgent={urgent.length} mine={mine} /> : <StartTicket note={canEdit ? "Bookings, packing and papers, shared with everyone on the trip." : "Packing and papers, shared with everyone on the trip."} onAdd={() => setAdding(true)} />}

        {urgent.map((b) => (
          <UrgentCard
            key={b.id}
            booking={b}
            at={b.stopId ? stops.get(b.stopId) : undefined}
            photo={photos.of(b.stopId)}
            stamped={b.id === stamped && !stamp?.undone}
            onOpen={() => setOpenId(b.id)}
            onBooked={() => setStatus(b, "booked")}
            onAttach={() => attachTo(b)}
            onGone={(h) => {
              room.current = h;
              setStamp(null);
            }}
          />
        ))}

        <div ref={below} className={count.total ? "td-lists" : undefined}>
          {bookings.length > 0 && (
            <GroupCard title="Bookings" done={bookings.filter((b) => bookingStatus(b) === "booked").length} total={bookings.length} unfold={unfoldOf(BOOKINGS)}>
              {rows.length ? (
                <ul ref={list}>
                  {rows.map((b) => (
                    <BookingRow key={b.id} booking={b} at={b.stopId ? stops.get(b.stopId) : undefined} tickets={ticketsOf(b, docs).length} photo={photos.of(b.stopId)} now={now} onOpen={() => setOpenId(b.id)} onStatus={(s) => setStatus(b, s)} />
                  ))}
                </ul>
              ) : (
                <p className="td-none">{urgent.length === 1 ? "The urgent one is at the top." : "The urgent ones are at the top."}</p>
              )}
            </GroupCard>
          )}
          {lists.map(([name, items]) => (
            <ListCard key={name} name={name} items={items} unfold={unfoldOf(name)} onTick={tick} onAdd={(t) => addToList(name, t)} />
          ))}

          {ideas.length > 0 && (
            <>
              <div className="td-sec">
                <PaperHead title="Good to start with" />
              </div>
              <div className="td-sug">
                {ideas.map((x) => (
                  <button key={x.label} type="button" onClick={x.run}>
                    <Icon name="plus" className="w-[17px] h-[17px]" strokeWidth={1.9} />
                    {x.label}
                  </button>
                ))}
              </div>
            </>
          )}
          {photos.shown.length > 0 && (
            <button type="button" onClick={() => setCredits(true)} className="td-credits">
              Photo credits
            </button>
          )}
        </div>
      </TabBody>

      {adding && (
        <AddSheet
          lists={lists.map(([name]) => name)}
          onBooking={(b) => void addBooking(b)}
          onMore={(draft) => {
            setAdding(false);
            setForm({ booking: null, draft });
          }}
          onItem={addToList}
          onClose={() => setAdding(false)}
        />
      )}
      {open && (
        <BookingSheet
          booking={open}
          at={open.stopId ? stops.get(open.stopId) : undefined}
          photo={photos.of(open.stopId)}
          onClose={() => setOpenId(null)}
          onStatus={(s) => setStatus(open, s)}
          onAttach={() => {
            setOpenId(null);
            attachTo(open);
          }}
          onView={(d) => {
            setOpenId(null);
            setViewDoc(d);
          }}
          onEdit={() => {
            setOpenId(null);
            setForm({ booking: open });
          }}
        />
      )}
      {form && <BookingForm booking={form.booking} draft={form.draft} onAdded={() => show(BOOKINGS)} onClose={() => setForm(null)} />}
      {attach && <DocSheet doc={null} preset={attach} onClose={() => setAttach(null)} />}
      {viewDoc && (
        <DocViewer
          doc={viewDoc}
          onClose={() => setViewDoc(null)}
          onEdit={(d) => {
            setViewDoc(null);
            setEditDoc(d);
          }}
        />
      )}
      {editDoc && <DocSheet doc={editDoc} onClose={() => setEditDoc(null)} />}
      {credits && <PhotoCreditsSheet photos={photos.shown} onClose={() => setCredits(false)} />}
    </>
  );
}
