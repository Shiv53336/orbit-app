"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { addDays, fmtDateTime, fmtTime, fmtWeekdayMonthDay, hasDates, parseISODate } from "@/lib/dates";
import { PLAY_STORE_URL } from "@/lib/legal";
import { readShareLink, sharedDates, type SharedDay, type SharedTrip } from "@/lib/shareLink";
import { cachedShared, cacheShared, fetchShared } from "@/lib/shareView";
import { sceneFile } from "@/lib/silhouette";
import { buttonCls } from "../ui/Button";
import { Icon, OrbitMark } from "../ui/Icon";

/** Days shown before "N more days" */
const FOLD = 3;

type Status =
  /** Looking for the plan, with nothing to show yet */
  | "loading"
  | "ok"
  /** No answer from the server: showing the copy this device saw last */
  | "saved"
  /** The link was turned off, or never existed */
  | "gone"
  /** No link id in the address */
  | "bad"
  /** No answer from the server and nothing saved */
  | "error";

/**
 * A trip's plan, opened from a view-only link: no sign-in, no app. It shows only the cleaned copy
 * (lib/shareLink.ts): the trip's name, dates and drawn cover, the agency on a client trip, and each
 * day's stops, times and night stay. The words "Opening the plan" are in the page as it is served,
 * so something reads before any script has run.
 */
