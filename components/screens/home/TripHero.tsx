"use client";

import type { ReactNode } from "react";
import { fmtSpan, dateStyle, toISODate } from "@/lib/dates";
import type { AppUser, Trip } from "@/lib/types";
import { HeroText, People, PlaceHero, RoundButton, StatusPill, type TripPicture } from "../../paper";
import { initialOf } from "../../ui/Avatar";
import { Icon } from "../../ui/Icon";
import { HomeIcon } from "./icons";
import { openTrip } from "./open";

/** "Monday, 28 December" */
const longDay = (now: Date) => `${now.toLocaleDateString(dateStyle().locale, { weekday: "long" })}, ${fmtSpan(toISODate(now), toISODate(now))}`;

/** The date, a hello, the bell and the person's own button, always at the top of the picture. */
export function Greeting({ user, now, unread, onBell, onProfile }: { user: AppUser; now: Date; unread: number; /** Left out while there is no trip to hear about */ onBell?: () => void; onProfile: () => void }) {
  const first = user.name.split(/\s+/)[0] || "there";
  return (
    <header className="hm-me">
      <div className="hm-hi">
        <small>{longDay(now)}</small>
        {/* Someone called Hi is not greeted "Hi Hi" */}
        <h1>{/^hi$/i.test(first) ? `Hello ${first}` : `Hi ${first}`}</h1>
      </div>
      {onBell && (
        <RoundButton label={unread ? `Notifications, ${unread} new` : "Notifications"} dot={unread > 0} onClick={onBell}>
          <HomeIcon name="bell" />
        </RoundButton>
      )}
      <RoundButton label={`Your profile (${user.name})${user.upiId ? ", UPI added" : ""}`} title={user.name} white onClick={onProfile}>
        {initialOf(user.name)}
      </RoundButton>
    </header>
  );
}

/** The big picture of the trip that matters now, with its name, menu, dates and people. A tap on it opens the trip. */
export function TripHero({ trip, picture, greeting, pill, live, sub, onSub, subLabel, bars, onMenu }: { trip: Trip; picture: TripPicture; greeting: ReactNode; pill: string; live?: boolean; sub: string; /** The organiser can tap the dates to change them */ onSub?: () => void; subLabel?: string; bars?: ReactNode; onMenu: () => void }) {
  const places = (trip.destinations?.length ?? 0) > 1 ? trip.destinations! : null;
  return (
    <PlaceHero picture={picture} tripId={trip.id}>
      {/* The name below is the same action for the keyboard and screen readers */}
      <button type="button" tabIndex={-1} aria-hidden onClick={() => openTrip(trip)} className="hm-open" />
      {greeting}
      <HeroText className="hm-text">
        <StatusPill live={live}>{pill}</StatusPill>
        <div className="hm-title">
          <h2 className="pp-hero-title">
            <button type="button" onClick={() => openTrip(trip)} aria-label={`Open ${trip.name}`}>
              <span className="line-clamp-2">{trip.name}</span>
            </button>
          </h2>
          <RoundButton label={`Options for ${trip.name}`} icon="more" onClick={onMenu} />
        </div>
        {places && (
          <p className="hm-places">
            <Icon name="pin" className="w-4 h-4 text-gold-400 shrink-0" strokeWidth={2} />
            <span>
              <span className="sr-only">{places.length} places: </span>
              {places.map((d) => d.name).join(" → ")}
            </span>
          </p>
        )}
        <div className="pp-hero-sub">
          {onSub ? (
            <button type="button" className="hm-tap" onClick={onSub} aria-label={subLabel}>
              {sub}
            </button>
          ) : (
            <span>{sub}</span>
          )}
          <People trip={trip} />
        </div>
        {bars}
      </HeroText>
    </PlaceHero>
  );
}
