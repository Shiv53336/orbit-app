"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { aheadNow } from "@/lib/cutoff";
import { sortStops, tripPhase } from "@/lib/dates";
import { destinationRange } from "@/lib/destinations";
import { dayRoute, nearestKnownCoords } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { liveStop } from "@/lib/liveStop";
import { patchStop, patchStopNow } from "@/lib/ops";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { switchTab } from "@/lib/router";
import { tripMinutes } from "@/lib/tripClock";
import type { LatLng, Stop, TripDoc } from "@/lib/types";
import { saveScroll, useTripUI } from "@/lib/ui-state";
import { useTripPlace } from "@/lib/usePlacePhotos";
import type { TicketHandle } from "../../paper";
import { toast } from "../../ui/Toast";
import { DayFitSheet } from "../DayFit";
import { DocSheet } from "../DocSheet";
import { DocViewer } from "../DocViewer";
import { PlacePicker } from "../PlacePicker";
import { ReorderSheet } from "../ReorderSheet";
import { useTripData } from "../TripContext";
import type { PlanActs } from "./acts";
import { AddStop } from "./AddStop";
import { DayMenu } from "./DayMenu";
import { dayLateLine, lateBy } from "./late";
import { LateSheet } from "./LateSheet";
import { StopActions } from "./StopActions";

/** The one sheet that is open over the Plan */
type OpenSheet =
  | { kind: "add"; day: number }
  | { kind: "edit"; stop: Stop; day: number; pin?: boolean; timing?: boolean; note?: boolean }
  | { kind: "stop"; stop: Stop; day: number }
  | { kind: "day" | "late" | "fit" | "many"; day: number }
  | { kind: "pick"; title: string; at: LatLng; range?: { from: number; to: number } }
  | { kind: "doc" | "docEdit"; doc: TripDoc };

/**
 * Every sheet of the Plan in one place, for the ticket, the days, the map and the notes alike: what they can ask
 * for (`acts`, the same object on every render) and the sheet that is open. `reveal` shows a day, or a stop of it.
 */
