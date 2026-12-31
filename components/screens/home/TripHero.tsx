"use client";

import type { ReactNode } from "react";
import { fmtSpan, dateStyle, toISODate } from "@/lib/dates";
import { greetName } from "@/lib/names";
import type { AppUser, Trip } from "@/lib/types";
import { HeroText, People, PlaceHero, RoundButton, StatusPill, type TripPicture } from "../../paper";
import { initialOf } from "../../ui/Avatar";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { HomeIcon } from "./icons";
import { openTrip } from "./open";

/** "Monday, 28 December" */
const longDay = (now: Date) => `${now.toLocaleDateString(dateStyle().locale, { weekday: "long" })}, ${fmtSpan(toISODate(now), toISODate(now))}`;

/** The date, a hello, the bell and the person's own button, always at the top of the picture. */
export function Greeting({ user, now, unread, onBell, onProfile, bare }: { /** The buttons alone: the picture under them has its own words */ bare?: boolean; user: AppUser; now: Date; unread: number; /** Left out while there is no trip to hear about */ onBell?: () => void; onProfile: () => void }) {
  const first = greetName(user.name) || "there";
  return (
    <header className="hm-me pp-greet">
      {bare ? (
        <div className="flex-1" />
      ) : (
        <div className="hm-hi">
          <small>{longDay(now)}</small>
          {/* Someone called Hi is not greeted "Hi Hi" */}
          <h1>
            {/^hi$/i.test(first) ? "Hello" : "Hi"} <bdi>{first}</bdi>
          </h1>
        </div>
      )}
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

/** The places of a trip that goes to several, in order; null for one place */
export const placesOf = (trip: Trip): string[] | null => ((trip.destinations?.length ?? 0) > 1 ? trip.destinations!.map((d) => d.name) : null);

/** "Varanasi → Prayagraj → Ayodhya", on as many lines as it takes */
export function PlacesLine({ names, className }: { names: string[]; className?: string }) {
  return (
    <p className={cn("hm-places", className)}>
      <Icon name="pin" className="w-4 h-4 text-gold-500 shrink-0" strokeWidth={2} />
      <span>
        <span className="sr-only">{names.length} places: </span>
        {names.join(" → ")}
      </span>
    </p>
  );
}

/** Names longer than this are set smaller, so they fit the three lines the picture has for them */
const LONG_NAME = 34;

/** The big picture of the trip that matters now, with its name, menu, dates and people. A tap on it opens the trip. */
export function TripHero({ trip, picture, greeting, pill, live, sub, onSub, subLabel, bars, onMenu }: { trip: Trip; picture: TripPicture; greeting: ReactNode; pill: string; live?: boolean; sub: string; /** The organiser can tap the dates to change them */ onSub?: () => void; subLabel?: string; bars?: ReactNode; onMenu: () => void }) {
  const places = placesOf(trip);
  const long = trip.name.length > LONG_NAME;
  return (
    <PlaceHero picture={picture} tripId={trip.id} className={cn("hm-hero", (long || places) && "hm-deep")}>
      {/* The name below is the same action for the keyboard and screen readers */}
      <button type="button" tabIndex={-1} aria-hidden onClick={() => openTrip(trip)} className="hm-open" />
      {greeting}
      <HeroText className="hm-text">
        <StatusPill live={live}>{pill}</StatusPill>
        <div className="hm-title">
          <h2 className={cn("pp-hero-title", long && "hm-long")}>
            <button type="button" onClick={() => openTrip(trip)} aria-label={`Open ${trip.name}`}>
              <span className="line-clamp-3" dir="auto">
                {trip.name}
              </span>
            </button>
          </h2>
          <RoundButton label={`Options for ${trip.name}`} icon="more" onClick={onMenu} />
        </div>
        {places && <PlacesLine names={places} />}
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
