"use client";

import { useState } from "react";
import { canManage, feedbackOpen, fmtAgo, latestUpdate, roomsOf, UPDATE_LABEL } from "@/lib/agency";
import { useNow } from "@/lib/hooks";
import { useTripData } from "../trip/TripContext";
import { buttonCls } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { AgencyLogo } from "./AgencyLogo";
import { FeedbackForm, InfoSheet } from "./TripTools";

/**
 * On a trip an agency runs: who runs it (with a Call button for travellers), the
 * agency's latest update, and what the agency has set up for this traveller: their
 * room, the "Good to know" notes, and the rating form once the trip is ending.
 * Sits at the top of the Plan, the first thing a traveller opens.
 */
export function AgencyBanner() {
  const { trip, user, me } = useTripData();
  const now = useNow(60_000);
  const [info, setInfo] = useState(false);
  const [rating, setRating] = useState(false);
  const agency = trip.agency;
  if (!agency) return null;
  const mine = canManage(trip, user.id);
  const update = latestUpdate(trip);
  const tel = agency.phone?.replace(/[^\d+]/g, "");
  const rooms = mine ? [] : roomsOf(trip, me.id);
  const notes = (trip.info ?? []).filter((s) => s.text.trim());
  const rated = !!trip.feedback?.[me.id];
  const askRating = !mine && feedbackOpen(trip, now);

  return (
    <>
      <section aria-label={`Trip by ${agency.name}`} className="bg-card rounded-2xl border border-line shadow-xs p-3 flex items-center gap-3">
        <AgencyLogo name={agency.name} logo={agency.logo} className="w-10 h-10 t-label font-semibold" />
        <div className="flex-1 min-w-0">
          <p className="t-label text-muted">{mine ? "Your clients see" : "Trip by"}</p>
          <p className="t-body font-semibold text-ink truncate">{agency.name}</p>
        </div>
        {!mine && tel && (
          <a href={`tel:${tel}`} aria-label={`Call ${agency.name}`} className="min-h-9 px-3.5 rounded-full border border-orbit-200 bg-card text-orbit-700 t-label font-semibold inline-flex items-center gap-1.5 shrink-0">
            <Icon name="phone" className="w-4 h-4" strokeWidth={2} />
            Call
          </a>
        )}
      </section>
      {update && (
        <section aria-label="Latest update" className="bg-card rounded-2xl border border-line border-l-[5px] border-l-orbit-600 shadow-xs pl-3 pr-4 py-3 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="t-label font-semibold text-orbit-700 truncate">
              {UPDATE_LABEL[update.kind]} · {agency.name}
            </p>
            <span className="t-label text-muted shrink-0">{fmtAgo(update.at, now.getTime())}</span>
          </div>
          <p className="t-body text-ink whitespace-pre-line break-words">{update.text}</p>
        </section>
      )}
      {askRating && (
        <section aria-label="Rate the trip" className="bg-card rounded-2xl border border-line border-l-[5px] border-l-gold-400 shadow-xs pl-3 pr-3 py-3 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <p className="t-body font-semibold text-ink">{rated ? "Thank you for rating the trip" : "How was the trip?"}</p>
            <p className="t-label text-muted truncate">{rated ? "You can change your answers" : `Four quick ratings for ${agency.name}`}</p>
          </div>
          <button type="button" onClick={() => setRating(true)} className={buttonCls({ variant: rated ? "secondary" : "primary", size: "sm", className: "shrink-0" })}>
            {rated ? "Edit" : "Rate the trip"}
          </button>
        </section>
      )}
      {(rooms.length > 0 || notes.length > 0) && (
        <section aria-label="From your agency" className="bg-card rounded-2xl border border-line shadow-xs overflow-hidden divide-y divide-line">
          {rooms.map(({ stay, room, mates }) => (
            <div key={stay.id} className="min-h-14 px-4 py-2 flex items-center gap-3">
              <span aria-hidden className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
                <Icon name="bed" className="w-5 h-5" strokeWidth={1.9} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink truncate">
                  Room {room.no} · {stay.hotel}
                </span>
                <span className="block t-label text-muted truncate">{[mates.length ? `With ${mates.map((m) => m.name).join(", ")}` : room.kind, stay.when].filter(Boolean).join(" · ")}</span>
              </span>
            </div>
          ))}
          {notes.length > 0 && (
            <button type="button" onClick={() => setInfo(true)} className="w-full min-h-14 px-4 py-2 flex items-center gap-3 text-left">
              <span aria-hidden className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
                <Icon name="info" className="w-5 h-5" strokeWidth={1.9} />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block t-body font-semibold text-ink">Good to know</span>
                <span className="block t-label text-muted truncate">{notes.map((s) => s.title).join(", ")}</span>
              </span>
              <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
            </button>
          )}
        </section>
      )}
      {info && <InfoSheet edit={false} onClose={() => setInfo(false)} />}
      {rating && <FeedbackForm onClose={() => setRating(false)} />}
    </>
  );
}
