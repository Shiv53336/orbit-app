"use client";

import { useMemo, useState, type FormEvent } from "react";
import { newId } from "@/lib/ids";
import { nextColor } from "@/lib/members";
import { EMPTY_RECORD, readPeople, recordOf, skippedWhy } from "@/lib/people";
import { currentTrip } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { stepOf } from "@/lib/takeBack";
import type { Member } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { sendInvite, useDevice, useShares } from "../share";
import { SheetTitle, many } from "./parts";
import { undoing } from "./records";

/** Names typed or pasted from the agency's list: they are on the trip at once and join with the invite. */
export function AddPeople({ onClose }: { onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const shares = useShares();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const read = useMemo(
    () =>
      readPeople(
        text,
        trip.members.map((m) => ({ name: m.name, phone: recordOf(trip, m.id).phone })),
      ),
    [text, trip],
  );
  const fresh = read.people;
  const left = read.skipped;
  const phones = fresh.filter((p) => p.phone).length;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!fresh.length) return;
    setBusy(true);
    try {
      // Onto the trip as it is now: someone may have joined while the names were typed
      const now = (await currentTrip(trip.id)) ?? trip;
      const members: Member[] = [...now.members];
      const people = { ...now.people };
      for (const p of fresh) {
        const id = newId();
        members.push({ id, name: p.name, color: nextColor(members), userId: null, role: "member" });
        if (p.phone) people[id] = { ...EMPTY_RECORD, phone: p.phone };
      }
      const patch = { members, ...(phones ? { people } : {}) };
      await repo().updateTrip(trip.id, patch, now);
      toast(`Added ${fresh.length === 1 ? fresh[0].name : many(fresh.length, "traveller")}`, { label: "Undo", run: undoing(trip.id, [stepOf(now, patch)]) });
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't add those names");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      guard
      onClose={onClose}
      title={<SheetTitle>Add travellers</SheetTitle>}
      footer={
        <PaperButton tone="navy" type="submit" form="add-names" className="w-full" disabled={!fresh.length} loading={busy}>
          {fresh.length ? `Add ${many(fresh.length, "traveller")}` : "Add"}
        </PaperButton>
      }
    >
      <form id="add-names" onSubmit={add}>
        <textarea id="names" className="tv-area" rows={5} value={text} onChange={(e) => setText(e.target.value)} aria-label="Names and mobile numbers, one person on each line" aria-describedby="names-say" placeholder="Type a name, or paste your list with one person on each line. A mobile number can follow the name." autoFocus />
        <div id="names-say" role="status">
          {!text.trim() && (
            <p className="tv-hint">
              Or{" "}
              <button type="button" className="tv-lnk" onClick={() => void sendInvite(trip, device)}>
                {shares ? "send the invite" : "copy the invite"}
              </button>{" "}
              and they add themselves.
            </p>
          )}
          {/* What was read, by name, so a line read wrongly is seen before it is added; and everyone left out, with the reason */}
          {fresh.length > 0 && (
            <p className="tv-hint">
              <strong className="font-bold text-ink">Will add: </strong>
              {fresh
                .slice(0, 12)
                .map((p) => p.name)
                .join(", ")}
              {fresh.length > 12 ? ` and ${fresh.length - 12} more` : ""}. {phones ? `${phones} with a mobile number.` : "No mobile numbers."}
            </p>
          )}
          {left.length > 0 && (
            <p className="tv-hint">
              <strong className="font-bold text-ink">Left out: </strong>
              {left.map((s) => `${s.name} (${skippedWhy(s.why)})`).join(", ")}.{" "}
              {left.some((s) => s.why === "no_number")
                ? "If it is another person with the same name, first save a number for the one on the trip."
                : left.some((s) => s.why === "on_trip" || s.why === "twice")
                  ? "Another person with the same name? Write their own mobile number after the name."
                  : ""}
              {left.some((s) => s.why === "detail") ? " Is one of these a person? Put them on a line of their own." : ""}
            </p>
          )}
          <p className="tv-hint">Only your agency and the tour leader see the numbers.</p>
        </div>
      </form>
    </Sheet>
  );
}
