"use client";

import { useMemo } from "react";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import type { StopAt } from "@/lib/soon";
import { useStopIndex } from "./parts";
import { useTripData } from "./TripContext";

/** Every stop by its id, named in the language this person reads the plan in. For showing only: never save one of these. */
export function useShownStops(): Map<string, StopAt> {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const stops = useStopIndex();
  return useMemo(() => (en ? new Map([...stops].map(([id, at]) => [id, { ...at, stop: { ...at.stop, place: stopPlace(at.stop, en) } }] as const)) : stops), [stops, en]);
}
