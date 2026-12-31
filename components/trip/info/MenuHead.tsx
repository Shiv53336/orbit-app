"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { guests, travellers } from "@/lib/agency";
import { tripSpan } from "@/lib/dates";
import { measured } from "@/lib/fit";
import { softBreaks } from "@/lib/planText";
import type { Trip } from "@/lib/types";
import { TripThumb } from "../../paper";

/** How many are going, in the same words in every menu: on an agency trip its clients, without the leaders. */
export function whoGoes(trip: Trip): string {
  const n = (trip.agency ? guests(trip) : travellers(trip)).length;
  return trip.agency ? `${n} ${n === 1 ? "traveller" : "travellers"}` : `${n} ${n === 1 ? "person" : "people"}`;
}

/** Smaller than this beside the rest of the menu's words, a name is better broken at a syllable */
const LEAST = 0.7;

/** Which trip a menu is for: its picture, its name and its dates. One long word makes the name smaller; when that is not enough it breaks at a syllable. */
export function MenuHead({ trip }: { trip: Trip }) {
  const longest = trip.name.split(/\s+/).reduce((a, w) => (w.length > a.length ? w : a), "");
  const name = useRef<HTMLElement>(null);
  const probe = useRef<HTMLElement>(null);
  // Measured, because the phone's own text size makes the words larger than the style sheet can know
  useLayoutEffect(() => {
    const [b, word] = [name.current, probe.current];
    if (!b || !word) return;
    const fit = () =>
      measured(b, () => {
        b.style.setProperty("--k", "1");
        // In the page only while it is measured, so it never makes the sheet wider
        word.style.display = "inline-block";
        const [need, room] = [word.offsetWidth, b.parentElement!.clientWidth];
        word.style.display = "";
        const k = need > room ? (room / need) * 0.98 : 1;
        if (k < 1 && k >= LEAST) b.style.setProperty("--k", k.toFixed(3));
      });
    fit();
    void document.fonts?.ready.then(fit);
    document.fonts?.addEventListener?.("loadingdone", fit);
    return () => document.fonts?.removeEventListener?.("loadingdone", fit);
  }, [longest]);
  return (
    <span className="in-menu-t">
      <TripThumb trip={trip} className="in-menu-pic" />
      <span>
        <b ref={name} dir="auto" style={{ "--w": longest.length, textAlign: "start" } as CSSProperties}>
          {softBreaks(trip.name)}
          <i ref={probe} aria-hidden className="in-menu-w">
            {longest}
          </i>
        </b>
        <small>
          {tripSpan(trip)}, {whoGoes(trip)}
        </small>
      </span>
    </span>
  );
}
