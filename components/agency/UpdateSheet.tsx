"use client";

import { useState } from "react";
import { UPDATE_LABEL, joinedCount, updateMessage, withUpdate } from "@/lib/agency";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import { UPDATE_KINDS, type UpdateKind } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { Button } from "../ui/Button";
import { TextArea } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { CHOICE, EYEBROW } from "./kit";
import { shareOut, useDevice, useShares } from "./share";

const UPDATE_EXAMPLE: Record<UpdateKind, string> = {
  time: "e.g., The bus leaves the hotel at 5:30 AM tomorrow, not 6:00.",
  meeting: "e.g., Hotel lobby at 8:15. The bus leaves at 8:30 sharp.",
  late: "e.g., The bus is 20 minutes late. Please wait in the lobby.",
  note: "e.g., Carry your passport tomorrow: the gate checks it.",
};

/** A message from the agency that sits at the top of every traveller's Plan. */
export function UpdateSheet({ start, onClose }: { start: UpdateKind; onClose: () => void }) {
  const { trip, user } = useTripData();
  const [kind, setKind] = useState<UpdateKind>(start);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const device = useDevice();
  const shares = useShares();
  const { joined, total } = joinedCount(trip);
  const valid = text.trim().length >= 3;

  async function send(share: boolean) {
    if (!valid) return;
    setBusy(true);
    try {
      await repo().updateTrip(trip.id, { updates: withUpdate(trip.updates, kind, text, user.id, Date.now()) }, trip);
      notifyTrip(trip.id, "update");
      if (share) {
        const r = await shareOut(device, { title: `${trip.name}: ${UPDATE_LABEL[kind].toLowerCase()}`, text: updateMessage(trip, kind, text) });
        if (r === "copied") toast("Update sent. Message copied: paste it in your group");
        else toast("Update sent");
      } else toast(joined ? `Update sent to ${joined} traveller${joined === 1 ? "" : "s"}` : "Update saved on the trip");
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't send the update");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Send update"
      footer={
        <div className="space-y-2">
          <Button size="lg" full disabled={!valid} loading={busy} onClick={() => void send(false)}>
            <Icon name="send" className="w-4 h-4" strokeWidth={2.2} />
            {joined ? (joined === total ? "Send update to everyone" : `Send to ${joined} traveller${joined === 1 ? "" : "s"}`) : "Save on the trip"}
          </Button>
          <Button variant="secondary" size="lg" full disabled={!valid || busy} onClick={() => void send(true)}>
            {shares ? "Send and share on WhatsApp" : "Send and copy the message"}
          </Button>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(false);
        }}
        className="space-y-3"
      >
        <p className={EYEBROW}>Kind of update</p>
        <div className="flex flex-wrap gap-1.5 -mt-1" role="radiogroup" aria-label="Kind of update">
          {UPDATE_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={k === kind}
              onClick={() => setKind(k)}
              className={CHOICE(k === kind)}
            >
              {UPDATE_LABEL[k]}
            </button>
          ))}
        </div>
        <TextArea id="up-text" label="Message" rows={4} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder={UPDATE_EXAMPLE[kind]} autoFocus />
        <p className="t-label text-muted">
          {joined === 0
            ? "Nobody has joined the app yet: share it on WhatsApp so they hear about it. It also waits at the top of the trip for when they join."
            : `Everyone sees it at once, at the top of their Plan${joined === total ? "" : ` (the ${joined} who have joined)`}.${total > joined ? ` Share it on WhatsApp to reach the other ${total - joined}.` : ""}`}
        </p>
      </form>
    </Sheet>
  );
}
