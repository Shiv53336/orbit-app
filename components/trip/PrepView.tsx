"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { STATUS_LABEL, bookingStatus, nextStatus, sortBookings, statusPatch, ticketsOf } from "@/lib/bookings";
import { newId } from "@/lib/ids";
import { removeWithUndo } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { BOOKING_STATUSES, BOOKING_TAGS, type Booking, type BookingStatus, type BookingTag, type ChecklistItem, type TripDoc, type VaultCategory } from "@/lib/types";
import { TodoArt } from "../ui/EmptyArt";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Checkbox } from "../ui/Toggle";
import { Segmented } from "../ui/Segmented";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { VaultCategoryField } from "./CategoryPicker";
import { DocSheet, type DocPreset } from "./DocSheet";
import { StopPickerField, StopPickerSheet, dayPick, parsePick } from "./StopPicker";
import { DocViewer } from "./DocViewer";
import { SectionLabel, useStopIndex } from "./parts";
import { useTripData } from "./TripContext";
import { shortPlace } from "./placeName";

/**
 * Bookings are grouped into cards by state, and colour has one job: the card's edge and count.
 * Red is urgent, gold still to book, blue in progress, green booked.
 * The pill repeats that colour, so "To book" and "Booked" can't be mixed up. What's finished folds away.
 * Tags are not chips: Optional is plain text, and the default "Book Early" is not shown at all.
 */

/** The pill is the control that moves a booking on; its card's edge and header carry the colour. */
const STATUS_PILL: Record<BookingStatus, string> = {
  open: "bg-gold-50 border border-gold-400 text-gold-800",
  progress: "bg-orbit-50 border border-orbit-400 text-orbit-700",
  booked: "bg-success-tint border border-transparent text-success",
};

const SUGGESTED_GROUPS = ["Documents", "Dress code", "Car & road prep"];

/** One tap to start the usual bookings; each opens the booking form filled in. */
const BOOKING_STARTERS: { label: string; title: string; category: VaultCategory }[] = [
  { label: "Stay", title: "Hotel stay", category: "Hotels & Stays" },
  { label: "Timed entry", title: "Timed entry tickets", category: "Tickets & Darshan" },
  { label: "Train / Flight", title: "Train / flight tickets", category: "Tickets & Darshan" },
  { label: "Ferry / Cab", title: "Ferry / cab", category: "Car & Road" },
];

/** One tap to start a checklist with a couple of common items, which the group can edit or remove. */
const CHECKLIST_STARTERS: { group: string; items: string[] }[] = [
  { group: "Documents", items: ["Photo ID for everyone", "Tickets saved offline"] },
  { group: "Packing", items: ["Phone chargers and power bank", "Comfortable walking shoes"] },
  { group: "Medicines", items: ["Basic first-aid kit", "Everyone's regular medicines"] },
];

