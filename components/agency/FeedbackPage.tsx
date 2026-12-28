"use client";

/** What travellers said after the trip, for the agency; and the form a traveller fills in. */
import { useMemo, useState, type FormEvent } from "react";
import { FEEDBACK_QUESTIONS, feedbackSummary, guests, travellers, type FeedbackKey } from "@/lib/agency";
import { shareOrCopy } from "@/lib/clipboard";
import { fmtMonthDay, parseISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { repo } from "@/lib/repo";
import type { TripFeedback } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { Button } from "../ui/Button";
import { TextArea } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AgencyPage, CARD, DOCK_BTN, GOLD_BAR, Progress, Slab, Stars } from "./kit";


/** "Meghna R." */
function shortName(name: string): string {
  const w = name.trim().split(/\s+/);
  return w.length > 1 ? `${w[0]} ${w[w.length - 1][0]}.` : name;
}

/** "Today", "Yesterday", "3 days ago", then the date */
function daysAgo(at: number, now: number): string {
  const d = Math.floor((now - at) / 86_400_000);
  if (d < 1) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 14) return `${d} days ago`;
  return fmtMonthDay(new Date(at));
}

export function FeedbackSheet({ onClose, onCopy }: { onClose: () => void; onCopy?: () => void }) {
  const { trip } = useTripData();
  const s = useMemo(() => feedbackSummary(trip), [trip]);
  const waiting = Math.max(0, s.total - s.answered);
  const now = Date.now();
  const p = tripPhase(trip, new Date(now));
  const end = parseISODate(tripEndISO(trip));
  const people = guests(trip).length;
  const sub = [trip.name, p.phase === "done" ? `finished ${fmtMonthDay(end)}` : p.phase === "live" ? `Day ${p.day} of ${trip.days.length}` : "not started yet", `${people} traveller${people === 1 ? "" : "s"}`].join(" · ");

  const ask = async () => {
    const r = await shareOrCopy({ title: `${trip.name}: how was the trip?`, text: `How was ${trip.name}? Open the trip in the Orbit app and tap “Rate the trip”. It takes a minute and helps us plan the next one.${trip.agency?.name ? `\n\n${trip.agency.name}` : ""}` });
    if (r === "copied") toast("Message copied: paste it in your group");
  };

  return (
    <AgencyPage
      title="Feedback"
      backLabel="Back to Manage"
      onClose={onClose}
      dock={
        (waiting > 0 || onCopy) && (
          <>
            {waiting > 0 && (
              <button
                type="button"
                onClick={() => void ask()}
                className={cn("press pointer-events-auto min-h-[54px] px-5 rounded-full bg-card text-ink t-body font-bold whitespace-nowrap shadow-deep dark:border dark:border-line", onCopy ? "shrink-0" : "flex-1")}
              >
                {onCopy ? "Ask the rest" : `Ask the ${waiting} who haven't answered`}
              </button>
            )}
            {onCopy && (
              <button type="button" onClick={onCopy} className={DOCK_BTN}>
                <Icon name="copy" className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
                Copy as template
              </button>
            )}
          </>
        )
      }
    >
      <p className="t-label font-semibold text-muted mt-0.5 mb-2.5 truncate">{sub}</p>
      <div className="space-y-2.5">
        {s.answered === 0 ? (
          <div className={cn(CARD, "p-5 text-center space-y-1")}>
            <p className="t-title text-ink">No answers yet</p>
            <p className="t-label text-muted">Travellers are asked on the last day of the trip, and can answer for two weeks after.</p>
          </div>
        ) : (
          <>
            <div className={cn(CARD, "p-4 flex items-center gap-4")}>
              <span className="t-hero text-ink tabular-nums leading-none" style={{ fontSize: "2.875rem", letterSpacing: "-0.04em" }}>
                {s.avg.overall.toFixed(1)}
              </span>
              <span className="min-w-0 space-y-1.5">
                <Stars value={s.avg.overall} size="w-[22px] h-[22px]" dim="fill-gold-200" />
                <span className="block t-label font-semibold text-muted">
                  {s.answered} of {s.total} traveller{s.total === 1 ? "" : "s"} rated the trip
                </span>
              </span>
            </div>
            <div className={cn(CARD, "px-4 py-3.5 space-y-[11px]")}>
              {FEEDBACK_QUESTIONS.map((q) => (
                <div key={q.key} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="t-body font-semibold text-ink">{q.label}</span>
                    <span className="t-body font-semibold text-muted tabular-nums">{s.avg[q.key] ? s.avg[q.key].toFixed(1) : "–"}</span>
                  </div>
                  <Progress value={s.avg[q.key]} total={5} fill={GOLD_BAR} height="h-2" label={`${q.label}: ${s.avg[q.key] || "no ratings"} out of 5`} />
                </div>
              ))}
            </div>
            {s.comments.length > 0 && (
              <section className="space-y-2">
                <Slab title="In their words" note="Newest first" />
                <div className="stagger space-y-2">
                  {s.comments.map((c, i) => (
                    <div key={i} style={{ "--i": Math.min(i, 12) } as React.CSSProperties} className="bg-card rounded-2xl border border-line p-3.5 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="t-label font-extrabold text-ink truncate">{c.member ? shortName(c.member.name) : "A traveller"}</span>
                        <Stars value={c.stars} size="w-3.5 h-3.5" dim="fill-gold-200" />
                        <span className="ml-auto t-label font-semibold text-muted shrink-0">{daysAgo(c.at, now)}</span>
                      </div>
                      <p className="t-body text-ink whitespace-pre-line break-words">{c.text}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </AgencyPage>
  );
}

/** The traveller's side: four ratings and a line or two. */
export function FeedbackForm({ onClose }: { onClose: () => void }) {
  const { trip, me, user } = useTripData();
  const mine = trip.feedback?.[me.id];
  const [stars, setStars] = useState<Record<FeedbackKey, number>>({ overall: mine?.overall ?? 0, stay: mine?.stay ?? 0, food: mine?.food ?? 0, leader: mine?.leader ?? 0 });
  const [text, setText] = useState(mine?.text ?? "");
  const [busy, setBusy] = useState(false);
  const agency = trip.agency?.name ?? "the agency";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!stars.overall) return;
    setBusy(true);
    try {
      const entry: TripFeedback = { ...stars, text: text.trim().slice(0, 600), at: Date.now() };
      await repo().saveFeedback(trip.id, user.id, me.id, entry);
      toast("Thank you for the feedback");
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
      title="Rate the trip"
      footer={
        <Button type="submit" form="fb-form" size="lg" full disabled={!stars.overall} loading={busy}>
          {stars.overall ? `Send to ${agency}` : "Pick a rating"}
        </Button>
      }
    >
      <form id="fb-form" onSubmit={submit} className="space-y-3">
        <p className="t-label font-semibold text-muted">Four quick ratings for {agency}. You can change your answers.</p>
        <div className="bg-card rounded-card border border-line shadow-xs px-4 divide-y divide-line">
          {FEEDBACK_QUESTIONS.map((q) => (
            <div key={q.key} role="radiogroup" aria-label={q.label} className="min-h-14 py-1.5 flex items-center justify-between gap-3">
              <span className="t-body font-bold text-ink">{q.label}</span>
              <span className="flex -mr-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={stars[q.key] === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} onClick={() => setStars((s) => ({ ...s, [q.key]: n }))} className="press w-10 h-11 flex items-center justify-center">
                    <svg aria-hidden viewBox="0 0 24 24" className={cn("w-7 h-7 transition-colors duration-200", n <= stars[q.key] ? "fill-gold-400" : "fill-line")}>
                      <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z" />
                    </svg>
                  </button>
                ))}
              </span>
            </div>
          ))}
        </div>
        <TextArea id="fb-text" label="Anything to add? (optional)" rows={3} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder="What went well, what could be better" />
        <p className="t-label text-muted">Only {agency} and its tour leaders can see your answers.</p>
      </form>
    </Sheet>
  );
}
