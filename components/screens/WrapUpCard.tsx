"use client";

import { useMemo, useSyncExternalStore } from "react";
import { nextLongWeekend } from "@/lib/dates";
import { useLoadedCollection } from "@/lib/hooks";
import { computeLedger, formatMoney, tripCurrencies } from "@/lib/money";
import { navigate } from "@/lib/router";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import type { AppUser, Trip } from "@/lib/types";
import { patchTripUI } from "@/lib/ui-state";
import { PaperButton, Ticket, TripThumb } from "../paper";
import { Icon } from "../ui/Icon";
import type { TripDraft } from "./NewOrbitSheet";
import "./home/home.css";

const list = (names: string[]) => (names.length > 2 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names.join(" and "));

/**
 * The trip that has just ended, on Home for 30 days: first the money that's still open, then a video of it,
 * then the next trip with the same people. One step at a time, and it can be closed.
 */
export function WrapUpCard({ trip, user, onNext }: { trip: Trip; user: AppUser; onNext: (draft: TripDraft) => void }) {
  const expenses = useLoadedCollection(trip.id, "expenses");
  const payments = useLoadedCollection(trip.id, "payments");
  const photos = useLoadedCollection(trip.id, "photos");
  const step = useSyncExternalStore(
    subscribePrefs,
    () => getPrefs().wrapUp?.[trip.id],
    () => "closed" as const,
  );
  const me = trip.members.find((m) => m.userId === user.id);
  const nets = useMemo(() => {
    if (!expenses || !payments || !me) return null;
    return tripCurrencies(expenses, payments)
      .map((c) => ({ c, net: computeLedger(trip.members, expenses, payments, c).balances[me.id] ?? 0 }))
      .filter((x) => Math.abs(x.net) >= 50);
  }, [expenses, payments, me, trip.members]);
  // Nothing until it's all here: "All settled" must not flash up over an unpaid balance
  if (step === "closed" || !nets || !photos || !me) return null;

  const mark = (to: "video" | "closed") => setPrefs({ wrapUp: { ...getPrefs().wrapUp, [trip.id]: to } });
  const owed = nets.filter((x) => x.net > 0).map((x) => formatMoney(x.net, x.c));
  const owe = nets.filter((x) => x.net < 0).map((x) => formatMoney(-x.net, x.c));
  const stops = trip.days.reduce((n, d) => n + d.stops.length, 0);
  const others = trip.members.filter((m) => m.id !== me.id).map((m) => m.name);

  const now = nets.length
    ? {
        line: [owed.length ? `You're owed ${list(owed)}.` : "", owe.length ? `You owe ${list(owe)}.` : ""].filter(Boolean).join(" "),
        cta: "Settle up",
        run: () => {
          patchTripUI(trip.id, { expView: "balances" });
          navigate({ name: "trip", tripId: trip.id, tab: "expenses" });
        },
      }
    : step !== "video" && stops > 0
      ? {
          line: `${expenses?.length ? "All settled. " : ""}${trip.days.length} ${trip.days.length === 1 ? "day" : "days"}, ${stops} ${stops === 1 ? "stop" : "stops"}${photos.length ? `, ${photos.length} ${photos.length === 1 ? "photo" : "photos"}` : ""}.`,
          cta: "Make the trip video",
          run: () => {
            mark("video");
            patchTripUI(trip.id, { videoOpen: true, planView: "plan" });
            navigate({ name: "trip", tripId: trip.id, tab: "itinerary" });
          },
        }
      : {
          line: others.length ? `Same group, next trip? ${list(others.map((n) => n.split(" ")[0]))} will be on the list.` : "Where to next?",
          cta: "Plan the next one",
          run: () => {
            mark("closed");
            onNext({
              name: "",
              ...nextLongWeekend(new Date()),
              icon: "compass",
              color: "indigo",
              travelers: others,
              hint: others.length ? `${list(others.map((n) => n.split(" ")[0]))} ${others.length === 1 ? "is" : "are"} already on the list. Share the invite and they're in.` : undefined,
            });
          },
        };

  return (
    <div className="relative">
      <Ticket
        flat
        row
        label={`${trip.name} is done`}
        stub={
          <div className="pp-acts">
            <PaperButton tone="gold" onClick={now.run}>
              {now.cta}
            </PaperButton>
          </div>
        }
      >
        <TripThumb trip={trip} className="hm-pic" />
        <div className="min-w-0 flex-1 pr-7">
          <h2 className="pp-tk-title">{trip.name} is done</h2>
          <p className="pp-note">{now.line}</p>
        </div>
      </Ticket>
      <button type="button" onClick={() => mark("closed")} aria-label={`Hide the card for ${trip.name}`} className="hm-x">
        <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
      </button>
    </div>
  );
}
