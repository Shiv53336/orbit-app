"use client";

import { useMemo, useState, type FormEvent } from "react";
import { newId } from "@/lib/ids";
import { repo } from "@/lib/repo";
import { BOOKING_TAGS, VAULT_CATEGORIES, type Booking, type BookingTag, type ChecklistItem, type TripDoc, type VaultCategory } from "@/lib/types";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn, selectCls } from "../ui/form";
import { DocSheet, StopOptions, type DocPreset } from "./DocSheet";
import { DocViewer } from "./DocViewer";
import { SectionLabel, useStopIndex } from "./parts";
import { useTripData } from "./TripContext";

const TAG_STYLE: Record<BookingTag, string> = {
  Urgent: "bg-rose-50 text-rose-700",
  "Book Early": "bg-amber-50 text-amber-700",
  Optional: "bg-slate-100 text-slate-600",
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
      <div className="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-sm space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Trip Readiness</h2>
            <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
              Bookings: {bDone}/{bookings.length} • Checklist: {cDone}/{checklist.length}
            </p>
          </div>
          <span className="text-xs font-extrabold px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-700">{pct}%</span>
        </div>
        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
          <div className="h-full bg-linear-to-r from-indigo-600 to-emerald-500 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="space-y-2.5">
        <SectionLabel
          right={
            <button type="button" onClick={() => setBookingEdit("new")} className="text-[11px] font-extrabold text-indigo-600">
              + Add
            </button>
          }
        >
          Advance Bookings
        </SectionLabel>
        {sortedBookings.length === 0 && <p className="text-xs text-slate-400 bg-white rounded-2xl border border-dashed border-slate-200 p-4 text-center">Rooms, darshan slots, ferries — add what needs booking ahead.</p>}
        {sortedBookings.map((b) => {
          const doc = b.docId ? docs.find((d) => d.id === b.docId) : undefined;
          const at = b.stopId ? stops.get(b.stopId) : undefined;
          return (
            <div key={b.id} className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={cn("text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded whitespace-nowrap shrink-0", TAG_STYLE[b.tag])}>{b.tag}</span>
                  {at && <span className="text-[10px] font-semibold text-slate-400 truncate">Day {at.day} • {at.stop.place}</span>}
                </div>
                <button type="button" onClick={() => setBookingEdit(b)} className="block text-left text-xs font-extrabold text-slate-900 mt-1 truncate max-w-full hover:text-indigo-700">
                  {b.title}
                </button>
                {doc ? (
                  <button type="button" onClick={() => setViewDoc(doc)} className="text-[10px] font-bold text-indigo-600 hover:underline mt-0.5">
                    🎫 Attached in Vault ✓
                  </button>
                ) : (
                  <button type="button" onClick={() => setAttach({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id })} className="text-[10px] font-bold text-indigo-600 hover:underline mt-0.5">
                    + Attach to Vault
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => repo().update(trip.id, "bookings", b.id, { booked: !b.booked })}
                aria-pressed={b.booked}
                className={cn(
                  "shrink-0 px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold transition border",
                  b.booked ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200",
                )}
              >
                {b.booked ? "Booked ✓" : "To Book"}
              </button>
            </div>
          );
        })}
      </div>

      <div className="space-y-3">
        <SectionLabel>Prep Checklists</SectionLabel>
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
            className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-white border border-dashed border-slate-300 text-base md:text-xs focus:outline-none focus:border-indigo-500"
          />
          <datalist id="prep-groups">
            {SUGGESTED_GROUPS.filter((g) => !groups.some(([x]) => x === g)).map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
          <button type="submit" disabled={!newGroup.trim()} className="px-3.5 rounded-xl bg-indigo-600 disabled:opacity-40 text-white text-xs font-bold">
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
    <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-xs space-y-1.5">
      <h4 className="text-xs font-extrabold text-slate-800">{group}</h4>
      <div className="divide-y divide-slate-100">
        {items.map((item) => (
          <div key={item.id} className="flex items-center gap-2.5 py-2">
            <input
              type="checkbox"
              checked={item.done}
              onChange={() => repo().update(trip.id, "checklist", item.id, { done: !item.done })}
              aria-label={item.text}
              className="w-4 h-4 accent-indigo-600 rounded shrink-0"
            />
            {editing === item.id ? (
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => commit(item.id)}
                onKeyDown={(e) => e.key === "Enter" && commit(item.id)}
                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-base md:text-xs"
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditing(item.id);
                  setDraft(item.text);
                }}
                className={cn("flex-1 min-w-0 text-left text-xs font-medium", item.done ? "line-through text-slate-400" : "text-slate-700")}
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
              className="p-1 text-slate-300 hover:text-rose-600 shrink-0"
            >
              <Icon name="x" className="w-3.5 h-3.5" />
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
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder="+ Add item" className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-base md:text-xs focus:outline-none focus:border-indigo-500" />
        {text.trim() && (
          <button type="submit" className="px-2.5 rounded-lg bg-indigo-600 text-white text-[11px] font-bold">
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
    <Sheet open onClose={onClose} title={booking ? "Edit Booking" : "Add Advance Booking"}>
      <form onSubmit={save} className="space-y-3">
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
            <select id="bk-cat" value={category} onChange={(e) => setCategory(e.target.value as VaultCategory)} className={selectCls}>
              {VAULT_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="bk-stop">
            For which stop
          </label>
          <select id="bk-stop" value={stopId} onChange={(e) => setStopId(e.target.value)} className={selectCls}>
            <StopOptions trip={trip} generalLabel="Whole trip" />
          </select>
        </div>
        <button type="submit" disabled={!title.trim()} className={primaryBtn}>
          {booking ? "Save Booking" : "Add Booking"}
        </button>
        {booking && (
          <button type="button" onClick={remove} className="w-full py-2 text-xs font-bold text-rose-600">
            Remove booking
          </button>
        )}
      </form>
    </Sheet>
  );
}
