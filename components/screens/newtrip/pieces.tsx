"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Img, widePhoto } from "../../paper";
import type { PlacePhoto } from "@/lib/placePhoto";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import "./newtrip.css";

/** What to show for a place, best first: its photo at two sizes, then one of Orbit's drawings, which is part of the app. */
export function placeSources(photo: PlacePhoto | null | undefined, art: string, width = 500): string[] {
  return photo ? [widePhoto(photo.thumb, width), photo.thumb, art] : [art];
}

/** The picture behind the question. A new place's picture fades in over the old one. */
export function StepPicture({ sources }: { sources: string[] }) {
  const key = sources.join("|");
  const [layers, setLayers] = useState([{ key, sources }]);
  useEffect(() => {
    setLayers((l) => (l[l.length - 1].key === key ? l : [l[l.length - 1], { key, sources }]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div className="nt-pics" aria-hidden>
      {layers.map((l, i) => (
        <div key={l.key} className={cn("nt-pic", i > 0 && "nt-pic-new")}>
          {/* The small copy is on the phone already: it stands in while the big one loads */}
          {l.sources.length > 1 && <Img sources={l.sources.slice(1)} eager />}
          <Img sources={l.sources} eager />
        </div>
      ))}
    </div>
  );
}

/** Up to three postage stamps, one for each place; an empty one before there is any. */
export function Stamps({ pictures, big, children }: { pictures: string[][]; big?: boolean; children?: ReactNode }) {
  const tilt = [-4, 5, -3];
  return (
    <div className={cn("nt-stamps", big && "nt-stamps-big")} aria-hidden>
      {pictures.length ? (
        pictures.slice(0, 3).map((s, i) => (
          <span key={i} data-stamp className="nt-stamp" style={{ "--r": `${tilt[i]}deg` } as React.CSSProperties}>
            <i>
              <Img sources={s} eager />
            </i>
          </span>
        ))
      ) : (
        <span className="nt-stamp nt-stamp-none">
          <i />
        </span>
      )}
      {children}
    </div>
  );
}

/** A place's small picture in a row, or a pin while there is none. */
export function PlaceThumb({ photo, art }: { photo?: PlacePhoto | null; art?: string }) {
  const sources = photo ? [photo.thumb, ...(art ? [art] : [])] : art ? [art] : [];
  return (
    <span className="nt-thumb" aria-hidden>
      <Icon name="pin" className="w-5 h-5" strokeWidth={1.9} />
      {sources.length > 0 && <Img sources={sources} />}
    </span>
  );
}

/** A picture to tick: a place to go, or a sight to see there. */
export function PicCard({ sources, title, sub, on, onToggle, inPlan }: { sources: string[]; title: string; sub?: string; on: boolean; onToggle: () => void; /** Already on the plan: shown, but there is nothing to tick */ inPlan?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on || !!inPlan}
      aria-disabled={inPlan || undefined}
      onClick={(e) => {
        if (inPlan) return;
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) e.currentTarget.animate?.([{ transform: "none" }, { transform: "scale(.965)" }, { transform: "none" }], { duration: 170 });
        onToggle();
      }}
      className={cn("nt-card", on && "nt-card-on", inPlan && "nt-card-in")}
    >
      <Img sources={sources} />
      <span>
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      {inPlan ? (
        <em>In your plan</em>
      ) : (
        <i aria-hidden>
          <Icon name="check" className="w-[17px] h-[17px]" strokeWidth={3.2} />
        </i>
      )}
    </button>
  );
}

/** Four empty cards while the pictures are on their way. */
export function WaitingCards({ label }: { label: string }) {
  return (
    <div className="nt-cards" role="status" aria-label={label}>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="nt-card nt-card-wait" />
      ))}
    </div>
  );
}

/** "− 2 +" for the days in a place. */
export function DaysStepper({ value, name, less, more, onChange }: { value: number; name: string; less: boolean; more: boolean; onChange: (by: 1 | -1) => void }) {
  return (
    <span className="nt-num">
      <button type="button" className="nt-icon" disabled={!less} aria-label={`One day less in ${name}`} onClick={() => onChange(-1)}>
        <Icon name="minus" className="w-5 h-5" strokeWidth={1.9} />
      </button>
      <b aria-live="polite">{value}</b>
      <button type="button" className="nt-icon" disabled={!more} aria-label={`One day more in ${name}`} onClick={() => onChange(1)}>
        <Icon name="plus" className="w-5 h-5" strokeWidth={1.9} />
      </button>
    </span>
  );
}

/** The one row that leads to what most people leave as it is. It is on the last step, just before the trip is made. */
export function MoreRow({ line, onClick }: { /** What it is set to now */ line: string; onClick: () => void }) {
  return (
    <button type="button" className="nt-import nt-more" onClick={onClick}>
      <Icon name="settings" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
      <span>
        <b>More options</b>
        <small>{line}</small>
      </span>
      <Icon name="chevronRight" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
    </button>
  );
}

/** Two answers under each other, one of them chosen. The arrow keys move between them, as in any group of radio buttons. */
export function TwoWays<T extends string>({ label, options, value, onChange }: { label: string; options: { key: T; title: string; sub: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div
      className="nt-box"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        if (!/^Arrow/.test(e.key)) return;
        e.preventDefault();
        const next = options[(options.findIndex((o) => o.key === value) + 1) % options.length];
        onChange(next.key);
        e.currentTarget.querySelector<HTMLElement>(`[data-key="${next.key}"]`)?.focus();
      }}
    >
      {options.map((o) => (
        <button key={o.key} type="button" role="radio" data-key={o.key} aria-checked={o.key === value} tabIndex={o.key === value ? 0 : -1} className="nt-opt" onClick={() => onChange(o.key)}>
          <span>
            <b>{o.title}</b>
            <small>{o.sub}</small>
          </span>
          <i aria-hidden />
        </button>
      ))}
    </div>
  );
}
