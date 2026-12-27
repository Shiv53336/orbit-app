"use client";

import { useState } from "react";
import { roomIn } from "@/lib/groups/rooming";
import { canManage, feedbackOpen, fmtAgo, latestUpdate, roomsOf, UPDATE_LABEL } from "@/lib/agency";
import { useNow } from "@/lib/hooks";
import type { InfoSection, UpdateKind } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { buttonCls } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { cn } from "../ui/cn";
import { AgencyLogo } from "./AgencyLogo";
import { EYEBROW, IconTile, NAVY_BTN, Slab } from "./kit";
import { SafetyCard } from "./safety/SafetyEntry";
import { FeedbackForm } from "./TripTools";
import { MyPayment } from "./pay/MyPayment";

const UPDATE_ICON: Record<UpdateKind, IconName> = { time: "clock", meeting: "pin", late: "timer", note: "bell" };

/** The agency's latest update: warm gold, so it stands out from the plan's own cards. */
const UPDATE_FILL = { background: "linear-gradient(135deg, var(--color-gold-50), var(--color-gold-100))" } as const;

/** One "Good to know" section that opens in place */
function Know({ section }: { section: InfoSection }) {
  const [open, setOpen] = useState(false);
  const points = section.text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="w-full min-h-[52px] px-4 flex items-center justify-between gap-3 text-left">
        <span className="t-body font-bold text-ink">{section.title}</span>
        <Icon name="chevronRight" className={cn("w-4 h-4 text-muted shrink-0 transition-transform duration-300 ease-[var(--ease-spring)] motion-reduce:transition-none", open && "rotate-90")} strokeWidth={2.2} />
      </button>
      <div className="fold" data-open={open}>
        <div>
          <ul className="fold-in list-disc pl-[34px] pr-4 pb-3.5 space-y-1 t-label font-semibold text-muted">
            {points.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/**
 * On a trip an agency runs: the agency's latest update, who runs it (with a Call
 * button for travellers), and what the agency has set up for this traveller: their
 * room, the "Good to know" notes, and the rating card once the trip is ending.
 * Sits at the top of the Plan, the first thing a traveller opens.
 */
export function AgencyBanner() {
  const { trip, user, me } = useTripData();
  const now = useNow(60_000);
  const [rating, setRating] = useState(false);
  const agency = trip.agency;
  if (!agency) return null;
  const mine = canManage(trip, user.id);
  const update = latestUpdate(trip);
  const sender = update ? trip.members.find((m) => m.userId === update.by)?.name.split(/\s+/)[0] : undefined;
  const tel = agency.phone?.replace(/[^\d+]/g, "");
  const rooms = mine ? [] : roomsOf(trip, me.id);
  const notes = (trip.info ?? []).filter((s) => s.title.trim() && s.text.trim());
  const rated = !!trip.feedback?.[me.id];
  const askRating = !mine && feedbackOpen(trip, now);

  return (
    <>
      {update && (
        <section aria-label="Latest update" style={UPDATE_FILL} className="rounded-card border border-gold-200 p-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <span aria-hidden className="w-7 h-7 rounded-lg bg-gold-400 text-ongold flex items-center justify-center shrink-0">
              <Icon name={UPDATE_ICON[update.kind]} className="w-4 h-4" strokeWidth={2.2} />
            </span>
            <p className="flex-1 min-w-0 t-label font-extrabold text-gold-800 truncate">{UPDATE_LABEL[update.kind]}</p>
            <span className="t-label font-bold text-gold-800 shrink-0">{[sender, fmtAgo(update.at, now.getTime())].filter(Boolean).join(", ")}</span>
          </div>
          <p className="t-title font-bold text-ink whitespace-pre-line break-words">{update.text}</p>
        </section>
      )}

      <section aria-label={`Trip by ${agency.name}`} className="bg-card rounded-card border border-line shadow-xs py-3 pl-3.5 pr-3 flex items-center gap-3">
        <AgencyLogo name={agency.name} logo={agency.logo} className="w-11 h-11 rounded-2xl t-label" />
        <div className="flex-1 min-w-0">
          <p className={EYEBROW}>{mine ? "Your clients see" : "Trip by"}</p>
          <p className="t-body font-bold text-ink truncate">{agency.name}</p>
        </div>
        {!mine && tel && (
          <a href={`tel:${tel}`} aria-label={`Call ${agency.name}`} className={cn("press min-h-11 px-3.5 rounded-xl t-label font-extrabold inline-flex items-center gap-1.5 shrink-0", NAVY_BTN)}>
            <Icon name="phone" className="w-4 h-4" strokeWidth={2.2} />
            Call
          </a>
        )}
      </section>

      <MyPayment />

      <SafetyCard />

      {rooms.length > 0 && (
        <section aria-label="Your room" className="bg-card rounded-card border border-line shadow-xs overflow-hidden divide-y divide-line">
          {rooms.map(({ stay, room, mates }) => (
            <div key={stay.id} className="min-h-14 px-3.5 py-2 flex items-center gap-3">
              <IconTile icon="bed" />
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink truncate">
                  {roomIn(stay, room)} · {stay.hotel}
                </span>
                <span className="block t-label text-muted truncate">{[mates.length ? `With ${mates.map((m) => m.name).join(", ")}` : room.kind, stay.when].filter(Boolean).join(" · ")}</span>
              </span>
            </div>
          ))}
        </section>
      )}

      {notes.length > 0 && (
        <section aria-label="Good to know" className="space-y-2">
          <Slab title="Good to know" note={mine ? "Every traveller sees this" : "From your agency"} />
          <div className="bg-card rounded-card border border-line shadow-xs overflow-hidden divide-y divide-line">
            {notes.map((s) => (
              <Know key={s.id} section={s} />
            ))}
          </div>
        </section>
      )}

      {askRating && (
        <section aria-label="Rate the trip" className="bg-card rounded-card border border-line shadow-xs p-3.5 flex items-center gap-3">
          <AgencyLogo name={agency.name} logo={agency.logo} className="w-11 h-11 rounded-2xl t-label" />
          <div className="flex-1 min-w-0">
            <p className="t-body font-bold text-ink">{rated ? "Thank you for rating the trip" : "How was the trip?"}</p>
            <p className="t-label text-muted truncate">{rated ? "You can change your answers" : `Four quick ratings for ${agency.name}`}</p>
          </div>
          <button type="button" onClick={() => setRating(true)} className={buttonCls({ variant: rated ? "secondary" : "accent", size: "md", className: "press shrink-0" })}>
            {rated ? "Edit" : "Rate the trip"}
          </button>
        </section>
      )}
      {rating && <FeedbackForm onClose={() => setRating(false)} />}
    </>
  );
}
