"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addDays, fmtDateTime, fmtMonthDay, fmtTime, hasDates, parseISODate, tripPhase, tripWhen } from "@/lib/dates";
import { fmtKm, mapsName } from "@/lib/geo";
import { APP_ID, PLAY_STORE_URL } from "@/lib/legal";
import { followLostPictures } from "@/lib/lostPictures";
import { AUTO_TITLE, languageLabel } from "@/lib/planText";
import { readShareLink, type SharedDay, type SharedStop, type SharedTrip } from "@/lib/shareLink";
import { readsLanguage, sharedDay, sharedPlace } from "@/lib/sharedWords";
import { cachedShared, cacheShared, fetchShared } from "@/lib/shareView";
import { knownPin, sceneFile } from "@/lib/silhouette";
import { OWN_PIC, stopArt } from "@/lib/stopArt";
import type { LatLng } from "@/lib/types";
import { PaperButton, paperBtn, StatusPill } from "../paper";
import { Icon, OrbitMark } from "../ui/Icon";
import "./shared.css";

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

/** Opens Orbit on an Android phone that has it; Chrome sends the others to Google Play */
const OPEN_ORBIT = `intent://join#Intent;scheme=${APP_ID};package=${APP_ID};S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`;

/**
 * A trip's plan, opened from a view-only link: no sign-in, no app. It shows only the cleaned copy
 * (lib/shareLink.ts): the trip's name, dates and drawn cover, the agency on a client trip, and each
 * day's stops, times, distances and night stay. During the trip it is open at today, the days before it folded. The words "Opening the plan" are in the page as it is served,
 * so something reads before any script has run.
 */
export function SharedTripPage() {
  const [link, setLink] = useState<{ id: string; invite: string | null } | null>(null);
  const [trip, setTrip] = useState<SharedTrip | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [android, setAndroid] = useState(false);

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

  useEffect(() => followLostPictures(), []);

  useEffect(() => {
    if (trip) document.title = `${trip.name} · Orbit`;
  }, [trip]);

  return (
    <main className="sp-page">
      {trip ? <Plan key={link?.id} trip={trip} saved={status === "saved"} /> : <Notice status={status} onRetry={() => link && load(link.id)} />}
      {status !== "loading" && (
        <div className="sp-dock">
          <div>
            {link?.invite && status !== "gone" ? (
              <a href={`/join?code=${encodeURIComponent(link.invite)}`} className={paperBtn("navy")}>
                <Icon name="users" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
                Join this trip
              </a>
            ) : (
              <a href={android ? OPEN_ORBIT : "/"} className={paperBtn("navy")}>
                <OrbitMark className="w-5 h-5 shrink-0" />
                {android ? "Open Orbit" : "Get Orbit"}
              </a>
            )}
          </div>
          {android && !link?.invite && (
            <a href={PLAY_STORE_URL} className="sp-get">
              Don&apos;t have it? Get it on Google Play
            </a>
          )}
        </div>
      )}
    </main>
  );
}

/** More days than this behind the group are one row */
const PAST = 2;

