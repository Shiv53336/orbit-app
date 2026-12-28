"use client";

import { useState, type FormEvent } from "react";
import { leadsOf } from "@/lib/crew";
import { newId } from "@/lib/ids";
import { recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { TripContact } from "@/lib/types";
import { PaperButton } from "../paper";
import { useTripData } from "../trip/TripContext";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { AgencyLogo } from "./AgencyLogo";
import { Call, Face, SheetTitle } from "./manage/bits";

/**
 * Contacts and emergency (the leader's pack): who runs the trip, the hotel desk, the driver and the guide, and who to
 * ring when something goes wrong. Saved with the trip, so it opens without signal. Who leads is chosen on Tour leaders.
 */
export function PackSheet({ onLeaders, onClose }: { /** Opens "Who leads this trip?" */ onLeaders?: () => void; onClose: () => void }) {
  const { trip } = useTripData();
  const agency = trip.agency!;
  const contacts = trip.contacts ?? [];
  const leads = leadsOf(trip).filter((l) => l.state === "leads" && l.uid !== agency.ownerId);
  const [adding, setAdding] = useState<null | "contact" | "urgent">(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");

  const save = (next: TripContact[]) =>
    repo()
      .updateTrip(trip.id, { contacts: next }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save"));

  function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    void save([...contacts, { id: newId(), name: name.trim(), note: note.trim(), phone: phone.trim(), ...(adding === "urgent" ? { urgent: true } : {}) }]);
    setName("");
    setNote("");
    setPhone("");
    setAdding(null);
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

  const row = (c: TripContact) => (
    <div key={c.id} className="mg-p">
      <span className="mg-row-t">
        <b>{c.name}</b>
        {c.note && <small>{c.note}</small>}
      </span>
      <Call phone={c.phone} who={c.name} />
      <button type="button" onClick={() => remove(c)} aria-label={`Remove ${c.name}`} className="press w-11 h-11 -mr-2 rounded-full text-muted flex items-center justify-center shrink-0">
        <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
      </button>
    </div>
  );

  const form = (
    <form onSubmit={add} className="p-4 space-y-3 border-b border-line">
      <div>
        <label htmlFor="ct-name" className="mg-lab">
          Who
        </label>
        <input id="ct-name" className="mg-field" required maxLength={40} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={adding === "urgent" ? "Nearest hospital" : "Suresh, bus driver"} />
      </div>
      <div>
        <label htmlFor="ct-note" className="mg-lab">
          Details
        </label>
        <input id="ct-note" className="mg-field" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} placeholder={adding === "urgent" ? "Heritage Hospital, Lanka" : "Bus number, or a booking number"} />
      </div>
      <div>
        <label htmlFor="ct-phone" className="mg-lab">
          Phone
        </label>
        <input id="ct-phone" className="mg-field" type="tel" inputMode="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="With country code" />
      </div>
      <div className="pp-acts">
        <PaperButton type="submit" tone="navy" disabled={!name.trim()}>
          Add
        </PaperButton>
        <PaperButton onClick={() => setAdding(null)}>Cancel</PaperButton>
      </div>
    </form>
  );

  const card = (kind: "contact" | "urgent", title: string, empty: string) => {
    const list = contacts.filter((c) => !!c.urgent === (kind === "urgent"));
    return (
      <section className="pp-card mg-list" aria-label={title}>
        <div className="mg-box-h">
          <h2>{title}</h2>
          {adding !== kind && (
            <button type="button" onClick={() => setAdding(kind)} aria-label={`Add to ${title}`} className="mg-do press">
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
    <Sheet open onClose={onClose} title={<SheetTitle>Contacts and emergency</SheetTitle>}>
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
