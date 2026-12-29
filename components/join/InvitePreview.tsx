import type { InvitePeek } from "@/lib/invites";
import { hasDates } from "@/lib/dates";
import { peekDates, peekPeople } from "@/lib/peek";
import { artFor, HeroText, PlaceHero, StatusPill } from "../paper";
import { Icon } from "../ui/Icon";

/** The trip behind an invite, for someone who hasn't signed in: name, dates, places and first names. */
export function InvitePreview({ peek }: { peek: InvitePeek }) {
  const people = peekPeople(peek);
  const row = "flex items-start gap-2.5 t-body text-ink";
  return (
    <div className="pp-card overflow-hidden animate-fade-up">
      <PlaceHero picture={{ sources: [artFor({ name: peek.name, days: [], destinations: peek.places.map((name, i) => ({ id: name, name, fromDay: i + 1, toDay: i + 1 })) })], photo: false }} small className="!h-auto min-h-[184px] !pt-0">
        <HeroText className="!pb-5 pt-14">
          <StatusPill>You&apos;re invited</StatusPill>
          <h1 className="pp-hero-title mt-2">{peek.name}</h1>
        </HeroText>
      </PlaceHero>
      <div className="px-5 py-4 space-y-2.5">
        <p className={row}>
          <Icon name="calendar" className="w-[18px] h-[18px] mt-0.5 text-muted shrink-0" strokeWidth={2} />
          <span className="font-semibold">
            {peekDates(peek)}
            {hasDates(peek) && <span className="block t-label font-normal text-muted">{peek.dayCount === 1 ? "1 day" : `${peek.dayCount} days`}</span>}
          </span>
        </p>
        {peek.places.length > 0 && (
          <p className={row}>
            <Icon name="pin" className="w-[18px] h-[18px] mt-0.5 text-muted shrink-0" strokeWidth={2} />
            {peek.places.join(", ")}
          </p>
        )}
        {people && (
          <p className={row}>
            <Icon name="users" className="w-[18px] h-[18px] mt-0.5 text-muted shrink-0" strokeWidth={2} />
            {people}
          </p>
        )}
        {peek.approval && (
          <p className={row}>
            <Icon name="lock" className="w-[18px] h-[18px] mt-0.5 text-muted shrink-0" strokeWidth={2} />
            {peek.agency || "The organiser"} says yes to each person
          </p>
        )}
      </div>
    </div>
  );
}
