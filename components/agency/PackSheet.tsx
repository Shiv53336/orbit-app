"use client";

import { Fragment, useState, type FormEvent } from "react";
import { leadsOf } from "@/lib/crew";
import { newId } from "@/lib/ids";
import { recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { TripContact } from "@/lib/types";
import { PaperButton } from "../paper";
import { useTripData } from "../trip/TripContext";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { AgencyLogo } from "./AgencyLogo";
import { Call, Face, SheetTitle } from "./manage/bits";
import "./safety/safety.css";

/**
 * Contacts and emergency (the leader's pack): who runs the trip, the hotel desk, the driver and the guide, and who to
 * ring when something goes wrong. Saved with the trip, so it opens without signal. Who leads is chosen on Tour leaders.
 */
export function PackSheet({ onLeaders, onClose }: { /** Opens "Who leads this trip?" */ onLeaders?: () => void; onClose: () => void }) {
  const { trip } = useTripData();
  const agency = trip.agency!;
  const contacts = trip.contacts ?? [];
  const leads = leadsOf(trip).filter((l) => l.state === "leads" && l.uid !== agency.ownerId);
  /** Where the form is open: under a heading for a new one, or in the place of the contact being changed */
  const [adding, setAdding] = useState<null | "contact" | "urgent">(null);
  const [editing, setEditing] = useState<TripContact | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");

  const save = (next: TripContact[]): Promise<boolean> =>
    repo()
      .updateTrip(trip.id, { contacts: next }, trip)
      .then(
        () => true,
        (e: Error) => (toastError(e.message || "Couldn't save"), false),
      );

  /** To another contact, or a new one: what was typed in this one is not dropped without asking */
  async function go(what: { add: "contact" | "urgent" } | { change: TripContact }) {
    if (unsaved && !(await confirmAction({ title: "Discard what you typed?", message: `${typed.name || "This contact"} is not saved yet.`, confirmLabel: "Discard", danger: true }))) return;
    open(what);
  }
  function open(what: { add: "contact" | "urgent" } | { change: TripContact } | null) {
    const c = what && "change" in what ? what.change : null;
    setAdding(what && "add" in what ? what.add : null);
    setEditing(c);
    setName(c?.name ?? "");
    setNote(c?.note ?? "");
    setPhone(c?.phone ?? "");
  }
  const typed = { name: name.trim(), note: note.trim(), phone: phone.trim() };
  const unsaved = editing ? typed.name !== editing.name || typed.note !== editing.note || typed.phone !== editing.phone : !!adding && !!(typed.name || typed.note || typed.phone);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!typed.name) return;
    if (!editing) void save([...contacts, { id: newId(), ...typed, ...(adding === "urgent" ? { urgent: true } : {}) }]);
    // Taken away on another phone while this form was open: what was typed is kept, as a new one
    else if (!contacts.some((c) => c.id === editing.id)) void save([...contacts, { ...editing, ...typed, id: newId() }]);
    else if (unsaved) void save(contacts.map((c) => (c.id === editing.id ? { ...c, ...typed } : c))).then((ok) => ok && toast(`Saved ${typed.name}`));
    open(null);
  }
  function remove(c: TripContact) {
    void save(contacts.filter((x) => x.id !== c.id));
    toast(`Removed ${c.name}`, {
      label: "Undo",
      run: () =>
        void repo()
          .updateTrip(trip.id, { contacts }, { ...trip, contacts: contacts.filter((x) => x.id !== c.id) })
          .catch((e: Error) => toastError(e.message || "Couldn't undo it")),
    });
  }

  const urgent = editing ? !!editing.urgent : adding === "urgent";

  const form = (
    <form onSubmit={submit} aria-label={editing ? `Change ${editing.name}` : "New contact"} className="p-4 space-y-3 border-b border-line">
      <div>
        <label htmlFor="ct-name" className="mg-lab">
          Who
        </label>
        <input id="ct-name" className="mg-field" required maxLength={40} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={urgent ? "Nearest hospital" : "Suresh, bus driver"} />
      </div>
      <div>
        <label htmlFor="ct-note" className="mg-lab">
          Details
        </label>
        <input id="ct-note" className="mg-field" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} placeholder={urgent ? "Heritage Hospital, Lanka" : "Bus number, or a booking number"} />
      </div>
      <div>
        <label htmlFor="ct-phone" className="mg-lab">
          Phone
        </label>
        <input id="ct-phone" className="mg-field" type="tel" inputMode="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="With country code" />
      </div>
      <div className="pp-acts">
        <PaperButton type="submit" tone="navy" disabled={!name.trim()}>
          {editing ? "Save" : "Add"}
        </PaperButton>
        <PaperButton onClick={() => open(null)}>Cancel</PaperButton>
      </div>
    </form>
  );

  const row = (c: TripContact) =>
    editing?.id === c.id ? (
      <Fragment key={c.id}>{form}</Fragment>
    ) : (
      <div key={c.id} className="mg-p">
        <button type="button" onClick={() => void go({ change: c })} aria-label={`Change ${c.name}`} className="mg-row-t sf-change press">
          <b>
            {c.name}
            <Icon name="pencil" className="inline-block w-3.5 h-3.5 ml-1.5 text-muted" strokeWidth={2.2} />
          </b>
          {c.note && <small>{c.note}</small>}
          {!c.phone && <small>No number yet</small>}
        </button>
        <Call phone={c.phone} who={c.name} />
        <button type="button" onClick={() => remove(c)} aria-label={`Remove ${c.name}`} className="press w-11 h-11 -mr-2 rounded-full text-muted flex items-center justify-center shrink-0">
          <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
        </button>
      </div>
    );

  const card = (kind: "contact" | "urgent", title: string, empty: string) => {
    const list = contacts.filter((c) => !!c.urgent === (kind === "urgent"));
    return (
      <section className="pp-card mg-list" aria-label={title}>
        <div className="mg-box-h">
          <h2>{title}</h2>
          {adding !== kind && (
            <button type="button" onClick={() => void go({ add: kind })} aria-label={`Add to ${title}`} className="mg-do press">
              <Icon name="plus" className="w-4 h-4" strokeWidth={2.4} />
              Add
            </button>
          )}
        </div>
        {adding === kind && form}
        {list.map(row)}
        {kind === "urgent" && agency.phone && (
          <div className="mg-p">
            <span className="mg-row-t">
              <b>Agency office</b>
              <small>{[agency.name, agency.city].filter(Boolean).join(", ")}</small>
            </span>
            <Call phone={agency.phone} who="the agency office" />
          </div>
        )}
        {!list.length && adding !== kind && <p className="mg-p mg-say">{empty}</p>}
      </section>
    );
  };

  return (
    <Sheet open guard={unsaved} dirty={unsaved} onClose={onClose} title={<SheetTitle>Contacts and emergency</SheetTitle>}>
      <div className="space-y-3.5">
        {card("urgent", "In an emergency", "Add the local emergency number, the nearest hospital and a local helper for each town.")}
        {card("contact", "Contacts and bookings", "Hotel desk, driver, guide, with a booking or vehicle number.")}
        <section className="pp-card mg-list" aria-label="Who runs this trip">
          <div className="mg-box-h">
            <h2>Who runs this trip</h2>
            {onLeaders && (
              <button type="button" onClick={onLeaders} className="mg-do press">
                Choose
              </button>
            )}
          </div>
          <div className="mg-p">
            <AgencyLogo name={agency.name} logo={agency.logo} className="w-10 h-10 rounded-full t-label" />
            <span className="mg-row-t">
              <b>{agency.name}</b>
              <small>The agency</small>
            </span>
          </div>
          {leads.map((l) => (
            <div key={l.key} className="mg-p">
              <Face name={l.name} />
              <span className="mg-row-t">
                <b>{l.name}</b>
                <small>Tour leader, on this trip only</small>
              </span>
              <Call phone={l.member ? recordOf(trip, l.member.id).phone : ""} who={l.name} />
            </div>
          ))}
        </section>
        <p className="mg-hint text-center">Saved with the trip, so it opens without signal.</p>
      </div>
    </Sheet>
  );
}
