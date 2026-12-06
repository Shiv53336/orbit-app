"use client";

import { useMemo, useState, type FormEvent } from "react";
import { newId } from "@/lib/ids";
import { repo } from "@/lib/repo";
import { BOOKING_TAGS, type Booking, type BookingTag, type ChecklistItem, type TripDoc, type VaultCategory } from "@/lib/types";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { VaultCategoryField } from "./CategoryPicker";
import { DocSheet, type DocPreset } from "./DocSheet";
import { StopPickerField } from "./StopPicker";
import { DocViewer } from "./DocViewer";
import { SectionLabel, useStopIndex } from "./parts";
import { useTripData } from "./TripContext";

const TAG_STYLE: Record<BookingTag, string> = {
  Urgent: "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300",
  "Book Early": "bg-terracotta-50 text-terracotta-700",
  Optional: "bg-well text-muted",
};

const SUGGESTED_GROUPS = ["Documents", "Temple Dress Code", "Car & Road Prep"];

export function PrepView() {
  const { trip, user, bookings, checklist, docs } = useTripData();
  const stops = useStopIndex();
  const [bookingEdit, setBookingEdit] = useState<Booking | "new" | null>(null);
  const [attach, setAttach] = useState<DocPreset | null>(null);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [newGroup, setNewGroup] = useState("");

  const sortedBookings = useMemo(() => [...bookings].sort((a, b) => Number(a.booked) - Number(b.booked) || a.createdAt - b.createdAt), [bookings]);
  const groups = useMemo(() => {
    const g = new Map<string, typeof checklist>();
    for (const item of [...checklist].sort((a, b) => a.createdAt - b.createdAt)) g.set(item.group, [...(g.get(item.group) ?? []), item]);
    return [...g.entries()];
  }, [checklist]);

  const bDone = bookings.filter((b) => b.booked).length;
  const cDone = checklist.filter((c) => c.done).length;
  const total = bookings.length + checklist.length;
  const pct = total ? Math.round(((bDone + cDone) / total) * 100) : 0;

  async function addItem(group: string, text: string) {
    const t = text.trim();
    if (!t) return;
    await repo().add(trip.id, "checklist", { id: newId(), tripId: trip.id, group: group.trim().slice(0, 40), text: t.slice(0, 120), done: false, createdAt: Date.now(), createdBy: user.id });
  }

  async function addGroup(e: FormEvent) {
    e.preventDefault();
    const g = newGroup.trim();
    if (!g) return;
    await addItem(g, "First item — tap to edit text");
    setNewGroup("");
  }

  return (
    <>
      <div className="bg-card rounded-3xl p-4 border border-line shadow-sm space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="t-title text-ink">Trip readiness</h2>
            <p className="t-label font-medium text-muted mt-0.5">
              Bookings: {bDone}/{bookings.length} · Checklist: {cDone}/{checklist.length}
            </p>
          </div>
          <span className="t-label px-2.5 py-1 rounded-xl bg-orbit-50 text-orbit-700">{pct}%</span>
        </div>
        <div className="w-full h-2 bg-well rounded-full overflow-hidden">
          <div className="h-full bg-linear-to-r from-orbit-600 to-emerald-500 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="space-y-2.5">
        <SectionLabel
          right={
            <button type="button" onClick={() => setBookingEdit("new")} className="min-h-11 px-2 -my-2 -mr-2 t-label font-bold text-orbit-700">
              + Add booking
            </button>
          }
        >
          Advance Bookings
        </SectionLabel>
        {sortedBookings.length === 0 && <p className="t-label font-medium text-muted bg-card rounded-2xl border border-dashed border-line p-4 text-center">Rooms, darshan slots, ferries — add what needs booking ahead.</p>}
        {sortedBookings.map((b) => {
          const doc = b.docId ? docs.find((d) => d.id === b.docId) : undefined;
          const at = b.stopId ? stops.get(b.stopId) : undefined;
          return (
            <div key={b.id} className="bg-card rounded-2xl p-3.5 border border-line shadow-xs space-y-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={cn("t-caption uppercase px-2 py-0.5 rounded whitespace-nowrap shrink-0", TAG_STYLE[b.tag])}>{b.tag}</span>
                {at && <span className="t-caption font-medium text-muted truncate">Day {at.day} · {at.stop.place}</span>}
              </div>
              <button type="button" onClick={() => setBookingEdit(b)} className="block w-full text-left t-body font-semibold text-ink line-clamp-2 hover:text-orbit-700">
                {b.title}
              </button>
              <div className="flex flex-wrap items-center justify-between gap-x-2">
                {doc ? (
                  <button type="button" onClick={() => setViewDoc(doc)} className="min-h-11 min-w-0 t-label font-bold text-orbit-700 inline-flex items-center gap-1.5">
                    <Icon name="ticket" className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">Ticket in the Vault</span>
                  </button>
                ) : (
                  <button type="button" onClick={() => setAttach({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id })} className="min-h-11 min-w-0 t-label font-bold text-orbit-700 inline-flex items-center gap-1.5">
                    <Icon name="paperclip" className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">Attach a ticket</span>
                  </button>
                )}
                {/* A button that says what tapping does; the done state looks done */}
                <button
                  type="button"
                  onClick={() => repo().update(trip.id, "bookings", b.id, { booked: !b.booked })}
                  aria-pressed={b.booked}
                  className={cn(
                    "shrink-0 ml-auto min-h-11 px-3.5 rounded-xl t-label font-bold transition border inline-flex items-center gap-1.5",
                    b.booked ? "bg-orbit-50 text-orbit-700 border-orbit-200" : "bg-card text-orbit-700 border-orbit-600",
                  )}
                >
                  {b.booked ? <Icon name="check" className="w-4 h-4" strokeWidth={2.6} /> : <span className="w-4 h-4 rounded-full border-2 border-current" aria-hidden />}
                  {b.booked ? "Booked" : "Mark booked"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-3">
        <SectionLabel>Checklists</SectionLabel>
        {groups.map(([group, items]) => (
          <ChecklistCard key={group} group={group} items={items} onAdd={(t) => addItem(group, t)} />
        ))}
        <form onSubmit={addGroup} className="flex gap-2">
          <input
            value={newGroup}
            onChange={(e) => setNewGroup(e.target.value)}
            list="prep-groups"
            maxLength={40}
            placeholder={groups.length ? "New checklist (e.g., Medicines)" : "Start a checklist (e.g., Documents)"}
            className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-card border border-dashed border-line text-base md:text-xs text-ink placeholder:text-muted/60 focus:outline-none focus:border-orbit-500"
          />
          <datalist id="prep-groups">
            {SUGGESTED_GROUPS.filter((g) => !groups.some(([x]) => x === g)).map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
          <button type="submit" disabled={!newGroup.trim()} className="px-3.5 rounded-xl bg-orbit-600 disabled:opacity-40 text-white t-label">
            Add list
          </button>
        </form>
      </div>

      {bookingEdit && <BookingSheet booking={bookingEdit === "new" ? null : bookingEdit} onClose={() => setBookingEdit(null)} />}
      {attach && <DocSheet doc={null} preset={attach} onClose={() => setAttach(null)} />}
      {viewDoc && <DocViewer doc={viewDoc} onClose={() => setViewDoc(null)} />}
    </>
  );
}

function ChecklistCard({ group, items, onAdd }: { group: string; items: ChecklistItem[]; onAdd: (text: string) => Promise<void> }) {
  const { trip } = useTripData();
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  async function commit(id: string) {
    const t = draft.trim();
    setEditing(null);
    if (t) await repo().update(trip.id, "checklist", id, { text: t.slice(0, 120) });
  }

  return (
    <div className="bg-card rounded-2xl p-3.5 border border-line shadow-xs space-y-1.5">
      <h4 className="t-label text-ink">{group}</h4>
      <div className="divide-y divide-line">
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-2.5 py-2">
            <input
              type="checkbox"
              checked={item.done}
              onChange={() => repo().update(trip.id, "checklist", item.id, { done: !item.done })}
              aria-label={item.text}
              className="w-5 h-5 accent-orbit-600 rounded shrink-0"
            />
            {editing === item.id ? (
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => commit(item.id)}
                onKeyDown={(e) => e.key === "Enter" && commit(item.id)}
                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-well border border-line text-base md:text-xs text-ink"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditing(item.id);
                  setDraft(item.text);
                }}
                className={cn("flex-1 min-w-0 min-h-9 text-left t-label font-medium", item.done ? "line-through text-muted" : "text-ink")}
              >
                {item.text}
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                await repo().remove(trip.id, "checklist", item.id);
                toast("Removed", { label: "Undo", run: () => repo().add(trip.id, "checklist", item) });
              }}
              aria-label={`Remove ${item.text}`}
              className="w-10 h-10 -my-1 -mr-2 rounded-full text-muted hover:text-rose-500 shrink-0 flex items-center justify-center"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onAdd(text);
          setText("");
        }}
        className="flex gap-2 pt-1"
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder="+ Add item" className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-well border border-line text-base md:text-xs text-ink placeholder:text-muted/60 focus:outline-none focus:border-orbit-500" />
        {text.trim() && (
          <button type="submit" className="px-2.5 rounded-lg bg-orbit-600 text-white t-caption">
            Add
          </button>
        )}
      </form>
    </div>
  );
}

function BookingSheet({ booking, onClose }: { booking: Booking | null; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [title, setTitle] = useState(booking?.title ?? "");
  const [tag, setTag] = useState<BookingTag>(booking?.tag ?? "Book Early");
  const [category, setCategory] = useState<VaultCategory>(booking?.category ?? "Hotels & Stays");
  const [stopId, setStopId] = useState(booking?.stopId ?? "");

  async function save(e: FormEvent) {
    e.preventDefault();
    const data = { title: title.trim(), tag, category, stopId: stopId || null };
    if (booking) await repo().update(trip.id, "bookings", booking.id, data);
    else await repo().add(trip.id, "bookings", { ...data, id: newId(), tripId: trip.id, booked: false, docId: null, createdAt: Date.now(), createdBy: user.id });
    toast(booking ? "Booking updated" : `Added “${data.title}” to bookings`);
    onClose();
  }

  async function remove() {
    if (!booking) return;
    const ok = await confirmAction({ title: "Remove this booking?", message: `“${booking.title}” leaves the Prep list. Any ticket in the Vault stays.`, confirmLabel: "Remove", danger: true });
    if (!ok) return;
    await repo().remove(trip.id, "bookings", booking.id);
    onClose();
  }

  return (
    <Sheet
      open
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
          <input id="bk-title" required autoFocus={!booking} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Srirangam Stay (Day 3)" className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls} htmlFor="bk-tag">
              Priority
            </label>
            <select id="bk-tag" value={tag} onChange={(e) => setTag(e.target.value as BookingTag)} className={selectCls}>
              {BOOKING_TAGS.map((t) => (
                <option key={t}>{t}</option>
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
        {booking && (
          <button type="button" onClick={remove} className="w-full py-2 text-xs font-bold text-rose-600">
            Remove booking
          </button>
        )}
      </form>
    </Sheet>
  );
}
