"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { fmtTime, fmtWeekdayMonthDay, dayDate, sortStops, tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { currentTrip } from "@/lib/ops";
import { stopPlace } from "@/lib/planText";
import { repo } from "@/lib/repo";
import { backToOrder, dayFit, fitWithOrder, inNewOrder, span, type DayTiming, type OrderSuggestion } from "@/lib/routing";
import type { LatLng, Stop, Trip } from "@/lib/types";
import { Button } from "../ui/Button";
import { StatusChip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { shortPlace } from "./placeName";

/**
 * "This day runs 50 minutes over": the timing check (lib/routing/fit.ts) for the people who can change the
 * plan. The banner sits on the day in the plan and under the map; it opens the day with each late stop, the
 * legs that take longer than the plan allows, and a quicker order when the route server finds one.
 */

const nameOf = (en: boolean) => (s: Stop) => shortPlace(stopPlace(s, en));

/** Each day's check, or null for a day with nothing to say: it fits, it is over, or this person cannot change the plan. */
export function useDayFits(trip: Trip, canEdit: boolean, en: boolean): (DayTiming | null)[] {
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const from = phase.phase === "done" ? Infinity : phase.phase === "live" ? phase.day : 1;
  return useMemo(
    () =>
      trip.days.map((d, i) => {
        if (!canEdit || i + 1 < from || d.stops.length < 2 || d.stops.every((s) => s.done)) return null;
        const t = dayFit(d.stops, nameOf(en));
        return t.headline ? t : null;
      }),
    [trip.days, canEdit, en, from],
  );
}

export function DayFitBanner({ fit, onOpen, className }: { fit: DayTiming; onOpen: () => void; className?: string }) {
  return (
    <button type="button" onClick={onOpen} className={cn("press w-full min-h-14 px-3 py-2.5 rounded-2xl bg-danger-tint border border-danger-line text-left flex items-center gap-3", className)}>
      <Icon name="timer" className="w-5 h-5 text-danger shrink-0" strokeWidth={2} />
      <span className="min-w-0 flex-1">
        <span className="block t-label font-semibold text-danger text-pretty [overflow-wrap:anywhere]">{fit.headline}</span>
        {fit.detail && <span className="block t-caption text-ink">{fit.detail}</span>}
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-danger shrink-0" strokeWidth={2.4} />
    </button>
  );
}

/** The order now (grey, dashed) and the quicker one (solid), as a small drawing. North is up. */
function OrderSketch({ stops, order, names }: { stops: Stop[]; order: string[]; names: Map<string, string> }) {
  const at = new Map(stops.filter((s) => s.coords).map((s) => [s.id, s.coords as LatLng]));
  const pts = [...at.values()];
  if (pts.length < 3) return null;
  const W = 300;
  const H = 120;
  const pad = 18;
  const lats = pts.map((p) => p.lat);
  const k = Math.cos((lats[0] * Math.PI) / 180);
  const xs = pts.map((p) => p.lng * k);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...lats), Math.max(...lats)];
  const scale = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1e-6), (H - 2 * pad) / Math.max(y1 - y0, 1e-6));
  const xy = (id: string) => {
    const p = at.get(id)!;
    return { x: W / 2 + (p.lng * k - (x0 + x1) / 2) * scale, y: H / 2 - (p.lat - (y0 + y1) / 2) * scale };
  };
  const line = (ids: string[]) => ids.filter((id) => at.has(id)).map((id) => `${xy(id).x.toFixed(1)},${xy(id).y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2.5 w-full rounded-xl bg-well text-orbit-700 dark:text-orbit-300" role="img" aria-label={`New order: ${order.map((id) => names.get(id)).join(", ")}`}>
      <polyline points={line(stops.map((s) => s.id))} fill="none" className="stroke-muted" strokeWidth={2} strokeDasharray="4 5" opacity={0.6} />
      <polyline points={line(order)} fill="none" stroke="currentColor" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      {order.map((id, i) =>
        at.has(id) ? (
          <g key={id}>
            <circle cx={xy(id).x} cy={xy(id).y} r={10} fill="currentColor" className="stroke-card" strokeWidth={2} />
            <text x={xy(id).x} y={xy(id).y + 4} textAnchor="middle" className="fill-card t-caption font-bold">
              {i + 1}
            </text>
          </g>
        ) : null,
      )}
    </svg>
  );
}

export function DayFitSheet({ trip, day, en, onClose, onEditStop }: { trip: Trip; day: number; en: boolean; onClose: () => void; onEditStop?: (stop: Stop) => void }) {
  const online = useOnline();
  const titleId = useId();
  const stops = useMemo(() => sortStops(trip.days[day - 1]?.stops ?? []), [trip.days, day]);
  const base = useMemo(() => dayFit(stops, nameOf(en)), [stops, en]);
  const [better, setBetter] = useState<OrderSuggestion | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setBetter(null);
    if (!online) return;
    const ctrl = new AbortController();
    fitWithOrder(stops, { nameOf: nameOf(en), signal: ctrl.signal }).then(
      (t) => !ctrl.signal.aborted && setBetter(t.suggestion),
      () => undefined, // no answer from the route server: the check stands, there is just no other order to offer
    );
    return () => ctrl.abort();
  }, [stops, en, online]);
  const names = new Map(stops.map((s) => [s.id, nameOf(en)(s)]));

  async function change(s: OrderSuggestion) {
    setBusy(true);
    try {
      const fresh = await currentTrip(trip.id);
      if (!fresh) return;
      await repo().updateTrip(trip.id, { days: inNewOrder(fresh.days, day, s.times) }, fresh);
      onClose();
      toast(`New order saved for Day ${day}`, {
        label: "Undo",
        run: async () => {
          const now = await currentTrip(trip.id);
          if (now) await repo().updateTrip(trip.id, { days: backToOrder(now.days, day, stops, s.times) }, now);
        },
      });
    } catch (err) {
      toastError(`Couldn't change the order: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      snapPoints={["half", "full"]}
      initialSnap="full"
      title={
        <span>
          <span className="block">{base.headline ?? "This day fits the plan"}</span>
          <span className="block t-label font-semibold text-muted mt-0.5">
            Day {day} · {fmtWeekdayMonthDay(dayDate(trip, day))}
          </span>
        </span>
      }
    >
      <div className="space-y-4 pb-2">
        {base.detail && <p className="t-body text-ink">{base.detail}</p>}
        <ol className="rounded-2xl border border-line bg-card px-3 py-1" aria-label="The day, stop by stop">
          {base.stops.map((s, i) => {
            const leg = base.legs[i];
            const stop = stops[i];
            return (
              <li key={s.id}>
                <div className="py-2 flex items-start gap-3">
                  <span className="w-[4.5rem] shrink-0 t-label font-semibold text-ink tabular-nums">{fmtTime(stop.time)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block t-body font-semibold text-ink [overflow-wrap:anywhere]">{s.name}</span>
                    <span className="block t-caption text-muted">
                      {[s.stayKnown && s.stayMin > 0 ? `${span(s.stayMin)} there` : "", stop.fixedTime ? "Fixed time" : "", s.lateText ? `arrives ${s.arriveText.replace(" ", "\u00a0")}` : ""].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {s.lateText && (
                    <StatusChip tone="danger" className="shrink-0">
                      {s.lateText}
                    </StatusChip>
                  )}
                </div>
                {leg?.text && (
                  <p className={cn("ml-[5.25rem] pb-2 t-label flex items-start gap-1.5", leg.tooLong ? "text-danger font-semibold" : "text-muted")}>
                    <Icon name={leg.kind === "drive" ? "car" : "navigate"} className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
                    <span className="min-w-0 text-pretty">{leg.text}</span>
                  </p>
                )}
                {leg && !leg.text && <p className="ml-[5.25rem] pb-2 t-label text-muted">Travel time not known</p>}
                {onEditStop && leg?.tooLong && (
                  <button type="button" onClick={() => onEditStop(stop)} className="ml-[5.25rem] -mt-1.5 mb-1 min-h-12 t-label font-semibold text-orbit-700 dark:text-orbit-300">
                    Change times<span className="sr-only"> for {s.name}</span>
                  </button>
                )}
              </li>
            );
          })}
        </ol>

        {better && (
          <section aria-labelledby={titleId} className="rounded-2xl border border-line bg-card p-3.5">
            <h3 id={titleId} className="t-body font-semibold text-ink">
              {better.title}
            </h3>
            <OrderSketch stops={stops} order={better.order} names={names} />
            <p className="mt-2.5 t-label text-ink text-pretty">{better.text}</p>
            <ul className="mt-1.5 t-label text-muted">
              {better.order
                .filter((id) => better.times[id])
                .map((id) => (
                  <li key={id}>
                    {names.get(id)} moves to {fmtTime(better.times[id])}
                  </li>
                ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <Button variant="secondary" size="md" className="flex-1 min-w-36 min-h-12 whitespace-nowrap" onClick={onClose}>
                Keep my order
              </Button>
              <Button variant="primary" size="md" className="flex-1 min-w-36 min-h-12 whitespace-nowrap" loading={busy} onClick={() => void change(better)}>
                Change the order
              </Button>
            </div>
          </section>
        )}
        <p className="t-label text-muted text-pretty">
          Road times don&apos;t count traffic.{base.stops.some((s) => !s.stayKnown) ? " A stop with no stay length counts as no time there." : ""}{trip.agency ? " Travellers don't see this." : ""}
        </p>
      </div>
    </Sheet>
  );
}
