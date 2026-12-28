"use client";

import { useEffect } from "react";
import { fmtMonthDay } from "@/lib/dates";
import { useBlobUrl, useOnline, usePendingUploads, useWaitingPhotos } from "@/lib/hooks";
import { openUnlock } from "@/lib/paywall";
import { dismissQueue, dropWaiting, setQueuePaused, useUploadQueue } from "@/lib/photos";
import { photosKeptUntil, tripHasPro, tripLimits } from "@/lib/plans";
import { repo } from "@/lib/repo";
import type { Photo, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { confirmAction } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { toast } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";
import { PhotoThumb } from "./PlaceTiles";

const DAY = 86_400_000;

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** "12 of 30 photos shared", or just the count on a trip with no limit */
export function albumLine(trip: Trip, shared: number): string {
  const limits = tripLimits(trip);
  // Pro's limit is across all the person's trips: not a number for this one
  if (!limits || (trip.plan === "pro" && tripHasPro(trip))) return `${many(shared, "photo")} shared`;
  return `${shared} of ${limits.photos} photos shared`;
}

const dayLabel = (ms: number) => `${fmtMonthDay(new Date(ms))} ${new Date(ms).getFullYear()}`;

/** What the album's own card says. `urgent`: photos are about to go, are gone, or there is no room left. */
function albumState(trip: Trip, shared: number, now: number) {
  const limits = tripLimits(trip);
  if (!limits) return null;
  const until = photosKeptUntil(trip);
  const pro = trip.plan === "pro" && tripHasPro(trip);
  const free = !tripHasPro(trip);
  const left = until ? Math.ceil((until - now) / DAY) : null;
  const gone = !!trip.photosGone;
  const soon = !gone && left !== null && left <= 30;
  const full = !pro && shared >= limits.photos;
  const line = gone
    ? `Online copies were removed on ${dayLabel(trip.photosGone!)}. Photos saved on this phone are still here.`
    : pro
      ? "Kept online while Pro runs, and 90 days after"
      : !until
        ? "Kept online after the trip ends"
        : left! <= 0
          ? "Online copies can be removed any day now. Save what you want to keep."
          : soon
            ? `Online for ${many(left!, "more day")}. Save what you want to keep.`
            : `Kept online until ${dayLabel(until)}`;
  return { limits, pro, free, gone, soon, full, line, urgent: gone || soon || full };
}

/** True when the album's card should stand above the photos instead of after them */
export function albumUrgent(trip: Trip, shared: number, now = Date.now()): boolean {
  return !!albumState(trip, shared, now)?.urgent;
}

/** How full the album is and how long it stays online. */
export function AlbumStatus() {
  const { trip, photos } = useTripData();
  const s = albumState(trip, photos.length, Date.now());
  if (!s) return null;
  return (
    <section aria-label="Room in the album" className="ph-roll pp-card">
      <div>
        <b>{s.pro ? many(photos.length, "photo") : `${photos.length} of ${s.limits.photos} ${s.free ? "free " : ""}photos`}</b>
        {!s.pro && (
          <span className="ph-bar" aria-hidden>
            <i style={{ transform: `scaleX(${Math.min(1, photos.length / s.limits.photos)})` }} />
          </span>
        )}
        <small className={cn(!s.pro && "pt-1.5", (s.soon || s.gone) && "ph-warn")}>{s.line}</small>
      </div>
      {s.free && !s.gone && (
        <button type="button" onClick={() => openUnlock(trip.id, "photos")} className="ph-link -mr-2">
          Get more
        </button>
      )}
    </section>
  );
}

function WaitingThumb({ photo }: { photo: Photo }) {
  const url = useBlobUrl(photo.thumbKey);
  return (
    <button
      type="button"
      aria-label={`${photo.fileName}, only on your phone. Remove it from Orbit`}
      onClick={async () => {
        if (await confirmAction({ title: "Remove this photo from Orbit?", message: "The group hasn't seen it yet. It stays in your gallery.", confirmLabel: "Remove", danger: true })) await dropWaiting([photo]);
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" className="opacity-70" />}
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
    <section aria-label="Only on your phone" className="ph-say ph-say-gold pp-card">
      <b>
        {many(stuck.length, "photo")} {one ? "is" : "are"} only on your phone
      </b>
      <p>
        {why === "signal"
          ? "The group sees them when you're back online."
          : why === "people"
            ? `This trip has ${trip.memberUserIds.length} people. Sharing more photos needs a ${limits && limits.people > 15 ? "smaller group" : "Big Group Pass"}.`
            : canUnlock
              ? `This trip has shared its ${limits?.photos ?? ""} free photos. Unlock it and ${one ? "this one uploads" : "these upload"} by ${one ? "itself" : "themselves"}.`
              : `This trip is full${limits ? ` at ${limits.photos} photos` : ""}. Delete some to make room.`}
      </p>
      <div className="ph-strip-s">
        {stuck.slice(0, 20).map((p) => (
          <WaitingThumb key={p.id} photo={p} />
        ))}
        {stuck.length > 20 && <span className="shrink-0 self-center px-2 t-body font-semibold text-muted">+{stuck.length - 20}</span>}
      </div>
      {canUnlock && (
        <PaperButton tone="navy" onClick={() => openUnlock(trip.id, why === "people" ? "people" : "photos")}>
          Unlock for the whole group
        </PaperButton>
      )}
    </section>
  );
}

/** Photos being read and sorted now, with Pause. When the batch is in, a note says how it went and offers to show them. */
export function QueueCard({ onSee }: { onSee: () => void }) {
  const { trip } = useTripData();
  const q = useUploadQueue();
  useEffect(() => {
    if (!q.finished) return;
    const s = q.finished;
    if (s.added)
      toast(`Added ${many(s.added, "photo")}${s.noRoom ? `, ${s.noRoom} only on your phone` : ""}${s.untagged ? `. ${s.untagged} need${s.untagged === 1 ? "s" : ""} a day` : ""}${s.failed ? `. ${many(s.failed, "file")} couldn't be read` : ""}`, { label: "See them", run: onSee });
    else toast(`Couldn't read ${many(s.failed, "file")}. Try JPEG or PNG photos.`);
    const t = setTimeout(dismissQueue, 2500);
    return () => clearTimeout(t);
    // The way to show them may be a new function each time; the note goes out once per batch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.finished]);
  if (q.tripId !== trip.id || q.total === 0) return null;
  const done = !!q.finished;
  return (
    <section aria-label="Adding photos" className="ph-say pp-card">
      <div className="ph-say-row">
        <div role="status">
          <b>{done ? `${q.done - q.failed} of ${q.total} added` : q.paused ? `Paused, ${q.done} of ${q.total}` : `Adding ${Math.min(q.done + 1, q.total)} of ${q.total}`}</b>
          <p>{done ? "Sorted into days and stops" : "Sorting into days and stops"}</p>
        </div>
        {!done && (
          <button type="button" onClick={() => setQueuePaused(!q.paused)} className="ph-link -mr-2">
            {q.paused ? "Resume" : "Pause"}
          </button>
        )}
      </div>
      <span className="ph-bar" aria-hidden>
        <i style={{ transform: `scaleX(${Math.max(0.05, q.done / q.total)})` }} />
      </span>
    </section>
  );
}

/** Files that are saved here but haven't reached the group's phones yet. */
export function CloudNote() {
  const pending = usePendingUploads();
  const online = useOnline();
  if (!pending.count) return null;
  const moving = pending.count - pending.held;
  if (!online || moving)
    return (
      <section aria-label="Sharing photos" className="ph-say pp-card">
        <b>{online ? `Sharing ${many(moving, "file")} with the group` : `${many(pending.count, "file")} waiting for signal`}</b>
        <p>{online ? "You can keep using Orbit." : "The group gets them when you're back online."}</p>
      </section>
    );
  return (
    <section aria-label="Originals waiting for Wi-Fi" className="ph-say ph-say-row pp-card">
      <div>
        <b>Everyone can see your photos</b>
        <p>{many(pending.held, "original")} will upload on Wi-Fi.</p>
      </div>
      <button type="button" onClick={() => repo().sendHeld()} className="ph-link -mr-2">
        Send now
      </button>
    </section>
  );
}

/** Photos with no date, or taken outside the trip: they need a day before they can go in the album. */
export function NeedsDay({ photos, picked, onTap, onAll }: { photos: Photo[]; /** In select mode, whether a photo is picked */ picked?: (p: Photo) => boolean; onTap: (p: Photo) => void; onAll: () => void }) {
  if (!photos.length) return null;
  return (
    <section aria-label="Photos that need a day" className="ph-say ph-say-gold pp-card">
      <div className="ph-say-row">
        <div>
          <b>
            {many(photos.length, "photo")} need{photos.length === 1 ? "s" : ""} a day
          </b>
          <p>No date in the photo, or taken outside the trip dates.</p>
        </div>
        <button type="button" onClick={onAll} className="pp-quiet shrink-0">
          {photos.length > 1 ? "Pick for all" : "Pick a day"}
        </button>
      </div>
      <div className="ph-strip-s">
        {photos.map((p) => (
          <button key={p.id} type="button" onClick={() => onTap(p)} aria-pressed={picked?.(p)} aria-label={`${p.caption || p.fileName}. ${picked ? "Select" : "Pick a day"}`}>
            <PhotoThumb photo={p} />
          </button>
        ))}
      </div>
    </section>
  );
}
