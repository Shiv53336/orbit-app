"use client";

import { useState, type FormEvent } from "react";
import { FEEDBACK_QUESTIONS, type FeedbackKey } from "@/lib/agency";
import { leadersOf } from "@/lib/feedback";
import { greetName } from "@/lib/names";
import { repo } from "@/lib/repo";
import type { TripFeedback } from "@/lib/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { StarPick } from "./stars";

/**
 * The traveller's side: four ratings and a few words. `star`: what they already tapped for the whole trip.
 * `look`: whoever runs the trip looks at the form their travellers get. It can be tapped, and nothing is sent.
 */
export function FeedbackForm({ onClose, star, look }: { onClose: () => void; star?: number; look?: boolean }) {
  const { trip, me, user } = useTripData();
  const mine = look ? undefined : trip.feedback?.[me.id];
  const [stars, setStars] = useState<Record<FeedbackKey, number>>({ overall: star || mine?.overall || 0, stay: mine?.stay ?? 0, food: mine?.food ?? 0, leader: mine?.leader ?? 0 });
  const [text, setText] = useState(mine?.text ?? "");
  const [busy, setBusy] = useState(false);
  const agency = trip.agency?.name ?? "the agency";
  // One tour leader is asked about by name
  const leaders = leadersOf(trip);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!stars.overall || look) return;
    setBusy(true);
    try {
      const entry: TripFeedback = { ...stars, text: text.trim().slice(0, 600), at: Date.now() };
      await repo().saveFeedback(trip.id, user.id, me.id, entry);
      toast(`Thank you. ${agency} can see it`);
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't send your feedback");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      guard={!look}
      title={`How was ${trip.name}?`}
      footer={
        look ? (
          <PaperButton tone="navy" className="fb-go" onClick={onClose}>
            Close
          </PaperButton>
        ) : (
          <PaperButton type="submit" form="fb-form" tone="navy" className="fb-go" disabled={!stars.overall} loading={busy}>
            {stars.overall ? `Send to ${agency}` : "Tap the stars first"}
          </PaperButton>
        )
      }
    >
      <form id="fb-form" onSubmit={submit}>
        {look && <p className="fb-tell mb-3">Your travellers get this form on the last day. Nothing you tap here is sent.</p>}
        <div className="pp-card overflow-hidden">
          {FEEDBACK_QUESTIONS.map((q) => (
            <StarPick
              key={q.key}
              all={q.key === "overall"}
              label={q.key === "overall" ? "The whole trip" : q.key === "leader" && leaders.length === 1 ? greetName(leaders[0].name) : q.label}
              note={q.key === "leader" && leaders.length === 1 ? "tour leader" : undefined}
              value={stars[q.key]}
              onPick={(n) => setStars((s) => ({ ...s, [q.key]: n }))}
            />
          ))}
        </div>
        <textarea id="fb-text" rows={2} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} aria-label="Write a few words, if you like" placeholder="Write a few words, if you like" className="fb-words pp-hand" />
        <p className="fb-tell">
          Only {agency} and its tour leaders can see your answers.{mine ? " You can change them here." : ""}
        </p>
      </form>
    </Sheet>
  );
}
