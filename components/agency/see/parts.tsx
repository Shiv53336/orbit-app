"use client";

import { useState, type ReactNode } from "react";
import type { TripAgency } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { AgencyLogo } from "../AgencyLogo";
import "./see.css";

/** The agency's logo and name, for the white label over the trip's name: <TripHeader pill={<AgencyPill agency={trip.agency} />} /> */
export function AgencyPill({ agency }: { agency: Pick<TripAgency, "name" | "logo"> }) {
  return (
    <span className="see-pill">
      <AgencyLogo name={agency.name} logo={agency.logo} className="see-pill-logo rounded-md" />
      <span>{agency.name}</span>
    </span>
  );
}

/** A white card of rows, with a heading and a short count */
export function SeeBox({ title, side, label, children }: { title?: string; side?: string; label?: string; children: ReactNode }) {
  return (
    <section aria-label={title ?? label} className="pp-card see-box">
      {title && (
        <div className="see-bh">
          <h2>{title}</h2>
          {side && <span>{side}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** One line of it: a small picture, what it is, a word about it, and a button when there is something to open */
export function SeeRow({ pic, title, text, children }: { pic: ReactNode; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="see-row">
      {pic}
      <span className="see-words">
        <b>{title}</b>
        <small>{text}</small>
      </span>
      {children}
    </div>
  );
}

/** A row that is one big button: `go` is the navy word at its end ("Sign"); a row with nothing left to do has a green tick */
export function SeeTap({ pic, title, text, go, done, onTap }: { pic: ReactNode; title: string; text: string; go?: string; done?: boolean; onTap: () => void }) {
  return (
    <button type="button" onClick={onTap} className="see-row">
      {pic}
      <span className="see-words">
        <b>{title}</b>
        <small aria-live="polite">{text}</small>
      </span>
      {done ? (
        <span className="see-tick" role="img" aria-label="Done">
          <Icon name="check" className="w-[17px] h-[17px]" strokeWidth={3} />
        </span>
      ) : (
        go && (
          <span className="see-do see-go" aria-hidden>
            {go}
          </span>
        )
      )}
    </button>
  );
}

export type Drawing = "room" | "tkt" | "lead" | "pay" | "form" | "id";
/** Orbit's own small drawings (public/art) */
export function RowPic({ name }: { name: Drawing }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/art/m-${name}.jpg`} alt="" width={46} height={46} />;
}

export interface Known {
  id: string;
  title: string;
  /** Each line is a point of its own */
  text: string;
}

/** Things to read, each opening in place; one at a time, so the plan under them stays near */
export function KnowList({ items }: { items: Known[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="pp-card see-box">
      {items.map((s) => {
        const on = open === s.id;
        const points = s.text
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        return (
          <div key={s.id} className="see-kn">
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : s.id)}>
              <span>{s.title}</span>
              <Icon name="chevronRight" strokeWidth={1.9} />
            </button>
            <div className="fold" data-open={on} inert={!on}>
              <div>
                {points.length === 1 ? (
                  <p className="fold-in see-say">{points[0]}</p>
                ) : (
                  <ul className="fold-in see-say">
                    {points.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
