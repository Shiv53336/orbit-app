"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { destinationRange } from "@/lib/destinations";
import { nearestKnownCoords } from "@/lib/geo";
import { useOnline } from "@/lib/hooks";
import { liveStop } from "@/lib/liveStop";
import { patchStopNow, undoAll } from "@/lib/ops";
import { holdBy } from "@/lib/planHold";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { switchTab } from "@/lib/router";
import { PUT_BACK, SKIP } from "@/lib/skipped";
import type { LatLng, Stop, TripDoc } from "@/lib/types";
import { saveScroll, useTripUI } from "@/lib/ui-state";
import { useTripSpot } from "@/lib/useTripSpot";
import type { TicketHandle } from "../../paper";
import { toast, toastError } from "../../ui/Toast";
import { DayFitSheet } from "../DayFit";
import { DocSheet } from "../DocSheet";
import { DocViewer } from "../DocViewer";
import { PlacePicker } from "../PlacePicker";
import { ReorderSheet } from "../ReorderSheet";
import { useTripData } from "../TripContext";
import type { PlanActs } from "./acts";
import { AddStop } from "./AddStop";
import { DayMenu, DayNotesSheet } from "./DayMenu";
import { LateSheet } from "./LateSheet";
import { StopActions } from "./StopActions";

/** The one sheet that is open over the Plan */
type OpenSheet =
  | { kind: "add"; day: number }
  | { kind: "edit"; stop: Stop; day: number; pin?: boolean; timing?: boolean; note?: boolean }
  | { kind: "stop"; stop: Stop; day: number }
  | { kind: "day" | "notes" | "late" | "fit" | "many"; day: number }
  | { kind: "pick"; title: string; at: LatLng; range?: { from: number; to: number } }
  | { kind: "doc" | "docEdit"; doc: TripDoc };

/** A stop ticked, or unticked, from the ticket or its row */
interface Tick {
  stop: Stop;
  done: boolean;
}
/** The tear takes under half a second (paper/Ticket.tsx). A tick is saved after this at the latest, whatever became of it. */
const TEAR_MS = 1500;

/**
 * Every sheet of the Plan in one place, for the ticket, the days, the map and the notes alike: what they can ask
 * for (`acts`, the same object on every render) and the sheet that is open. `reveal` shows a day, or a stop of it;
 * `saved` shows a stop that was just added or changed.
 */
