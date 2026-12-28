"use client";

/**
 * Finding one person among many: the search box over a long list, and the picker that replaces a wall of
 * name chips once a trip has more than a dozen travellers.
 */
import { useState, type ReactNode } from "react";
import { findsPerson } from "@/lib/names";
import { LONG_LIST } from "@/lib/people";
import type { Member } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import "./people/people.css";

/** A search field with a clear button. `label` is read out; the placeholder shows what can be typed. */
export function SearchBox({ value, onChange, label, placeholder = "Search by name", className }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; className?: string }) {
  return (
    <div className={cn("tv-find", className)}>
      <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
      <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear the search" className="w-11 h-11 rounded-full text-muted flex items-center justify-center shrink-0">
          <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
        </button>
      )}
    </div>
  );
}

/** The search box for a list, shown only once the list is long. Returns what was typed and the box. */
export function useListSearch(count: number, label: string): { query: string; box: ReactNode } {
  const [query, setQuery] = useState("");
  const long = count > LONG_LIST;
  return { query: long ? query : "", box: long ? <SearchBox value={query} onChange={setQuery} label={label} /> : null };
}

/**
 * Pick one person. Up to a dozen: a chip each, as before. More than that: a search box and the first few
 * matches, so recording a payment on a trip of 84 does not start with 84 chips.
 */
export function PersonPicker({ people, value, onChange, label, phoneOf, note }: { people: Member[]; value: string; onChange: (id: string) => void; label: string; /** Lets a number find its person */ phoneOf?: (m: Member) => string; note?: (m: Member) => ReactNode }) {
  const [query, setQuery] = useState("");
  const long = people.length > LONG_LIST;
  const found = long ? people.filter((m) => findsPerson(query, m.name, phoneOf?.(m))) : people;
  const picked = people.find((m) => m.id === value);
  // The one picked stays in view, first, whatever is typed
  const shown = long ? [...(picked ? [picked] : []), ...found.filter((m) => m.id !== value)].slice(0, LONG_LIST) : found;
  const more = found.length + (picked && !found.includes(picked) ? 1 : 0) - shown.length;
  return (
    <div className="space-y-2">
      {long && <SearchBox value={query} onChange={setQuery} label={`Search ${people.length} people`} placeholder={`Search ${people.length} names`} />}
      <div className="tv-pick" role="radiogroup" aria-label={label}>
        {shown.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={m.id === value} onClick={() => onChange(m.id)}>
            {m.name}
            {note?.(m)}
          </button>
        ))}
      </div>
      {long && (
        <p className="t-label text-muted" aria-live="polite">
          {found.length === 0 ? "No one by that name on this list." : more > 0 ? `${more} more. Type a name to find someone.` : ""}
        </p>
      )}
    </div>
  );
}
