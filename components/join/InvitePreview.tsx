import type { InvitePeek } from "@/lib/invites";
import { peekDates, peekPeople } from "@/lib/peek";
import { Icon } from "../ui/Icon";

/** The trip behind an invite, for someone who hasn't signed in: name, dates, places and first names. */
export function InvitePreview({ peek }: { peek: InvitePeek }) {
  const people = peekPeople(peek);
  const row = "flex items-start gap-2.5 t-body text-ink";
  return (
    <div className="rounded-3xl overflow-hidden bg-card border border-line shadow-sm animate-fade-up">
      <div className="bg-hero text-white px-5 pt-5 pb-5">
        <p className="t-label font-semibold text-gold-400">You&apos;re invited</p>
        <h1 className="mt-1 t-hero leading-tight font-extrabold tracking-tight [overflow-wrap:anywhere]">{peek.name}</h1>
      </div>
      <div className="px-5 py-4 space-y-2.5">
        <p className={row}>
          <Icon name="calendar" className="w-[18px] h-[18px] mt-0.5 text-muted shrink-0" strokeWidth={2} />
          <span className="font-semibold">
            {peekDates(peek)} <span className="font-normal text-muted">· {peek.dayCount} day{peek.dayCount === 1 ? "" : "s"}</span>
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
            The organiser approves each person
          </p>
        )}
      </div>
    </div>
  );
}
