"use client";

import { useRef, useState, type FormEvent } from "react";
import { listChoices } from "@/lib/todo";
import { paperBtn } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { StopPickerField } from "../StopPicker";
import { useTripData } from "../TripContext";
import { SheetLine, SwitchLine } from "./bits";
import type { BookingDraft } from "./BookingSheets";
import { WhoPicker } from "./Who";

/** What was filled in besides the words and the list */
export interface AddMore {
  pick: string;
  urgent: boolean;
  who: string | null;
  /** For the agency's own people, not its travellers */
  staff: boolean;
}

/** Ideas while typing the name of a new list */
const NAMES = ["Documents", "Packing", "Medicines", "Dress code", "Car & road prep"];

const BOOKING = " booking";
const NEW = " new";

/**
 * "Add to the list": what it is, then whether it is a booking or belongs on a checklist. It starts on the list for
 * ordinary tasks; for an agency's own people on Booking, as their bookings are the one list its travellers don't see.
 * Someone who can't change the trip's bookings (an agency's client) is offered the checklists alone.
 */
export function AddSheet({ lists, onBooking, onMore, onItem, onClose }: { lists: string[]; onBooking: (title: string, more: AddMore) => void; onMore: (d: BookingDraft) => void; onItem: (list: string, text: string, more: AddMore) => void; onClose: () => void }) {
  const { trip, canEdit: editsPlan } = useTripData();
  const canEdit = editsPlan || !trip.agency;
  const have = new Set(lists.map((l) => l.toLowerCase()));
  const [plain, ...others] = listChoices(lists);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<string>(trip.agency && canEdit ? BOOKING : plain);
  const [listName, setListName] = useState("");
  const [pick, setPick] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const [staff, setStaff] = useState(false);
  const [error, setError] = useState<"text" | "list" | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const booking = kind === BOOKING;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      setError("text");
      field.current?.focus();
      return;
    }
    const more = { pick, urgent, who, staff };
    if (booking) onBooking(text.trim(), more);
    else {
      const list = kind === NEW ? listName.trim() : kind;
      if (!list) return setError("list");
      // "documents" is the list called Documents
      onItem(lists.find((l) => l.toLowerCase() === list.toLowerCase()) ?? list, text, more);
    }
    onClose();
  }

  const kinds = [{ key: plain, label: plain }, ...(canEdit ? [{ key: BOOKING, label: "Booking" }] : []), ...others.map((l) => ({ key: l, label: l })), { key: NEW, label: "New list" }];

  return (
    <Sheet
      open
      guard
      dirty={!!pick || urgent || !!who || staff}
      onClose={onClose}
      title="Add to the list"
      footer={
        <button type="submit" form="todo-add" className={paperBtn("navy", "w-full")}>
          Add to the list
        </button>
      }
    >
      <form id="todo-add" onSubmit={submit} noValidate className="space-y-3">
        <div>
          <input
            ref={field}
            autoFocus
            value={text}
            maxLength={booking ? 80 : 120}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            placeholder="What needs doing?"
            aria-label="What needs doing?"
            aria-invalid={error === "text" || undefined}
            aria-describedby={error === "text" ? "todo-add-err" : undefined}
            className="td-wf"
          />
          {error === "text" && (
            <p id="todo-add-err" role="alert" className="td-err mt-2">
              Write what needs doing.
            </p>
          )}
        </div>
        <div role="group" aria-label="Where it goes" className={cn("td-lc", kinds.length !== 3 && "td-lc-2")}>
          {kinds.map((k) => (
            <button
              key={k.key}
              type="button"
              aria-pressed={kind === k.key}
              onClick={() => {
                setKind(k.key);
                setError(null);
              }}
            >
              {k.key === NEW && <Icon name="plus" className="inline w-4 h-4 mr-1 -mt-0.5" strokeWidth={2.2} />}
              {k.label}
            </button>
          ))}
        </div>
        {kind === NEW && (
          <div>
            <label className="td-lab" htmlFor="todo-list">
              Name of the list
            </label>
            <input id="todo-list" value={listName} maxLength={40} list="todo-list-names" onChange={(e) => { setListName(e.target.value); setError(null); }} placeholder="Medicines" aria-invalid={error === "list" || undefined} className="td-wf" />
            <datalist id="todo-list-names">
              {NAMES.filter((g) => !have.has(g.toLowerCase())).map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>
            {error === "list" && (
              <p role="alert" className="td-err mt-2">
                Give the list a name.
              </p>
            )}
          </div>
        )}
        <div>
          <label className="td-lab" htmlFor="todo-stop">
            For which day or stop
          </label>
          <div className="td-pick">
            <StopPickerField id="todo-stop" value={pick} onChange={setPick} allowDays generalLabel="Whole trip" title={booking ? "When is the booking for?" : "What is this for?"} />
          </div>
        </div>
        {/* On an agency trip a traveller's own list is nobody else's */}
        {(!trip.agency || canEdit) && <WhoPicker trip={trip} value={who} onChange={setWho} />}
        <div>
          <SwitchLine red label="Urgent" checked={urgent} onChange={setUrgent} />
          {!booking && trip.agency && canEdit && <SwitchLine label="Only for us, not the travellers" checked={staff} onChange={setStaff} />}
          {booking && (
            <div className="border-t border-line">
              <SheetLine icon="more" label="More details" sub="Kind of booking, optional, already booked" onClick={() => onMore({ title: text.trim(), tag: urgent ? "Urgent" : "Book Early", pick, who })} />
            </div>
          )}
        </div>
      </form>
    </Sheet>
  );
}
