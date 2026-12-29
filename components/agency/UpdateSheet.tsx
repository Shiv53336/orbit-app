"use client";

import { useRef, useState } from "react";
import { UPDATE_LABEL, updateMessage, withUpdate } from "@/lib/agency";
import { guestsJoined } from "@/lib/crew";
import { fmtTime, minutesOf, sortStops, tripPhase } from "@/lib/dates";
import { useOnline } from "@/lib/hooks";
import { meetingMessage } from "@/lib/location/meetingOps";
import { currentMeetingPoint } from "@/lib/location/meetingPoint";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import { tripMinutes } from "@/lib/tripClock";
import type { Trip, UpdateKind } from "@/lib/types";
import { PaperButton } from "../paper";
import { useTripData } from "../trip/TripContext";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { SheetTitle, many } from "./manage/bits";
import { shareOut, useDevice, useShares } from "./share";

/** The order they are reached for */
const KINDS: UpdateKind[] = ["meeting", "time", "late", "note"];

const EXAMPLE: Record<UpdateKind, string> = {
  time: "The bus leaves the hotel at 5:30 AM tomorrow, not 6:00.",
  meeting: "Hotel lobby at 8:15. The bus leaves at 8:30 sharp.",
  late: "The bus is 20 minutes late. Please wait in the lobby.",
  note: "Carry your passport tomorrow: the gate checks it.",
};

/** What a message to the group did: it is with them, or it is still on this phone. */
export function toldLine(tripId: string, joined: number, sent: string): string {
  return joined && repo().unsent(tripId) ? `No signal. ${joined === 1 ? "Your traveller gets" : `${joined} travellers get`} it when this phone is online` : sent;
}

/** What the trip already knows, to start the message from: today's meeting point, the next stop and its time. Nothing is made up. */
function starter(trip: Trip, kind: UpdateKind, now: Date, en: boolean): string {
  if (kind === "meeting") {
    const point = currentMeetingPoint(trip, now);
    return point ? meetingMessage(point) : "";
  }
  if (kind === "time") {
    const p = tripPhase(trip, now);
    const today = p.phase === "live" ? trip.days[p.day - 1] : p.phase === "upcoming" ? trip.days[0] : null;
    const stop = sortStops(today?.stops ?? []).find((s) => s.time && !s.done && (p.phase !== "live" || minutesOf(s.time) > tripMinutes(trip, now)));
    // The time on the plan is the old one: the new one is for the person to add
    return stop ? `${stopPlace(stop, en)} was planned for ${fmtTime(stop.time)}. It is now at ` : "";
  }
  return "";
}

/** A message from the agency that sits at the top of every traveller's Plan. `text`: what to start with, from another screen. */
export function UpdateSheet({ start, text: given, onClose }: { start?: UpdateKind; text?: string; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [en] = usePlanEnglish(trip);
  const [kind, setKind] = useState<UpdateKind | null>(start ?? null);
  const [text, setText] = useState(() => given ?? (start ? starter(trip, start, new Date(), en) : ""));
  /** The words put in by a tap on a kind: another tap may change them, what the person typed stays */
  const [offered, setOffered] = useState(text);
  const [busy, setBusy] = useState(false);
  const device = useDevice();
  const shares = useShares();
  const online = useOnline();
  const { joined, total } = guestsJoined(trip);
  /** "Lunch was planned for 1:00 PM. It is now at", with no new time yet */
  const unfinished = kind === "time" && !!offered && text.trim() === offered.trim();
  const valid = text.trim().length >= 3 && !unfinished;
  const box = useRef<HTMLTextAreaElement>(null);

  function pick(k: UpdateKind) {
    setKind(k);
    if (text.trim() && text !== offered) return;
    const next = starter(trip, k, new Date(), en);
    setText(next);
    setOffered(next);
    if (k === "time" && next)
      requestAnimationFrame(() => {
        box.current?.focus();
        box.current?.setSelectionRange(next.length, next.length);
      });
  }

  async function send(share: boolean) {
    if (!valid) return;
    setBusy(true);
    const what = kind ?? "note";
    try {
      await repo().updateTrip(trip.id, { updates: withUpdate(trip.updates, what, text, user.id, Date.now()) }, trip);
      notifyTrip(trip.id, "update");
      if (share) {
        const r = await shareOut(device, { title: `${trip.name}: ${UPDATE_LABEL[what].toLowerCase()}`, text: updateMessage(trip, what, text) });
        const sent = toldLine(trip.id, joined, "Update sent");
        toast(r === "copied" ? `${sent}. Message copied: paste it in your group` : sent);
      } else toast(joined ? toldLine(trip.id, joined, `Sent to ${many(joined, "traveller")}`) : "Update saved on the trip");
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't send the update");
    } finally {
      setBusy(false);
    }
  }

  const hint = unfinished
    ? "Add the new time at the end."
    : !online && joined > 0
      ? `No signal now. It waits on this phone and goes to ${many(joined, "traveller")} when you are online.`
      : joined === 0
      ? "Nobody has joined yet, so share this in your group chat. It also waits on the trip for when they join."
      : joined < total
        ? `Goes to ${joined} in Orbit. Share it too, to reach the other ${total - joined}.`
        : `Goes to all ${many(joined, "traveller")} in Orbit, at the top of their Plan.`;

  return (
    <Sheet open guard onClose={onClose} title={<SheetTitle>Send an update</SheetTitle>}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(false);
        }}
        className="space-y-3.5"
      >
        <div className="mg-chips" role="radiogroup" aria-label="What it is about">
          {KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={k === kind} onClick={() => pick(k)} className="press">
              {UPDATE_LABEL[k]}
            </button>
          ))}
        </div>
        <div className="space-y-2.5">
          <textarea
            id="up-text"
            ref={box}
            aria-label="Your message"
            className="mg-text"
            rows={4}
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={kind ? EXAMPLE[kind] : "Pick one above, or write your own"}
            autoFocus={!!start}
          />
          <p className="mg-hint">{hint}</p>
        </div>
        <div className="space-y-2.5">
          <PaperButton type="submit" tone="navy" className="w-full" disabled={!valid} loading={busy}>
            {joined ? `Send to ${many(joined, "traveller")}` : "Save on the trip"}
          </PaperButton>
          <PaperButton className="w-full" icon={shares ? "share" : "copy"} disabled={!valid || busy} onClick={() => void send(true)}>
            {shares ? "Send and share in a chat" : "Send and copy the message"}
          </PaperButton>
        </div>
      </form>
    </Sheet>
  );
}
