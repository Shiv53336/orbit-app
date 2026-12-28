"use client";

import { useSyncExternalStore } from "react";
import { subscribePrefs } from "./storage";
import { getDistanceUnit, type DistanceUnit } from "./units";

/** This device's km or miles; a screen that shows distances re-draws when it is changed. */
export function useDistanceUnit(): DistanceUnit {
  return useSyncExternalStore(subscribePrefs, getDistanceUnit, () => "km" as DistanceUnit);
}
