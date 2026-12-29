"use client";

import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";

export interface OffMapStop {
  id: string;
  name: string;
  day: number;
  /** "Wed, Dec 30, 9:00 AM" */
  when: string;
  /** Its words name no place ("Dinner, rest") */
  noPlace: boolean;
  /** Orbit is still looking for it */
  waiting: boolean;
}

/** Which stops are not on the map, day by day, and the way to put them there: one by one, or all of them in a row. */
export function OffMapSheet({ stops, state, canPlace, onPlace, onClose }: { stops: OffMapStop[]; /** What the search for pins is doing, in words */ state: string | null; canPlace: boolean; onPlace: (ids: string[]) => void; onClose: () => void }) {
  const named = stops.filter((s) => !s.noPlace);
  const rest = stops.filter((s) => s.noPlace);
  const row = (s: OffMapStop) => {
    const words = (
      <span className="min-w-0 flex-1">
        <span className="block t-body font-semibold text-ink [overflow-wrap:anywhere]">{s.name}</span>
        <span className="block t-label text-muted">{s.waiting && state ? `${s.when}, still looking` : s.when}</span>
      </span>
    );
    return (
      <li key={s.id}>
        {canPlace ? (
          <button type="button" onClick={() => onPlace([s.id])} aria-label={`Place ${s.name} on the map`} className="w-full min-h-14 py-2.5 flex items-center gap-3 text-left">
            {words}
            <Icon name="chevronRight" className="w-5 h-5 shrink-0 text-control" strokeWidth={1.9} />
          </button>
        ) : (
          <div className="min-h-14 py-2.5 flex items-center">{words}</div>
        )}
      </li>
    );
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="Not on the map yet"
      snapPoints={["half", "full"]}
      footer={
        canPlace && stops.length > 1 ? (
          <PaperButton tone="gold" icon="pin" className="w-full" onClick={() => onPlace((named.length ? named : rest).map((s) => s.id))}>
            Place them one after another
          </PaperButton>
        ) : undefined
      }
    >
      {state && <p className="t-body text-ink">{state}</p>}
      <p className="t-body text-muted">{canPlace ? "Tap a stop and move the map until the pin is on it." : "Distances to these stops are not counted. Whoever plans the trip can put them on the map."}</p>
      {named.length > 0 && <ul className="divide-y divide-line">{named.map(row)}</ul>}
      {rest.length > 0 && (
        <section>
          <h3 className="t-label font-semibold text-muted">These name no place, so Orbit doesn&apos;t look for them</h3>
          <ul className="divide-y divide-line">{rest.map(row)}</ul>
        </section>
      )}
    </Sheet>
  );
}
