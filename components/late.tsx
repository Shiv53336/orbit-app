"use client";

import { useEffect, useState, type ReactNode } from "react";
import { reportError } from "@/lib/analytics";
import { latePart, mayReload, type LatePart } from "@/lib/latePart";
import { isNative } from "@/lib/native";
import { savesData } from "@/lib/net";
import { keepProgram } from "@/lib/offlineHelper";
import { tripScreen } from "@/lib/router";

/**
 * The screens the first one doesn't need. They are parts of the same build, inside the Android app and kept by the website's
 * offline helper, and they are fetched quietly once the first screen is up. Whole screens only: a trip's tabs come together,
 * so no tap on one ever waits. Their styles are in the first load (styles.ts).
 */
export const tripPart = latePart(() =>
  import("./trip/screen").then((m) => {
    tripScreen.here = true;
    return m;
  }),
);
/** An agency's own screens: a traveller never needs them */
export const agencyPart = latePart(() => import("./agency/screens"));

/** Shows a screen of a late part, and `wait` until it is here. `stuck`: it can't be had, and `retry` opens the page again */
export function Late<T>({ part, wait, children }: { part: LatePart<T>; wait: (stuck: boolean, retry: () => void) => ReactNode; children: (screens: T) => ReactNode }) {
  const [, draw] = useState(0);
  const [stuck, setStuck] = useState(false);
  const here = part.now();
  const missing = here === null;
  useEffect(() => {
    if (!missing) return;
    let on = true;
    part.load().then(
      () => on && draw((n) => n + 1),
      (e: unknown) => {
        if (!on) return;
        reportError(e, "late screen");
        if (mayReload(window.sessionStorage, Date.now(), navigator.onLine !== false)) window.location.reload();
        else setStuck(true);
      },
    );
    return () => {
      on = false;
    };
  }, [part, missing]);
  return here === null ? wait(stuck, () => window.location.reload()) : children(here);
}

/** Fetches the screens that are likely next, once the one on show has been drawn and the phone has a moment. On the website not for somebody who saves data: then each comes when it is opened. */
export function fetchAhead(agency: boolean): () => void {
  if (!isNative() && savesData()) return () => undefined;
  const run = () =>
    void tripPart
      .load()
      .then(() => (agency ? agencyPart.load() : null))
      .then(keepProgram)
      .catch(() => undefined); // asked for again when it is opened
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }
  const t = setTimeout(run, 400);
  return () => clearTimeout(t);
}
