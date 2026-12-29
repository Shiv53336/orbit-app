"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { tripSpan } from "@/lib/dates";
import { sceneFile } from "@/lib/silhouette";
import type { Trip } from "@/lib/types";
import { Dock, HeroText, People, PlaceHero, RoundButton, StatusPill, Ticket, useTripPicture } from "../paper";
import { resetTripStatusIcons, setPageIcons } from "../ui/statusIcons";
import { cn } from "../ui/cn";

/** With no trip to show yet: the open road */
const ROAD = { sources: [sceneFile("coast")], photo: false };

/**
 * The screens someone goes through on their way into a trip (their profile, the invite, waiting to be let in), in the
 * paper look of Home and Trip info: the trip's picture with its name, a ticket over its foot, the buttons at the end.
 */
export function JoinPage({ trip, pill, title, sub, onBack, backLabel = "Close", stub, dock, children, onSubmit, live }: { trip?: Trip | null; pill?: ReactNode; /** Instead of the trip's name */ title?: ReactNode; sub?: ReactNode; onBack?: () => void; backLabel?: string; stub?: ReactNode; dock: ReactNode; /** On the ticket, then below it: [ticket, rest] */ children: [ReactNode, ReactNode?]; onSubmit?: (e: React.FormEvent) => void; /** The ticket's words change while it is on the screen */ live?: boolean }) {
  const own = useTripPicture(trip ?? { name: "", days: [] });
  const head = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    setPageIcons(gone ? "page" : "photo");
  }, [gone]);
  useEffect(() => resetTripStatusIcons, []);
  const [ticket, rest] = children;
  const inside = (
    <>
      {/* Under the phone's clock once the picture has gone up: paper, so nothing runs through it */}
      <div aria-hidden className={cn("absolute top-0 inset-x-0 z-10 h-[var(--safe-t)] bg-warmbg transition-opacity", gone ? "opacity-100" : "opacity-0")} />
      <div ref={page} onScroll={() => setGone((page.current?.scrollTop ?? 0) > (head.current?.offsetTop ?? 200))} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar flex flex-col">
        <PlaceHero picture={trip ? own : ROAD} small className="!h-auto min-h-[clamp(236px,37dvh,268px)]">
          <div className="px-3 pt-2 min-h-[52px]">{onBack && <RoundButton label={backLabel} icon={backLabel === "Close" ? "x" : "chevronLeft"} onClick={onBack} />}</div>
          <HeroText className="pt-6">
            {pill && <StatusPill>{pill}</StatusPill>}
            <h1 ref={head} className="pp-hero-title mt-2">
              {title ?? trip?.name}
            </h1>
            {(sub || trip) && (
              <div className="pp-hero-sub">
                <span>{sub ?? (trip && tripSpan(trip))}</span>
                {trip && <People trip={trip} />}
              </div>
            )}
          </HeroText>
        </PlaceHero>
        <Ticket stub={stub} live={live}>
          {ticket}
        </Ticket>
        <div className="px-4 pt-6 pb-6 space-y-4">{rest}</div>
        {/* With a box to type in, the buttons come after it on the page: beside the keyboard, or with large text, a bar that stays would leave no room for it */}
        {onSubmit && (
          <div className="mt-auto">
            <Dock>{dock}</Dock>
          </div>
        )}
      </div>
      {!onSubmit && <Dock>{dock}</Dock>}
    </>
  );
  const cls = "relative flex-1 min-h-0 flex flex-col overflow-hidden bg-warmbg text-ink";
  return onSubmit ? (
    <form onSubmit={onSubmit} noValidate className={cls}>
      {inside}
    </form>
  ) : (
    <section className={cls}>{inside}</section>
  );
}
