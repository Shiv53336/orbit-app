"use client";

import { useState } from "react";
import { fmtTime } from "@/lib/dates";
import { linkDoc } from "@/lib/ops";
import { paperKind } from "@/lib/papers";
import { dayStay, usePlanEnglish } from "@/lib/planText";
import { dayLong, knownTime } from "@/lib/soon";
import { useNow } from "@/lib/hooks";
import type { TripDoc } from "@/lib/types";
import { paperBtn } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { Chips, stopChips } from "../parts";
import { StopPickerField } from "../StopPicker";
import { SheetLine } from "../todo/bits";
import { useTripData } from "../TripContext";
import { useShownStops } from "../useShownStops";

/** The stop a paper is for, with that stop's other papers, and the way to link it to another one. */
export function LinkedStopSheet({ doc, onClose, onOpenDoc }: { doc: TripDoc; onClose: () => void; onOpenDoc: (d: TripDoc) => void }) {
  const { trip, docs } = useTripData();
  const stops = useShownStops();
  const [en] = usePlanEnglish(trip);
  const now = useNow(60_000);
  const live = docs.find((d) => d.id === doc.id) ?? doc;
  const at = live.stopId ? stops.get(live.stopId) : undefined;
  const [target, setTarget] = useState(live.stopId ?? "");
  const attached = at ? docs.filter((d) => d.stopId === at.stop.id) : [];
  const day = at && trip.days[at.day - 1];
  const stay = day ? dayStay(day, en) : "";
  const time = at ? knownTime(at.stop) : "";

  async function link(to: string | null) {
    await linkDoc(trip, live, to);
    const there = to ? stops.get(to) : undefined;
    toast(there ? `Linked to ${there.stop.place}, day ${there.day}` : "Linked to the whole trip");
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={at ? "Its stop on the plan" : "Link it to a stop"}>
      {at ? (
        <>
          <div className="td-sh">
            <span>
              <b>{at.stop.place}</b>
              <small>{[dayLong(trip, at.day, now), time ? fmtTime(time) : ""].filter(Boolean).join(", ")}</small>
              {stay && <small>Staying at {stay}</small>}
            </span>
          </div>
          <Chips chips={stopChips(at.stop)} />
          <div>
            <p className="td-lab">Papers for this stop</p>
            {attached.map((d) => (
              <SheetLine key={d.id} icon="ticket" label={d.title} sub={[paperKind(d).name, d.visibility === "private" ? "" : d.code].filter(Boolean).join(", ")} onClick={() => onOpenDoc(d)} />
            ))}
          </div>
        </>
      ) : (
        <p className="td-hint">Pick the stop {live.title} is for. It then shows on that stop in the plan, and comes to the top here when it is needed.</p>
      )}
      <div className="space-y-3">
        <div>
          <label htmlFor="relink" className="td-lab">
            {at ? "Link it to another stop" : "Stop"}
          </label>
          <div className="td-pick">
            <StopPickerField id="relink" value={target} onChange={setTarget} />
          </div>
        </div>
        <button type="button" onClick={() => void link(target || null)} disabled={(target || null) === (live.stopId ?? null)} className={paperBtn("navy", "w-full")}>
          Save
        </button>
        {at && (
          <button type="button" onClick={() => void link(null)} className={paperBtn("line", "w-full")}>
            Link it to the whole trip
          </button>
        )}
      </div>
    </Sheet>
  );
}
