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
import { CHOICE } from "./kit";

/** A search field with a clear button. `label` is read out; the placeholder shows what can be typed. */
export function SearchBox({ value, onChange, label, placeholder = "Search by name", className }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Icon name="search" className="absolute left-3.5 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-muted pointer-events-none" strokeWidth={2} />
      <input
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-h-12 pl-10 pr-12 rounded-2xl bg-card border border-control text-base text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-600 focus:ring-2 focus:ring-orbit-500/20 transition [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear the search" className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full text-muted flex items-center justify-center">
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
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {shown.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={m.id === value} onClick={() => onChange(m.id)} className={cn(CHOICE(m.id === value), "max-w-full text-left")}>
            <span className="min-w-0 truncate">{m.name}</span>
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
