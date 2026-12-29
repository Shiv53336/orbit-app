"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { photoSays, printRatio } from "@/lib/album";
import { dayDate, dayForTimestamp, fmtWeekdayMonthDay } from "@/lib/dates";
import { useBlobUrlState } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { greetName } from "@/lib/names";
import { takenWall, takenWords } from "@/lib/photoDay";
import { toggleFavorite } from "@/lib/photos";
import { stopPlace, usePlanEnglish } from "@/lib/planText";
import { repo } from "@/lib/repo";
import type { Member, Photo } from "@/lib/types";
import { mayDeletePhoto } from "@/lib/whose";
import { PaperButton, RoundButton } from "../../paper";
import { ReportSheet } from "../../safety/ReportSheet";
import { Icon } from "../../ui/Icon";
import { Overlay, Sheet, useEscape } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import { useOverlayStatusIcons } from "../../ui/statusIcons";
import { Face, OptRow, SheetTitle, useOverPage } from "../info/rows";
import { useStopIndex } from "../parts";
import { useTripData } from "../TripContext";
import { many } from "./AlbumStatus";
import { coverChanged, photoCover } from "./cover";
import { removePhotos } from "./takeOut";
import { useZoom } from "./useZoom";

/** One photo in the strip, in its own shape: the small copy first, the full one over it when it is here. */
function Slide({ photo, says }: { photo: Photo; says: string }) {
  const full = useBlobUrlState(photo.blobKey);
  const thumb = useBlobUrlState(photo.thumbKey);
  // The real shape, however long or tall: only the album holds the odd ones back
  const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : printRatio(photo);
  return (
    <div className="ph-slide-in">
      <div data-zoom={photo.id} className="ph-full" style={{ "--a": ratio } as CSSProperties}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {thumb.url && !full.url && <img src={thumb.url} alt={says} draggable={false} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {full.url && <img src={full.url} alt={says} draggable={false} style={thumb.url ? { backgroundImage: `url(${thumb.url})`, backgroundSize: "100% 100%" } : undefined} />}
        {full.missing && thumb.missing && <p>This photo isn&apos;t on this phone. It shows by itself once it can be fetched.</p>}
      </div>
    </div>
  );
}

/** "Loved by Asha, Rahul and 2 others" */
function lovedLine(photo: Photo, members: Member[], userId: string): string {
  const ids = photo.favBy ?? [];
  if (!ids.length) return "";
  const names = [...ids].sort((a, b) => Number(b === userId) - Number(a === userId)).map((u) => (u === userId ? "you" : greetName(members.find((m) => m.userId === u)?.name ?? "a former member")));
  if (names.length <= 2) return `Loved by ${names.join(" and ")}`;
  return `Loved by ${names.slice(0, 2).join(", ")} and ${many(names.length - 2, "other")}`;
}

/**
 * One photo at a time, over everything. Swipe or use the arrows for the next one; pinch or double tap to zoom. Who took
 * it, when and where is under it; tapping the words changes them. Love, Share, Save and Delete are here, the rest in More.
 */
export function Viewer({ startId, list, onShow, onClose, placeOf, onMove, onShare, onSave }: { startId: string; list: string[]; /** Where a photo was taken, in a few words, or nothing */ placeOf: (p: Photo) => string; /** The photo on show changed */ onShow: (id: string) => void; onClose: () => void; onMove: (id: string) => void; onShare: (p: Photo) => void; onSave: (p: Photo) => void }) {
  const { trip, photos, user, me, isOwner } = useTripData();
  const [en] = usePlanEnglish(trip);
  const stops = useStopIndex();
  // The photos of the list that are still there: one deleted here or by someone else drops out, and Undo puts it back
  const items = useMemo(() => {
    const by = new Map(photos.map((p) => [p.id, p]));
    return list.flatMap((id) => by.get(id) ?? []);
  }, [photos, list]);
  const [index, setIndex] = useState(() => Math.max(0, list.indexOf(startId)));
  const at = Math.min(index, items.length - 1);
  const photo: Photo | undefined = items[at];

  /** The words being written, or null */
  const [caption, setCaption] = useState<string | null>(null);
  // Leaving the field saves; after Enter or Escape the field going away must not save once more
  const writing = useRef(false);
  const write = (text: string) => {
    writing.current = true;
    setCaption(text);
  };
  const stopWriting = () => {
    writing.current = false;
    setCaption(null);
  };
  const [more, setMore] = useState(false);
  const [reporting, setReporting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const width = useRef(0);
  const love = useRef<HTMLButtonElement>(null);
  useOverPage(box);
  useOverlayStatusIcons("light");
  useEscape(true, onClose);
  useEscape(caption !== null, stopWriting);
  useZoom(strip, photo?.id ?? "");

  // Opens on the photo that was tapped, and stays on it when the window turns or changes size
  const now = useRef(at);
  now.current = at;
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const place = () => {
      width.current = el.clientWidth;
      el.scrollLeft = now.current * el.clientWidth;
    };
    place();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => el.clientWidth !== width.current && place());
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const id = photo?.id;
  const show = useRef(onShow);
  show.current = onShow;
  const shut = useRef(onClose);
  shut.current = onClose;
  useEffect(() => {
    if (id) show.current(id);
    else shut.current();
  }, [id]);

  const go = (by: number) => {
    const el = strip.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(items.length - 1, at + by)) * el.clientWidth, behavior: reducedMotion() ? "auto" : "smooth" });
  };
  const step = useRef(go);
  step.current = go;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A sheet over the photo, or the words being written, have the keys
      if (e.target instanceof HTMLInputElement || strip.current?.closest("[inert]")) return;
      if (e.key === "ArrowLeft") step.current(-1);
      if (e.key === "ArrowRight") step.current(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!photo) return null;
  const by = trip.members.find((m) => m.id === photo.uploaderMemberId);
  const mine = by?.userId === user.id;
  const place = photo.stopId ? stops.get(photo.stopId) : undefined;
  const stop = place && place.day === photo.day ? stopPlace(place.stop, en) : "";
  // "Mon 28 Dec, 5:34 AM" by the clock there. The album's day is said as the album says it, by its date, and only when it is another one
  const wall = takenWall(photo, trip);
  const when = wall ? takenWords(wall, trip) : "no date in the photo";
  const page = photo.day ? fmtWeekdayMonthDay(dayDate(trip, photo.day)) : "";
  const filed = photo.day ? [page, stop].filter(Boolean).join(", ") : "Needs a day";
  const where = photo.day && wall && dayForTimestamp(trip, wall) === photo.day ? stop : photo.day ? `Under ${filed}` : filed;
  const loves = photo.favBy?.length ?? 0;
  const loved = !!photo.favBy?.includes(user.id);
  const mayDelete = mayDeletePhoto(trip, user.id, photo);

  function saveCaption() {
    if (!writing.current) return;
    const text = (caption ?? "").trim().slice(0, 80);
    stopWriting();
    if (photo && text !== (photo.caption ?? "")) void repo().update(trip.id, "photos", photo.id, { caption: text });
  }
  function toggleLove() {
    if (!photo) return;
    void toggleFavorite(photo, user.id);
    if (!loved && !reducedMotion()) love.current?.firstElementChild?.animate([{ transform: "scale(1)" }, { transform: "scale(1.5)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
  }
  async function remove() {
    if (photo && mayDelete) await removePhotos([photo]);
  }
  async function makeCover() {
    if (!photo) return;
    try {
      const undo = await photoCover(trip, photo);
      if (undo) coverChanged(undo);
      else toast("This photo isn't on this phone yet. Try again with signal.");
    } catch {
      toastError("Couldn't use this photo as the cover");
    }
  }
  const then = (run: () => void) => () => {
    setMore(false);
    run();
  };

  return (
    <Overlay>
      <div ref={box} role="dialog" aria-modal="true" aria-label={photoSays(photo, placeOf(photo), trip.members, me.id)} tabIndex={-1} className="ph-view bg-obsidian outline-none">
        <header>
          <p aria-live="polite">
            {at + 1} of {items.length}
          </p>
          <RoundButton label="Previous photo" icon="chevronLeft" disabled={at === 0} onClick={() => go(-1)} />
          <RoundButton label="Next photo" icon="chevronRight" disabled={at === items.length - 1} onClick={() => go(1)} />
          <RoundButton label="Close" icon="x" onClick={onClose} />
        </header>
        <div
          ref={strip}
          className="ph-strip"
          onScroll={(e) => {
            const el = e.currentTarget;
            // Turning the phone moves the strip too: only a swipe at the known width counts
            if (el.clientWidth !== width.current) return;
            const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
            if (i !== at && items[i]) {
              saveCaption();
              setIndex(i);
            }
          }}
        >
          {items.map((p, i) => (
            <div key={p.id} data-viewer-photo={p.id} aria-hidden={i !== at} className="ph-slide">
              {Math.abs(i - at) <= 1 && <Slide photo={p} says={photoSays(p, placeOf(p), trip.members, me.id)} />}
            </div>
          ))}
        </div>
        <div className="ph-about">
          <Face member={by ?? { name: "?", color: "indigo" }} />
          <div>
            {caption !== null ? (
              <input
                autoFocus
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                onBlur={saveCaption}
                onKeyDown={(e) => e.key === "Enter" && saveCaption()}
                maxLength={80}
                placeholder="Say something about it"
                aria-label="Caption"
              />
            ) : (
              <button type="button" onClick={() => write(photo.caption ?? "")} aria-label={photo.caption ? `${photo.caption}. Change the caption` : undefined}>
                {photo.caption || <em>Add a caption</em>}
              </button>
            )}
            <small>
              {mine ? "You" : by ? greetName(by.name) : "Former member"}, {when}
            </small>
            {(where || loves > 0) && <small>{[where, loves > 0 ? lovedLine(photo, trip.members, user.id) : ""].filter(Boolean).join(". ")}</small>}
          </div>
        </div>
        {photo.day === null && (
          <div className="ph-ask">
            <PaperButton tone="gold" icon="calendar" onClick={() => onMove(photo.id)}>
              Pick its day
            </PaperButton>
          </div>
        )}
        <div className="ph-acts">
          <button ref={love} type="button" onClick={toggleLove} aria-pressed={loved} aria-label={`Love this photo${loves ? `, ${many(loves, "person", "people")} did` : ""}`} className={cn(loved && "ph-loved")}>
            <Icon name="heart" strokeWidth={1.9} />
            {loves || "Love"}
          </button>
          <button type="button" onClick={() => onShare(photo)}>
            <Icon name="share" strokeWidth={1.9} />
            Share
          </button>
          <button type="button" onClick={() => onSave(photo)}>
            <Icon name="download" strokeWidth={1.9} />
            Save
          </button>
          {/* Only the person who added it, or whoever runs the trip (lib/whose.ts) */}
          {mayDelete && (
            <button type="button" onClick={remove}>
              <Icon name="trash" strokeWidth={1.9} />
              Delete
            </button>
          )}
          <button type="button" onClick={() => setMore(true)}>
            <Icon name="more" strokeWidth={1.9} />
            More
          </button>
        </div>
      </div>
      <Sheet open={more} onClose={() => setMore(false)} title={<SheetTitle>This photo</SheetTitle>}>
        <div className="in-opts">
          <OptRow icon="pin" title={photo.day ? "Move to another day or stop" : "Pick a day and stop"} sub={filed} onClick={then(() => onMove(photo.id))} />
          <OptRow icon="pencil" title={photo.caption ? "Change the caption" : "Add a caption"} sub={photo.caption} onClick={then(() => write(photo.caption ?? ""))} />
          {isOwner && <OptRow icon="image" title="Set as trip cover" sub="Everyone on the trip sees it" onClick={then(() => void makeCover())} />}
          <OptRow
            icon="download"
            title="Save to your phone"
            sub={photo.originalKey || !photo.compressed ? `The original, ${formatBytes(photo.originalBytes)}` : photo.originalTooBig ? "The original was over 15 MB, so you get a smaller copy" : `A smaller copy, ${formatBytes(photo.storedBytes)}`}
            onClick={then(() => onSave(photo))}
          />
          {!mine && <OptRow icon="flag" title="Report this photo" onClick={then(() => setReporting(true))} />}
        </div>
      </Sheet>
      {reporting && (
        <ReportSheet
          target={{ kind: "photo", tripId: trip.id, targetId: photo.id, targetUserId: by?.userId ?? null, targetName: by?.name, summary: photo.caption || photo.fileName, title: "Report this photo" }}
          onClose={() => setReporting(false)}
          onSent={onClose}
        />
      )}
    </Overlay>
  );
}
