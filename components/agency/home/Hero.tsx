"use client";

import { useEffect, type ReactNode } from "react";
import { agencyInitials, type Agency } from "@/lib/agency";
import { dateStyle, dayProgress, fmtSpan, toISODate, tripEndISO, tripPhase, tripStatusText } from "@/lib/dates";
import type { Trip } from "@/lib/types";
import { DayBars, HeroText, People, PlaceHero, RoundButton, StatusPill, type TripPicture } from "../../paper";
import { resetTripStatusIcons, setPageIcons } from "../../ui/statusIcons";
import { usePicture } from "./credits";

/** Orbit's own drawing for a Home with no trip to show */
export const HILLS: TripPicture = { sources: ["/art/hills.jpg"], photo: false, credit: null };

/** The date and the agency's name, what is new, and the agency itself: over the picture on every version of Home. */
export function AgencyBar({ agency, now, news, onNews, onAgency }: { agency: Agency; now: Date; /** How many notifications are new; null leaves the bell out */ news: number | null; onNews: () => void; onAgency: () => void }) {
  // The picture runs under the phone's status bar: white icons there
  useEffect(() => {
    setPageIcons("photo");
    return resetTripStatusIcons;
  }, []);
  const today = toISODate(now);
  return (
    <header className="ah-me">
      <div>
        <small>
          {now.toLocaleDateString(dateStyle().locale, { weekday: "long" })}, {fmtSpan(today, today)}
        </small>
        <h1>{agency.name}</h1>
      </div>
      {news !== null && <RoundButton label={news ? `Notifications, ${news} new` : "Notifications"} icon="bell" dot={news > 0} onClick={onNews} />}
      <RoundButton label="Your agency" white className="ah-logo" onClick={onAgency}>
        {agency.logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={agency.logo} alt="" />
        ) : (
          agencyInitials(agency.name)
        )}
      </RoundButton>
    </header>
  );
}

/** The trip on now, or the next one: its picture, its name with a menu, when it is and who is going. */
export function TripHero({ trip, now, bar, onOpen, onMenu }: { trip: Trip; now: Date; bar: ReactNode; onOpen: () => void; onMenu: () => void }) {
  const phase = tripPhase(trip, now);
  const live = phase.phase === "live";
  const picture = usePicture(trip, live ? phase.day : undefined);
  const days = trip.days.length;
  return (
    <PlaceHero picture={picture} tripId={trip.id}>
      {bar}
      <HeroText>
        <StatusPill live={live}>{live ? tripStatusText(trip, now).replace(" · Day", ", day") : "Next trip"}</StatusPill>
        <div className="ah-name">
          <h2 className="pp-hero-title">
            <button type="button" onClick={onOpen} aria-label={`Open ${trip.name}`} className="ah-open">
              <span className="line-clamp-2">{trip.name}</span>
            </button>
          </h2>
          <RoundButton label={`Menu for ${trip.name}`} icon="more" onClick={onMenu} />
        </div>
        <div className="pp-hero-sub ah-sub">
          {/* The countdown ticket below has the dates themselves */}
          <span>{live ? fmtSpan(trip.startDate, tripEndISO(trip)) : `${days} day${days === 1 ? "" : "s"}`}</span>
          {trip.members.length > 1 && <People trip={trip} />}
        </div>
        {live && <DayBars done={dayProgress(trip, now)} />}
      </HeroText>
    </PlaceHero>
  );
}

/** No trip on or coming up: the hills, and what to do next. */
export function PlainHero({ title, sub, bar }: { title: string; sub: string; bar: ReactNode }) {
  return (
    <PlaceHero picture={HILLS}>
      {bar}
      <HeroText>
        <h2 className="pp-hero-title">{title}</h2>
        <div className="pp-hero-sub">
          <span>{sub}</span>
        </div>
      </HeroText>
    </PlaceHero>
  );
}
