"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from "react";
import { dayProgress, fmtSpan, fmtTime, fmtTripRange, tripEndISO, tripPhase, tripStatusText } from "@/lib/dates";
import { useNow, useOnline } from "@/lib/hooks";
import { navigate, switchTab, useRoute } from "@/lib/router";
import { CHIP_CLASS, chipParts, chipToneFor, dayColor } from "@/lib/theme";
import type { Stop, StopChip } from "@/lib/types";
import { takeHeldShared } from "@/lib/shareIn";
import { setStatusIcons } from "@/lib/native";
import { saveScroll, savedScroll, useTripUI } from "@/lib/ui-state";
import { getPrefs, subscribePrefs } from "@/lib/storage";
import { FilterChip } from "../ui/Chip";
import { Icon } from "../ui/Icon";
import { InviteRow, MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { travellers } from "@/lib/agency";
import { cn } from "../ui/cn";
import { DayBars, HeroText, People, PlaceHero, RoundButton, StatusPill, useTripPicture } from "../paper";
import { copyInvite } from "./actions";
import { InviteScreen } from "./InviteScreen";
import { useTripData } from "./TripContext";
import { TripInfoSheet } from "./TripInfoSheet";
import { TrackSheet } from "./TrackSheet";
import { TripPackSheet } from "./TripPackSheet";
import { initialPack, packLine } from "@/lib/tripPack/machine";
import { loadPack } from "@/lib/tripPack/records";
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
/** The dot beside a trip's status, the same on every screen: green live, gold coming up, grey done */
export const STATUS_DOT = { live: "bg-success", upcoming: "bg-gold-500", done: "bg-muted" } as const;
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
export const SOFT_CARD = "bg-card rounded-card shadow-[0_1px_2px_rgba(20,33,61,0.04),0_4px_14px_-6px_rgba(20,33,61,0.10)] dark:border dark:border-line";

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

/**
 * The top of every tab, inside its scroll area (TabBody): a picture of the place with back, the tab's one
 * action and ⋯ on it, and the tab's own words at its foot. The ticket that follows lies over the picture's
 * lower edge. Once the words have scrolled away the bar turns navy and names the trip.
 * On Plan the words are the trip's name, its dates and people and a bar per day; another tab passes its own
 * `pill`, `heading` and `sub` ("Varanasi with family", "3 things left", "27 to 30 December").
 */
export function TripHeader({ title, action, pill, heading, sub, bars = false, people = true, children }: { title: string; action?: ReactNode; pill?: ReactNode; heading?: ReactNode; sub?: ReactNode; bars?: boolean; people?: boolean; children?: ReactNode }) {
  const { trip, isOwner, canEdit, openSettings, pendingRequests } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  const [menu, setMenu] = useState(false);
  const [video, setVideo] = useState(false);
  const [inviting, setInviting] = useState(false);
  const inviteCardGone = useSyncExternalStore(subscribePrefs, () => !!getPrefs().inviteCardDismissed?.[trip.id], () => false);
  const [info, setInfo] = useState(false);
  const [pack, setPack] = useState(false);
  const [track, setTrack] = useState(false);
  // A GPX or KML file shared to Orbit for this trip
  const [trackFile, setTrackFile] = useState<File | null>(null);
  useEffect(() => {
    if (!ui.trackOpen) return;
    setUI({ trackOpen: false });
    const shared = takeHeldShared()?.file;
    if (shared) setTrackFile(shared);
    setTrack(true);
  }, [ui.trackOpen, setUI]);
  const members = travellers(trip).length;

  function run(fn: () => void) {
    setMenu(false);
    fn();
  }

  // Asked for from another screen (Trip settings, the finished trip's card on Home)
  useEffect(() => {
    if (!ui.infoOpen && !ui.videoOpen) return;
    if (ui.infoOpen) setInfo(true);
    if (ui.videoOpen) setVideo(true);
    setUI({ infoOpen: false, videoOpen: false });
  }, [ui.infoOpen, ui.videoOpen, setUI]);

  const online = useOnline();
  const now = useNow(60_000);
  const phase = tripPhase(trip, now);
  const picture = useTripPicture(trip, phase.phase === "live" ? phase.day : undefined);
  // The picture (and the navy bar that replaces it on scroll) runs under the status bar: white icons there
  useEffect(() => setPageIcons("photo"), []);
  const barRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = titleRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // The bar takes over once the words have gone up under it (its height includes the status bar)
    const barH = Math.round(barRef.current?.offsetHeight || 60);
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { root: el.closest("main"), rootMargin: `-${barH}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <>
      <div ref={barRef} className={cn("pp-bar", compact && "pp-bar-on")}>
        <RoundButton label="Back to Home" icon="chevronLeft" onClick={() => navigate({ name: "hub" })} />
        <p className="pp-bar-title" aria-hidden>
          {trip.name}
        </p>
        {action}
        <RoundButton label={pendingRequests > 0 ? `Trip menu, ${pendingRequests} join request${pendingRequests === 1 ? "" : "s"}` : "Trip menu"} icon="more" dot={pendingRequests > 0} onClick={() => setMenu(true)} />
      </div>
      <header className="shrink-0">
        <PlaceHero picture={picture} small tripId={trip.id}>
          <HeroText>
            {pill !== null && (pill !== undefined ? <StatusPill>{pill}</StatusPill> : <StatusPill live={phase.phase === "live"}>{phase.phase === "live" ? tripStatusText(trip, now).replace(" · Day", ", day") : phase.phase === "upcoming" ? (phase.inDays === 1 ? "Starts tomorrow" : `Starts in ${phase.inDays} days`) : "Finished"}</StatusPill>)}
            <h1 ref={titleRef} className="pp-hero-title mt-2">
              {heading ?? (
                <button type="button" onClick={() => setInfo(true)} aria-label={`Trip info for ${trip.name}`} className="max-w-full text-left">
                  <span className="line-clamp-2">{trip.name}</span>
                </button>
              )}
              <span className="sr-only"> {title}</span>
            </h1>
            <div className="pp-hero-sub">
              <span>
                {sub ?? fmtSpan(trip.startDate, tripEndISO(trip))}
                {!online && (
                  <span className="whitespace-nowrap">
                    {" "}
                    <Icon name="wifiOff" className="inline w-3.5 h-3.5 -mt-0.5" strokeWidth={2} /> Offline
                  </span>
                )}
              </span>
              {people && <People trip={trip} onClick={() => setInfo(true)} />}
            </div>
            {bars && <DayBars done={dayProgress(trip, now)} />}
          </HeroText>
        </PlaceHero>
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
            {canEdit && (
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
            )}
            <MenuRow icon="wifiOff" label="Trip pack" sub={packLine(loadPack(trip.id)?.state ?? initialPack())} onClick={() => run(() => setPack(true))} />
            {(canEdit || trip.days.some((d) => d.track)) && <MenuRow icon="map" label="Trek track" sub={trip.days.some((d) => d.track) ? "The line your group follows, with heights" : "Add a GPX or KML file you recorded"} onClick={() => run(() => setTrack(true))} />}
            <MenuRow icon="video" label="Make a trip video" tag="Reel" tone="gold" sub="Route and photos, short video" onClick={() => run(() => setVideo(true))} />
            <InviteRow code={trip.code} onShare={() => run(() => setInviting(true))} onCopy={() => void copyInvite(trip)} />
          </MenuCard>
          <MenuCard>
            <MenuRow icon="settings" label="Trip settings" sub={pendingRequests > 0 ? `${pendingRequests} join request${pendingRequests === 1 ? "" : "s"} waiting` : "Members, invite, files"} badge={pendingRequests} onClick={() => run(openSettings)} />
          </MenuCard>
        </div>
      </Sheet>

      {inviting && <InviteScreen trip={trip} onClose={() => setInviting(false)} />}
      {video && <VideoSheet initialDay={ui.mapDay} onClose={() => setVideo(false)} />}
      {info && <TripInfoSheet onClose={() => setInfo(false)} />}
      {track && <TrackSheet open file={trackFile} onClose={() => {
            setTrack(false);
            setTrackFile(null);
          }} />}
      <TripPackSheet open={pack} onClose={() => setPack(false)} />
    </header>
    </>
  );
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

/** "+ Add", the one way to add something on every tab, always on the picture beside ⋯. The full name of what it adds goes to screen readers. */
export function AddButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="pp-add">
      <Icon name="plus" className="w-5 h-5" strokeWidth={1.9} />
      <span>Add</span>
    </button>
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
      // Room under the last row for the bottom bar (4rem + inset), the "Sharing your location" bar while it shows (TripScreen) and a little air; more where a tab floats a button or bar there
      style={{ paddingBottom: `calc(${bottom} + var(--safe-b) + var(--share-bar, 0rem))` }}
    >
      {children}
    </main>
  );
}
