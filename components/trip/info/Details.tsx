"use client";

import { useState, type FormEvent } from "react";
import { hasDates, fmtDateRange, tripEndISO, tripSpanYear } from "@/lib/dates";
import { fitDays, spanLabel, toDestinations, type PlaceStay } from "@/lib/destinations";
import { useNow, useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { setTripDates } from "@/lib/ops";
import { repo } from "@/lib/repo";
import type { Trip } from "@/lib/types";
import { useNamedPlace } from "@/lib/useTripSpot";
import { PaperButton } from "../../paper";
import { DateRangeSheet } from "../../ui/DateRangeSheet";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { PlacesEditor, staysFit } from "../PlacesEditor";
import { useTripData } from "../TripContext";
import { InfoRow, SheetTitle } from "./rows";

/** The trip's places as editable stays, fitted to its current length */
function staysOf(trip: Pick<Trip, "destinations" | "days">): PlaceStay[] {
  const list = (trip.destinations ?? []).map((d) => ({ id: d.id, name: d.name, coords: d.coords ?? null, days: Math.max(1, d.toDay - d.fromDay + 1) }));
  const fit = fitDays(
    list.map((x) => x.days),
    trip.days.length,
  );
  return list.map((x, i) => ({ ...x, days: fit[i] }));
}

/** Name, dates and places. Whoever runs the trip changes them here, for everyone; the others read them. */
export function Details() {
  const { trip, isOwner, photos, expenses, docs } = useTripData();
  const online = useOnline();
  const span = tripSpanYear(trip, useNow(60_000));
  const [edit, setEdit] = useState<"name" | "dates" | "places" | null>(null);
  const days = trip.days.length;
  const saved = trip.destinations ?? [];
  // A trip to one place is often only named after it
  const found = useNamedPlace(trip.name, online && saved.length < 2);
  // Several places: everyone sees which days belong to which
  const where =
    saved.length > 1 ? (
      <span className="in-places">
        {toDestinations(staysOf(trip)).map((d) => (
          <span key={d.id}>
            <span>{d.name}</span>
            <small>{spanLabel(d.fromDay, d.toDay)}</small>
          </span>
        ))}
      </span>
    ) : (
      saved[0]?.name || found?.title || (isOwner ? "Add where you're going" : "Not set yet")
    );

  async function saveDates(start: string, end: string): Promise<boolean> {
    const refused = await setTripDates(trip, start, end, { photos, expenses, docs });
    toast(refused || `Dates changed: ${fmtDateRange(start, end)}`);
    return !refused;
  }

  const on = (k: typeof edit) => (isOwner ? () => setEdit(k) : undefined);
  return (
    <section aria-labelledby="in-details">
      <h2 id="in-details" className="in-head">
        Details
      </h2>
      <div className="in-box pp-card">
        <InfoRow label="Name" title={trip.name} onClick={on("name")} />
        <InfoRow label="Dates" title={hasDates(trip) ? `${span}, ${days} ${days === 1 ? "day" : "days"}` : span} onClick={on("dates")} />
        <InfoRow label="Places" title={where} onClick={on("places")} />
      </div>
      {edit === "name" && <NameSheet trip={trip} onClose={() => setEdit(null)} />}
      {edit === "dates" && <DateRangeSheet start={trip.startDate} end={tripEndISO(trip)} title="Trip dates" onConfirm={saveDates} onClose={() => setEdit(null)} />}
      {edit === "places" && <PlacesSheet trip={trip} online={online} first={found ? { name: found.title, coords: found.at } : null} onClose={() => setEdit(null)} />}
    </section>
  );
}

function NameSheet({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const [name, setName] = useState(trip.name);
  const [empty, setEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    const next = name.trim();
    if (!next) return setEmpty(true);
    setBusy(true);
    try {
      if (next !== trip.name) {
        const was = trip.name;
        // The undo is saved against the name just given: against the trip as it was before, there would be nothing to save
        await repo().updateTrip(trip.id, { name: next }, trip);
        toast("Name changed for everyone", { label: "Undo", run: () => void repo().updateTrip(trip.id, { name: was }, { ...trip, name: next }).catch(() => toastError("Couldn't change the name back")) });
      }
      onClose();
    } catch (err) {
      toastError(`Couldn't change the name: ${(err as Error).message}`);
      setBusy(false);
    }
  }
  return (
    <Sheet open onClose={onClose} guard title={<SheetTitle>Trip name</SheetTitle>}>
      <form onSubmit={save} className="space-y-3.5">
        <input
          autoFocus
          value={name}
          maxLength={60}
          onChange={(e) => {
            setName(e.target.value);
            setEmpty(false);
          }}
          autoComplete="off"
          aria-label="Trip name"
          aria-invalid={empty}
          aria-describedby={empty ? "in-tn-err" : undefined}
          className="in-field"
        />
        {empty && (
          <p id="in-tn-err" role="alert" className="in-err">
            Give the trip a name.
          </p>
        )}
        <PaperButton type="submit" tone="navy" loading={busy} className="in-full">
          Save
        </PaperButton>
      </form>
    </Sheet>
  );
}

const said = (stays: PlaceStay[]) => JSON.stringify(stays.map((s) => [s.name, s.days]));

/** The places and how many days each gets. A draft until Save, so half-made changes don't reach everyone's plan. */
function PlacesSheet({ trip, online, first, onClose }: { trip: Trip; online: boolean; first: { name: string; coords: PlaceStay["coords"] } | null; onClose: () => void }) {
  const days = trip.days.length;
  const had = trip.destinations ?? [];
  const [stays, setStays] = useState<PlaceStay[]>(() => (had.length ? staysOf(trip) : first ? [{ id: newId(), name: first.name, coords: first.coords, days }] : []));
  const [busy, setBusy] = useState(false);
  const ok = staysFit(stays, days);
  /** As they were when the sheet opened: a place taken off or given another day asks before it is thrown away */
  const [was] = useState(() => said(stays));
  async function save() {
    if (!ok) return;
    // Nothing chosen where nothing was: nothing to save, and nothing to say
    if (!stays.length && !had.length) return onClose();
    setBusy(true);
    try {
      // One place, or none, is a single-place trip again; the stops stay where they are. A place that was already kept stays kept.
      const keep = stays.length > 1 || (had.length > 0 && stays.length === 1);
      await repo().updateTrip(trip.id, { destinations: keep ? toDestinations(stays) : [] }, trip);
      toast(stays.length > 1 ? `Saved ${stays.length} places` : stays.length ? `This trip goes to ${stays[0].name}` : "The trip has no place now");
      onClose();
    } catch (e) {
      toastError(`Couldn't save the places: ${(e as Error).message}`);
      setBusy(false);
    }
  }
  return (
    <Sheet
      open
      onClose={onClose}
      guard
      dirty={said(stays) !== was}
      title={<SheetTitle>Places</SheetTitle>}
      footer={
        <PaperButton tone="navy" loading={busy} disabled={!ok} onClick={() => void save()} className="in-full">
          Save places
        </PaperButton>
      }
    >
      <p className="in-p">Going somewhere else on this trip? Add it and say how many days you stay. Taking a place away keeps its stops on the plan.</p>
      <PlacesEditor stays={stays} onChange={setStays} days={days} online={online} idPrefix="info-places" />
    </Sheet>
  );
}