function Plan({ trip, saved }: { trip: SharedTrip; saved: boolean }) {
  const { days, startDate, lang, agency } = trip;
  const now = useMemo(() => new Date(), []);
  const dated = !!startDate && hasDates({ startDate });
  const at = { startDate, days: days.map(() => ({ title: "", stops: [] })) };
  const phase = dated && days.length ? tripPhase(at, now) : null;
  const today = phase?.phase === "live" ? phase.day : 0;
  // In the reader's own language when the plan is written in it, else in English; either way both are one tap away
  const [en, setEn] = useState(() => !!lang && !readsLanguage(lang, navigator.languages ?? [navigator.language]));
  /** The days before today that somebody opened, and whether the row they are behind was */
  const [opened, setOpened] = useState<number[]>([]);
  const [before, setBefore] = useState(false);
  const behind = today > PAST + 1 && !before;
  const [here, setHere] = useState(today || 1);
  const body = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const around = useMemo(() => knownPin(trip.name), [trip.name]);

  // The day on screen is the one marked in the strip
  useEffect(() => {
    const read = () => {
      const list = [...(body.current?.querySelectorAll<HTMLElement>("[data-day]") ?? [])];
      if (!list.length || window.scrollY < 40) return setHere(today || 1);
      const line = (strip.current?.getBoundingClientRect().bottom ?? 0) + 60;
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const on = end ? list[list.length - 1] : (list.filter((e) => e.getBoundingClientRect().top <= line).pop() ?? list[0]);
      setHere(Number(on.dataset.day));
    };
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, [today]);
  useEffect(() => {
    const row = strip.current;
    const on = row?.querySelector<HTMLElement>(`[data-go="${here}"]`);
    if (row && on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.clientWidth) / 2;
  }, [here]);

  function go(n: number) {
    if (n < today) {
      setBefore(true);
      setOpened((list) => (list.includes(n) ? list : [...list, n]));
    }
    // After the day has opened
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`day-${n}`)?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })));
  }
  const dateOf = (n: number) => (dated ? addDays(parseISODate(startDate), n - 1) : null);
  const span = dated && days.length ? tripWhen(at, now) : days.length ? `${days.length} ${days.length === 1 ? "day" : "days"}` : "";

  return (
    <>
      <header className="pp-hero pp-hero-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={sceneFile(trip.cover)} alt="" className="pp-hero-img" />
        <div className="pp-hero-text sp-hero">
          <StatusPill>View only</StatusPill>
          <h1 className="pp-hero-title" dir="auto">
            {trip.name}
          </h1>
          <p className="pp-hero-sub">{[span, trip.by && !agency ? `shared by ${trip.by}` : ""].filter(Boolean).join(", ")}</p>
        </div>
      </header>
      {agency && (
        <div className="pp-card sp-agency">
          <AgencyMark name={agency.name} logo={agency.logo} />
          <p>
            <b>{agency.name}</b>
            <small>Organises this trip</small>
          </p>
        </div>
      )}
      {saved && (
        <p role="status" className="sp-saved">
          <Icon name="wifiOff" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          <span>No connection. This is the plan as it was on {fmtDateTime(trip.updatedAt)}.</span>
        </p>
      )}
      {lang && (
        <div className="pp-tabs sp-lang" role="group" aria-label="Language of the plan">
          <button type="button" aria-pressed={!en} onClick={() => setEn(false)}>
            {languageLabel(lang)}
          </button>
          <button type="button" aria-pressed={en} onClick={() => setEn(true)}>
            English
          </button>
        </div>
      )}
      {days.length > 1 && (
        <div ref={strip} className="sp-strip" role="group" aria-label="Go to a day">
          {days.map((_, i) => {
            const d = dateOf(i + 1);
            return (
              <button key={i} type="button" data-go={i + 1} aria-pressed={here === i + 1} aria-label={`Day ${i + 1}${d ? `, ${fmtMonthDay(d)}` : ""}${today === i + 1 ? ", today" : ""}`} onClick={() => go(i + 1)}>
                {d ? d.toLocaleDateString("en-GB", { weekday: "short" }) : "Day"}
                <b>{d ? d.getDate() : i + 1}</b>
              </button>
            );
          })}
        </div>
      )}
      <div ref={body}>
        {behind && (
          <button type="button" className="sp-fold" onClick={() => setBefore(true)}>
            <b>Days 1 to {today - 1}</b>
            <small>Already over</small>
            <Icon name="chevronRight" strokeWidth={1.9} />
          </button>
        )}
        {days.map((d, i) => {
          const n = i + 1;
          if (behind && n < today) return null;
          const past = n < today;
          const open = !past || opened.includes(n);
          return (
            <Day key={n} day={d} n={n} date={dateOf(n)} en={en && !!lang} today={n === today} around={around} open={open} onToggle={past ? () => setOpened((l) => (l.includes(n) ? l.filter((x) => x !== n) : [...l, n])) : undefined} />
          );
        })}
        {days.length === 0 && <p className="sp-none">No days planned yet.</p>}
      </div>
      <div className="pp-card sp-note">
        <Icon name="lock" strokeWidth={1.9} />
        <p>
          This page changes when the plan does. Only people with this link can see it. Costs, photos and tickets stay private to the group, and travellers&apos; names are not shown.
          {trip.updatedAt > 0 && !saved ? ` Last changed ${fmtDateTime(trip.updatedAt)}.` : ""}
        </p>
      </div>
    </>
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

/** One day: its name, its date, and its stops with the way between them. A day that is over is a row that opens. */
function Day({ day, n, date, en, today, around, open, onToggle }: { day: SharedDay; n: number; date: Date | null; en: boolean; today: boolean; around: LatLng | null; open: boolean; onToggle?: () => void }) {
  const { title, stay } = sharedDay(day, en);
  const name = AUTO_TITLE.test(title) ? "" : title;
  const when = [name ? `Day ${n}` : "", date ? fmtMonthDay(date) : ""].filter(Boolean).join(", ");
  const count = `${day.stops.length} ${day.stops.length === 1 ? "stop" : "stops"}`;
  return (
    <section id={`day-${n}`} data-day={n} aria-labelledby={`day-h-${n}`} className="sp-day">
      {onToggle ? (
        <h2 id={`day-h-${n}`}>
          <button type="button" className="sp-fold" aria-expanded={open} onClick={onToggle}>
            <b dir="auto">{name || `Day ${n}`}</b>
            <small>{count}</small>
            <Icon name="chevronRight" strokeWidth={1.9} />
          </button>
        </h2>
      ) : (
        <h2 id={`day-h-${n}`} className="sp-h">
          <span dir="auto">{name || `Day ${n}`}</span> {today ? <em>Today</em> : null}
          {when && <small>{when}</small>}
        </h2>
      )}
      {open && (
        <div className="pp-card sp-stops">
          {day.stops.length ? (
            <ol>
              {day.stops.map((s, i) => (
                <Stop key={i} stop={s} first={!i} en={en} around={around} />
              ))}
            </ol>
          ) : (
            <p className="sp-none">Nothing planned for this day yet.</p>
          )}
          {stay && (
            <p className="sp-stay">
              <Icon name="bed" strokeWidth={1.9} />
              <span dir="auto">
                <span className="sr-only">Night stay: </span>
                {stay}
              </span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function Stop({ stop, first, en, around }: { stop: SharedStop; first: boolean; en: boolean; around: LatLng | null }) {
  // By its name only: the pin is not shared. None for "Dinner, rest", which is no place on a map.
  const where = mapsName(stop);
  const inside = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={stopArt(stop, around) ?? OWN_PIC} alt="" draggable={false} loading="lazy" decoding="async" />
      <span>
        {stop.time && (
          <time className="sp-time" dateTime={stop.time}>
            {fmtTime(stop.time)}
          </time>
        )}
        <b dir="auto">{sharedPlace(stop, en)}</b>
      </span>
    </>
  );
  return (
    <li>
      {!first && <p className="sp-km">{stop.km !== undefined ? `${fmtKm(stop.km, !!stop.about)}${stop.to ? ` to ${stop.to}` : ""}` : "\u00a0"}</p>}
      {where ? (
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noopener noreferrer" aria-label={`${stop.time ? `${fmtTime(stop.time)}, ` : ""}${sharedPlace(stop, en)}. Open in Google Maps`} className="sp-stop">
          {inside}
          <Icon name="pin" strokeWidth={1.9} />
        </a>
      ) : (
        <div className="sp-stop">{inside}</div>
      )}
    </li>
  );
}

function Notice({ status, onRetry }: { status: Status; onRetry: () => void }) {
  const box = (title: string, body: ReactNode, extra?: ReactNode) => (
    <div className="sp-notice" role={status === "loading" ? "status" : undefined}>
      <i aria-hidden>{status === "loading" ? <OrbitMark className="w-10 h-10" /> : <Icon name={status === "error" ? "wifiOff" : "link"} strokeWidth={1.9} />}</i>
      <h1>{title}</h1>
      <p>{body}</p>
      {extra}
    </div>
  );
  if (status === "gone") return box("This link has been turned off", "The organiser stopped sharing this plan, or made a new link. Ask them to send it again.");
  if (status === "bad") return box("This link is incomplete", "Part of the link is missing. Ask the person who sent it to share it again.");
  if (status === "error")
    return box(
      "The plan didn't open",
      "Check your connection and try again.",
      <PaperButton onClick={onRetry} className="mt-6 !flex-none px-8">
        Try again
      </PaperButton>,
    );
  return box("Opening the plan", "A trip plan shared with you on Orbit. No sign-in needed.");
}