export function PrepView({ addOpen = false, onAddClose, newListAsk = 0 }: { addOpen?: boolean; onAddClose?: () => void; /** Bumped by the header's Add › Checklist */ newListAsk?: number }) {
  // canEdit is false only for an agency's clients: bookings are the agency's, so they get the checklists alone
  const { trip, user, bookings, checklist, docs, canEdit } = useTripData();
  const stops = useStopIndex();
  const [bookingEdit, setBookingEdit] = useState<Booking | BookingDraft | null>(null);
  const [attach, setAttach] = useState<DocPreset | null>(null);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  /** A booking with several tickets: the list of them, to open one */
  const [ticketsFor, setTicketsFor] = useState<string | null>(null);
  const [showBooked, setShowBooked] = useState(false);
  const [newGroup, setNewGroup] = useState("");
  /** Lists named but still empty: they exist here until their first item is typed */
  const [pendingGroups, setPendingGroups] = useState<string[]>([]);
  const listInput = useRef<HTMLInputElement>(null);
  /** On the empty card, "+ Your own list" opens the list-name field right there */
  const [ownList, setOwnList] = useState(false);

  // In the order of the trip, so a booking takes its place by day as soon as it is added
  const sortedBookings = useMemo(() => sortBookings(bookings, stops), [bookings, stops]);
  // One card per state, each with the same header and coloured edge; inside a card the order is by trip day.
  // Urgent bookings that are not booked yet come first, in red.
  const isUrgent = (b: Booking) => b.tag === "Urgent" && bookingStatus(b) !== "booked";
  const optional = bookings.filter((b) => b.tag === "Optional" && bookingStatus(b) === "open").length;
  const bookingGroups = [
    { key: "urgent", title: "Urgent", edge: "border-l-danger-solid", tone: "text-danger", list: sortedBookings.filter(isUrgent), count: (n: number) => `${n} to book` },
    { key: "open", title: "To book", edge: "border-l-gold-400", tone: "text-gold-800", list: sortedBookings.filter((b) => !isUrgent(b) && bookingStatus(b) === "open"), count: (n: number) => (optional ? [n - optional ? `${n - optional} left` : "", `${optional} optional`].filter(Boolean).join(" · ") : `${n} left`) },
    { key: "progress", title: "In progress", edge: "border-l-orbit-400", tone: "text-orbit-500", list: sortedBookings.filter((b) => !isUrgent(b) && bookingStatus(b) === "progress"), count: (n: number) => `${n} started` },
    { key: "booked", title: "Booked", edge: "border-l-success", tone: "text-success", list: sortedBookings.filter((b) => bookingStatus(b) === "booked"), count: (n: number) => `${n} done` },
  ].filter((g) => g.list.length > 0);
  const groups = useMemo(() => {
    const g = new Map<string, typeof checklist>();
    for (const item of [...checklist].sort((a, b) => a.createdAt - b.createdAt)) g.set(item.group, [...(g.get(item.group) ?? []), item]);
    return [...g.entries()];
  }, [checklist]);

  const bDone = bookings.filter((b) => bookingStatus(b) === "booked").length;
  const bPart = bookings.filter((b) => bookingStatus(b) === "progress").length;
  const cDone = checklist.filter((c) => c.done).length;
  const total = bookings.length + checklist.length;
  const emptyLists = pendingGroups.filter((g) => !groups.some(([x]) => x === g));
  // Header › Add › Checklist: show the list name field and put the cursor in it
  useEffect(() => {
    if (!newListAsk) return;
    setOwnList(true);
    requestAnimationFrame(() => {
      listInput.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      listInput.current?.focus({ preventScroll: true });
    });
  }, [newListAsk]);
  const pct = total ? Math.round(((bDone + cDone) / total) * 100) : 0;

  async function addItem(group: string, text: string) {
    const t = text.trim();
    if (!t) return;
    await repo().add(trip.id, "checklist", { id: newId(), tripId: trip.id, group: group.trim().slice(0, 40), text: t.slice(0, 120), done: false, createdAt: Date.now(), createdBy: user.id });
  }

  async function startChecklist(st: (typeof CHECKLIST_STARTERS)[number]) {
    for (const it of st.items) await addItem(st.group, it);
    toast(`Started a ${st.group} list`);
  }

  const chipCls = "min-h-11 px-3.5 rounded-full border border-line t-label font-semibold text-orbit-700 active:scale-95 transition";
  const bookingStarters = BOOKING_STARTERS.map((st) => (
    <button key={st.label} type="button" onClick={() => setBookingEdit({ title: st.title, category: st.category })} className={cn(chipCls, total ? "bg-card shadow-xs" : "bg-warmbg")}>
      + {st.label}
    </button>
  ));
  // Anything the starters don't cover: a booking under "Other", named by the person
  bookingStarters.push(
    <button key="other" type="button" onClick={() => setBookingEdit({ category: "Other" })} className={cn(chipCls, total ? "bg-card shadow-xs" : "bg-warmbg")}>
      + Something else
    </button>,
  );
  const checklistStarters = CHECKLIST_STARTERS.map((st) => (
    <button key={st.group} type="button" onClick={() => void startChecklist(st)} className={cn(chipCls, total ? "bg-card shadow-xs" : "bg-warmbg")}>
      + {st.group}
    </button>
  ));
  const listForm = (
    <form onSubmit={addGroup} className="flex gap-2">
      <input
        value={newGroup}
        ref={listInput}
        onChange={(e) => setNewGroup(e.target.value)}
        list="prep-groups"
        maxLength={40}
        autoFocus={total === 0}
        aria-label="New checklist name"
        placeholder={groups.length ? "New checklist (e.g., Medicines)" : total ? "Start a checklist (e.g., Documents)" : "Name your list (e.g., Snacks)"}
        className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-card border border-dashed border-control text-base text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-500"
      />
      <datalist id="prep-groups">
        {SUGGESTED_GROUPS.filter((g) => !groups.some(([x]) => x === g)).map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <button type="submit" disabled={!newGroup.trim()} className={buttonCls({ variant: "primary", size: "md" })}>
        Add list
      </button>
    </form>
  );

  async function addGroup(e: FormEvent) {
    e.preventDefault();
    const g = newGroup.trim();
    if (!g) return;
    // No placeholder item: the list starts empty with its "+ Add item" field ready
    if (!groups.some(([x]) => x === g)) setPendingGroups((p) => (p.includes(g) ? p : [...p, g]));
    setNewGroup("");
  }

  return (
    <>
      {total === 0 ? (
        // Nothing yet: what this tab is for, with the starters inside the card
        <div className="bg-card rounded-3xl border border-line shadow-xs px-5 pt-5 pb-5 text-center">
          <TodoArt />
          <h2 className="mt-3 t-headline text-ink">Bookings and packing, ready</h2>
          <p className="t-body text-muted mt-1.5 mx-auto max-w-[290px]">{canEdit ? "Track stays, tickets and shared checklists for the whole group." : "Shared checklists for the whole group."}</p>
          {canEdit && (
            <>
              <p className="t-label font-semibold text-muted mt-4 mb-2">Bookings</p>
              <div className="flex flex-wrap justify-center gap-2">{bookingStarters}</div>
            </>
          )}
          <p className="t-label font-semibold text-muted mt-4 mb-2">Checklists</p>
          <div className="flex flex-wrap justify-center gap-2">
            {checklistStarters}
            {!ownList && (
              <button type="button" onClick={() => setOwnList(true)} className={cn(chipCls, "bg-warmbg")}>
                + Your own list
              </button>
            )}
          </div>
          {ownList && <div className="mt-3 text-left">{listForm}</div>}
        </div>
      ) : (
        <div className="bg-card rounded-2xl p-4 border border-line shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="t-title text-ink">Trip readiness</h2>
            <span className={cn("px-2.5 py-0.5 rounded-full t-label font-semibold", pct >= 100 ? "bg-success-tint text-success" : "bg-well text-ink")}>{pct}% ready</span>
          </div>
          <div className="w-full h-2 bg-well rounded-full overflow-hidden" aria-hidden>
            <div className="h-full bg-orbit-600 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
          <p className="t-label text-muted mt-2">
            {[bookings.length ? `${bDone} of ${bookings.length} booked${bPart ? `, ${bPart} in progress` : ""}` : "", checklist.length ? `${cDone} of ${checklist.length} ticked off` : ""].filter(Boolean).join(" · ")}
          </p>
        </div>
      )}

      {total > 0 && canEdit && (
        <div className="space-y-2.5">
          <SectionLabel
            right={
              <button type="button" onClick={() => setBookingEdit({})} className="min-h-11 px-2 -my-2 -mr-2 t-label font-semibold text-orbit-700">
                + Add booking
              </button>
            }
          >
            Advance bookings
          </SectionLabel>
          {sortedBookings.length === 0 ? (
            <div className="flex flex-wrap gap-2">{bookingStarters}</div>
          ) : (
            bookingGroups.map((g) => (
            <div key={g.key} className={cn("bg-card rounded-2xl border border-line border-l-[5px] shadow-xs divide-y divide-line overflow-hidden", g.edge)}>
              {g.key === "booked" ? (
                <h3>
                  <button type="button" onClick={() => setShowBooked((o) => !o)} aria-expanded={showBooked} className="w-full px-4 min-h-12 flex items-center gap-2 text-left">
                    <span className="flex-1 t-title text-ink">{g.title}</span>
                    <span className={cn("t-label font-semibold", g.tone)}>{g.count(g.list.length)}</span>
                    <Icon name="chevronDown" className={cn("w-4 h-4 text-muted transition-transform", showBooked && "rotate-180")} strokeWidth={2.4} />
                  </button>
                </h3>
              ) : (
                <div className="px-4 min-h-11 flex items-center justify-between gap-2">
                  <h3 className="t-title text-ink">{g.title}</h3>
                  <span className={cn("t-label font-semibold", g.tone)}>{g.count(g.list.length)}</span>
                </div>
              )}
              {(g.key !== "booked" || showBooked) && g.list.map((b) => {
                const tickets = ticketsOf(b, docs);
                const at = b.stopId ? stops.get(b.stopId) : undefined;
                const st = bookingStatus(b);
                const linkCls = "min-h-11 -mb-2.5 t-label font-semibold text-orbit-700 inline-flex items-center gap-1.5";
                const attachMore = () => setAttach({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id });
                return (
                  <div key={b.id} className="px-4 py-3 flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <button type="button" onClick={() => setBookingEdit(b)} className={cn("block w-full min-h-11 -my-2.5 py-2.5 text-left t-body font-semibold hover:text-orbit-700", st === "booked" ? "text-muted" : "text-ink")}>
                        <span className="line-clamp-2">{b.title}</span>
                      </button>
                      <div className="flex items-center gap-1.5 mt-1 min-w-0">
                        <span className="t-label text-muted">
                          {b.tag === "Optional" ? "Optional · " : ""}
                          {at ? `Day ${at.day} · ${shortPlace(at.stop.place)}` : "Whole trip"}
                        </span>
                      </div>
                      {tickets.length ? (
                        <div className="flex flex-wrap items-center gap-x-4">
                          <button type="button" onClick={() => (tickets.length === 1 ? setViewDoc(tickets[0]) : setTicketsFor(b.id))} className={linkCls}>
                            <Icon name="ticket" className="w-3.5 h-3.5 shrink-0" />
                            {tickets.length === 1 ? "Ticket in the Vault" : `${tickets.length} tickets in the Vault`}
                          </button>
                          <button type="button" onClick={attachMore} className={linkCls}>
                            <Icon name="plus" className="w-3.5 h-3.5 shrink-0" strokeWidth={2.6} />
                            Add another
                          </button>
                        </div>
                      ) : (
                        <button type="button" onClick={attachMore} className={linkCls}>
                          <Icon name="paperclip" className="w-3.5 h-3.5 shrink-0" />
                          Attach tickets
                        </button>
                      )}
                    </div>
                    {/* The pill says where it stands; a tap moves it one step: To book, In progress, Booked */}
                    <button
                      type="button"
                      onClick={() => repo().update(trip.id, "bookings", b.id, statusPatch(nextStatus(st)))}
                      aria-label={`${b.title}: ${STATUS_LABEL[st]}. Tap to mark ${STATUS_LABEL[nextStatus(st)]}`}
                      className={cn("shrink-0 min-h-11 px-3.5 rounded-full t-label font-semibold inline-flex items-center gap-1 whitespace-nowrap transition", STATUS_PILL[st])}
                    >
                      {st === "booked" && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={2.8} />}
                      {STATUS_LABEL[st]}
                    </button>
                  </div>
                );
              })}
            </div>
            ))
          )}
        </div>

      )}

      <div className="space-y-3">
        {(total > 0 || emptyLists.length > 0) && <SectionLabel>Checklists</SectionLabel>}
        {total > 0 && groups.length === 0 && emptyLists.length === 0 && <div className="flex flex-wrap gap-2">{checklistStarters}</div>}
        {groups.map(([group, items]) => (
          <ChecklistCard key={group} group={group} items={items} onAdd={(t) => addItem(group, t)} />
        ))}
        {emptyLists.map((group) => (
          <ChecklistCard key={`new-${group}`} group={group} items={[]} autoFocus onAdd={(t) => addItem(group, t)} onDiscard={() => setPendingGroups((p) => p.filter((x) => x !== group))} />
        ))}
        {total > 0 && listForm}
      </div>

      {(bookingEdit || addOpen) && (
        <BookingSheet
          booking={bookingEdit && "id" in bookingEdit ? bookingEdit : null}
          draft={bookingEdit && !("id" in bookingEdit) ? bookingEdit : undefined}
          onClose={() => {
            setBookingEdit(null);
            onAddClose?.();
          }}
        />
      )}
      {attach && <DocSheet doc={null} preset={attach} onClose={() => setAttach(null)} />}
      {ticketsFor && <TicketsSheet booking={bookings.find((b) => b.id === ticketsFor)} docs={docs} onView={setViewDoc} onClose={() => setTicketsFor(null)} />}
      {viewDoc && <DocViewer doc={viewDoc} onClose={() => setViewDoc(null)} />}
    </>
  );
}

function ChecklistCard({ group, items, onAdd, autoFocus = false, onDiscard }: { group: string; items: ChecklistItem[]; onAdd: (text: string) => Promise<void>; autoFocus?: boolean; onDiscard?: () => void }) {
  const { trip } = useTripData();
  const stops = useStopIndex();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  /** The item whose day or stop is being picked */
  const [linking, setLinking] = useState<ChecklistItem | null>(null);

  /** "Day 3 · Tirumala darshan" for an item tied to a stop, "Day 3" for a whole day, nothing when it isn't linked */
  function linkOf(item: ChecklistItem): string {
    const at = item.stopId ? stops.get(item.stopId) : undefined;
    if (at) return `Day ${at.day} · ${at.stop.place}`;
    return item.day && item.day <= trip.days.length ? `Day ${item.day}` : "";
  }

  async function commit(id: string) {
    const t = draft.trim();
    setEditing(null);
    if (t) await repo().update(trip.id, "checklist", id, { text: t.slice(0, 120) });
  }

  const doneCount = items.filter((i) => i.done).length;
  const allDone = items.length > 0 && doneCount === items.length;
  // A list that was finished when the screen opened is folded; ticking the last item doesn't pull it away
  const [open, setOpen] = useState(!allDone);

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} aria-expanded={false} className="w-full min-h-12 px-3.5 bg-card rounded-2xl border border-line border-l-[5px] border-l-success shadow-xs flex items-center gap-2 text-left">
        <span className="flex-1 min-w-0 t-title text-ink">{group}</span>
        <span className="t-label font-semibold text-success">
          {doneCount} of {items.length}
        </span>
        <Icon name="chevronDown" className="w-4 h-4 text-muted" strokeWidth={2.4} />
      </button>
    );

  return (
    <div className={cn("bg-card rounded-2xl p-3.5 border border-line border-l-[5px] shadow-xs space-y-1.5", allDone ? "border-l-success" : "border-l-gold-400")}>
      <div className="min-h-8 flex items-center justify-between gap-2">
        <h3 className="t-title text-ink">{group}</h3>
        {items.length > 0 ? (
          <span className={cn("t-label font-semibold", allDone ? "text-success" : "text-gold-800")}>
            {doneCount} of {items.length}
          </span>
        ) : (
          onDiscard && (
            <button type="button" onClick={onDiscard} aria-label={`Discard the empty list ${group}`} className="w-11 h-11 -my-2.5 -mr-2.5 rounded-full text-muted hover:text-ink shrink-0 flex items-center justify-center">
              <Icon name="x" className="w-4 h-4" />
            </button>
          )
        )}
      </div>
      {items.length === 0 && <p className="t-label text-muted">Empty for now: type the first item below.</p>}
      <div className="divide-y divide-line">
        {items.map((item) => {
          const link = linkOf(item);
          return (
          <div key={item.id} className="flex items-center gap-2.5 py-2">
            <Checkbox checked={item.done} onChange={(on) => repo().update(trip.id, "checklist", item.id, { done: on })} label={item.text} />
            <div className="flex-1 min-w-0">
              {editing === item.id ? (
                <input
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={() => commit(item.id)}
                  onKeyDown={(e) => e.key === "Enter" && commit(item.id)}
                  className="w-full min-w-0 px-2 py-1 rounded-lg bg-well border border-control text-base text-ink"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(item.id);
                    setDraft(item.text);
                  }}
                  className={cn("flex w-full min-w-0 min-h-11 flex-col justify-center text-left t-label", item.done ? "text-muted" : "text-ink")}
                >
                  <span className={cn(item.done && "line-through")}>{item.text}</span>
                  {link && <span className="t-label text-muted truncate max-w-full">{link}</span>}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLinking(item)}
              aria-label={link ? `${item.text}: for ${link}. Change` : `Link ${item.text} to a day or stop`}
              className={cn("w-11 h-11 -my-1.5 -mx-1.5 rounded-full shrink-0 flex items-center justify-center", link ? "text-orbit-700" : "text-muted hover:text-orbit-700")}
            >
              <Icon name="calendar" className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={async () => {
                await repo().remove(trip.id, "checklist", item.id);
                toast("Removed", { label: "Undo", run: () => repo().add(trip.id, "checklist", item) });
              }}
              aria-label={`Remove ${item.text}`}
              className="w-11 h-11 -my-1.5 -mr-2.5 rounded-full text-muted hover:text-danger shrink-0 flex items-center justify-center"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
          );
        })}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onAdd(text);
          setText("");
        }}
        className="flex gap-2 pt-1"
      >
        <input value={text} autoFocus={autoFocus} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder="+ Add item" aria-label={`Add an item to ${group}`} className="flex-1 min-w-0 min-h-11 px-3 rounded-xl bg-well border border-control text-base text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-500" />
        {text.trim() && (
          <button type="submit" className={buttonCls({ variant: "primary", size: "md" })}>
            Add
          </button>
        )}
      </form>
      {linking && (
        <StopPickerSheet
          trip={trip}
          value={linking.stopId && stops.has(linking.stopId) ? linking.stopId : linking.day ? dayPick(linking.day) : ""}
          onPick={(v) => {
            const { stopId, day } = parsePick(trip, v);
            void repo().update(trip.id, "checklist", linking.id, { stopId, day });
            toast(day ? `“${linking.text}” is now for ${stopId ? `Day ${day} · ${stops.get(stopId)?.stop.place ?? ""}` : `Day ${day}`}` : `“${linking.text}” is no longer linked`);
          }}
          onClose={() => setLinking(null)}
          generalLabel="Not linked (whole trip)"
          allowDays
          title="What is this item for?"
        />
      )}
    </div>
  );
}

