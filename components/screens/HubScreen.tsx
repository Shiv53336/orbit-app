"use client";

import { canEditPlan, isAgencyOwner, setHomeMode, useAgencyState } from "@/lib/agency";
import { AgencyLogo } from "../agency/AgencyLogo";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ActivityItem } from "@/lib/activity";
import { addDays, toISODate, fmtCountdown, fmtDateRange, fmtTime, fmtTripRange, minutesOf, nextLongWeekend, sortTripsByPhase, tripEndISO, tripPhase, tripStatusText } from "@/lib/dates";
import { mapsPlaceUrl } from "@/lib/geo";
import { PaymentRequired, useEntitlement } from "@/lib/billing";
import { useCollection, useMyJoinRequests, useMyTrips, useNow, useStuck } from "@/lib/hooks";
import { setOutcome } from "@/lib/onboarding";
import { patchStop, patchStopNow, setTripDates } from "@/lib/ops";
import { liveStop } from "@/lib/liveStop";
import { repo } from "@/lib/repo";
import { localTripsForMigration, migrateLocalTripsToCloud } from "@/lib/repo/firebase";
import { navigate } from "@/lib/router";
import { getPrefs, setPrefs, subscribePrefs } from "@/lib/storage";
import { stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import type { AppUser, Expense, Photo, Trip, TripDoc } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { DateRangeSheet } from "../ui/DateRangeSheet";
import { Icon } from "../ui/Icon";
import { Button, buttonCls } from "../ui/Button";
import { InviteRow, MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { HomeArt } from "../ui/EmptyArt";
import { TripBadgeTile } from "../ui/TripBadge";
import { TripCover } from "../ui/TripCover";
import { Unreachable } from "../ui/Unreachable";
import { cn } from "../ui/cn";
import { copyInvite, inviteLabel, shareInvite } from "../trip/actions";
import { JoinOrbitSheet, OrbitEditorSheet, type TripDraft } from "./NewOrbitSheet";
import { JoinRequestActions } from "./JoinRequestActions";
import { ActivityFeeds, NotificationsSheet } from "./Notifications";
import { DemoTripsCard } from "./DemoTripsCard";
import { PaywallSheet } from "./PaywallSheet";
import { ProfileSheet } from "./ProfileSheet";
import { startImportTrip } from "./startImport";
import { WrapUpCard } from "./WrapUpCard";

function PendingBanner({ trip }: { trip: Trip }) {
  const requests = trip.joinRequests ?? [];
  if (!requests.length) return null;
  return (
    <div className="space-y-2">
      {requests.map((r) => (
        <div key={r.userId} className="rounded-2xl bg-gold-50 border border-gold-200 p-3 pl-4 space-y-2">
          <p className="t-body text-ink">
            <span className="font-semibold">{r.name}</span> wants to join {trip.name}
          </p>
          <JoinRequestActions trip={trip} userId={r.userId} name={r.name} />
        </div>
      ))}
    </div>
  );
}

const open = (t: Trip) => navigate({ name: "trip", tripId: t.id, tab: "itinerary" });

/** Up to three faces and "+N" for the rest. */
function Faces({ trip, dark }: { trip: Trip; dark?: boolean }) {
  const shown = trip.members.length <= 4 ? trip.members : trip.members.slice(0, 3);
  const more = trip.members.length - shown.length;
  return (
    <div className="flex -space-x-1.5 shrink-0" aria-label={`${trip.members.length} ${trip.members.length === 1 ? "member" : "members"}`}>
      {shown.map((m) => (
        <Avatar key={m.id} member={m} ring className={cn("w-7 h-7 t-label", dark ? "ring-hero" : "ring-card")} />
      ))}
      {more > 0 && (
        <span
          // Solid, so the face under it doesn't show through the "+"
          style={dark ? { background: "color-mix(in srgb, white 22%, var(--color-hero))" } : undefined}
          className={cn("w-7 h-7 rounded-full t-caption font-semibold flex items-center justify-center ring-2", dark ? "text-white ring-hero" : "bg-well text-ink ring-card")}
        >
          +{more}
        </span>
      )}
    </div>
  );
}

const planned = (t: Trip) => t.days.filter((d) => d.stops.length).length;
const plannedPct = (t: Trip) => (t.days.length ? Math.round((planned(t) / t.days.length) * 100) : 0);

/** The trip's dates; the admin taps them to change the dates right from Home. */
function DatesPill({ trip, onEdit, dark }: { trip: Trip; onEdit?: () => void; dark?: boolean }) {
  const text = fmtDateRange(trip.startDate, tripEndISO(trip)) + ` · ${trip.days.length} ${trip.days.length === 1 ? "day" : "days"}`;
  const cls = dark
    ? "mt-1.5 inline-flex items-center gap-1.5 min-h-7 px-2.5 rounded-full bg-white/12 t-label font-semibold text-white/90"
    : "mt-0.5 inline-flex items-center gap-1.5 min-h-7 t-label text-muted max-w-full";
  const inner = (
    <>
      <Icon name="calendar" className={cn("w-3.5 h-3.5 shrink-0", dark ? "text-gold-400" : "text-orbit-600")} strokeWidth={2.2} />
      <span className="truncate">{text}</span>
    </>
  );
  return onEdit ? (
    <button type="button" onClick={onEdit} aria-label={`${text}. Change dates`} className={cn(cls, "relative z-10 before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']", dark ? "hover:bg-white/20" : "hover:text-orbit-600", "transition")}>
      {inner}
    </button>
  ) : (
    <span className={cls}>{inner}</span>
  );
}

/** Changing dates from Home: waits for the trip's photos, expenses and files so it never cuts a day that holds them. */
function DatesEditor({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const [refs, setRefs] = useState<{ photos?: Photo[]; expenses?: Expense[]; docs?: TripDoc[] }>({});
  useEffect(() => {
    const offs = [
      repo().listen(trip.id, "photos", (photos) => setRefs((r) => ({ ...r, photos }))),
      repo().listen(trip.id, "expenses", (expenses) => setRefs((r) => ({ ...r, expenses }))),
      repo().listen(trip.id, "docs", (docs) => setRefs((r) => ({ ...r, docs }))),
    ];
    return () => offs.forEach((off) => off());
  }, [trip.id]);
  return (
    <DateRangeSheet
      start={trip.startDate}
      end={tripEndISO(trip)}
      title="Trip dates"
      onClose={onClose}
      onConfirm={async (a, b) => {
        const { photos, expenses, docs } = refs;
        if (!photos || !expenses || !docs) {
          toast("Still loading the trip. Try again in a moment.");
          return false;
        }
        const refused = await setTripDates(trip, a, b, { photos, expenses, docs });
        if (refused) {
          toast(refused);
          return false;
        }
        toast(`Dates updated: ${fmtDateRange(a, b)}`);
      }}
    />
  );
}

/** ⋯ on the Home card: the quick things to do with a trip without opening it. */
function CardMenu({ trip, user, onClose, onBadge }: { trip: Trip; user: AppUser; onClose: () => void; onBadge: () => void }) {
  const owner = trip.ownerId === user.id;
  const run = (fn: () => void) => {
    onClose();
    fn();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={
        <>
          <span className="block truncate">{trip.name}</span>
          <span className="block t-label font-semibold text-muted mt-0.5">
            {fmtTripRange(trip)} · {trip.members.length} {trip.members.length === 1 ? "member" : "members"}
          </span>
        </>
      }
    >
      <div className="pb-1">
        <MenuCard>
          <MenuRow icon="calendar" label="Open the plan" sub={`${planned(trip)} of ${trip.days.length} days planned`} onClick={() => run(() => open(trip))} />
          {owner && <MenuRow icon="image" label="Change badge" sub="Icon, colour or a cover photo" onClick={() => run(onBadge)} />}
          <InviteRow code={trip.code} onShare={() => run(() => void shareInvite(trip))} onCopy={() => void copyInvite(trip)} shareLabel={inviteLabel()} />
        </MenuCard>
      </div>
    </Sheet>
  );
}

/** The big card at the top of Home: the trip happening now, or the next one. */
function HeroCard({ trip, now, user, onMenu, onDates }: { trip: Trip; now: Date; user: AppUser; onMenu: () => void; onDates: () => void }) {
  const [en] = usePlanEnglish(trip);
  const phase = tripPhase(trip, now);
  const live = phase.phase === "live";
  const at = live ? liveStop(trip, now) : null;
  const canTick = canEditPlan(trip, user.id);
  const chip = live ? tripStatusText(trip, now) : phase.phase === "upcoming" ? (phase.inDays === 1 ? "Next trip · tomorrow" : `Next trip · in ${phase.inDays} days`) : "Completed";
  const pct = plannedPct(trip);
  return (
    <div className="space-y-3">
      {trip.ownerId === user.id && <PendingBanner trip={trip} />}
      <section className="rounded-3xl bg-hero text-white overflow-hidden shadow-lg shadow-orbit-700/20" aria-label={trip.name}>
        <div className="relative h-28" data-trip-photo={trip.id}>
          <TripCover trip={trip} className="absolute inset-0" />
          {/* The whole cover opens the trip, as people expect of a card. The title below is the same action for the keyboard and screen readers. */}
          <button type="button" tabIndex={-1} aria-hidden onClick={() => open(trip)} className="absolute inset-0 w-full h-full" />
          <span className="pointer-events-none absolute left-3.5 top-3 h-7 px-3 rounded-full bg-obsidian/75 backdrop-blur-md t-label font-semibold text-gold-400 flex items-center gap-1.5">
            <span className={cn("w-1.5 h-1.5 rounded-full", live ? "bg-success-bright" : "bg-gold-400")} aria-hidden />
            {chip}
          </span>
          <button
            type="button"
            onClick={onMenu}
            aria-label={`Options for ${trip.name}`}
            className="absolute right-2.5 top-1.5 w-11 h-11 rounded-full bg-obsidian/55 hover:bg-obsidian/75 backdrop-blur-md text-white flex items-center justify-center transition"
          >
            <Icon name="more" className="w-5 h-5" strokeWidth={2.6} />
          </button>
        </div>
        <div className="px-5 pt-3 pb-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="t-headline">
                <button type="button" onClick={() => open(trip)} aria-label={`Open ${trip.name}`} className="text-left min-h-7 [overflow-wrap:anywhere]">
                  {trip.name}
                </button>
              </h2>
              <DatesPill trip={trip} dark onEdit={trip.ownerId === user.id ? onDates : undefined} />
              {(trip.destinations?.length ?? 0) > 1 && (
                <p className="mt-1.5 t-label font-semibold text-white/85 flex items-center gap-1.5 min-w-0">
                  <Icon name="pin" className="w-3.5 h-3.5 text-gold-400 shrink-0" strokeWidth={2.2} />
                  <span className="truncate">
                    <span className="sr-only">{trip.destinations!.length} places: </span>
                    {trip.destinations!.map((d) => d.name).join(" → ")}
                  </span>
                </p>
              )}
            </div>
            <span className="pt-1">
              <Faces trip={trip} dark />
            </span>
          </div>

          {live ? (
            <div className="rounded-2xl bg-white/[0.08] p-4 space-y-4">
              {at?.stop ? (
                <>
                  <div>
                    <p className="flex flex-wrap items-center gap-2 t-label font-semibold text-white/80">
                      <span className="inline-flex items-center min-h-[22px] px-2 rounded-md bg-gold-400 text-ongold">{at.here ? "Here now" : `Next, ${fmtCountdown(at.nowMin, minutesOf(at.stop.time))}`}</span>
                      {at.here ? `Since ${fmtTime(at.stop.time)}` : fmtTime(at.stop.time)}
                    </p>
                    <p className="t-title mt-2 [overflow-wrap:anywhere]">{stopPlace(at.stop, en)}</p>
                    {stopNote(at.stop, en) && <p className="t-label text-white/80 mt-0.5 line-clamp-2">{stopNote(at.stop, en)}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canTick && (
                      <button
                        type="button"
                        onClick={() => {
                          const s = at.stop!;
                          void patchStop(trip, s.id, { done: true });
                          toast(`${stopPlace(s, en)} marked done`, { label: "Undo", run: () => void patchStopNow(trip.id, s.id, { done: false }) });
                        }}
                        aria-label={`Mark done: ${stopPlace(at.stop, en)}`}
                        className="press flex-1 min-h-12 px-3 rounded-xl bg-white text-hero t-body font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
                      >
                        <Icon name="check" className="w-[18px] h-[18px]" strokeWidth={2.6} />
                        Mark done
                      </button>
                    )}
                    <a
                      href={mapsPlaceUrl(at.stop)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press flex-1 min-h-12 px-3 rounded-xl bg-gold-400 text-ongold t-body font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <Icon name="navigate" className="w-[18px] h-[18px]" strokeWidth={2.4} />
                      Navigate
                    </a>
                  </div>
                </>
              ) : (
                <p className="t-body font-semibold">{at?.count ? "Today's plan is done. Rest well." : "Nothing planned today."}</p>
              )}
            </div>
          ) : (
            <div>
              <div className="flex justify-between t-label font-semibold text-white/80">
                <span>
                  {planned(trip)} of {trip.days.length} days planned
                </span>
                <span className="text-gold-400 font-semibold">{pct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/15 mt-2 overflow-hidden" aria-hidden>
                <div className="h-full rounded-full bg-gold-400 transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          {at?.tomorrow && (
            <p className="flex items-start gap-2 t-label font-semibold text-white/80">
              <Icon name="clock" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                Tomorrow, {fmtTime(at.tomorrow.time)}: {stopPlace(at.tomorrow, en)}
              </span>
            </p>
          )}

          <button type="button" onClick={() => open(trip)} className={cn("w-full min-h-12 rounded-2xl active:scale-[0.99] t-body font-semibold transition", live ? "bg-white/12 hover:bg-white/20 text-white" : "bg-white hover:bg-white/90 text-hero")}>
            {live ? "Open today's plan" : "See full plan"}
          </button>
        </div>
      </section>
    </div>
  );
}

/** A trip in Later or Memories: badge, name, countdown, dates and how much is planned. The whole card opens it. */
function TripRow({ trip, now, user, onEditBadge, onDates }: { trip: Trip; now: Date; user: AppUser; onEditBadge: (t: Trip) => void; onDates: (t: Trip) => void }) {
  const phase = tripPhase(trip, now);
  const owner = trip.ownerId === user.id;
  const pct = plannedPct(trip);
  return (
    <div className="space-y-2">
      <div className="relative bg-card rounded-card border border-line p-3.5 flex items-center gap-3.5 hover:bg-well/40 transition">
        <div className="relative shrink-0 z-10" data-trip-photo={trip.id}>
          <TripBadgeTile trip={trip} className="w-16 h-16 rounded-2xl" />
          {owner && (
            <button
              type="button"
              onClick={() => onEditBadge(trip)}
              aria-label={`Edit ${trip.name} badge`}
              className="absolute -bottom-2 -right-2 w-7 h-7 rounded-full bg-card border border-line text-ink flex items-center justify-center shadow-xs before:absolute before:-inset-2.5 before:content-['']"
            >
              <Icon name="pencil" className="w-3.5 h-3.5" strokeWidth={2.2} />
            </button>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <button type="button" onClick={() => open(trip)} aria-label={`Open ${trip.name}`} className="min-w-0 text-left t-body font-semibold text-ink line-clamp-2 break-words after:absolute after:inset-0 after:rounded-card after:content-['']">
              {trip.name}
            </button>
            {phase.phase === "upcoming" ? (
              <span className="px-2.5 py-0.5 rounded-full bg-gold-50 text-gold-800 t-label font-semibold shrink-0 whitespace-nowrap">
                {phase.inDays === 1 ? "Tomorrow" : `${phase.inDays} days`} ›
              </span>
            ) : phase.phase === "done" ? (
              <span className="px-2.5 py-0.5 rounded-full bg-well text-muted t-label font-semibold shrink-0">Done</span>
            ) : null}
          </div>
          <DatesPill trip={trip} onEdit={owner && phase.phase === "upcoming" ? () => onDates(trip) : undefined} />
          {phase.phase !== "done" && (
            // With its words beside it: a bare full bar read as something broken
            <div className="mt-2 flex items-center gap-2.5" role="img" aria-label={`${planned(trip)} of ${trip.days.length} days planned`}>
              <div className="flex-1 h-1.5 rounded-full bg-well overflow-hidden">
                <div className="h-full rounded-full bg-orbit-600" style={{ width: `${pct}%` }} />
              </div>
              <span aria-hidden className="t-caption font-medium text-muted tabular-nums shrink-0">
                {planned(trip)}/{trip.days.length} planned
              </span>
            </div>
          )}
        </div>
      </div>
      {owner && phase.phase !== "live" && <PendingBanner trip={trip} />}
    </div>
  );
}

function BadgeEditor({ trip, user, onClose }: { trip: Trip; user: AppUser; onClose: () => void }) {
  const photos = useCollection(trip.id, "photos");
  return <OrbitEditorSheet user={user} trip={trip} photos={photos.filter((p) => p.day !== null)} onClose={onClose} />;
}

/** The New trip form's dates to start from: the next long weekend. Nothing is saved until Create trip. */
function weekendDraft(now: Date): TripDraft {
  return { name: "", ...nextLongWeekend(now), icon: "compass", color: "indigo", datesHint: "Suggested dates: tap to change them.", hint: "Name the place you're going and Orbit finds its photo and things to see." };
}

/** Home with no trips. Most people already have a plan somewhere (a PDF, a chat): turning that into days and stops comes first. */
function EmptyHome({ busy, onImport, onBlank }: { busy: boolean; onImport: () => void; onBlank: () => void }) {
  return (
    <div className="bg-card rounded-3xl border border-line shadow-xs px-5 pt-6 pb-5 text-center">
      <HomeArt />
      <h2 className="mt-3 t-headline text-ink">Got a plan already?</h2>
      <p className="t-body text-muted mt-1.5 mx-auto max-w-[290px] text-balance">Add a PDF, a screenshot or a WhatsApp message. Orbit turns it into days and stops.</p>
      <div className="mt-5 space-y-2">
        <Button size="lg" full loading={busy} onClick={onImport}>
          <Icon name="download" className="w-[18px] h-[18px]" strokeWidth={2.2} />
          Import a plan
        </Button>
        <Button size="lg" variant="secondary" full disabled={busy} onClick={onBlank}>
          Start from scratch
        </Button>
      </div>
    </div>
  );
}

export function HubScreen({ user }: { user: AppUser }) {
  const [attempt, setAttempt] = useState(0);
  const mine = useMyTrips(user.id, attempt);
  const stuck = useStuck(mine === null, attempt);
  const { agency } = useAgencyState(user.id);
  // Trips this person runs as an agency live on the agency's own Home
  const trips = useMemo(() => (mine ? mine.filter((t) => !isAgencyOwner(t, user.id)) : mine), [mine, user.id]);
  const now = useNow(60_000);
  /** The New trip form: blank, or filled in from a suggestion */
  const [creating, setCreating] = useState<{ draft?: TripDraft } | null>(null);
  const [joining, setJoining] = useState(false);
  /** Making the trip that an imported plan goes into */
  const [importing, setImporting] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const entitlement = useEntitlement(paywall ? user.id : null);
  const [badgeFor, setBadgeFor] = useState<Trip | null>(null);
  const [menuFor, setMenuFor] = useState<Trip | null>(null);
  const [datesFor, setDatesFor] = useState<Trip | null>(null);
  const [migrateProgress, setMigrateProgress] = useState<string | null>(null);
  const [migratedOnce, setMigratedOnce] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const seenAt = useSyncExternalStore(subscribePrefs, () => getPrefs().notifSeenAt ?? 0, () => 0);
  const keepDemos = useSyncExternalStore(subscribePrefs, () => !!getPrefs().keepDemoTrips, () => true);
  // What was new when the sheet opened stays marked while it's open
  const [seenAtOpen, setSeenAtOpen] = useState(0);
  const waiting = useMyJoinRequests(user.id);
  const sorted = useMemo(() => sortTripsByPhase(trips ?? [], now), [trips, now]);
  const localPending = useMemo(() => (!migratedOnce && repo().kind === "firebase" ? localTripsForMigration(user.id) : []), [user.id, migratedOnce]);

  async function moveToCloud() {
    setMigrateProgress("Preparing local trips…");
    try {
      const count = await migrateLocalTripsToCloud(user, setMigrateProgress);
      setMigratedOnce(true);
      toast(count ? `Moved ${count} trip${count === 1 ? "" : "s"} to the cloud` : "All trips are already in the cloud");
    } catch (err) {
      toastError(`Cloud move failed: ${(err as Error).message}`);
    } finally {
      setMigrateProgress(null);
    }
  }

  async function importPlan() {
    setCreating(null);
    setImporting(true);
    try {
      await startImportTrip(user);
    } catch (err) {
      if (err instanceof PaymentRequired) setPaywall(true);
      else toastError((err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  const initials =
    user.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?";
  const firstName = user.name.split(/\s+/)[0] || "there";
  const live = sorted.filter((t) => tripPhase(t, now).phase === "live");
  const upcoming = sorted.filter((t) => tripPhase(t, now).phase === "upcoming");
  const past = sorted.filter((t) => tripPhase(t, now).phase === "done");
  const hero = live.length ? null : upcoming[0];
  const later = hero ? upcoming.slice(1) : upcoming;
  const empty = trips !== null && sorted.length === 0;
  // Notifications follow the trips that matter now: live ones and the next couple coming up
  const feedTrips = useMemo(() => {
    const cutoff = toISODate(addDays(now, -30));
    const recent = past.filter((t) => tripEndISO(t) >= cutoff).slice(0, 2);
    return [...live, ...upcoming.slice(0, 2), ...recent].slice(0, 5);
  }, [live, upcoming, past, now]);
  // The trip that has just ended: money, a video, the next one. During another trip it can wait.
  const wrapUp = !live.length ? past.find((t) => tripEndISO(t) >= toISODate(addDays(now, -30))) : undefined;
  const unread = activity.filter((a) => a.at > seenAt).length;

  return (
    <section className="flex-1 flex flex-col overflow-hidden bg-warmbg">
      <header className="px-6 pt-[calc(var(--safe-t)+1rem)] pb-2 flex items-center gap-3 shrink-0">
        <div className="flex-1 min-w-0">
          <p className="t-label font-semibold text-muted">
            {now.toLocaleDateString(undefined, {
              weekday: "long",
              day: "numeric",
              month: "short",
            })}
          </p>
          <h1 className="t-headline text-ink truncate">{/^hi$/i.test(firstName) ? `Hello ${firstName}` : `Hi ${firstName}`}</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setSeenAtOpen(seenAt);
            setNotifOpen(true);
            setPrefs({ notifSeenAt: Date.now() });
          }}
          aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
          className="relative w-12 h-12 rounded-full bg-card border border-line text-ink flex items-center justify-center shrink-0"
        >
          <Icon name="bell" className="w-5 h-5" strokeWidth={2} />
          {unread > 0 && <span className="absolute top-2.5 right-3 w-2.5 h-2.5 rounded-full bg-gold-400 ring-2 ring-card" />}
        </button>
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          aria-label={`Your profile (${user.name})${user.upiId ? ", UPI added" : ""}`}
          title={user.name}
          className="w-12 h-12 rounded-full bg-orbit-600 text-white t-body font-semibold flex items-center justify-center shrink-0"
        >
          {initials}
        </button>
      </header>

      <div className="flex-1 overflow-y-auto no-scrollbar px-6 pt-3 pb-6 space-y-6">
        {agency && (
          <button type="button" onClick={() => setHomeMode(user.id, "agency")} className="w-full min-h-16 px-3.5 py-2.5 rounded-2xl bg-card border border-line flex items-center gap-3 text-left">
            <AgencyLogo name={agency.name} logo={agency.logo} className="w-10 h-10 t-label font-semibold" />
            <span className="flex-1 min-w-0">
              <span className="block t-body font-semibold text-ink truncate">{agency.name}</span>
              <span className="block t-label text-muted">Open your agency&apos;s trips</span>
            </span>
            <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
          </button>
        )}
        {localPending.length > 0 && (
          <div className="bg-card rounded-2xl p-4 border border-orbit-200 space-y-3">
            <div>
              <h3 className="t-title text-ink">Move my trips to the cloud</h3>
              <p className="t-label text-muted mt-0.5">
                {localPending.length} local trip
                {localPending.length === 1 ? "" : "s"} found on this phone. Upload them once so they sync across your devices.
              </p>
            </div>
            <button type="button" onClick={moveToCloud} disabled={!!migrateProgress} className={buttonCls({ variant: "primary", size: "lg", full: true })}>
              {migrateProgress ?? `Move ${localPending.length} trip${localPending.length === 1 ? "" : "s"} to the cloud`}
            </button>
          </div>
        )}

        {!keepDemos && trips && <DemoTripsCard trips={trips} uid={user.id} />}

        {waiting.length > 0 && (
          <div className="space-y-2">
            <h3 className="t-label font-semibold text-muted">Waiting for approval</h3>
            {waiting.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setOutcome({ kind: "requested", tripId: t.id })}
                className="w-full text-left bg-gold-50 rounded-2xl p-4 border border-gold-200 flex items-center justify-between gap-2"
              >
                <span className="min-w-0">
                  <span className="block t-body font-semibold text-ink truncate">{t.name}</span>
                  <span className="block t-label text-muted">
                    {fmtTripRange(t)} · Admin: {t.members.find((m) => m.role === "owner")?.name ?? "—"}
                  </span>
                </span>
                <span className="t-label font-semibold text-gold-800 shrink-0 inline-flex items-center gap-1">
                  <Icon name="lock" className="w-3.5 h-3.5" />
                  Pending
                </span>
              </button>
            ))}
          </div>
        )}

        {trips === null && stuck ? (
          <Unreachable title="Can't reach your trips" onRetry={() => setAttempt((n) => n + 1)} />
        ) : trips === null ? (
          <div className="space-y-4">
            {[0, 1].map((i) => (
              <div key={i} className="h-32 rounded-3xl bg-card border border-line animate-pulse" />
            ))}
          </div>
        ) : empty ? (
          <EmptyHome busy={importing} onImport={() => void importPlan()} onBlank={() => setCreating({ draft: weekendDraft(now) })} />
        ) : (
          <>
            {live.map((t) => (
              <HeroCard key={t.id} trip={t} now={now} user={user} onMenu={() => setMenuFor(t)} onDates={() => setDatesFor(t)} />
            ))}
            {wrapUp && <WrapUpCard key={wrapUp.id} trip={wrapUp} user={user} onNext={(draft) => setCreating({ draft })} />}
            {hero && <HeroCard trip={hero} now={now} user={user} onMenu={() => setMenuFor(hero)} onDates={() => setDatesFor(hero)} />}
            {later.length > 0 && (
              <section className="space-y-2.5" aria-label={live.length ? "Coming up" : "Later"}>
                <div className="flex items-baseline justify-between px-0.5">
                  <h3 className="t-title text-ink">{live.length ? "Coming up" : "Later"}</h3>
                  <span className="t-label text-muted">{later.length} upcoming</span>
                </div>
                {later.map((t) => (
                  <TripRow key={t.id} trip={t} now={now} user={user} onEditBadge={setBadgeFor} onDates={setDatesFor} />
                ))}
              </section>
            )}
            {past.length > 0 && (
              <section className="space-y-2.5" aria-label="Memories">
                <h3 className="t-title text-ink px-0.5">Memories</h3>
                {past.map((t) => (
                  <TripRow key={t.id} trip={t} now={now} user={user} onEditBadge={setBadgeFor} onDates={setDatesFor} />
                ))}
              </section>
            )}
          </>
        )}
      </div>

      <div className="shrink-0 px-6 pt-2 pb-[max(1.5rem,var(--safe-b))] flex gap-2">
        {/* With no trips yet, the card above has both ways to start one */}
        {!empty && (
          <button type="button" onClick={() => setCreating({})} className="flex-1 min-h-14 rounded-2xl bg-orbit-600 text-white t-body font-semibold flex items-center justify-center gap-2">
            <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={2.6} />
            New trip
          </button>
        )}
        <button type="button" onClick={() => setJoining(true)} className="flex-1 min-h-14 rounded-2xl bg-card border border-line hover:border-orbit-400 text-ink t-body font-semibold shadow-xs transition">
          Join with code
        </button>
      </div>

      {creating && <OrbitEditorSheet user={user} draft={creating.draft} onImport={creating.draft ? undefined : () => void importPlan()} onClose={() => setCreating(null)} />}
      {paywall && (
        <PaywallSheet
          user={user}
          reason="new-trip"
          entitlement={entitlement}
          onClose={() => setPaywall(false)}
          onDone={() => {
            setPaywall(false);
            void importPlan();
          }}
        />
      )}
      {joining && <JoinOrbitSheet user={user} onClose={() => setJoining(false)} />}
      {badgeFor && <BadgeEditor trip={badgeFor} user={user} onClose={() => setBadgeFor(null)} />}
      {menuFor && <CardMenu trip={menuFor} user={user} onClose={() => setMenuFor(null)} onBadge={() => setBadgeFor(menuFor)} />}
      {datesFor && <DatesEditor trip={datesFor} onClose={() => setDatesFor(null)} />}
      {profileOpen && <ProfileSheet user={user} onClose={() => setProfileOpen(false)} />}
      {notifOpen && <NotificationsSheet items={activity} userId={user.id} seenAt={seenAtOpen} onClose={() => setNotifOpen(false)} />}
      <ActivityFeeds trips={feedTrips} userId={user.id} onChange={setActivity} />
    </section>
  );
}
