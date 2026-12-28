"use client";

import { useRef, useState, type FormEvent } from "react";
import { STATUS_LABEL, bookingStatus, statusPatch, ticketsOf } from "@/lib/bookings";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { removeWithUndo } from "@/lib/ops";
import type { PlacePhoto } from "@/lib/placePhoto";
import { repo } from "@/lib/repo";
import { whenShort, type StopAt } from "@/lib/soon";
import { VAULT_STYLE } from "@/lib/theme";
import { BOOKING_STATUSES, BOOKING_TAGS, type Booking, type BookingStatus, type BookingTag, type TripDoc, type VaultCategory } from "@/lib/types";
import { paperBtn } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { VaultCategoryField } from "../CategoryPicker";
import { shortPlace } from "../placeName";
import { StopPickerField } from "../StopPicker";
import { useTripData } from "../TripContext";
import { Choice, Pic, SheetLine, SwitchLine } from "./bits";

const STATUS_OPTIONS = BOOKING_STATUSES.map((k) => ({ key: k, label: STATUS_LABEL[k] }));

/** One booking: where it stands, whether it is urgent, its tickets, and the way to edit or remove it. */
export function BookingSheet({ booking: b, at, photo, onClose, onStatus, onAttach, onView, onEdit }: { booking: Booking; at?: StopAt; photo?: PlacePhoto; onClose: () => void; onStatus: (s: BookingStatus) => void; onAttach: () => void; onView: (d: TripDoc) => void; onEdit: () => void }) {
  const { trip, docs } = useTripData();
  const now = useNow(60_000);
  const tickets = ticketsOf(b, docs);
  // What it was before it was made urgent, so turning Urgent off again puts "Optional" back
  const calm = useRef<BookingTag>(b.tag === "Urgent" ? "Book Early" : b.tag);
  const lines = [at ? shortPlace(at.stop.place) : "", [at ? whenShort(trip, at, now) : "Whole trip", b.tag === "Optional" ? "optional" : ""].filter(Boolean).join(", ")].filter(Boolean);

  async function remove() {
    onClose();
    const undo = await removeWithUndo(trip.id, "bookings", b);
    toast(tickets.length ? `Removed “${b.title}”. Its ticket stays in the Vault` : `Removed “${b.title}”`, { label: "Undo", run: () => void undo() });
  }

  return (
    <Sheet open onClose={onClose} title="Booking">
      <div className="td-sh">
        <Pic photo={photo} icon={VAULT_STYLE[b.category]?.icon ?? "ticket"} />
        <span>
          <b>{b.title}</b>
          {lines.map((l) => (
            <small key={l}>{l}</small>
          ))}
        </span>
      </div>
      <Choice
        label="Where this booking stands"
        options={STATUS_OPTIONS}
        value={bookingStatus(b)}
        onChange={(s) => {
          onClose();
          onStatus(s);
        }}
      />
      <div>
        <SwitchLine label="Urgent" checked={b.tag === "Urgent"} onChange={(on) => void repo().update(trip.id, "bookings", b.id, { tag: on ? "Urgent" : calm.current })} />
        <div className="border-t border-line">
          {tickets.map((d) => (
            <SheetLine key={d.id} icon="ticket" label={tickets.length === 1 ? "Show the ticket" : d.title} sub={tickets.length === 1 ? d.title : undefined} onClick={() => onView(d)} />
          ))}
          <SheetLine icon="paperclip" label={tickets.length ? "Attach another ticket" : "Attach a ticket"} onClick={onAttach} />
          <SheetLine icon="pencil" label="Edit booking" sub="Name, stop, kind and priority" onClick={onEdit} />
          <SheetLine icon="trash" label="Remove from the list" red onClick={() => void remove()} />
        </div>
      </div>
    </Sheet>
  );
}

export type BookingDraft = { title?: string; category?: VaultCategory; tag?: BookingTag; stopId?: string };

const PRIORITY: Record<BookingTag, string> = { Urgent: "Urgent", "Book Early": "Book early", Optional: "Optional" };

/** Every detail of a booking: a new one, or one being edited. */
export function BookingForm({ booking, draft, onAdded, onClose }: { booking: Booking | null; draft?: BookingDraft; onAdded?: () => void; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [title, setTitle] = useState(booking?.title ?? draft?.title ?? "");
  const [tag, setTag] = useState<BookingTag>(booking?.tag ?? draft?.tag ?? "Book Early");
  const [category, setCategory] = useState<VaultCategory>(booking?.category ?? draft?.category ?? "Hotels & Stays");
  const [stopId, setStopId] = useState(booking?.stopId ?? draft?.stopId ?? "");
  const [status, setStatus] = useState<BookingStatus>(booking ? bookingStatus(booking) : "open");

  async function save(e: FormEvent) {
    e.preventDefault();
    const data = { title: title.trim(), tag, category, stopId: stopId || null, ...statusPatch(status) };
    if (!data.title) return;
    if (booking) {
      await repo().update(trip.id, "bookings", booking.id, data);
      toast("Booking saved");
    } else {
      const id = newId();
      await repo().add(trip.id, "bookings", { ...data, id, tripId: trip.id, docId: null, createdAt: Date.now(), createdBy: user.id });
      onAdded?.();
      toast(`${data.title} added`, { label: "Undo", run: () => void repo().remove(trip.id, "bookings", id) });
    }
    onClose();
  }

  return (
    <Sheet
      open
      guard
      onClose={onClose}
      title={booking ? "Edit booking" : "Add a booking"}
      footer={
        <button type="submit" form="booking-form" disabled={!title.trim()} className={paperBtn("navy", "w-full")}>
          {booking ? "Save" : "Add booking"}
        </button>
      }
    >
      <form id="booking-form" onSubmit={save} className="space-y-3">
        <div>
          <label className="td-lab" htmlFor="bk-title">
            What needs booking
          </label>
          <input id="bk-title" required autoFocus={!booking && !draft?.title} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Hotel for day 3" className="td-wf" />
        </div>
        <div>
          <span className="td-lab">Priority</span>
          <Choice label="Priority" options={BOOKING_TAGS.map((t) => ({ key: t, label: PRIORITY[t] }))} value={tag} onChange={setTag} />
        </div>
        <div>
          <span className="td-lab">Where it stands</span>
          <Choice label="Where this booking stands" options={STATUS_OPTIONS} value={status} onChange={setStatus} />
        </div>
        <div>
          <label className="td-lab" htmlFor="bk-stop">
            For which stop
          </label>
          <div className="td-pick">
            <StopPickerField id="bk-stop" value={stopId} onChange={setStopId} generalLabel="Whole trip" title="Booking for which stop?" />
          </div>
        </div>
        <div>
          <label className="td-lab" htmlFor="bk-cat">
            Kind of booking
          </label>
          <div className="td-pick">
            <VaultCategoryField id="bk-cat" value={category} onChange={setCategory} />
          </div>
        </div>
      </form>
    </Sheet>
  );
}