/** A booking's tickets, when it has more than one: tap one to open it. */
function TicketsSheet({ booking, docs, onView, onClose }: { booking: Booking | undefined; docs: TripDoc[]; onView: (d: TripDoc) => void; onClose: () => void }) {
  const tickets = booking ? ticketsOf(booking, docs) : [];
  return (
    <Sheet open onClose={onClose} title={booking ? `Tickets for ${booking.title}` : "Tickets"}>
      <div className="divide-y divide-line">
        {tickets.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => {
              onView(d);
              onClose();
            }}
            className="w-full min-h-14 py-2.5 flex items-center gap-3 text-left"
          >
            <Icon name="ticket" className="w-4 h-4 shrink-0 text-orbit-700" />
            <span className="min-w-0 flex-1">
              <span className="block t-body font-semibold text-ink truncate">{d.title}</span>
              {d.file && <span className="block t-label text-muted truncate">{d.file.name}</span>}
            </span>
            <Icon name="chevronRight" className="w-4 h-4 shrink-0 text-muted" />
          </button>
        ))}
        {!tickets.length && <p className="py-3 t-label text-muted">No tickets attached now.</p>}
      </div>
    </Sheet>
  );
}

type BookingDraft = { title?: string; category?: VaultCategory };

function BookingSheet({ booking, draft, onClose }: { booking: Booking | null; draft?: BookingDraft; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [title, setTitle] = useState(booking?.title ?? draft?.title ?? "");
  const [tag, setTag] = useState<BookingTag>(booking?.tag ?? "Book Early");
  const [category, setCategory] = useState<VaultCategory>(booking?.category ?? draft?.category ?? "Hotels & Stays");
  const [stopId, setStopId] = useState(booking?.stopId ?? "");
  const [status, setStatus] = useState<BookingStatus>(booking ? bookingStatus(booking) : "open");

  async function save(e: FormEvent) {
    e.preventDefault();
    const data = { title: title.trim(), tag, category, stopId: stopId || null, ...statusPatch(status) };
    if (booking) await repo().update(trip.id, "bookings", booking.id, data);
    else await repo().add(trip.id, "bookings", { ...data, id: newId(), tripId: trip.id, docId: null, createdAt: Date.now(), createdBy: user.id });
    toast(booking ? "Booking updated" : `Added “${data.title}” to bookings`);
    onClose();
  }

  async function remove() {
    if (!booking) return;
    const undo = await removeWithUndo(trip.id, "bookings", booking);
    toast(`Removed “${booking.title}” · its Vault ticket stays`, { label: "Undo", run: () => void undo() });
    onClose();
  }

  return (
    <Sheet
      open
      guard
      onClose={onClose}
      title={booking ? "Edit booking" : "Add a booking"}
      footer={
        <button type="submit" form="booking-form" disabled={!title.trim()} className={primaryBtn}>
          {booking ? "Save Booking" : "Add Booking"}
        </button>
      }
    >
      <form id="booking-form" onSubmit={save} className="space-y-3">
        <div>
          <label className={labelCls} htmlFor="bk-title">
            What needs booking
          </label>
          <input id="bk-title" required autoFocus={!booking} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Hotel stay (Day 3)" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls} htmlFor="bk-tag">
              Priority
            </label>
            <select id="bk-tag" value={tag} onChange={(e) => setTag(e.target.value as BookingTag)} className={selectCls}>
              {BOOKING_TAGS.map((t) => (
                <option key={t} value={t}>{t === "Book Early" ? "Book early" : t}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="bk-cat">
              Vault category
            </label>
            <VaultCategoryField id="bk-cat" value={category} onChange={setCategory} />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="bk-stop">
            For which stop
          </label>
          <StopPickerField id="bk-stop" value={stopId} onChange={setStopId} generalLabel="Whole trip" title="Booking for which stop?" />
        </div>
        <div>
          <span className={labelCls}>Where it stands</span>
          <Segmented label="Where this booking stands" options={BOOKING_STATUSES.map((k) => ({ key: k, label: STATUS_LABEL[k] }))} value={status} onChange={setStatus} />
        </div>
        {booking && (
          <button type="button" onClick={remove} className="w-full py-2 t-label font-semibold text-danger">
            Remove booking
          </button>
        )}
      </form>
    </Sheet>
  );
}
