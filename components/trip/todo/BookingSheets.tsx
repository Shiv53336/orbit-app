"use client";

import { useRef, useState, type FormEvent } from "react";
import { STATUS_LABEL, bookingStatus, statusPatch, ticketsOf } from "@/lib/bookings";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { removeWithUndo } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { paperNoun } from "@/lib/papers";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { stopKind } from "@/lib/silhouette";
import { whenShort, type StopAt } from "@/lib/soon";
import { guessCategory, hotelIn } from "@/lib/todo";
import { BOOKING_STATUSES, BOOKING_TAGS, type Booking, type BookingStatus, type BookingTag, type TripDoc, type VaultCategory } from "@/lib/types";
import { paperBtn } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { VaultCategoryField } from "../CategoryPicker";
import { shortPlace } from "../placeName";
import { StopPickerField, dayPick, parsePick } from "../StopPicker";
import { useTripData } from "../TripContext";
import { Choice, Pic, SheetLine, SwitchLine } from "./bits";
import { WhoPicker } from "./Who";

const STATUS_OPTIONS = BOOKING_STATUSES.map((k) => ({ key: k, label: STATUS_LABEL[k] }));

/** One booking: where it stands, whether it is urgent, its tickets, and the way to edit or remove it. */
export function BookingSheet({ booking: b, at, art, onClose, onStatus, onAttach, onView, onEdit }: { booking: Booking; at?: StopAt; art: string; onClose: () => void; onStatus: (s: BookingStatus) => void; onAttach: () => void; onView: (d: TripDoc) => void; onEdit: () => void }) {
  const { trip, docs } = useTripData();
  const now = useNow(60_000);
  const tickets = ticketsOf(b, docs);
  // What it was before it was made urgent, so turning Urgent off again puts "Optional" back
  const calm = useRef<BookingTag>(b.tag === "Urgent" ? "Book Early" : b.tag);
  const noun = paperNoun(b.category);
  const lines = [at?.stop.place ? shortPlace(at.stop.place) : "", [at ? whenShort(trip, at, now) : "Whole trip", b.tag === "Optional" ? "optional" : ""].filter(Boolean).join(", ")].filter(Boolean);

  async function remove() {
    onClose();
    const undo = await removeWithUndo(trip.id, "bookings", b);
    toast(tickets.length ? `Removed “${b.title}”. Its ${tickets.length === 1 ? `${noun} stays` : `${tickets.length} ${noun}s stay`} in the Vault` : `Removed “${b.title}”`, { label: "Undo", run: () => void undo() });
  }

  return (
    <Sheet open onClose={onClose} title="Booking">
      <div className="td-sh">
        <Pic art={art} />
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
      <WhoPicker trip={trip} value={b.who ?? null} onChange={(who) => void repo().update(trip.id, "bookings", b.id, { who })} />
      <div>
        <SwitchLine label="Urgent" checked={b.tag === "Urgent"} onChange={(on) => void repo().update(trip.id, "bookings", b.id, { tag: on ? "Urgent" : calm.current })} />
        <div className="border-t border-line">
          {tickets.map((d) => (
            <SheetLine key={d.id} icon="ticket" label={tickets.length === 1 ? `Show the ${noun}` : d.title} sub={tickets.length === 1 ? d.title : undefined} onClick={() => onView(d)} />
          ))}
          <SheetLine icon="paperclip" label={`Attach ${tickets.length ? "another" : "a"} ${noun}`} onClick={onAttach} />
          <SheetLine icon="pencil" label="Edit booking" sub="Name, day, kind and priority" onClick={onEdit} />
          <SheetLine icon="trash" label="Remove from the list" red onClick={() => void remove()} />
        </div>
      </div>
    </Sheet>
  );
}

export type BookingDraft = { title?: string; category?: VaultCategory; tag?: BookingTag; /** A stop, or a whole day: see StopPicker */ pick?: string; who?: string | null; /** A ready-made name: it follows the stop until someone changes it */ ready?: boolean };

const PRIORITY: Record<BookingTag, string> = { Urgent: "Urgent", "Book Early": "Book early", Optional: "Optional" };

/** A ready-made hotel booking takes the name of where it is: "Hotel in Madurai" for the stop "Madurai, check-in", the hotel's own name for a stop that has it. */
function hotelName(place: string): string {
  const at = place ? shortPlace(place) : "";
  if (/\b(?:hotel|resort|inn|lodge|hostel|homestay|palace|villa)\b/i.test(at)) return at;
  return !at || ["own-stop", "city", "hotel"].includes(stopKind({ name: at })) ? hotelIn(at) : `Hotel near ${at}`;
}

