"use client";

import { useState } from "react";
import { rollCallState, roomsOf } from "@/lib/agency";
import { roomIn } from "@/lib/groups/rooming";
import { countsByGroup, rollByGroup } from "@/lib/groups/roll";
import { shareOrCopy } from "@/lib/clipboard";
import { ROLL_FRESH_MS, recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { Member } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { Icon } from "../ui/Icon";
import { toast, toastError } from "../ui/Toast";
import { CARD, GOLD_BAR, Progress, firstName, initials } from "./kit";
import { cn } from "../ui/cn";

/** On a live trip, first on the leader's screen: who is here, who is missing, and a way to reach them. */
export function RollCard({ now, place, onOpen }: { now: Date; place?: string; onOpen: () => void }) {
  const { trip, user } = useTripData();
  const [all, setAll] = useState(false);
  const roll = rollCallState(trip);
  const fresh = !!trip.rollCall && now.getTime() - trip.rollCall.at < ROLL_FRESH_MS;
  if (!roll.total) return null;

  if (!fresh)
    return (
      <section aria-label="Roll call" className="rounded-card bg-hero text-white p-4 space-y-3">
        <div>
          <h2 className="t-title font-bold">Is everyone here?</h2>
          <p className="t-label text-white/80 mt-0.5">Count {roll.total} travellers before the group moves{place ? ` from ${place}` : ""}.</p>
        </div>
        <button type="button" onClick={onOpen} className="press w-full min-h-12 rounded-xl bg-gold-400 text-ongold t-body font-semibold inline-flex items-center justify-center gap-2">
          <Icon name="flag" className="w-[18px] h-[18px]" strokeWidth={2.2} />
          Start roll call
        </button>
      </section>
    );

  const label = trip.rollCall!.label;
  const mark = (m: Member) =>
    void repo()
      .updateTrip(trip.id, { rollCall: { ...trip.rollCall!, here: [...roll.here.map((x) => x.id), m.id], at: Date.now(), by: user.id } }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save the roll call"));
  async function message() {
    const names = roll.missing.map((m) => firstName(m.name)).join(", ");
    const r = await shareOrCopy({ title: label, text: `${names}: we are counting everyone at ${label} and you're not here yet. Please come now, or call us.${trip.agency?.phone ? `\n\n${trip.agency.name}, ${trip.agency.phone}` : ""}` });
    if (r === "copied") toast("Message copied: paste it in your group");
  }
  // On a trip split into buses: each bus's own count under the total
  const buses = countsByGroup(trip) ? rollByGroup(trip).groups : [];
  const shown = all ? roll.missing : roll.missing.slice(0, 3);
  const note = (m: Member) => {
    const r = roomsOf(trip, m.id);
    if (r.length !== 1) return m.userId ? "" : "Not in the app";
    return `${roomIn(r[0].stay, r[0].room)}${r[0].mates.length ? `, with ${r[0].mates.map((x) => firstName(x.name)).join(", ")}` : ""}`;
  };

  return (
    <>
      <section aria-label={`Roll call: ${label}`} className="rounded-card bg-hero text-white p-4 space-y-3">
        <button type="button" onClick={onOpen} className="w-full text-left flex items-start gap-2">
          <span className="flex-1 min-w-0">
            <span className="block t-label font-semibold text-white/80 [overflow-wrap:anywhere]">{label}</span>
            <span className="block mt-1" aria-live="polite">
              <span className="t-hero tabular-nums">{roll.here.length}</span> <span className="t-title text-white/80">of {roll.total} are here</span>
            </span>
          </span>
          <Icon name="chevronRight" className="w-4 h-4 text-white/80 shrink-0 mt-1" strokeWidth={2.2} />
        </button>
        <Progress value={roll.here.length} total={roll.total} fill={GOLD_BAR} track="bg-white/15" height="h-2" label={`${roll.here.length} of ${roll.total} are here`} />
        {buses.length > 1 && <p className="t-label font-semibold text-white/80 [overflow-wrap:anywhere]">{buses.map((g) => `${g.name} ${g.here.length}/${g.total}`).join(" · ")}</p>}
        {roll.missing.length > 0 ? (
          <button type="button" onClick={() => void message()} className="press w-full min-h-12 rounded-xl bg-gold-400 text-ongold t-body font-semibold inline-flex items-center justify-center gap-2">
            <Icon name="send" className="w-[18px] h-[18px]" strokeWidth={2.2} />
            Message the missing {roll.missing.length}
          </button>
        ) : (
          <p className="t-body font-semibold flex items-center gap-2">
            <Icon name="check" className="w-4 h-4 text-success-bright" strokeWidth={2.8} />
            Everyone is here
          </p>
        )}
      </section>
      {roll.missing.length > 0 && (
        <section aria-label="Missing" className={cn(CARD, "px-4 pt-3 pb-1")}>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="t-title font-bold text-ink">Missing</h2>
            <span className="t-label text-muted">{roll.missing.length === 1 ? "1 person" : `${roll.missing.length} people`}</span>
          </div>
          <div className="divide-y divide-line">
            {shown.map((m) => {
              const phone = recordOf(trip, m.id).phone;
              return (
                <div key={m.id} className="py-2.5 flex items-center gap-3">
                  <span aria-hidden className="w-10 h-10 rounded-full bg-orbit-100 text-orbit-700 t-label font-bold flex items-center justify-center shrink-0">
                    {initials(m.name)}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block t-body font-semibold text-ink break-words">{m.name}</span>
                    {note(m) && <span className="block t-label text-muted">{note(m)}</span>}
                  </span>
                  {phone && (
                    <a href={`tel:${phone}`} aria-label={`Call ${m.name}`} className="press w-11 h-11 rounded-full border border-line text-ink flex items-center justify-center shrink-0">
                      <Icon name="phone" className="w-[18px] h-[18px]" strokeWidth={2} />
                    </a>
                  )}
                  <button type="button" onClick={() => mark(m)} aria-label={`${m.name} is here`} className="press w-11 h-11 rounded-full bg-success-tint text-success flex items-center justify-center shrink-0">
                    <Icon name="check" className="w-[18px] h-[18px]" strokeWidth={2.6} />
                  </button>
                </div>
              );
            })}
          </div>
          {roll.missing.length > 3 && (
            <button type="button" onClick={() => setAll((v) => !v)} className="w-full min-h-11 t-label font-semibold text-orbit-600">
              {all ? "Show fewer" : `Show ${roll.missing.length - 3} more`}
            </button>
          )}
        </section>
      )}
    </>
  );
}
