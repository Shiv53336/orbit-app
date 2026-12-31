"use client";

import { useEffect, useState } from "react";
import { photoSays, type PhotoTurn } from "@/lib/album";
import { fmtMonthDay } from "@/lib/dates";
import { useBlobUrl, useBlobUrlState, useMissingFiles, useOnline, usePendingPhotos, useWaitingPhotos } from "@/lib/hooks";
import { doneAdding } from "@/lib/inbox";
import { openUnlock } from "@/lib/paywall";
import { takenWall, takenWords } from "@/lib/photoDay";
import { dismissQueue, dropWaiting, setQueuePaused, useLostPhotos, useUploadQueue } from "@/lib/photos";
import { photosKeptUntil, photoStop, tripHasPro, tripLimits } from "@/lib/plans";
import { repo } from "@/lib/repo";
import type { Photo, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { confirmAction } from "../../ui/Confirm";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { SheetTitle } from "../info/rows";
import { useTripData } from "../TripContext";
import { PhotoThumb } from "./PlaceTiles";

const DAY = 86_400_000;

export const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** "IMG_1.HEIC, IMG_2.HEIC and 3 more" */
export const someNames = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

/** Why the next photo would stay on this phone, in words for before it is picked, and whether unlocking the trip helps. Null while there is room. */
export function noRoom(trip: Trip, shared: number): { line: string; unlock: "people" | "photos" | null } | null {
  const stop = photoStop(trip, shared);
  const limits = tripLimits(trip);
  if (!stop || !limits) return null;
  if (stop === "people") return { line: `This trip has ${trip.memberUserIds.length} people, more than it can share photos between. New ones stay only on your phone.`, unlock: trip.big ? null : "people" };
  const free = !tripHasPro(trip);
  return { line: `The album is full: ${limits.photos} of ${limits.photos} ${free ? "free " : ""}photos. New ones stay only on your phone until there's room.`, unlock: free ? "photos" : null };
}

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
  const { trip, photos, photoCount } = useTripData();
  const s = albumState(trip, photoCount, Date.now());
  if (!s) return null;
  const hidden = photoCount - photos.length;
  return (
    <section aria-label="Room in the album" className="ph-roll pp-card">
      <div>
        <b>{s.pro ? many(photoCount, "photo") : `${photoCount} of ${s.limits.photos} ${s.free ? "free " : ""}photos`}</b>
        {!s.pro && (
          <span className="ph-bar" aria-hidden>
            <i style={{ transform: `scaleX(${Math.min(1, photoCount / s.limits.photos)})` }} />
          </span>
        )}
        <small className={cn(!s.pro && "pt-1.5", (s.soon || s.gone) && "ph-warn")}>{s.line}</small>
        {s.full && !s.gone && <small>It&apos;s full: new photos stay only on the phone of whoever adds them.</small>}
        {hidden > 0 && <small>{hidden === 1 ? "1 of them is" : `${hidden} of them are`} from people you hid.</small>}
      </div>
      {s.free && !s.gone && (
        <button type="button" onClick={() => openUnlock(trip.id, "photos")} className="ph-link -mr-2">
          Get more
        </button>
      )}
    </section>
  );
}

/** Its number in a row of photos without a day, and the date and time that are in it */
function turnOf(p: Photo, i: number, of: number, trip: Trip): PhotoTurn {
  const wall = takenWall(p, trip);
  return { n: i + 1, of, time: wall ? takenWords(wall, trip) : undefined };
}

function WaitingThumb({ photo, turn, onOpen }: { photo: Photo; turn: { i: number; of: number }; onOpen: () => void }) {
  const url = useBlobUrl(photo.thumbKey);
  const { trip, me } = useTripData();
  return (
    <button type="button" aria-label={`${photoSays(photo, "", trip.members, me.id, turnOf(photo, turn.i, turn.of, trip))}, only on your phone. Look at it`} onClick={onOpen}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" className="opacity-70" />}
      <span className="absolute right-1 bottom-1 w-5 h-5 rounded-full bg-card text-muted flex items-center justify-center" aria-hidden>
        <Icon name="device" className="w-3 h-3" />
      </span>
    </button>
  );
}

