"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { fmtDateRange, fmtMonthDay, fmtTime, fmtTripRange, parseISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { setTripDates } from "@/lib/ops";
import { navigate, switchTab, useRoute } from "@/lib/router";
import { CHIP_CLASS, chipParts, chipToneFor, dayColor } from "@/lib/theme";
import type { Stop, StopChip, Trip } from "@/lib/types";
import { setStatusIcons } from "@/lib/native";
import { saveScroll, savedScroll, useTripUI } from "@/lib/ui-state";
import { DateRangeSheet } from "../ui/DateRangeSheet";
import { Avatar } from "../ui/Avatar";
import { FilterChip } from "../ui/Chip";
import { TripCover } from "../ui/TripCover";
import { Icon } from "../ui/Icon";
import { InviteRow, MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { copyInvite, shareInvite } from "./actions";
import { useTripData } from "./TripContext";
import { TripInfoSheet } from "./TripInfoSheet";
import { VideoSheet } from "./VideoSheet";

/**
 * Status-bar icons on the trip screens (edge to edge on Android): white over the photo header and its navy
 * bar, and over full-screen dark viewers; otherwise dark on the light page, white on the dark theme.
 */
const isDarkTheme = () => typeof document !== "undefined" && document.documentElement.classList.contains("dark");
let pageIcons: "light" | "dark" | null = null;
const overlays: ("light" | "dark")[] = [];
function applyIcons() {
  const top = overlays[overlays.length - 1] ?? pageIcons;
  setStatusIcons(top ?? (isDarkTheme() ? "light" : "dark"));
}
/** The trip page's own header: "photo" (hero) or "page" (the light bar) */
function setPageIcons(kind: "photo" | "page") {
  pageIcons = kind === "photo" ? "light" : isDarkTheme() ? "light" : "dark";
  applyIcons();
}
/** Leaving the trip: back to the app's default icons */
export function resetTripStatusIcons() {
  pageIcons = null;
  overlays.length = 0;
  setStatusIcons(isDarkTheme() ? "light" : "dark");
}
/** A full-screen viewer over the trip: its own icons while it's open, the page's again after */
export function useOverlayStatusIcons(icons: "light" | "dark") {
  useEffect(() => {
    overlays.push(icons);
    applyIcons();
    return () => {
      const i = overlays.lastIndexOf(icons);
      if (i >= 0) overlays.splice(i, 1);
      applyIcons();
    };
  }, [icons]);
}

/** The quiet white card of the trip page: rounded, a faint shadow, a border only in dark mode */
export const SOFT_CARD = "bg-card rounded-[20px] shadow-[0_1px_2px_rgba(20,33,61,0.04),0_4px_14px_-6px_rgba(20,33,61,0.10)] dark:border dark:border-line";

/** A panel's heading row on the trip page: a small title and its count or action on the right */
export function PanelHead({ title, meta, children, className }: { title: ReactNode; meta?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-h-8 flex items-center justify-between gap-2.5", className)}>
      <h2 className="t-body font-bold text-ink shrink-0">{title}</h2>
      {meta && <span className="min-w-0 t-caption font-medium text-muted tabular-nums text-right truncate">{meta}</span>}
      {children}
    </div>
  );
}

export function BackPill() {
  return (
    <button
      type="button"
      onClick={() => navigate({ name: "hub" })}
      aria-label="Back to Home"
      className="w-11 h-11 rounded-full bg-card border border-line text-ink hover:border-orbit-500 transition shrink-0 flex items-center justify-center"
    >
      <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.2} />
    </button>
  );
}

/** "Jan 23 – 31" in one month, "Jan 30 – Feb 2" across two. */
function shortRange(trip: Pick<Trip, "startDate" | "days">): string {
  const a = parseISODate(trip.startDate);
  const b = parseISODate(tripEndISO(trip));
  if (trip.days.length <= 1) return fmtMonthDay(a);
  return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear() ? `${fmtMonthDay(a)} – ${b.getDate()}` : `${fmtMonthDay(a)} – ${fmtMonthDay(b)}`;
}