/** Every detail of a booking: a new one, or one being edited. */
export function BookingForm({ booking, draft, onAdded, onClose }: { booking: Booking | null; draft?: BookingDraft; onAdded?: () => void; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [en] = usePlanEnglish(trip);
  // The fields as they were when this opened: only what was changed is saved, so a friend's "Booked" meanwhile stays
  const [was] = useState(() => {
    const there = booking?.stopId && parsePick(trip, booking.stopId).day;
    return {
      title: booking?.title ?? draft?.title ?? "",
      tag: booking?.tag ?? draft?.tag ?? ("Book Early" as BookingTag),
      category: booking?.category ?? draft?.category ?? (draft?.title ? guessCategory(draft.title) : "Hotels & Stays"),
      pick: booking ? (there ? booking.stopId! : booking.day ? dayPick(booking.day) : "") : (draft?.pick ?? ""),
      status: booking ? bookingStatus(booking) : ("open" as BookingStatus),
      who: booking?.who ?? draft?.who ?? null,
    };
  });
  const [title, setTitle] = useState(was.title);
  const [tag, setTag] = useState(was.tag);
  const [category, setCategory] = useState<VaultCategory>(was.category);
  const [pick, setPick] = useState(was.pick);
  const [status, setStatus] = useState(was.status);
  const [who, setWho] = useState(was.who);
  const [busy, setBusy] = useState(false);
  /** Set at once: a second tap can come before the button is drawn as off */
  const saving = useRef(false);
  // The kind follows the name until someone picks one, and a ready-made name follows the stop until someone changes it
  const [ownKind, setOwnKind] = useState(!!booking || !!draft?.category);
  const [ready, setReady] = useState(!!draft?.ready);
  const changed = title !== was.title || tag !== was.tag || category !== was.category || pick !== was.pick || status !== was.status || who !== was.who;

  function type(t: string) {
    setTitle(t);
    setReady(false);
    if (!ownKind && t.trim()) setCategory(guessCategory(t));
  }
  function choose(v: string) {
    setPick(v);
    if (!ready || category !== "Hotels & Stays") return;
    const { stopId, day } = parsePick(trip, v);
    const stop = day && stopId ? trip.days[day - 1].stops.find((s) => s.id === stopId) : undefined;
    setTitle(hotelName(stop ? stopPlace(stop, en) : ""));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const name = title.trim();
    if (!name || saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const at = parsePick(trip, pick);
      if (booking) {
        await repo().update(trip.id, "bookings", booking.id, {
          ...(name !== was.title ? { title: name } : {}),
          ...(tag !== was.tag ? { tag } : {}),
          ...(category !== was.category ? { category } : {}),
          ...(pick !== was.pick ? at : {}),
          ...(status !== was.status ? statusPatch(status) : {}),
          ...(who !== was.who ? { who } : {}),
        });
        toast("Booking saved");
      } else {
        const id = newId();
        await repo().add(trip.id, "bookings", { title: name, tag, category, ...at, ...statusPatch(status), ...(who ? { who } : {}), id, tripId: trip.id, docId: null, createdAt: Date.now(), createdBy: user.id });
        onAdded?.();
        toast(`${name} added`, { label: "Undo", run: () => void repo().remove(trip.id, "bookings", id) });
      }
      onClose();
    } catch (err) {
      toastError(`Couldn't save it: ${(err as Error).message}`);
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      guard
      // A name brought along from the first sheet was typed too, and closing would lose it
      dirty={changed || (!booking && !!draft?.title && !draft.ready)}
      onClose={onClose}
      title={booking ? "Edit booking" : "Add a booking"}
      footer={
        <button type="submit" form="booking-form" disabled={busy || !title.trim()} aria-busy={busy || undefined} className={paperBtn("navy", "w-full")}>
          {busy ? "Saving" : booking ? "Save" : "Add booking"}
        </button>
      }
    >
      <form id="booking-form" onSubmit={save} className="space-y-3">
        <div>
          <label className="td-lab" htmlFor="bk-title">
            What needs booking
          </label>
          <input id="bk-title" required autoFocus={!booking && !draft?.title} maxLength={240} value={title} onChange={(e) => type(e.target.value)} placeholder="Hotel for day 3" className="td-wf" />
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
            For which day or stop
          </label>
          <div className="td-pick">
            <StopPickerField id="bk-stop" value={pick} onChange={choose} allowDays generalLabel="Whole trip" title="When is the booking for?" />
          </div>
        </div>
        <div>
          <label className="td-lab" htmlFor="bk-cat">
            Kind of booking
          </label>
          <div className="td-pick">
            <VaultCategoryField
              id="bk-cat"
              booking
              value={category}
              onChange={(c) => {
                setOwnKind(true);
                setCategory(c);
              }}
            />
          </div>
        </div>
        <WhoPicker trip={trip} value={who} onChange={setWho} />
      </form>
    </Sheet>
  );
}