export function SharedTripPage() {
  const [link, setLink] = useState<{ id: string; invite: string | null } | null>(null);
  const [trip, setTrip] = useState<SharedTrip | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [android, setAndroid] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback((id: string, alive: () => boolean = () => true) => {
    const saved = cachedShared(id);
    setTrip(saved);
    setStatus(saved ? "ok" : "loading");
    fetchShared(id).then(
      (fresh) => {
        if (!alive()) return;
        cacheShared(id, fresh);
        setTrip(fresh);
        setStatus(fresh ? "ok" : "gone");
      },
      () => alive() && setStatus(saved ? "saved" : "error"),
    );
  }, []);

  useEffect(() => {
    let current = 0;
    const read = () => {
      const mine = ++current;
      const found = readShareLink(window.location);
      setLink(found);
      setOpen(false);
      if (found) load(found.id, () => mine === current);
      else setStatus("bad");
    };
    setAndroid(/Android/i.test(navigator.userAgent));
    read();
    window.addEventListener("hashchange", read);
    return () => {
      current = -1;
      window.removeEventListener("hashchange", read);
    };
  }, [load]);

  useEffect(() => {
    if (trip) document.title = `${trip.name} · Orbit`;
  }, [trip]);

  const days = trip?.days ?? [];
  const folded = !open && days.length > FOLD + 1;
  const shown = folded ? days.slice(0, FOLD) : days;

  return (
    <main className="min-h-dvh bg-warmbg text-ink">
      <div className="max-w-md mx-auto px-4 pt-4 pb-56">
        {trip ? (
          <>
            <Cover trip={trip} />
            {trip.agency && (
              <div className="mt-4 px-1 flex items-center gap-3">
                <AgencyMark name={trip.agency.name} logo={trip.agency.logo} />
                <p className="min-w-0">
                  <span className="block t-title text-ink [overflow-wrap:anywhere]">{trip.agency.name}</span>
                  <span className="block t-label text-muted">Organises this trip</span>
                </p>
              </div>
            )}
            {status === "saved" && (
              <p role="status" className="mt-4 rounded-2xl border border-gold-200 bg-gold-50 px-4 py-3 t-label font-semibold text-gold-800">
                No connection. This is the plan as it was on {fmtDateTime(trip.updatedAt)}.
              </p>
            )}
            <div className="mt-4 space-y-3">
              {shown.map((d, i) => (
                <DayCard key={i} day={d} n={i + 1} startDate={trip.startDate} />
              ))}
              {folded && (
                <button type="button" onClick={() => setOpen(true)} className="w-full min-h-14 px-5 rounded-3xl bg-card border border-line flex items-center justify-between gap-3 t-body font-semibold text-ink hover:bg-well transition">
                  {days.length - FOLD} more days
                  <Icon name="chevronDown" className="w-5 h-5 text-muted" />
                </button>
              )}
              {days.length === 0 && <p className="px-1 t-body text-muted">No days planned yet.</p>}
            </div>
            <p className="mt-4 px-1 t-label text-muted">
              This link shows the plan only: no names, phone numbers, payments, photos or tickets.
              {trip.updatedAt > 0 && status !== "saved" ? ` Last changed ${fmtDateTime(trip.updatedAt)}.` : ""}
            </p>
          </>
        ) : (
          <Notice status={status} onRetry={() => link && load(link.id)} />
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 bg-warmbg border-t border-line">
        <div className="max-w-md mx-auto px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {/* Nothing is on show when the link is off or broken, so nothing is said about who can see it */}
          {trip && <p className="t-label text-muted">{trip.by ? `Shared by ${trip.by}. ` : ""}Only people with this link can see it.</p>}
          <div className="mt-3 min-h-[52px]">
            {link?.invite && status !== "gone" ? (
              <a href={`/join?code=${encodeURIComponent(link.invite)}`} className={buttonCls({ variant: "accent", size: "lg", full: true, className: "no-underline" })}>
                <Icon name="users" className="w-5 h-5" />
                Join this trip
              </a>
            ) : (
              status !== "loading" && (
                <a href={android ? PLAY_STORE_URL : "/"} className={buttonCls({ variant: "accent", size: "lg", full: true, className: "no-underline" })}>
                  <span className="w-6 h-6 rounded-full bg-navy flex items-center justify-center" aria-hidden>
                    <OrbitMark className="w-4 h-4" />
                  </span>
                  Get Orbit
                </a>
              )
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

function Cover({ trip }: { trip: SharedTrip }) {
  const dates = sharedDates(trip);
  const n = trip.days.length;
  return (
    <header className="rounded-3xl overflow-hidden bg-hero text-white animate-fade-up">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={sceneFile(trip.cover)} alt="" className="block w-full h-36 object-cover" />
      <div className="px-5 pt-4 pb-5">
        <h1 className="t-hero [overflow-wrap:anywhere]">{trip.name}</h1>
        <p className="mt-1 t-body text-hero-muted">{[dates, n > 0 ? `${n} ${n === 1 ? "day" : "days"}` : ""].filter(Boolean).join(" · ")}</p>
      </div>
    </header>
  );
}

/** The agency's logo, or its initials on a gold tile. */
function AgencyMark({ name, logo }: { name: string; logo?: string }) {
  if (logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0 bg-well" />;
  }
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <span aria-hidden className="w-11 h-11 rounded-xl bg-gold-50 text-gold-800 t-title flex items-center justify-center shrink-0">
      {initials || "?"}
    </span>
  );
}

function DayCard({ day, n, startDate }: { day: SharedDay; n: number; startDate: string }) {
  const date = startDate && hasDates({ startDate }) ? fmtWeekdayMonthDay(addDays(parseISODate(startDate), n - 1)) : "";
  return (
    <section aria-labelledby={`day-${n}`} className="rounded-3xl bg-card border border-line px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={`day-${n}`} className="t-headline text-ink">
          Day {n}
        </h2>
        {date && <p className="t-label text-muted shrink-0">{date}</p>}
      </div>
      {day.title && <p className="mt-0.5 t-body text-muted [overflow-wrap:anywhere]">{day.title}</p>}
      {day.stops.length > 0 ? (
        <ol className="mt-3 space-y-2.5">
          {day.stops.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-[4.5rem] shrink-0 t-label leading-[1.375rem] text-muted">{s.time ? <time dateTime={s.time}>{fmtTime(s.time)}</time> : ""}</span>
              <span className="min-w-0 t-body font-semibold text-ink [overflow-wrap:anywhere]">{s.place}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 t-label text-muted">Nothing planned for this day yet.</p>
      )}
      {day.stay && (
        <p className="mt-3 flex items-start gap-2.5 t-label text-muted">
          <Icon name="bed" className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="sr-only">Night stay: </span>
            {day.stay}
          </span>
        </p>
      )}
    </section>
  );
}

function Notice({ status, onRetry }: { status: Status; onRetry: () => void }) {
  const box = (title: string, body: ReactNode, extra?: ReactNode) => (
    <div className="pt-10">
      <span className="w-12 h-12 rounded-2xl bg-navy flex items-center justify-center" aria-hidden>
        <OrbitMark className="w-7 h-7" />
      </span>
      <h1 className="mt-6 t-hero text-ink">{title}</h1>
      <p className="mt-3 t-body text-ink/80">{body}</p>
      {extra}
    </div>
  );
  if (status === "gone") return box("This link has been turned off", "The organiser stopped sharing this plan, or made a new link. Ask them to send it again.");
  if (status === "bad") return box("This link is incomplete", "Part of the link is missing. Ask the person who sent it to share it again.");
  if (status === "error")
    return box(
      "The plan didn't open",
      "Check your connection and try again.",
      <button type="button" onClick={onRetry} className={buttonCls({ variant: "secondary", size: "lg", className: "mt-6" })}>
        Try again
      </button>,
    );
  return (
    <div role="status" className="pt-10">
      <span className="w-12 h-12 rounded-2xl bg-navy flex items-center justify-center" aria-hidden>
        <OrbitMark className="w-7 h-7" />
      </span>
      <h1 className="mt-6 t-hero text-ink">Opening the plan</h1>
      <p className="mt-3 t-body text-ink/80">A trip plan shared with you on Orbit. No sign-in needed.</p>
    </div>
  );
}
