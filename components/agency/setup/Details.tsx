"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { agencyTrips, removeAgency, type Agency } from "@/lib/agency";
import { payWays, samePick, type LogoPick } from "@/lib/agencySetup";
import { sortTripsByPhase, tripPhase } from "@/lib/dates";
import { callableProblem } from "@/lib/phone";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import { patchTripUI } from "@/lib/ui-state";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton, Ticket } from "../../paper";
import { confirmAction } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { useNewTrip } from "../AgencyHome";
import { CodeFix, DETAILS, Field, nameProblem, type DetailKey } from "./fields";
import { LogoPicker } from "./Logo";
import { SeenCard } from "./SeenCard";
import { ShopFront } from "./ShopFront";

const EYE = (
  <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

/** One detail at a time, in a sheet. Nothing is saved until it can be. */
function DetailSheet({ field, value, onSave, onClose }: { field: DetailKey; value: string; onSave: (value: string) => void; onClose: () => void }) {
  const d = DETAILS[field];
  const [text, setText] = useState(value);
  const [tried, setTried] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const problem = field === "name" ? nameProblem(text) : field === "phone" ? callableProblem(text) : null;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (problem) {
      setTried(true);
      input.current?.focus();
      return;
    }
    if (text.trim() !== value) onSave(text.trim());
    onClose();
  }
  return (
    <Sheet open onClose={onClose} guard title={d.label}>
      <form onSubmit={submit} noValidate>
        <Field
          ref={input}
          id="su-detail"
          aria-label={d.label}
          {...d.input}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          hint={d.hint}
          problem={tried ? problem : null}
          after={field === "phone" && problem && <CodeFix phone={text} onFix={setText} />}
        />
        <PaperButton type="submit" tone="navy" className="w-full mt-3.5">
          Save
        </PaperButton>
      </form>
    </Sheet>
  );
}

/**
 * The agency's details, later on: each is a row that opens on its own and is saved at once, here and on every trip
 * that is under way or still to come.
 */
export function Details({ user, agency, trips, pick, notice, onPick, onSaveLogo, onSave, onHow }: { user: AppUser; agency: Agency; trips: Trip[] | null; /** The saved logo, or the one being tried in the sheet */ pick: LogoPick; notice: ReactNode; onPick: (next: LogoPick | null) => void; onSaveLogo: (next: LogoPick) => void; onSave: (field: DetailKey, value: string) => void; onHow: () => void }) {
  const [field, setField] = useState<DetailKey | null>(null);
  const [logo, setLogo] = useState<LogoPick | null>(null);
  const now = new Date();
  const mine = agencyTrips(trips ?? [], user.id);
  // Coming up first: that is the trip its travellers are looking at now. A finished one keeps the old details.
  const ahead = sortTripsByPhase(mine, now).filter((t) => tripPhase(t, now).phase !== "done");
  const seen = ahead.find((t) => tripPhase(t, now).phase === "upcoming") ?? ahead[0] ?? null;
  const newTrip = useNewTrip(user, agency, mine);
  const ways = payWays(agency.how);

  function closeLogo() {
    // `logo` is what it was when the sheet opened
    if (logo && !samePick(logo, pick)) onSaveLogo(pick);
    else onPick(null);
    setLogo(null);
  }
  async function remove() {
    const go = await confirmAction({
      title: `Remove ${agency.name}?`,
      message: "You stop being an agency on Orbit: the agency home and these details go. Client trips you already made stay as they are, with the agency's name on them. You can set an agency up again later.",
      confirmLabel: "Remove agency",
      danger: true,
    });
    if (!go) return;
    // When the account does not take it, that is said instead (OrbitApp)
    if ((await removeAgency(user.id, repo().kind === "firebase")) !== "failed") toast("Agency removed");
  }

  return (
    <>
      <Ticket
        label="Your agency"
        stub={
          <div className="pp-acts su-acts">
            <PaperButton tone="gold" icon="pencil" onClick={() => setLogo(pick)}>
              Change logo
            </PaperButton>
            {seen || trips === null ? (
              <PaperButton
                disabled={!seen}
                onClick={() => {
                  // The trip as a client gets it: no editing, no Manage, no agency work list (TripScreen)
                  patchTripUI(seen!.id, { asTraveller: true });
                  navigate({ name: "trip", tripId: seen!.id, tab: "itinerary" });
                }}
              >
                {EYE}
                As a traveller
              </PaperButton>
            ) : (
              <PaperButton icon="plus" onClick={newTrip.start}>
                {mine.length ? "New trip" : "First trip"}
              </PaperButton>
            )}
          </div>
        }
      >
        <ShopFront name={agency.name} pick={pick} open />
      </Ticket>
      {notice}

      <section className="pp-card su-box" aria-labelledby="su-details">
        <h2 id="su-details">Details</h2>
        {(Object.keys(DETAILS) as DetailKey[]).map((k) => (
          <button key={k} type="button" onClick={() => setField(k)}>
            <span>
              <small>{DETAILS[k].short}</small>
              {agency[k] ? <b>{agency[k]}</b> : <b className="su-none">Not added</b>}
            </span>
            <Icon name="chevronRight" strokeWidth={1.9} />
          </button>
        ))}
        <button type="button" onClick={onHow}>
          <span>
            <small>How travellers pay you</small>
            {ways.length ? ways.map((w) => <b key={w}>{w}</b>) : <b className="su-none">Not added</b>}
          </span>
          <Icon name="chevronRight" strokeWidth={1.9} />
        </button>
      </section>

      <Seen trip={seen} name={agency.name} pick={pick} />

      <button type="button" className="su-remove" onClick={() => void remove()}>
        Remove this agency
      </button>

      {field && <DetailSheet field={field} value={agency[field] ?? ""} onSave={(v) => onSave(field, v)} onClose={() => setField(null)} />}
      {logo && (
        <Sheet open onClose={closeLogo} title="Your logo">
          <LogoPicker pick={pick} name={agency.name} onPick={onPick} />
          <PaperButton tone="navy" className="w-full" onClick={closeLogo}>
            Done
          </PaperButton>
        </Sheet>
      )}
      {newTrip.sheets}
    </>
  );
}

/** "What travellers see", with a word when it is only an example */
export function Seen({ trip, name, pick }: { trip: Trip | null; name: string; pick: LogoPick }) {
  return (
    <section aria-labelledby="su-seen">
      <div className="su-head">
        <h2 id="su-seen">What travellers see</h2>
        {!trip && <span>Example</span>}
      </div>
      <SeenCard trip={trip} name={name} pick={pick} />
    </section>
  );
}
