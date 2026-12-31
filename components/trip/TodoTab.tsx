"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { STATUS_LABEL, bookingAt, bookingStatus, sortBookings, statusPatch, ticketsOf } from "@/lib/bookings";
import { mayChangeLine, tickLine } from "@/lib/checklist";
import { tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { repo } from "@/lib/repo";
import { bookingArt } from "@/lib/paperArt";
import { aroundOf } from "@/lib/stopArt";
import { guessCategory, isUrgent, isUrgentItem, neededBy, todoCount, todoHeading } from "@/lib/todo";
import type { Booking, BookingStatus, ChecklistItem, TripDoc, VaultCategory } from "@/lib/types";
import { PaperHead } from "../paper";
import { Icon } from "../ui/Icon";
import { reducedMotion, useFlip } from "../ui/motion";
import { toast } from "../ui/Toast";
import { toHeading, useKeepPlace } from "../ui/useKeepPlace";
import { DocSheet, type DocPreset } from "./DocSheet";
import { DocViewer } from "./DocViewer";
import { AddButton, TabBody, TripHeader } from "./parts";
import { parsePick } from "./StopPicker";
import { AddSheet, type AddMore } from "./todo/AddSheet";
import { useSteady } from "./todo/bits";
import { BookingRow, bookingPlace } from "./todo/BookingRow";
import { BookingForm, BookingSheet, type BookingDraft } from "./todo/BookingSheets";
import { GroupCard } from "./todo/GroupCard";
import { ItemSheet, ListCard, ListSheet, useItemLink } from "./todo/ListCard";
import { PunchTicket, StartTicket } from "./todo/PunchTicket";
import "./todo/todo.css";
import { UrgentCard } from "./todo/UrgentCard";
import { helpersOf, whoOf } from "./todo/Who";
import { useTripData } from "./TripContext";
import { useShownStops } from "./useShownStops";

/** What most trips need, one tap and one thing each: a booking opens its form filled in, the others go straight on a list. */
const IDEAS: { label: string; booking?: { title: string; category: VaultCategory }; list?: string }[] = [
  { label: "Place to stay", booking: { title: "Hotel stay", category: "Hotels & Stays" } },
  { label: "Travel tickets", booking: { title: "Train or flight tickets", category: "Tickets & Darshan" } },
  { label: "ID cards", list: "Documents" },
  { label: "Power bank", list: "Packing" },
  { label: "Medicines", list: "Packing" },
  { label: "Travel insurance", list: "Documents" },
];

/** The group of the bookings among the lists; no list can have this name, as theirs are trimmed */
const BOOKINGS = " bookings";
const NONE_MINE = "Nothing here for you.";

/** Bookings to make and lists to tick, shared with the whole group. */
export function TodoTab() {
  const { trip, me, user, bookings: saved, checklist: savedLines, docs, canEdit: editsPlan } = useTripData();
  // Bookings are an agency's own list: its clients get the checklists alone. Among friends everyone has both.
  const canEdit = editsPlan || !trip.agency;
  const stops = useShownStops();
  const now = useNow(60_000);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [itemId, setItemId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState<string | null>(null);
  /** "Just me": only what this person is on */
  const [justMe, setJustMe] = useState(false);
  const [form, setForm] = useState<{ booking: Booking | null; draft?: BookingDraft } | null>(null);
  const [attach, setAttach] = useState<DocPreset | null>(null);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [editDoc, setEditDoc] = useState<TripDoc | null>(null);
  /** Something urgent that was just booked or done: its red card stays for the stamp, and only then does everything else count it */
  const [stamp, setStamp] = useState<{ id: string; undone?: boolean } | null>(null);
  const stamped = stamp?.id;
  // Undone during the stamp: the card stays red, without it, until the booking itself is open again
  useEffect(() => {
    if (!stamp?.undone) return;
    const b = saved.find((x) => x.id === stamp.id);
    const done = b ? bookingStatus(b) === "booked" : savedLines.some((x) => x.id === stamp.id && x.done);
    if (!done) setStamp(null);
  }, [stamp, saved, savedLines]);
  /** The group something was just added to: it opens if it is folded */
  const [unfold, setUnfold] = useState<{ group: string; n: number }>({ group: "", n: 0 });
  const show = (group: string) => setUnfold((u) => ({ group, n: u.n + 1 }));
  const unfoldOf = (group: string) => (unfold.group === group ? unfold.n : 0);
  /** This person's own tap finished something: the punch card punches it (PunchTicket) */
  const mine = useRef(false);

  const bookings = useMemo(() => (stamped ? saved.map((b): Booking => (b.id === stamped ? { ...b, tag: "Urgent", ...statusPatch("open") } : b)) : saved), [saved, stamped]);
  const checklist = useMemo(() => (stamped ? savedLines.map((i): ChecklistItem => (i.id === stamped ? { ...i, urgent: true, done: false } : i)) : savedLines), [savedLines, stamped]);
  // Once the trip is over nothing can still be urgent: what was left open stays in the list, without a red card (nor a number on the tab)
  const over = tripPhase(trip, now).phase === "done";
  // In the order of the trip, so a booking takes its place by day as soon as it is added; what is booked goes to the end
  const sorted = useMemo(() => sortBookings(bookings, stops), [bookings, stops]);
  const people = helpersOf(trip);
  const forMe = (x: { who?: string | null }) => !justMe || whoOf(trip, x.who)?.id === me.id;
  const urgent = over ? [] : sorted.filter(isUrgent);
  const urgentLines = over ? [] : checklist.filter(isUrgentItem).sort((a, b) => a.createdAt - b.createdAt);
  const inOrder = useMemo(() => sorted.filter((b) => over || !isUrgent(b)).sort((a, b) => Number(bookingStatus(a) === "booked") - Number(bookingStatus(b) === "booked")), [sorted, over]);
  const [steady, hold] = useSteady(inOrder);
  const rows = steady.filter(forMe);
  const lists = useMemo(() => {
    const g = new Map<string, ChecklistItem[]>();
    for (const item of [...checklist].sort((a, b) => a.createdAt - b.createdAt)) g.set(item.group, [...(g.get(item.group) ?? []), item]);
    return [...g.entries()];
  }, [checklist]);
  const count = todoCount(bookings, checklist);
  const atOf = (b: Booking) => bookingAt(b, stops);
  const artOf = (b: Booking) => bookingArt(b, b.stopId ? stops.get(b.stopId)?.stop : undefined, aroundOf(trip, b.stopId ?? b.day ?? undefined));

  const list = useRef<HTMLUListElement>(null);
  useFlip(list, [rows.map((b) => b.id).join("|")]);

  // The red card has gone: what was under it slides up into its place
  const below = useRef<HTMLDivElement>(null);
  const room = useRef(0);
  useLayoutEffect(() => {
    const h = room.current;
    room.current = 0;
    if (h && !reducedMotion()) below.current?.animate?.([{ transform: `translateY(${h}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
  }, [urgent.length, urgentLines.length]);

  // The button on the red card goes with it: a screen reader is put on the heading, which counts what is left
  useKeepPlace(`${urgent.length}+${urgentLines.length}`, toHeading);

  function setStatus(b: Booking, status: BookingStatus) {
    const was = bookingStatus(b);
    if (status === was) return;
    if (status === "booked") {
      mine.current = true;
      if (isUrgent(b) && !over && !reducedMotion()) setStamp({ id: b.id });
    } else unstamp(b.id);
    void repo().update(trip.id, "bookings", b.id, statusPatch(status));
    // Only a booking that becomes booked, or stops being it, is worth a word; "In progress" shows on the row
    if (status === "booked" || was === "booked") toast(`${b.title}: ${STATUS_LABEL[status].toLowerCase()}`, {
        label: "Undo",
        run: () => {
          if (was !== "booked") unstamp(b.id);
          void repo().update(trip.id, "bookings", b.id, statusPatch(was));
        },
      });
  }
  function unstamp(id: string) {
    mine.current = false;
    setStamp((s) => (s?.id === id ? { ...s, undone: true } : s));
  }
  function setDone(item: ChecklistItem, done: boolean) {
    mine.current = done;
    if (!done) unstamp(item.id);
    void tickLine(trip, item, user.id, done);
  }
  function tick(item: ChecklistItem, done: boolean) {
    if (done && isUrgentItem(item) && !over && !reducedMotion()) setStamp({ id: item.id });
    setDone(item, done);
    toast(`${item.text}: ${done ? "done" : "not done yet"}`, { label: "Undo", run: () => setDone(item, !done) });
  }
  /** What was just added is seen, also under "Just me" */
  const seen = (who: string | null | undefined) => whoOf(trip, who)?.id !== me.id && setJustMe(false);
  function addToList(group: string, text: string, more?: AddMore) {
    if (!text.trim()) return;
    const { stopId, day } = parsePick(trip, more?.pick ?? "");
    // Added under "Just me", it is for this person
    const who = more?.who ?? (justMe && !more ? me.id : null);
    const item: ChecklistItem = {
      id: newId(),
      tripId: trip.id,
      group: group.trim().slice(0, 40),
      text: text.trim().slice(0, 120),
      done: false,
      ...(day ? { stopId, day } : {}),
      createdAt: Date.now(),
      createdBy: user.id,
      ...(more?.urgent ? { urgent: true } : {}),
      ...(who ? { who } : {}),
      ...(more?.staff ? { staff: true } : {}),
    };
    void repo().add(trip.id, "checklist", item);
    show(item.group);
    seen(who);
    toast(`${item.text} added`, { label: "Undo", run: () => void repo().remove(trip.id, "checklist", item.id) });
  }
  async function addBooking(title: string, { pick, urgent: red, who }: AddMore) {
    const id = newId();
    await repo().add(trip.id, "bookings", { id, tripId: trip.id, title, tag: red ? "Urgent" : "Book Early", category: guessCategory(title), ...parsePick(trip, pick), ...statusPatch("open"), docId: null, createdAt: Date.now(), createdBy: user.id, ...(who ? { who } : {}) });
    show(BOOKINGS);
    seen(who);
    toast(`${title} added`, { label: "Undo", run: () => void repo().remove(trip.id, "bookings", id) });
  }
  const attachTo = (b: Booking) => setAttach({ title: b.title, category: b.category, stopId: b.stopId && stops.has(b.stopId) ? b.stopId : null, day: b.day, bookingId: b.id });

  // One tap to start what is still missing: the usual bookings while there are none, the usual lists while there are none. Not once the trip is over.
  const ideas = over ? [] : IDEAS.filter((x) => (x.booking ? canEdit && !bookings.length : !lists.length));
  const open = saved.find((b) => b.id === openId);
  const openItem = savedLines.find((i) => i.id === itemId);
  const link = useItemLink();
  // The red cards have what is urgent; under "Just me" the rest is what this person is on
  const hasCard = (i: ChecklistItem) => !over && isUrgentItem(i);
  const inList = (i: ChecklistItem) => !hasCard(i) && forMe(i);
  const gone = (h: number) => {
    room.current = h;
    setStamp(null);
  };

  return (
    <>
      <TabBody>
        <TripHeader title="To-do" bar={count.total ? (count.left ? `${count.left} left to do` : "All set") : undefined} pill={trip.name} heading={<span className="td-big">{todoHeading(count)}</span>} action={<AddButton onClick={() => setAdding(true)} label={canEdit ? "Add a booking or a checklist" : "Add to a checklist"} />} />
        {count.total ? <PunchTicket total={count.total} done={count.done} urgent={urgent.length + urgentLines.length} mine={mine} listOnly={!canEdit} /> : <StartTicket over={over} note={canEdit ? "Bookings, packing and papers, shared with everyone on the trip." : "Only you see what you add here."} onAdd={() => setAdding(true)} />}

        {urgent.filter(forMe).map((b) => {
          const at = atOf(b);
          return (
            <UrgentCard
              key={b.id}
              title={b.title}
              due={neededBy(trip, at, now)}
              sub={[bookingPlace(b, at), bookingStatus(b) === "progress" ? "in progress" : ""].filter(Boolean).join(", ").replace(/^i/, "I")}
              art={artOf(b)}
              who={b.who}
              done="booked"
              stamped={b.id === stamped && !stamp?.undone}
              onOpen={() => setOpenId(b.id)}
              onDone={() => setStatus(b, "booked")}
              onAttach={() => attachTo(b)}
              onGone={gone}
            />
          );
        })}
        {urgentLines.filter(forMe).map((i) => (
          <UrgentCard
            key={i.id}
            title={i.text}
            due={neededBy(trip, bookingAt({ stopId: i.stopId ?? null, day: i.day }, stops), now)}
            sub={[i.group, link(i)].filter(Boolean).join(", ")}
            art={null}
            who={i.who}
            done="done"
            stamped={i.id === stamped && !stamp?.undone}
            onOpen={() => setItemId(i.id)}
            onDone={() => tick(i, true)}
            onGone={gone}
          />
        ))}

        <div ref={below} className={count.total ? "td-lists" : undefined}>
          {people.length > 0 && count.total > 0 && canEdit && (
            <div className="pp-tabs td-whose" role="group" aria-label="Whose tasks">
              <button type="button" aria-pressed={!justMe} onClick={() => setJustMe(false)}>
                Everyone
              </button>
              <button type="button" aria-pressed={justMe} onClick={() => setJustMe(true)}>
                Just me
              </button>
            </div>
          )}
          {bookings.length > 0 && (
            <GroupCard title="Bookings" done={inOrder.filter((b) => bookingStatus(b) === "booked").length} total={inOrder.length} above={urgent.length} unfold={unfoldOf(BOOKINGS)}>
              {rows.length ? (
                <ul ref={list}>
                  {rows.map((b) => (
                    <BookingRow
                      key={b.id}
                      booking={b}
                      at={atOf(b)}
                      tickets={ticketsOf(b, docs).length}
                      art={artOf(b)}
                      now={now}
                      onOpen={() => setOpenId(b.id)}
                      onStatus={(s) => {
                        hold();
                        setStatus(b, s);
                      }}
                    />
                  ))}
                </ul>
              ) : (
                <p className="td-none">{!urgent.filter(forMe).length ? NONE_MINE : urgent.length === 1 ? "The urgent one is at the top." : "The urgent ones are at the top."}</p>
              )}
            </GroupCard>
          )}
          {lists.map(([name, items]) => (
            <ListCard
              key={name}
              name={name}
              items={items}
              only={inList}
              hasCard={hasCard}
              none={items.some((i) => hasCard(i) && forMe(i)) ? "What is urgent is at the top." : NONE_MINE}
              unfold={unfoldOf(name)}
              onTick={tick}
              onAdd={(t) => addToList(name, t)}
              onOpen={(i) => setItemId(i.id)}
              onManage={items.every((i) => mayChangeLine(trip, i, user.id, canEdit)) ? () => setListOpen(name) : undefined}
            />
          ))}

          {ideas.length > 0 && (
            <>
              <div className="td-sec">
                <PaperHead title="Good to start with" />
              </div>
              <div className="td-sug">
                {ideas.map((x) => (
                  <button key={x.label} type="button" onClick={() => (x.booking ? setForm({ booking: null, draft: { ...x.booking, ready: true } }) : addToList(x.list!, x.label))}>
                    <Icon name="plus" className="w-[17px] h-[17px]" strokeWidth={1.9} />
                    {x.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </TabBody>

      {adding && (
        <AddSheet
          lists={lists.map(([name]) => name)}
          onBooking={(title, more) => void addBooking(title, more)}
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
          at={atOf(open)}
          art={artOf(open)}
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
      {openItem && <ItemSheet item={openItem} onTick={tick} onClose={() => setItemId(null)} />}
      {listOpen !== null && <ListSheet name={listOpen} items={savedLines.filter((i) => i.group === listOpen)} others={lists.map(([n]) => n).filter((n) => n !== listOpen)} onClose={() => setListOpen(null)} />}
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
    </>
  );
}