export function usePlanSheets({ ticket, reveal, onMap, onImport }: { ticket: RefObject<TicketHandle | null>; reveal: (day: number, stopId?: string) => void; onMap: (day: number | null) => void; onImport: () => void }): { acts: PlanActs; sheets: ReactNode; addNote: (stop: Stop, day: number) => void } {
  const { trip, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const online = useOnline();
  const [ui, setUI] = useTripUI(trip.id);
  const [open, setOpen] = useState<OpenSheet | null>(null);
  const close = () => setOpen(null);
  const total = trip.days.length;
  const empty = trip.days.every((d) => !d.stops.length);
  // The place the trip is named after: where to look for sights when a day has no pins yet
  const place = useTripPlace(trip.name, online);

  // The header's "Add" opens the page here
  useEffect(() => {
    if (ui.addStopDay === null) return;
    setOpen({ kind: "add", day: Math.min(total, Math.max(1, ui.addStopDay)) });
    setUI({ addStopDay: null });
  }, [ui.addStopDay, total, setUI]);
  // A new trip named after a place starts with the sights there, once
  useEffect(() => {
    if (!ui.pickPlaces || !place) return;
    setUI({ pickPlaces: false });
    if (empty) setOpen({ kind: "pick", title: place.title, at: place.at });
  }, [ui.pickPlaces, place, empty, setUI]);

  /** Where to look for places around a day: its place on a trip to several, else the last pinned stop up to it, else the trip's name */
  function nearby(n: number): { title: string; at: LatLng } | null {
    const list = trip.destinations ?? [];
    const stay = list.find((d, i) => {
      const r = list.length > 1 ? destinationRange(d, total, i === list.length - 1) : null;
      return r && n >= r.from && n <= r.to;
    });
    if (stay?.coords) return { title: stay.name, at: stay.coords };
    const pinned = nearestKnownCoords(trip.days, n - 1);
    if (pinned) return { title: stay?.name ?? place?.title ?? list[0]?.name ?? `Day ${n}`, at: pinned };
    if (list.length === 1 && list[0].coords) return { title: list[0].name, at: list[0].coords };
    return place ? { title: place.title, at: place.at } : null;
  }

  function toggleDone(stop: Stop) {
    const done = !stop.done;
    const name = stopPlace(stop, en);
    const change = () => {
      void patchStop(trip, stop.id, { done });
      toast(`${name} ${done ? "done" : "is not done yet"}`, { label: "Undo", run: () => void patchStopNow(trip.id, stop.id, { done: !done }) });
    };
    // The stop on the ticket tears it off, when the ticket is on screen to be seen
    const onTicket = done && liveStop(trip, new Date())?.stop?.id === stop.id;
    const box = document.querySelector("[data-plan-ticket]")?.getBoundingClientRect();
    if (onTicket && ticket.current && box && box.bottom > 100) void ticket.current.tear(change);
    else change();
  }

  // The latest handlers, behind an object that stays the same: a card draws again only when its own day changed
  const now = useRef<PlanActs | null>(null);
  now.current = {
    addStop: (day) => setOpen({ kind: "add", day }),
    openStop: (stop, day) => setOpen({ kind: "stop", stop, day }),
    editStop: (stop, day, at) => setOpen({ kind: "edit", stop, day, ...at }),
    viewDoc: (doc) => setOpen({ kind: "doc", doc }),
    toggleDone,
    late: (day) => setOpen({ kind: "late", day }),
    fit: (day) => setOpen({ kind: "fit", day }),
    dayMenu: (day) => setOpen({ kind: "day", day }),
    pick: (p) => setOpen({ kind: "pick", ...p }),
    showDay: (day) => reveal(day),
    map: onMap,
    photos: (day) => {
      setUI({ photoDay: day, photoStop: null, photoBy: null, photoView: "day-stop" });
      saveScroll(trip.id, "photos", 0);
      switchTab(trip.id, "photos");
    },
    importPlan: onImport,
  };
  const acts = useMemo<PlanActs>(() => {
    const call =
      <K extends keyof PlanActs>(k: K) =>
      (...args: unknown[]) =>
        (now.current![k] as (...a: unknown[]) => void)(...args);
    const keys: (keyof PlanActs)[] = ["addStop", "openStop", "editStop", "viewDoc", "toggleDone", "late", "fit", "dayMenu", "pick", "showDay", "map", "photos", "importPlan"];
    return Object.fromEntries(keys.map((k) => [k, call(k)])) as unknown as PlanActs;
  }, []);

  /** A stop's sheet shows the stop as it is now; one deleted by someone else closes it */
  const fresh = open && "stop" in open ? trip.days[open.day - 1]?.stops.find((s) => s.id === open.stop.id) : undefined;

  let sheet: ReactNode = null;
  if (open?.kind === "add" && canEdit)
    sheet = <AddStop key="add" stop={null} day={open.day} nearby={nearby} onPickSeveral={(day, near) => setOpen({ kind: "pick", ...near, range: { from: day, to: day } })} onSaved={reveal} onClose={close} />;
  else if (open?.kind === "edit" && canEdit) sheet = <AddStop key={open.stop.id} stop={open.stop} day={open.day} checkPin={open.pin} timing={open.timing} toNote={open.note} nearby={nearby} onSaved={reveal} onClose={close} />;
  else if (open?.kind === "stop" && fresh) sheet = <StopActions key={open.stop.id} stop={fresh} day={open.day} acts={acts} onClose={() => setOpen((o) => (o === open ? null : o))} />;
  else if (open?.kind === "day") sheet = <DayMenu key={open.day} day={open.day} acts={acts} onMoveMany={() => setOpen({ kind: "many", day: open.day })} onClose={() => setOpen((o) => (o === open ? null : o))} />;
  else if (open?.kind === "many") sheet = <ReorderSheet key={open.day} day={open.day} onClose={close} />;
  else if (open?.kind === "fit")
    sheet = <DayFitSheet key={open.day} trip={trip} day={open.day} en={en} onClose={() => setOpen((o) => (o === open ? null : o))} onEditStop={(stop) => setOpen({ kind: "edit", stop, day: open.day, timing: true })} />;
  else if (open?.kind === "late") {
    const phase = tripPhase(trip, new Date());
    const isToday = phase.phase === "live" && phase.day === open.day;
    const nowMin = tripMinutes(trip, new Date());
    const all = sortStops(trip.days[open.day - 1]?.stops ?? []);
    // Today, a stop the group has clearly left is not shifted or checked, even if nobody ticked it (lib/cutoff.ts aheadNow)
    const stops = isToday ? aheadNow(all, nowMin) : all;
    const line = isToday ? dayLateLine(all, dayRoute(all).legs, nowMin, en) : null;
    sheet = <LateSheet key={open.day} day={open.day} stops={stops} isToday={isToday} liveLate={isToday ? lateBy(stops, nowMin, en) : 0} onTime={line?.tone === "ok" ? line.text : null} onClose={close} />;
  } else if (open?.kind === "pick") sheet = <PlacePicker key={open.title} trip={trip} place={{ title: open.title, thumb: "", author: "", license: "", source: "", at: open.at }} range={open.range} onClose={close} />;
  else if (open?.kind === "doc") sheet = <DocViewer doc={open.doc} onClose={() => setOpen((o) => (o === open ? null : o))} onEdit={(doc) => setOpen({ kind: "docEdit", doc })} />;
  else if (open?.kind === "docEdit") sheet = <DocSheet doc={open.doc} onClose={close} />;

  return { acts, sheets: sheet, addNote: (stop, day) => setOpen({ kind: "edit", stop, day, note: true }) };
}