/** Under the trip name: the dates and where the trip stands. The admin taps it to change the dates. */
function DateChip({ onEdit }: { onEdit?: () => void }) {
  const { trip } = useTripData();
  const online = useOnline();
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const range = shortRange(trip);
  // Short enough to sit beside the tab's action on a phone; the full wording goes to screen readers
  const text = phase.phase === "live" ? `Live · Day ${phase.day} of ${trip.days.length}` : phase.phase === "upcoming" ? `${range} · ${phase.inDays === 1 ? "tomorrow" : `${phase.inDays}d`}` : `${range} · Done`;
  const spoken =
    phase.phase === "live"
      ? `Live, day ${phase.day} of ${trip.days.length}, ${range}`
      : phase.phase === "upcoming"
        ? `${range}, starts ${phase.inDays === 1 ? "tomorrow" : `in ${phase.inDays} days`}`
        : `${range}, completed`;
  const inner = (
    <>
      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", phase.phase === "live" ? "bg-live" : phase.phase === "upcoming" ? "bg-gold-400" : "bg-muted")} aria-hidden />
      <span className="min-w-0 text-left" aria-hidden>
        {/* With large text it wraps between the parts, never inside "Day 3 of 9" */}
        {text.split(" · ").map((part, i) => (
          <Fragment key={i}>
            {i > 0 && " · "}
            <span className="whitespace-nowrap">{part}</span>
          </Fragment>
        ))}
      </span>
      <span className="sr-only">{spoken}</span>
      {!online && (
        <span className="shrink-0 inline-flex items-center gap-1 text-gold-800">
          · <Icon name="wifiOff" className="w-3.5 h-3.5" strokeWidth={2} /> Offline
        </span>
      )}
      {onEdit && <Icon name="chevronDown" className="w-3.5 h-3.5 shrink-0 opacity-70" strokeWidth={2.4} />}
    </>
  );
  const cls = "max-w-full inline-flex items-center gap-1.5 t-label font-semibold text-muted min-w-0";
  return onEdit ? (
    <button type="button" onClick={onEdit} aria-label={`${spoken}. Change dates`} className={cn(cls, "relative min-h-7 -my-1 hover:text-orbit-600 transition before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']")}>
      {inner}
    </button>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

/**
 * The same slim header on every tab: back, the trip's name with its dates, the tab's one action,
 * and ⋯ for everything else about the trip (dates, import, video, invite, settings).
 */
export function TripHeader({ title, action, children, variant = "bar" }: { title: string; action?: ReactNode; children?: ReactNode; variant?: "bar" | "hero" }) {
  const { trip, isOwner, openSettings, pendingRequests, photos, expenses, docs } = useTripData();
  const now = useNow(60_000);
  const [ui, setUI] = useTripUI(trip.id);
  const [menu, setMenu] = useState(false);
  const [dates, setDates] = useState(false);
  const [video, setVideo] = useState(false);
  const [info, setInfo] = useState(false);
  const members = trip.members.length;

  function run(fn: () => void) {
    setMenu(false);
    fn();
  }

  async function saveDates(start: string, end: string): Promise<boolean> {
    const refused = await setTripDates(trip, start, end, { photos, expenses, docs });
    if (refused) {
      toast(refused);
      return false;
    }
    toast(`Dates updated: ${fmtDateRange(start, end)}`);
    return true;
  }

  const hero = variant === "hero";
  // The photo (and the navy bar that replaces it on scroll) runs under the status bar: white icons there
  useEffect(() => setPageIcons(hero ? "photo" : "page"), [hero]);
  const phase = tripPhase(trip, now);
  const phaseText =
    phase.phase === "live" ? `On the trip · Day ${phase.day} of ${trip.days.length}` : phase.phase === "upcoming" ? (phase.inDays === 1 ? "Starts tomorrow" : `Starts in ${phase.inDays} days`) : "Trip done";
  // Three faces, then "+N": four or more overlapping initials get crowded
  const faces = trip.members.slice(0, trip.members.length > 4 ? 3 : 4);
  // Once the photo header has scrolled away, a slim navy bar keeps back, the name and the day in reach
  const heroRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = heroRef.current;
    if (!hero || !el || typeof IntersectionObserver === "undefined") return;
    // The bar takes over once the photo has gone up under it (its height includes the status bar)
    const barH = Math.round(barRef.current?.offsetHeight || 64);
    // 40 px early, so the bar is there by the time the chip tabs pin under it
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { root: el.closest("main"), rootMargin: `-${barH + 40}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [hero]);
  // The header folds as the page scrolls: the photo moves at half speed, the big title fades and shrinks.
  // Done in CSS with a scroll timeline (globals.css, "Trip header fold"); this is the fallback for WebViews without one.
  useEffect(() => {
    if (!hero || typeof window === "undefined" || window.CSS?.supports?.("animation-timeline: scroll()")) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const main = heroRef.current?.closest("main");
    if (!main) return;
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = Math.max(0, main.scrollTop);
      const p = Math.min(1, y / 170);
      if (photoRef.current) photoRef.current.style.transform = `translateY(${Math.min(y, 232) * 0.5}px)`;
      if (titleRef.current) {
        titleRef.current.style.opacity = String(1 - p);
        titleRef.current.style.transform = `translateY(${-p * 24}px) scale(${1 - p * 0.14})`;
      }
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    main.addEventListener("scroll", onScroll, { passive: true });
    update();
    return () => main.removeEventListener("scroll", onScroll);
  }, [hero]);
  // A 44 px tap area around a smaller round glass button, like the photo header's own buttons should look
  const glass =
    "relative w-11 h-11 rounded-full text-white flex items-center justify-center shrink-0 press before:absolute before:inset-[3px] before:rounded-full before:bg-white/20 before:backdrop-blur-md before:border before:border-white/25 before:content-[''] [&>svg]:relative";

  return (
    <>
    {hero && (
      <div className="sticky top-0 z-30 h-0 overflow-visible">
        <div
          ref={barRef}
          className={cn(
            "fold-bar absolute inset-x-0 top-0 safe-top bg-hero/90 backdrop-blur-xl text-white transition duration-300 motion-reduce:transition-none",
            compact ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-2 pointer-events-none",
          )}
          aria-hidden={!compact}
          inert={!compact}
        >
          <div className="h-[60px] px-3 flex items-center gap-2.5">
            <button type="button" onClick={() => navigate({ name: "hub" })} aria-label="Back to Home" className="w-11 h-11 rounded-full bg-white/15 border border-white/20 flex items-center justify-center shrink-0 press">
              <Icon name="chevronLeft" className="w-[18px] h-[18px]" strokeWidth={2.4} />
            </button>
            <p className="fold-bar-title flex-1 min-w-0 t-body font-semibold leading-tight line-clamp-2 [overflow-wrap:anywhere]">{trip.name}</p>
            {phase.phase === "live" && (
              <span className="shrink-0 inline-flex items-center gap-1.5 min-h-7 px-2.5 rounded-full bg-success-tint dark:bg-surface text-success t-label font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden />
                Day {phase.day}
              </span>
            )}
            <button type="button" onClick={() => setMenu(true)} aria-label="Trip menu" className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 text-white/90">
              <Icon name="more" className="w-5 h-5" strokeWidth={2.6} />
            </button>
          </div>
        </div>
      </div>
    )}
    <header className={cn("relative z-20 shrink-0", hero ? "" : "px-4 pt-[calc(var(--safe-t)+0.5rem)] pb-2.5 bg-warmbg space-y-2.5")}>
      {hero ? (
        // The photo header: the trip's cover, slowly drifting, with the name and who's going on top
        <div ref={heroRef} data-trip-hero={trip.id} className="relative h-[292px] overflow-hidden bg-hero">
          {/* The photo moves at half the page's speed as it scrolls (parallax) */}
          <div ref={photoRef} className="fold-photo absolute inset-0">
            <TripCover trip={trip} className="absolute inset-x-0 -top-5 bottom-0 ken-burns" />
          </div>
          <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-orbit-900/40 to-transparent" aria-hidden />
          <div className="absolute inset-x-0 bottom-0 h-[64%] bg-gradient-to-t from-orbit-900/80 via-orbit-900/35 to-transparent" aria-hidden />
          <div className="absolute inset-x-0 top-0 px-3 pt-[calc(var(--safe-t)+0.625rem)] flex items-center gap-1">
            <button type="button" onClick={() => navigate({ name: "hub" })} aria-label="Back to Home" className={glass}>
              <Icon name="chevronLeft" className="w-5 h-5" strokeWidth={2.4} />
            </button>
            <span className="flex-1" />
            {action}
            <button type="button" onClick={() => void shareInvite(trip)} aria-label={`Share ${trip.name}`} className={glass}>
              <Icon name="share" className="w-[18px] h-[18px]" strokeWidth={2.2} />
            </button>
            <button type="button" onClick={() => setMenu(true)} aria-label={pendingRequests > 0 ? `Trip menu — ${pendingRequests} join request${pendingRequests === 1 ? "" : "s"}` : "Trip menu"} className={cn(glass, "relative")}>
              <Icon name="more" className="w-5 h-5" strokeWidth={2.6} />
              {pendingRequests > 0 && <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-gold-400 ring-2 ring-orbit-700" aria-hidden />}
            </button>
          </div>
          <div ref={titleRef} className="fold-title absolute inset-x-5 bottom-12">
            <span className="inline-flex items-center gap-1.5 min-h-6 px-2.5 rounded-full bg-card/90 dark:bg-surface/90 backdrop-blur-md text-ink t-caption font-semibold">
              <span className={cn("w-1.5 h-1.5 rounded-full", phase.phase === "live" ? "bg-success chip-pulse" : phase.phase === "upcoming" ? "bg-gold-500" : "bg-muted")} aria-hidden />
              {phaseText}
            </span>
            {/* A long name steps down a size so it shows whole (three lines at most) */}
            <h1 className={cn(trip.name.length > 24 ? "t-display" : "t-hero", "text-white min-w-0 mt-2 mb-1.5 [text-shadow:0_2px_20px_rgba(0,0,0,0.25)]")}>
              <button type="button" onClick={() => setInfo(true)} aria-label={`Trip info for ${trip.name}`} className="max-w-full text-left">
                <span className="line-clamp-3 [overflow-wrap:anywhere]">{trip.name}</span>
              </button>
              <span className="sr-only">{title}</span>
            </h1>
            {/* The dates, then who's going. Nothing is cut: with large text the people wrap under the dates */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0 t-caption font-medium text-white/90">
              {isOwner ? (
                <button type="button" onClick={() => setDates(true)} aria-label={`${fmtTripRange(trip)}. Change dates`} className="min-h-11 -my-3 inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Icon name="calendar" className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  <span>{heroRange(trip)}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap" aria-label={fmtTripRange(trip)}>
                  <Icon name="calendar" className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                  <span>{heroRange(trip)}</span>
                </span>
              )}
              <span className="flex items-center gap-2 shrink-0 pl-2.5 border-l border-white/35" aria-label={`${members} ${members === 1 ? "traveller" : "travellers"}`}>
                {/* 26 px faces overlapping by 6 px with a 2 px ring, so every initial shows whole; the rest as +N */}
                <span className="flex items-center [&>*+*]:-ml-[6px]" aria-hidden>
                  {faces.map((m) => (
                    <Avatar key={m.id} member={m} ring className="w-[26px] h-[26px] t-caption leading-none" />
                  ))}
                  {members > faces.length && (
                    <span className="w-[26px] h-[26px] rounded-full ring-2 ring-white bg-orbit-900/70 backdrop-blur-md text-white t-caption font-semibold leading-none flex items-center justify-center shrink-0 tabular-nums">
                      +{members - faces.length}
                    </span>
                  )}
                </span>
                <span aria-hidden className="whitespace-nowrap">{members === 1 ? "1 traveller" : `${members} travellers`}</span>
              </span>
            </div>
          </div>
        </div>
      ) : (
      <div className="@container flex items-center gap-2">
        <BackPill />
        <div className="flex-1 min-w-0 flex flex-col items-start">
          <h1 className="max-w-full t-title text-ink min-w-0">
            <button type="button" onClick={() => setInfo(true)} aria-label={`Trip info for ${trip.name}`} className="relative max-w-full min-h-8 flex items-center text-left hover:text-orbit-700 transition before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']">
              <span className="line-clamp-2 leading-tight [overflow-wrap:anywhere]">{trip.name}</span>
            </button>
            <span className="sr-only">{title}</span>
          </h1>
          <DateChip onEdit={isOwner ? () => setDates(true) : undefined} />
        </div>
        {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        <IconButton onClick={() => setMenu(true)} label={pendingRequests > 0 ? `Trip menu — ${pendingRequests} join request${pendingRequests === 1 ? "" : "s"}` : "Trip menu"} badge={pendingRequests > 0}>
          <Icon name="more" className="w-5 h-5" strokeWidth={2.6} />
        </IconButton>
      </div>
      )}
      {children}

      <Sheet
        open={menu}
        onClose={() => setMenu(false)}
        title={
          <>
            <span className="block truncate">{trip.name}</span>
            <span className="block t-label font-semibold text-muted mt-0.5">
              {fmtTripRange(trip)} · {members} {members === 1 ? "member" : "members"}
            </span>
          </>
        }
      >
        <div className="space-y-3 pb-1">
          <MenuCard>
            <MenuRow icon="pin" label="Trip info" sub={isOwner ? "Name, cover, dates, people" : "Dates, places, people"} onClick={() => run(() => setInfo(true))} />
            {isOwner && <MenuRow icon="calendar" label="Edit dates" sub={fmtTripRange(trip)} onClick={() => run(() => setDates(true))} />}
            <MenuRow
              icon="file"
              label="Import a plan"
              sub="PDF, photo or WhatsApp text"
              onClick={() =>
                run(() => {
                  setUI({ importOpen: true });
                  switchTab(trip.id, "itinerary");
                })
              }
            />
            <MenuRow icon="video" label="Make a trip video" tag="Reel" tone="gold" sub="Route and photos, short video" onClick={() => run(() => setVideo(true))} />
            <InviteRow code={trip.code} onShare={() => run(() => void shareInvite(trip))} onCopy={() => void copyInvite(trip)} />
          </MenuCard>
          <MenuCard>
            <MenuRow icon="settings" label="Trip settings" sub={pendingRequests > 0 ? `${pendingRequests} join request${pendingRequests === 1 ? "" : "s"} waiting` : "Members, invite, files"} badge={pendingRequests} onClick={() => run(openSettings)} />
          </MenuCard>
        </div>
      </Sheet>

      {dates && <DateRangeSheet start={trip.startDate} end={tripEndISO(trip)} title="Trip dates" onConfirm={saveDates} onClose={() => setDates(false)} />}
      {video && <VideoSheet initialDay={ui.mapDay} onClose={() => setVideo(false)} />}
      {info && <TripInfoSheet onClose={() => setInfo(false)} />}
    </header>
    </>
  );
}

/** "Sat 13 – Mon 21 Dec" for the photo header, like a ticket */
function heroRange(trip: Pick<Trip, "startDate" | "days">): string {
  const a = parseISODate(trip.startDate);
  const b = parseISODate(tripEndISO(trip));
  const wd = (d: Date) => d.toLocaleDateString("en-GB", { weekday: "short" });
  const mon = (d: Date) => d.toLocaleDateString("en-GB", { month: "short" });
  if (trip.days.length <= 1) return `${wd(a)} ${a.getDate()} ${mon(a)}`;
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  return `${wd(a)} ${a.getDate()}${sameMonth ? "" : ` ${mon(a)}`} – ${wd(b)} ${b.getDate()} ${mon(b)}`;
}

// The one two/three-way toggle, also used inside sheets (see components/ui/Segmented).
export { Segmented } from "../ui/Segmented";

export function FilterPill({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <FilterChip active={active} onClick={onClick}>
      {children}
    </FilterChip>
  );
}

/** The tab's one action beside the trip name: navy "+ Add", or a plain pill (Map on the Plan tab). */
export function HeaderButton({ onClick, children, label, plain = false }: { onClick: () => void; children: ReactNode; label?: string; plain?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={cn(
        "min-h-11 px-3.5 rounded-full active:scale-95 t-label font-semibold transition flex items-center gap-1.5",
        plain ? "bg-card border border-line text-ink hover:border-orbit-400" : "bg-orbit-600 hover:bg-primary-hover text-white shadow-sm shadow-orbit-600/20",
      )}
    >
      {children}
    </button>
  );
}

/** "+ Add" for a tab's header; the full name of what it adds goes to screen readers. */
export function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <HeaderButton onClick={onClick} label={label}>
      <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
      {/* Where the header is tight (a narrow phone, large text) the button is just "+", so the trip's name has room */}
      <span className="hidden @min-[22rem]:inline">Add</span>
    </HeaderButton>
  );
}

export function IconButton({ onClick, label, children, badge }: { onClick: () => void; label: string; children: ReactNode; badge?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="relative w-11 h-11 rounded-full bg-card border border-line text-ink hover:border-orbit-500 flex items-center justify-center transition shrink-0"
    >
      {children}
      {badge && <span className="absolute top-0 right-0 w-3 h-3 rounded-full bg-orbit-600 ring-2 ring-warmbg" aria-hidden />}
    </button>
  );
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 gap-2">
      <h2 className="t-label font-semibold text-muted">{children}</h2>
      {right}
    </div>
  );
}

export function EmptyCard({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="bg-card rounded-2xl p-7 border border-line text-center space-y-1.5">
      <p className="t-title text-ink">{title}</p>
      {hint && <p className="t-label text-muted">{hint}</p>}
      {children}
    </div>
  );
}

export function DayBadge({ day, children }: { day: number; children?: ReactNode }) {
  return (
    <span className="shrink-0 px-2.5 py-0.5 rounded-lg t-label text-white" style={{ background: dayColor(day) }}>
      {children ?? `Day ${day}`}
    </span>
  );
}

/** "1 pin to check": legs whose km can't be right for the times (lib/geo legLooksWrong), left out of a km total */
export function pinsToCheck(n: number): string {
  return `${n} pin${n === 1 ? "" : "s"} to check`;
}

/** A stop's rule chips: the group's own tags, plus the closing time when one is set. */
export function stopChips(stop: Stop): StopChip[] {
  const chips = [...(stop.chips ?? [])];
  if (stop.closesAt && !chips.some((c) => /close|exit|⏰/i.test(c.text))) chips.push({ text: `⏰ Closes ${fmtTime(stop.closesAt)}`, tone: "amber" });
  return chips;
}

export function Chips({ chips, className }: { chips: StopChip[]; className?: string }) {
  if (!chips.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {chips.map((c, i) => {
        const { icon, label } = chipParts(c.text);
        return (
          <span key={i} className={cn("min-h-6 px-2 py-0.5 rounded-lg t-label font-semibold inline-flex items-center gap-1", CHIP_CLASS[c.tone] ?? CHIP_CLASS[chipToneFor(c.text)])}>
            {icon && <Icon name={icon} className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />}
            {label}
          </span>
        );
      })}
    </div>
  );
}

/** "Day 3 · Tirumala Darshan" for a stop id, or null. */
export function useStopIndex() {
  const { trip } = useTripData();
  return useMemo(() => {
    const map = new Map<string, { stop: Stop; day: number }>();
    trip.days.forEach((d, i) => d.stops.forEach((s) => map.set(s.id, { stop: s, day: i + 1 })));
    return map;
  }, [trip.days]);
}

/**
 * Scroll area under a tab header; leaves room for the bottom nav (`bottom` + the inset). Remembers how far each
 * tab was scrolled, so switching tabs and coming back lands in the same place.
 */
export function TabBody({ children, className, bodyRef, bottom = "6rem" }: { children: ReactNode; className?: string; bodyRef?: Ref<HTMLElement>; bottom?: string }) {
  const { trip } = useTripData();
  const route = useRoute();
  const tab = route.name === "trip" ? route.tab : "itinerary";
  const own = useRef<HTMLElement | null>(null);
  const setRef = useCallback(
    (el: HTMLElement | null) => {
      own.current = el;
      if (typeof bodyRef === "function") bodyRef(el);
      else if (bodyRef) (bodyRef as { current: HTMLElement | null }).current = el;
    },
    [bodyRef],
  );
  useLayoutEffect(() => {
    const top = savedScroll(trip.id, tab);
    if (top && own.current) own.current.scrollTop = top;
  }, [trip.id, tab]);
  return (
    <main
      ref={setRef}
      onScroll={(e) => saveScroll(trip.id, tab, e.currentTarget.scrollTop)}
      className={cn("flex-1 overflow-y-auto overscroll-contain no-scrollbar", className)}
      // Room under the last row for the bottom bar (4rem + inset) and a little air; more where a tab floats a button or bar there
      style={{ paddingBottom: `calc(${bottom} + var(--safe-b))` }}
    >
      {children}
    </main>
  );
}
