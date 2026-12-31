"use client";

import { useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { greetName } from "@/lib/names";
import { PaperButton, PaperHead, Ticket } from "../../paper";
import { Icon } from "../../ui/Icon";
import { HomeIcon } from "./icons";
import { TrainRide } from "./TrainRide";

/** A longer name would not fit on the line: then it asks without it */
const LONGEST = 18;
/** Places to start from with one tap, from different parts of the world */
const PICKS = ["Lisbon", "Bali", "Kyoto", "Goa"];

/** Home while no trip is live or coming up: name a place and the New trip form opens with it filled in. */
export function PlaceTicket({ greeting, rows, name, covered, onStart }: { greeting: ReactNode; /** Rows of buttons under the greeting */ rows: number; name: string; /** Something is open over Home */ covered: boolean; onStart: (place: string) => void }) {
  const called = greetName(name);
  const who = [...called].length > LONGEST ? "" : called;
  const [place, setPlace] = useState("");
  const [missing, setMissing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  function start(e: FormEvent) {
    e.preventDefault();
    const name = place.trim();
    if (name) return onStart(name);
    setMissing(true);
    field.current?.focus();
  }
  const set = (v: string) => {
    setPlace(v);
    setMissing(false);
  };
  return (
    <>
      <div className="pp-hero hm-sky" style={{ "--rows": rows } as CSSProperties}>
        <TrainRide covered={covered} />
        {greeting}
        {/* --em: about how long the line is, in ems, so that a longer name is set smaller and stays on it */}
        <h1 className="hm-where" style={{ "--em": 5.4 + 0.62 * [...who].length } as CSSProperties}>
          {who ? (
            <>
              Where to, <bdi>{who}</bdi>?
            </>
          ) : (
            "Where to?"
          )}
        </h1>
      </div>
      <form onSubmit={start} noValidate>
        <Ticket
          label="Start a trip"
          stub={
            <div className="pp-acts">
              <PaperButton type="submit" tone="gold">
                Start this trip
              </PaperButton>
            </div>
          }
        >
          <label className="hm-field">
            <HomeIcon name="search" />
            <input ref={field} type="text" value={place} onChange={(e) => set(e.target.value)} placeholder="City or place" aria-label="Where are you going?" autoComplete="off" maxLength={60} enterKeyHint="go" aria-invalid={missing || undefined} aria-describedby={missing ? "hm-place-error" : undefined} />
          </label>
          {missing && (
            <p id="hm-place-error" role="alert" className="hm-err">
              Add a place to start the trip.
            </p>
          )}
          <div className="hm-pick" role="group" aria-label="Ideas">
            {PICKS.map((p) => (
              <button key={p} type="button" aria-pressed={place === p} onClick={() => set(p)}>
                {p}
              </button>
            ))}
          </div>
        </Ticket>
      </form>
    </>
  );
}

/** Most people already have a plan somewhere, or a code from a friend. */
export function OtherWays({ busy, onImport, onJoin, onSample }: { busy: boolean; onImport: () => void; onJoin: () => void; /** For somebody who has not made a trip yet */ onSample?: () => void }) {
  return (
    <section className="pp-blk" aria-labelledby="hm-ways">
      <PaperHead id="hm-ways" title="Already have a plan?" />
      <div className="hm-ways">
        <button type="button" className="hm-o" onClick={onJoin}>
          <Icon name="ticket" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          <span>
            <b>Join with a code</b>
            <small>Someone invited you to their trip</small>
          </span>
          <Icon name="chevronRight" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        </button>
        <button type="button" className="hm-o" onClick={onImport} disabled={busy} aria-busy={busy || undefined}>
          <Icon name="plan" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          <span>
            <b>{busy ? "Getting ready…" : "Import a plan"}</b>
            <small>From a PDF, photo or message</small>
          </span>
          <Icon name="chevronRight" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        </button>
        {onSample && (
          <button type="button" className="hm-o" onClick={onSample}>
            <Icon name="map" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
            <span>
              <b>Look at a sample trip</b>
              <small>See how a finished plan works</small>
            </span>
            <Icon name="chevronRight" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          </button>
        )}
      </div>
    </section>
  );
}
