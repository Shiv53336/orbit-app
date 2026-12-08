"use client";

import { useMemo, useState, type FormEvent } from "react";
import { newId } from "@/lib/ids";
import { repo } from "@/lib/repo";
import { BOOKING_TAGS, type Booking, type BookingTag, type ChecklistItem, type TripDoc, type VaultCategory } from "@/lib/types";
import { confirmAction } from "../ui/Confirm";
import { TodoArt } from "../ui/EmptyArt";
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

export function PrepView({ addOpen = false, onAddClose }: { addOpen?: boolean; onAddClose?: () => void }) {
  const { trip, user, bookings, checklist, docs } = useTripData();
  const stops = useStopIndex();
  const [bookingEdit, setBookingEdit] = useState<Booking | BookingDraft | null>(null);
  const [attach, setAttach] = useState<DocPreset | null>(null);
  const [viewDoc, setViewDoc] = useState<TripDoc | null>(null);
  const [newGroup, setNewGroup] = useState("");
  /** On the empty card, "+ Your own list" opens the list-name field right there */
  const [ownList, setOwnList] = useState(false);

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

  async function startChecklist(st: (typeof CHECKLIST_STARTERS)[number]) {
    for (const it of st.items) await addItem(st.group, it);
    toast(`Started a ${st.group} list`);
  }

  const chipCls = "min-h-11 px-3.5 rounded-full border border-line t-label font-bold text-orbit-700 active:scale-95 transition";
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
        onChange={(e) => setNewGroup(e.target.value)}
        list="prep-groups"
        maxLength={40}
        autoFocus={total === 0}
        aria-label="New checklist name"
        placeholder={groups.length ? "New checklist (e.g., Medicines)" : total ? "Start a checklist (e.g., Documents)" : "Name your list (e.g., Snacks)"}
        className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-card border border-dashed border-control text-base md:text-xs text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-500"
      />
      <datalist id="prep-groups">
        {SUGGESTED_GROUPS.filter((g) => !groups.some(([x]) => x === g)).map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <button type="submit" disabled={!newGroup.trim()} className="min-h-11 px-3.5 rounded-xl bg-orbit-600 disabled:opacity-40 text-white t-label">
        Add list
      </button>
    </form>
  );

  async function addGroup(e: FormEvent) {
    e.preventDefault();
    const g = newGroup.trim();
    if (!g) return;
    await addItem(g, "First item — tap to edit text");
    setNewGroup("");
  }

  return (
    <>
      {total === 0 ? (
        // Nothing yet: what this tab is for, with the starters inside the card
        <div className="bg-card rounded-[26px] border border-line shadow-xs px-5 pt-5 pb-5 text-center">
          <TodoArt />
          <h2 className="mt-3 text-xl leading-tight font-extrabold tracking-tight text-ink">Bookings and packing, ready</h2>
          <p className="t-body font-medium text-muted mt-1.5 mx-auto max-w-[290px] leading-relaxed">Track stays, tickets and shared checklists for the whole group.</p>
          <p className="t-eyebrow text-muted mt-4 mb-2">Bookings</p>
          <div className="flex flex-wrap justify-center gap-2">{bookingStarters}</div>
          <p className="t-eyebrow text-muted mt-4 mb-2">Checklists</p>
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
            <span className="px-2.5 py-0.5 rounded-full bg-gold-50 text-gold-800 t-caption font-extrabold">{pct}% ready</span>
          </div>
          <div className="w-full h-2 bg-well rounded-full overflow-hidden" aria-hidden>
            <div className="h-full bg-orbit-600 rounded-full transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
          <p className="t-label font-medium text-muted mt-2">
            {[bookings.length ? `${bDone} of ${bookings.length} booked` : "", checklist.length ? `${cDone} of ${checklist.length} ticked off` : ""].filter(Boolean).join(" · ")}
          </p>
        </div>
      )}

      {total > 0 && (
        <div className="space-y-2.5">
          <SectionLabel
            right={
              <button type="button" onClick={() => setBookingEdit({})} className="min-h-11 px-2 -my-2 -mr-2 t-label font-bold text-orbit-700">
                + Add booking
              </button>
            }
          >
            Advance Bookings
          </SectionLabel>
          {sortedBookings.length === 0 ? (
            <div className="flex flex-wrap gap-2">{bookingStarters}</div>
          ) : (
            <div className="bg-card rounded-2xl border border-line shadow-xs divide-y divide-line overflow-hidden">
              {sortedBookings.map((b) => {
                const doc = b.docId ? docs.find((d) => d.id === b.docId) : undefined;
                const at = b.stopId ? stops.get(b.stopId) : undefined;
                return (
                  <div key={b.id} className="px-4 py-3 flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <button type="button" onClick={() => setBookingEdit(b)} className={cn("block w-full text-left t-body font-bold line-clamp-2 hover:text-orbit-700", b.booked ? "text-muted" : "text-ink")}>
                        {b.title}
                      </button>
                      <div className="flex items-center gap-1.5 mt-1 min-w-0">
                        <span className={cn("text-[10px] leading-none font-extrabold uppercase tracking-wide px-1.5 py-1 rounded-md whitespace-nowrap shrink-0", TAG_STYLE[b.tag])}>{b.tag}</span>
                        <span className="t-caption font-medium text-muted truncate">{at ? `Day ${at.day} · ${at.stop.place}` : "Whole trip"}</span>
                      </div>
                      {doc ? (
                        <button type="button" onClick={() => setViewDoc(doc)} className="min-h-9 -mb-1.5 t-caption font-bold text-orbit-700 inline-flex items-center gap-1.5">
                          <Icon name="ticket" className="w-3.5 h-3.5 shrink-0" />
                          Ticket in the Vault
                        </button>
                      ) : (
                        <button type="button" onClick={() => setAttach({ title: b.title, category: b.category, stopId: b.stopId, bookingId: b.id })} className="min-h-9 -mb-1.5 t-caption font-bold text-orbit-700 inline-flex items-center gap-1.5">
                          <Icon name="paperclip" className="w-3.5 h-3.5 shrink-0" />
                          Attach a ticket
                        </button>
                      )}
                    </div>
                    {/* The pill says where it stands; tapping it flips it */}
                    <button
                      type="button"
                      onClick={() => repo().update(trip.id, "bookings", b.id, { booked: !b.booked })}
                      aria-pressed={b.booked}
                      aria-label={b.booked ? `${b.title}: booked. Tap to mark not booked` : `${b.title}: to book. Tap to mark booked`}
                      className={cn(
                        "shrink-0 min-h-9 px-3 rounded-full t-caption font-extrabold inline-flex items-center gap-1 transition",
                        b.booked ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-gold-50 text-gold-800",
                      )}
                    >
                      {b.booked && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={2.8} />}
                      {b.booked ? "Booked" : "To book"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

      )}

      <div className="space-y-3">
        {total > 0 && <SectionLabel>Checklists</SectionLabel>}
        {total > 0 && groups.length === 0 && <div className="flex flex-wrap gap-2">{checklistStarters}</div>}
        {groups.map(([group, items]) => (
          <ChecklistCard key={group} group={group} items={items} onAdd={(t) => addItem(group, t)} />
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
                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-well border border-control text-base md:text-xs text-ink"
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
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={120} placeholder="+ Add item" className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-well border border-control text-base md:text-xs text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-500" />
        {text.trim() && (
          <button type="submit" className="px-2.5 rounded-lg bg-orbit-600 text-white t-caption">
            Add
          </button>
        )}
      </form>
    </div>
  );
}

type BookingDraft = { title?: string; category?: VaultCategory };

function BookingSheet({ booking, draft, onClose }: { booking: Booking | null; draft?: BookingDraft; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [title, setTitle] = useState(booking?.title ?? draft?.title ?? "");
  const [tag, setTag] = useState<BookingTag>(booking?.tag ?? "Book Early");
  const [category, setCategory] = useState<VaultCategory>(booking?.category ?? draft?.category ?? "Hotels & Stays");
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
    const ok = await confirmAction({ title: "Remove this booking?", message: `“${booking.title}” leaves the To-do list. Any ticket in the Vault stays.`, confirmLabel: "Remove", danger: true });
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
          <input id="bk-title" required autoFocus={!booking} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Hotel stay (Day 3)" className={inputCls} />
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