/** A photo that only this phone has, as big as the sheet allows. Taking it out of Orbit is a choice here, not what a tap on it does. */
function WaitingSheet({ photo, onClose }: { photo: Photo; onClose: () => void }) {
  const { url, missing } = useBlobUrlState(photo.blobKey);
  return (
    <Sheet open onClose={onClose} title={<SheetTitle sub="The group hasn't seen it yet">Only on your phone</SheetTitle>}>
      <div className="ph-wait" style={{ aspectRatio: photo.width > 0 && photo.height > 0 ? `${photo.width} / ${photo.height}` : "1" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt={photo.caption || "The photo that waits on your phone"} draggable={false} />}
        {missing && <p>This photo can&apos;t be opened any more.</p>}
      </div>
      <PaperButton
        icon="trash"
        className="in-full"
        onClick={async () => {
          if (!(await confirmAction({ title: "Remove this photo from Orbit?", message: "The group hasn't seen it yet. It stays in your gallery.", confirmLabel: "Remove", danger: true }))) return;
          onClose();
          await dropWaiting([photo]);
        }}
      >
        Remove from Orbit
      </PaperButton>
    </Sheet>
  );
}

/** A moment on the list is normal while photos are being added */
const stuckOf = (list: Photo[], online: boolean) => list.filter((p) => p.waiting !== "signal" || !online);

/** Photos added here that the group can't see yet, and what would share them. */
export function WaitingCard() {
  const { trip } = useTripData();
  const list = useWaitingPhotos(trip.id);
  const online = useOnline();
  const [open, setOpen] = useState<Photo | null>(null);
  const stuck = stuckOf(list, online);
  if (!stuck.length) return null;
  const why = stuck.some((p) => p.waiting === "people") ? "people" : stuck.some((p) => p.waiting === "photos") ? "photos" : "signal";
  const limits = tripLimits(trip);
  const one = stuck.length === 1;
  const canUnlock = why === "people" ? !trip.big : why === "photos" && !tripHasPro(trip);
  return (
    <section aria-label="Only on your phone" data-only-here className="ph-say ph-say-gold pp-card">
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
        {stuck.slice(0, 20).map((p, i) => (
          <WaitingThumb key={p.id} photo={p} turn={{ i, of: stuck.length }} onOpen={() => setOpen(p)} />
        ))}
        {stuck.length > 20 && <span className="shrink-0 self-center px-2 t-body font-semibold text-muted">+{stuck.length - 20}</span>}
      </div>
      {canUnlock && (
        <PaperButton tone="navy" onClick={() => openUnlock(trip.id, why === "people" ? "people" : "photos")}>
          Unlock for the whole group
        </PaperButton>
      )}
      {open && <WaitingSheet photo={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Photos being read and sorted now, with Pause. When the batch is in, a note says how it went and offers to show them. */
export function QueueCard({ onSee }: { onSee: (ids: string[]) => void }) {
  const { trip } = useTripData();
  const q = useUploadQueue(trip.id);
  useEffect(() => {
    if (!q.finished) return;
    const { ids, failed, noRoom: here, untagged } = q.finished;
    if (ids.length)
      toast(`Added ${many(ids.length, "photo")}${here ? `, ${here === ids.length ? "" : `${here} `}only on your phone` : ""}${untagged ? `. ${untagged} need${untagged === 1 ? "s" : ""} a day` : ""}`, { label: "See them", run: () => onSee(ids) });
    // Files that couldn't be read stay on the card, by name, until it is closed
    if (failed.length) return;
    const t = setTimeout(() => dismissQueue(trip.id), 2500);
    return () => clearTimeout(t);
    // The way to show them may be a new function each time; the note goes out once per batch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.finished, trip.id]);
  if (q.total === 0) return null;
  const done = !!q.finished;
  const bad = q.failed.length;
  const added = q.done - bad;
  return (
    <section aria-label="Adding photos" className={cn("ph-say pp-card", done && bad > 0 && "ph-say-gold")}>
      <div className="ph-say-row">
        <div role="status">
          <b>{done ? (added ? `${added} of ${q.total} added` : bad === 1 ? "This photo couldn't be added" : "None of these could be added") : q.paused ? `Paused, ${q.done} of ${q.total}` : `Adding ${Math.min(q.done + 1, q.total)} of ${q.total}`}</b>
          <p>
            {done
              ? bad
                ? `Couldn't read ${someNames(q.failed)}. JPEG and PNG photos always work.`
                : q.untagged === added
                  ? `${added === 1 ? "It needs" : "They need"} a day`
                  : "Sorted into days and stops"
              : q.paused
                ? "The rest wait on this phone until you tap Resume"
                : q.resumed
                  ? "Left over from last time, when Orbit was closed"
                  : "Sorting into days and stops"}
          </p>
        </div>
        {!done && (
          <button type="button" onClick={() => setQueuePaused(trip.id, !q.paused)} className="ph-link -mr-2">
            {q.paused ? "Resume" : "Pause"}
          </button>
        )}
        {done && bad > 0 && (
          <button type="button" onClick={() => dismissQueue(trip.id)} className="ph-link -mr-2">
            OK
          </button>
        )}
      </div>
      {!(done && bad) && (
        <span className="ph-bar" aria-hidden>
          <i style={{ transform: `scaleX(${Math.max(0.05, q.done / q.total)})` }} />
        </span>
      )}
    </section>
  );
}

/** Photos that were picked, and gone when Orbit was closed before it had copied them. Said until they are picked again or let go. */
export function LostCard({ onAgain }: { onAgain: () => void }) {
  const { trip } = useTripData();
  const lost = useLostPhotos(trip.id);
  if (!lost.length) return null;
  const one = lost.length === 1;
  return (
    <section aria-label="Photos that weren't added" className="ph-say ph-say-gold pp-card">
      <b>
        {many(lost.length, "photo")} {one ? "wasn't" : "weren't"} added
      </b>
      <p>
        Orbit was closed before it could keep {someNames(lost.map((a) => a.name || "a photo"))}. {one ? "It's" : "They're"} still in your gallery.
      </p>
      <div className="pp-acts">
        <PaperButton tone="navy" onClick={onAgain}>
          Choose {one ? "it" : "them"} again
        </PaperButton>
        <PaperButton onClick={() => doneAdding(lost.map((a) => a.id))}>Leave {one ? "it" : "them"} out</PaperButton>
      </div>
    </section>
  );
}

/** With no signal, why some pictures are empty. They fill in by themselves (lib/hooks.ts). */
export function SignalNote() {
  const online = useOnline();
  const missing = useMissingFiles();
  if (online || !missing) return null;
  return (
    <section aria-label="Photos that need signal" className="ph-say pp-card">
      <b>Some photos aren&apos;t on this phone yet</b>
      <p>They show by themselves once you&apos;re back online.</p>
    </section>
  );
}

/** This trip's photos that are saved here but haven't reached the group's phones yet. Nothing about other files: a private paper is on its way to nobody else. */
export function CloudNote() {
  const { trip } = useTripData();
  const pending = usePendingPhotos(trip.id);
  const online = useOnline();
  const others = stuckOf(useWaitingPhotos(trip.id), online).length > 0;
  if (!pending.count) return null;
  const moving = pending.count - pending.held;
  if (!online || moving)
    return (
      <section aria-label="Sharing photos" className="ph-say pp-card">
        <b>{online ? `Sharing ${many(moving, "photo")} with the group` : `${many(pending.count, "photo")} waiting for signal`}</b>
        <p>{online ? "You can keep using Orbit." : "The group gets them when you're back online."}</p>
      </section>
    );
  return (
    <section aria-label="Originals waiting for Wi-Fi" className="ph-say ph-say-row pp-card">
      <div>
        {/* Beside the card that says some are only on this phone, "everyone can see your photos" was untrue */}
        <b>{others ? "The group has your other photos" : "Everyone can see your photos"}</b>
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
  const { trip, me } = useTripData();
  if (!photos.length) return null;
  return (
    <section aria-label="Photos that need a day" data-needs-day className="ph-say ph-say-gold pp-card">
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
        {photos.map((p, i) => (
          <button key={p.id} type="button" onClick={() => onTap(p)} data-photo-id={p.id} aria-pressed={picked?.(p)} aria-label={`${photoSays(p, "", trip.members, me.id, turnOf(p, i, photos.length, trip))}. ${picked ? "Select" : "Look at it and pick a day"}`}>
            <PhotoThumb photo={p} />
          </button>
        ))}
      </div>
    </section>
  );
}
