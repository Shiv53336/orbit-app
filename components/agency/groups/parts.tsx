"use client";

/**
 * Small pieces the big-group screens share (groups, roll call by bus, rooming): the titled card, a person row,
 * the tick mark, a call button and the list people are picked from, several at a time.
 */
import { useState, type ReactNode } from "react";
import { findsPerson } from "@/lib/names";
import { LONG_LIST } from "@/lib/people";
import type { Member } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { SearchBox } from "../People";
import { initials } from "../kit";
import { Face as PaperFace } from "../manage/bits";

/** A text link big enough to tap */
export const LINK = "press min-h-12 px-1 t-label font-semibold text-orbit-700 inline-flex items-center gap-1.5";
/** A small pale button in a row */
export const SMALL = "press min-h-12 px-3.5 rounded-xl bg-orbit-50 text-orbit-700 t-label font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0";

export type Edge = "gold" | "green" | "red" | "none";
const EDGE: Record<Edge, string> = { gold: "border-l-[5px] border-l-gold-400", green: "border-l-[5px] border-l-success", red: "border-l-[5px] border-l-danger-solid", none: "" };
const TONE: Record<Edge, string> = { gold: "text-gold-800", green: "text-success", red: "text-danger", none: "text-muted" };

/** A card with a title, a count or an action on the right and a coloured edge: the shape Rooming and Payments use. */
export function Block({ edge = "none", title, count, action, children }: { edge?: Edge; title: string; count?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={cn("pp-card overflow-hidden divide-y divide-line", EDGE[edge])}>
      <div className="pl-4 pr-3 min-h-12 flex items-center justify-between gap-2">
        <h3 className="t-title text-ink min-w-0 truncate">{title}</h3>
        {action ?? (count ? <span className={cn("t-label font-semibold pr-1 shrink-0", TONE[edge])}>{count}</span> : null)}
      </div>
      {children}
    </section>
  );
}

/** A person's initial, in the colour it has everywhere on the agency's screens. gold: someone who still needs a place. */
export function Face({ name, tone = "plain" }: { name: string; tone?: "plain" | "gold" }) {
  if (tone === "plain") return <PaperFace name={name} />;
  return (
    <span aria-hidden className="w-10 h-10 rounded-full flex items-center justify-center t-label font-bold shrink-0 bg-gold-50 text-gold-800">
      {initials(name)}
    </span>
  );
}

/** The round tick: filled when on */
export function Tick({ on, square }: { on: boolean; square?: boolean }) {
  return (
    <span aria-hidden className={cn("w-6 h-6 border-2 flex items-center justify-center shrink-0 transition-colors duration-200 motion-reduce:transition-none", square ? "rounded-lg" : "rounded-full", on ? "bg-success border-success text-card" : "border-control")}>
      {on && <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3.6} />}
    </span>
  );
}

const tel = (phone: string) => phone.replace(/[^\d+]/g, "");

/** "Call", dialling the traveller's number. Nothing when there is no number to dial. */
export function CallButton({ phone, who, label = "Call" }: { phone: string; who: string; label?: string }) {
  if (!tel(phone)) return null;
  return (
    <a href={`tel:${tel(phone)}`} aria-label={`Call ${who}`} className="press min-h-12 px-4 rounded-xl border border-control bg-card text-ink t-label font-bold inline-flex items-center justify-center gap-2 shrink-0">
      <Icon name="phone" className="w-4 h-4" strokeWidth={2.2} />
      {label}
    </a>
  );
}

/** A line of small print that is announced when it changes */
export function Note({ tone = "muted", children }: { tone?: "muted" | "warn" | "bad"; children: ReactNode }) {
  return (
    <p aria-live="polite" className={cn("t-label", tone === "warn" ? "font-semibold text-gold-800" : tone === "bad" ? "font-semibold text-danger" : "text-muted")}>
      {children}
    </p>
  );
}

/**
 * Pick several people: a search box once the list is long, a row each with a tick, and "Pick all shown". The
 * picked ids are the caller's; `note` puts a line under a name (their room, their bus).
 */
export function PeoplePicker({ people, picked, onChange, label, note, empty = "Nobody to pick.", phoneOf }: { people: Member[]; picked: string[]; onChange: (ids: string[]) => void; label: string; note?: (m: Member) => string | undefined; empty?: string; phoneOf?: (m: Member) => string }) {
  const [query, setQuery] = useState("");
  const long = people.length > LONG_LIST;
  const shown = long ? people.filter((m) => findsPerson(query, m.name, phoneOf?.(m))) : people;
  const on = new Set(picked);
  const allShown = shown.length > 0 && shown.every((m) => on.has(m.id));
  const toggle = (id: string) => onChange(on.has(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const pickShown = () => onChange(allShown ? picked.filter((id) => !shown.some((m) => m.id === id)) : [...picked, ...shown.filter((m) => !on.has(m.id)).map((m) => m.id)]);
  if (!people.length) return <p className="t-label text-muted">{empty}</p>;
  return (
    <div className="space-y-2">
      {long && <SearchBox value={query} onChange={setQuery} label={`Search ${people.length} people`} placeholder={`Search ${people.length} names`} />}
      <div className="flex items-center justify-between gap-2">
        <span className="t-label font-semibold text-muted" aria-live="polite">
          {picked.length ? `${picked.length} picked` : `${shown.length} ${shown.length === 1 ? "person" : "people"}`}
        </span>
        {shown.length > 1 && (
          <button type="button" onClick={pickShown} className={LINK}>
            {allShown ? "Clear these" : query ? `Pick these ${shown.length}` : `Pick all ${shown.length}`}
          </button>
        )}
      </div>
      {shown.length === 0 && <p className="t-label text-muted">No one by that name on this list.</p>}
      <div role="group" aria-label={label} className="pp-card divide-y divide-line overflow-hidden">
        {shown.map((m) => {
          const sub = note?.(m);
          return (
            <button key={m.id} type="button" role="checkbox" aria-checked={on.has(m.id)} onClick={() => toggle(m.id)} className={cn("press w-full min-h-14 pl-3.5 pr-3 py-2 flex items-center gap-3 text-left transition-colors duration-200", on.has(m.id) && "bg-success-tint")}>
              <Tick on={on.has(m.id)} square />
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink break-words">{m.name}</span>
                {sub && <span className="block t-label text-muted">{sub}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
