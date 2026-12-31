"use client";

import { useMemo, useSyncExternalStore } from "react";
import { nextLongWeekend } from "@/lib/dates";
import { useLoadedCollection } from "@/lib/hooks";
import { namesInShort } from "@/lib/names";
import { computeLedger, formatMoney, tripCurrencies } from "@/lib/money";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import type { AppUser, Trip } from "@/lib/types";
import { wrapUp, type WrapUpStep } from "@/lib/wrapUp";
import { PaperButton, Ticket, TripThumb } from "../paper";
import { Icon } from "../ui/Icon";
import type { TripDraft } from "./NewOrbitSheet";
import { openTrip } from "./home/open";
import "./home/home.css";

/** Less than this, in paise or cents, is rounding and not a debt */
const OWED = 50;

/**
 * The trip that has just ended, on Home for 30 days: what it was, a video of it and the money that's still open
 * (lib/wrapUp.ts), then the next trip with the same people. It can be closed.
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
      .map((c) => {
        const { balances, transfers } = computeLedger(trip.members, expenses, payments, c, !!trip.agency);
        const net = balances[me.id] ?? 0;
        const sum = (l: typeof transfers) => l.reduce((n, t) => n + t.amountPaise, 0);
        // On an agency's trip somebody can owe the agency and be owed for the tea: two amounts, as Settle up has them
        const [owed, owe] = trip.agency ? [sum(transfers.filter((t) => t.to === me.id)), sum(transfers.filter((t) => t.from === me.id))] : [Math.max(0, net), Math.max(0, -net)];
        return { c, owed, owe, open: transfers.length > 0 || Object.values(balances).some((b) => Math.abs(b) >= OWED) };
      });
  }, [expenses, payments, me, trip.members, trip.agency]);
  // Nothing until it's all here: "All settled" must not flash up over an unpaid balance
  if (step === "closed" || !nets || !photos || !me) return null;

  const mark = (to: "video" | "closed") => setPrefs({ wrapUp: { ...getPrefs().wrapUp, [trip.id]: to } });
  const owed = nets.filter((x) => x.owed >= OWED).map((x) => formatMoney(x.owed, x.c));
  const owe = nets.filter((x) => x.owe >= OWED).map((x) => formatMoney(x.owe, x.c));
  // The people of an agency's trip are its clients, not this person's own group: nobody comes along to the next one
  const others = trip.agency ? [] : trip.members.filter((m) => m.id !== me.id).map((m) => m.name);
  const says = wrapUp({
    days: trip.days.length,
    stops: trip.days.reduce((n, d) => n + d.stops.length, 0),
    photos: photos.length,
    owed,
    owe,
    open: nets.some((x) => x.open),
    spent: !!expenses?.length,
    seen: step === "video",
  });

  const buttons: Record<WrapUpStep, { label: string; run: () => void }> = {
    video: {
      label: "Make the trip video",
      run: () => {
        mark("video");
        openTrip(trip, { videoOpen: true });
      },
    },
    settle: { label: "Settle up", run: () => openTrip(trip, { expView: "balances" }, "expenses") },
    next: {
      label: "Plan the next one",
      run: () => {
        mark("closed");
        onNext({
          name: "",
          ...nextLongWeekend(new Date()),
          icon: "compass",
          color: "indigo",
          travelers: others,
          hint: others.length ? `${namesInShort(others)} ${others.length === 1 ? "is" : "are"} already on the list. Share the invite and they're in.` : undefined,
        });
      },
    },
  };
  // The next trip has the card to itself: the last one has had its say
  const lines = says.steps[0] === "next" ? [others.length ? `Same group, next trip? ${namesInShort(others)} will be on the list.` : "Where to next?"] : [says.trip, says.money];

  return (
    <div className="relative">
      <Ticket
        flat
        row
        label={`${trip.name} is done`}
        stub={
          <div className="pp-acts">
            {says.steps.map((k, i) => (
              <PaperButton key={k} tone={i ? "line" : "gold"} onClick={buttons[k].run}>
                {buttons[k].label}
              </PaperButton>
            ))}
          </div>
        }
      >
        <TripThumb trip={trip} className="hm-pic" />
        <div className="min-w-0 flex-1 pr-7">
          <h2 className="pp-tk-title">
            <bdi>{trip.name}</bdi> is done
          </h2>
          {lines.filter(Boolean).map((line) => (
            <p key={line} className="pp-note">
              {line}
            </p>
          ))}
        </div>
      </Ticket>
      <button type="button" onClick={() => mark("closed")} aria-label={`Hide the card for ${trip.name}`} className="hm-x">
        <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
      </button>
    </div>
  );
}
