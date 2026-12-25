"use client";

import { fmtMonthDay } from "@/lib/dates";
import { useBlobUrl, useOnline, useWaitingPhotos } from "@/lib/hooks";
import { openUnlock } from "@/lib/paywall";
import { dropWaiting } from "@/lib/photos";
import { photosKeptUntil, tripHasPro, tripLimits } from "@/lib/plans";
import type { Photo, Trip } from "@/lib/types";
import { Button } from "../../ui/Button";
import { confirmAction } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";

const DAY = 86_400_000;

/** "12 of 30 photos shared", or just the count on a trip with no limit */
export function albumLine(trip: Trip, shared: number): string {
  const limits = tripLimits(trip);
  // Pro's limit is across all the person's trips: not a number for this one
  if (!limits || (trip.plan === "pro" && tripHasPro(trip))) return `${shared} photo${shared === 1 ? "" : "s"} shared`;
  return `${shared} of ${limits.photos} photos shared`;
}

const dayLabel = (ms: number) => `${fmtMonthDay(new Date(ms))} ${new Date(ms).getFullYear()}`;

/** How full the album is and how long it stays online. */
export function AlbumStatus() {
  const { trip, photos } = useTripData();
  const limits = tripLimits(trip);
  if (!limits) return null;
  const until = photosKeptUntil(trip);
  const pro = trip.plan === "pro" && tripHasPro(trip);
  const free = !tripHasPro(trip);
  const left = until ? Math.ceil((until - Date.now()) / DAY) : null;
  const gone = !!trip.photosGone;
  const soon = !gone && left !== null && left <= 30;
  const pct = Math.min(100, Math.round((photos.length / limits.photos) * 100));
  return (
    <div className="rounded-2xl bg-card border border-line px-3.5 py-3 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="t-label font-semibold text-ink">{albumLine(trip, photos.length)}</p>
          <p className={cn("t-caption", soon ? "font-semibold text-danger" : "text-muted")}>
            {gone ? `Online copies were removed on ${dayLabel(trip.photosGone!)}. Photos saved on this phone are still here.` : pro ? "Kept online while Pro runs, and 90 days after" : !until ? "Kept online after the trip ends" : left! <= 0 ? "Online copies can be removed any day now. Download what you want to keep." : soon ? `Online for ${left} more day${left === 1 ? "" : "s"}. Download what you want to keep.` : `Kept online until ${dayLabel(until)}`}
          </p>
        </div>
        {free && !gone && (
          <button type="button" onClick={() => openUnlock(trip.id, "photos")} className="press shrink-0 min-h-11 px-4 rounded-full bg-gold-50 text-gold-800 t-label font-semibold">
            Get more
          </button>
        )}
      </div>
      {!pro && (
        <div className="h-1.5 rounded-full bg-well overflow-hidden" aria-hidden>
          <div className={cn("h-full rounded-full", pct >= 100 ? "bg-gold-400" : "bg-orbit-600")} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

function Thumb({ photo }: { photo: Photo }) {
  const url = useBlobUrl(photo.thumbKey);
  return (
    <button
      type="button"
      aria-label={`${photo.fileName}, only on your phone. Remove it from Orbit`}
      onClick={async () => {
        if (await confirmAction({ title: "Remove this photo from Orbit?", message: "The group hasn't seen it yet. It stays in your gallery.", confirmLabel: "Remove", danger: true })) await dropWaiting([photo]);
      }}
      className="press relative shrink-0 w-14 h-14 rounded-xl overflow-hidden bg-well"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" className="w-full h-full object-cover opacity-70" />}
      <span className="absolute right-1 bottom-1 w-5 h-5 rounded-full bg-card text-muted flex items-center justify-center" aria-hidden>
        <Icon name="upload" className="w-3 h-3" />
      </span>
    </button>
  );
}

/** Photos added here that the group can't see yet, and what would share them. */
export function WaitingCard() {
  const { trip } = useTripData();
  const list = useWaitingPhotos(trip.id);
  const online = useOnline();
  // A moment on the list is normal while photos are being added
  const stuck = list.filter((p) => p.waiting !== "signal" || !online);
  if (!stuck.length) return null;
  const why = stuck.some((p) => p.waiting === "people") ? "people" : stuck.some((p) => p.waiting === "photos") ? "photos" : "signal";
  const limits = tripLimits(trip);
  const one = stuck.length === 1;
  const canUnlock = why === "people" ? !trip.big : why === "photos" && !tripHasPro(trip);
  return (
    <section aria-label="Only on your phone" className="rounded-2xl bg-card border border-line p-3.5 space-y-3">
      <div>
        <p className="t-label font-semibold text-ink">
          {stuck.length} photo{one ? " is" : "s are"} only on your phone
        </p>
        <p className="t-caption text-muted">
          {why === "signal"
            ? "The group sees them when you're back online."
            : why === "people"
              ? `This trip has ${trip.memberUserIds.length} people. Sharing more photos needs a ${limits && limits.people > 15 ? "smaller group" : "Big Group Pass"}.`
              : canUnlock
                ? `This trip has shared its ${limits?.photos ?? ""} free photos. Unlock it and ${one ? "this one uploads" : "these upload"} by ${one ? "itself" : "themselves"}.`
                : `This trip is full${limits ? ` at ${limits.photos} photos` : ""}. Delete some to make room.`}
        </p>
      </div>
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {stuck.slice(0, 20).map((p) => (
          <Thumb key={p.id} photo={p} />
        ))}
        {stuck.length > 20 && <span className="shrink-0 px-2 t-label font-semibold text-muted">+{stuck.length - 20}</span>}
      </div>
      {canUnlock && (
        <Button variant="accent" full onClick={() => openUnlock(trip.id, why === "people" ? "people" : "photos")}>
          Unlock for the whole group
        </Button>
      )}
    </section>
  );
}