export function usePlanSheets({ ticket, reveal, saved, onMap, onImport }: { ticket: RefObject<TicketHandle | null>; reveal: (day: number, stopId?: string) => void; saved: (day: number, stopId: string) => void; onMap: (day: number | null) => void; onImport: () => void }): { acts: PlanActs; sheets: ReactNode; addNote: (stop: Stop, day: number) => void } {
  const { trip, canEdit } = useTripData();
  const [en] = usePlanEnglish(trip);
  const online = useOnline();
  const [ui, setUI] = useTripUI(trip.id);
  const [open, setOpen] = useState<OpenSheet | null>(null);
  const close = () => setOpen(null);
  const total = trip.days.length;
  const empty = trip.days.every((d) => !d.stops.length);
  // Where the trip goes: where to look for sights when a day has no pins yet
  const place = useTripSpot(trip, online);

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

  /** Where to look for places around a day: its place on a trip to several, else the last pinned stop up to it, else where the trip goes */
  function nearby(n: number): { title: string; at: LatLng } | null {
    const list = trip.destinations ?? [];
    const stay = list.find((d, i) => {
      const r = list.length > 1 ? destinationRange(d, total, i === list.length - 1) : null;
      return r && n >= r.from && n <= r.to;
    });
    if (stay?.coords) return { title: stay.name, at: stay.coords };
    const pinned = nearestKnownCoords(trip.days, n - 1);
    if (pinned) return { title: stay?.name ?? place?.title ?? list[0]?.name ?? `Day ${n}`, at: pinned };
    return place;
  }

  /** While the ticket tears: the stop on it, and the stops ticked meanwhile. Their toast waits for the ticket's, so one Undo takes all of them back. */
  const tearing = useRef<{ tick: Tick; also: Tick[] } | null>(null);
  /** The row of the stop being saved, and where it stood: what is above it (the ticket, its day's line) may change with it */
  const held = useRef<{ row: HTMLElement; top: number; tick: Tick } | null>(null);
  function hold(tick: Tick) {
    const row = document.querySelector<HTMLElement>(`[data-stop="${CSS.escape(tick.stop.id)}"]`);
    held.current = row && { row, top: row.getBoundingClientRect().top, tick };
  }
  useLayoutEffect(() => {
    const h = held.current;
    // The trip can change for something else first
    if (!h || !trip.days.some((d) => d.stops.some((s) => s.id === h.tick.stop.id && !!s.done === h.tick.done))) return;
    held.current = null;
    const page = h.row.isConnected ? h.row.closest("main") : null;
    if (!page) return;
    const by = holdBy(h.top, h.row.getBoundingClientRect().top, page.getBoundingClientRect());
    if (Math.abs(by) >= 1) page.scrollTop += by;
  }, [trip]);
  // Always onto the trip as last saved: the ticket saves when it has torn, and others may have ticked in between
  const save = ({ stop, done }: Tick) => patchStopNow(trip.id, stop.id, { done }).catch((e: Error) => toastError(`Couldn't save it: ${e.message}`));
  function sayDone(list: Tick[]) {
    const [one] = list;
    const say = list.length > 1 ? `${list.length} stops ${list.every((t) => t.done) ? "done" : "changed"}` : `${stopPlace(one.stop, en)} ${one.done ? "done" : "is not done yet"}`;
    toast(say, { label: "Undo", run: undoAll(list.map((t) => () => save({ ...t, done: !t.done }))) });
  }
  function putBack(stop: Stop) {
    const set = (patch: Partial<Stop>) => patchStopNow(trip.id, stop.id, patch).catch((e: Error) => toastError(`Couldn't save it: ${e.message}`));
    void set(PUT_BACK);
    toast(`${stopPlace(stop, en)} is back in the plan`, { label: "Undo", run: () => void set(SKIP) });
  }
  function toggleDone(stop: Stop) {
    const tick = { stop, done: !stop.done };
    const now = tearing.current;
    if (now) {
      // A second tap on the stop that is being torn off means the same as the first
      if (now.tick.stop.id === stop.id) return;
      hold(tick);
      void save(tick);
      // Ticked and unticked again: nothing to tell or to undo
      now.also = now.also.some((t) => t.stop.id === stop.id) ? now.also.filter((t) => t.stop.id !== stop.id) : [...now.also, tick];
      return;
    }
    // The stop on the ticket tears it off, when the ticket is on screen to be seen
    const onTicket = tick.done && liveStop(trip, new Date(), canEdit)?.stop?.id === stop.id;
    const box = document.querySelector("[data-plan-ticket]")?.getBoundingClientRect();
    if (!onTicket || !ticket.current || !box || box.bottom <= 100) {
      hold(tick);
      void save(tick);
      return sayDone([tick]);
    }
    const mine = (tearing.current = { tick, also: [] as Tick[] });
    const land = () => {
      if (tearing.current !== mine) return;
      tearing.current = null;
      hold(tick);
      void save(tick);
      sayDone([tick, ...mine.also]);
    };
    // The ticket runs `land` once it has torn. It leaves it out when it is still busy with the one before, and it never
    // gets there when the screen is left halfway: the tick is saved all the same.
    void ticket.current.tear(land).finally(land);
    setTimeout(land, TEAR_MS);
  }

  // The latest handlers, behind an object that stays the same: a card draws again only when its own day changed
  const now = useRef<PlanActs | null>(null);
  now.current = {
    addStop: (day) => setOpen({ kind: "add", day }),
    openStop: (stop, day) => setOpen({ kind: "stop", stop, day }),
    editStop: (stop, day, at) => setOpen({ kind: "edit", stop, day, ...at }),
    viewDoc: (doc) => setOpen({ kind: "doc", doc }),
    toggleDone,
    putBack,
    late: (day) => setOpen({ kind: "late", day }),
    fit: (day) => setOpen({ kind: "fit", day }),
    dayMenu: (day) => setOpen({ kind: "day", day }),
    dayNotes: (day) => setOpen({ kind: "notes", day }),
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
    const keys: (keyof PlanActs)[] = ["addStop", "openStop", "editStop", "viewDoc", "toggleDone", "putBack", "late", "fit", "dayMenu", "dayNotes", "pick", "showDay", "map", "photos", "importPlan"];
    return Object.fromEntries(keys.map((k) => [k, call(k)])) as unknown as PlanActs;
  }, []);

  /** A stop's sheet shows the stop as it is now; one deleted by someone else closes it */
  const fresh = open && "stop" in open ? trip.days[open.day - 1]?.stops.find((s) => s.id === open.stop.id) : undefined;

  let sheet: ReactNode = null;
  if (open?.kind === "add" && canEdit)
    sheet = <AddStop key="add" stop={null} day={open.day} nearby={nearby} onPickSeveral={(day, near) => setOpen({ kind: "pick", ...near, range: { from: day, to: day } })} onSaved={saved} onClose={close} />;
  else if (open?.kind === "edit" && canEdit) sheet = <AddStop key={open.stop.id} stop={open.stop} day={open.day} checkPin={open.pin} timing={open.timing} toNote={open.note} nearby={nearby} onSaved={saved} onClose={close} />;
  else if (open?.kind === "stop" && fresh) sheet = <StopActions key={open.stop.id} stop={fresh} day={open.day} acts={acts} onClose={() => setOpen((o) => (o === open ? null : o))} />;
  else if (open?.kind === "day") sheet = <DayMenu key={open.day} day={open.day} acts={acts} onMoveMany={() => setOpen({ kind: "many", day: open.day })} onClose={() => setOpen((o) => (o === open ? null : o))} />;
  else if (open?.kind === "notes") sheet = <DayNotesSheet key={open.day} day={open.day} onClose={close} />;
  else if (open?.kind === "many") sheet = <ReorderSheet key={open.day} day={open.day} onClose={close} />;
  else if (open?.kind === "fit")
    sheet = <DayFitSheet key={open.day} trip={trip} day={open.day} en={en} onClose={() => setOpen((o) => (o === open ? null : o))} onEditStop={(stop) => setOpen({ kind: "edit", stop, day: open.day, timing: true })} />;
  else if (open?.kind === "late") sheet = <LateSheet key={open.day} day={open.day} onClose={close} />;
  else if (open?.kind === "pick") sheet = <PlacePicker key={open.title} trip={trip} place={{ title: open.title, at: open.at }} range={open.range} onClose={close} />;
  else if (open?.kind === "doc") sheet = <DocViewer doc={open.doc} onClose={() => setOpen((o) => (o === open ? null : o))} onEdit={(doc) => setOpen({ kind: "docEdit", doc })} />;
  else if (open?.kind === "docEdit") sheet = <DocSheet doc={open.doc} onClose={close} />;

  return { acts, sheets: sheet, addNote: (stop, day) => setOpen({ kind: "edit", stop, day, note: true }) };
}
