"use client";

import { useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { dayDate, fmtTime, fmtWeekdayMonthDay, sortStops } from "@/lib/dates";
import { greetName } from "@/lib/names";
import { openUnlock } from "@/lib/paywall";
import { takenWall, takenWords } from "@/lib/photoDay";
import { enqueueUploads, tagPhotos } from "@/lib/photos";
import { dayTitle, stopPlace, usePlanEnglish } from "@/lib/planText";
import { tripLimits } from "@/lib/plans";
import { useTripUI } from "@/lib/ui-state";
import { paperBtn, PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError, toastProgress } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { InfoRow, SheetTitle } from "../info/rows";
import { useTripData } from "../TripContext";
import { albumLine, many, noRoom } from "./AlbumStatus";
import { PhotoThumb, PlaceTiles, type PlaceTile } from "./PlaceTiles";

/** Find photos: words, a day, a stop, and which come first. The page behind follows as things are picked. */
export function FindSheet({ query, onQuery, tiles, total, found, onClose }: { query: string; onQuery: (q: string) => void; tiles: PlaceTile[]; total: number; found: number; onClose: () => void }) {
  const { trip, photos } = useTripData();
  const [ui, setUI] = useTripUI(trip.id);
  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>Find photos</SheetTitle>}
      footer={
        <PaperButton tone="navy" onClick={onClose} className="in-full">
          {found ? `Show ${many(found, "photo")}` : "No photos match"}
        </PaperButton>
      }
    >
      <div className="ph-field">
        <Icon name="search" strokeWidth={1.9} />
        <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onClose()} placeholder="Search" aria-label="Search photos" aria-describedby="ph-find-hint" enterKeyHint="search" className="in-field" />
      </div>
      <p id="ph-find-hint" className="in-p ph-hint-s">
        A place, a caption, a name or a day
      </p>
      <div>
        <p className="ph-sub" id="ph-find-day">
          Day
        </p>
        <div className="ph-days" role="group" aria-labelledby="ph-find-day">
          <button type="button" aria-pressed={ui.photoDay === "all"} onClick={() => setUI({ photoDay: "all" })}>
            Every day
          </button>
          {trip.days.map((_, i) => {
            // Days without photos are left out: on a long trip they were a wall of buttons that did nothing
            if (ui.photoDay !== i + 1 && !photos.some((p) => p.day === i + 1)) return null;
            return (
              <button key={i} type="button" aria-pressed={ui.photoDay === i + 1} onClick={() => setUI({ photoDay: i + 1 })}>
                {fmtWeekdayMonthDay(dayDate(trip, i + 1))}
                <span className="sr-only">, day {i + 1}</span>
              </button>
            );
          })}
        </div>
      </div>
      {tiles.length > 0 && (
        <div>
          <p className="ph-sub">Place</p>
          <PlaceTiles tiles={tiles} total={total} value={ui.photoStop && tiles.some((t) => t.key === ui.photoStop) ? ui.photoStop : null} onChange={(k) => setUI({ photoStop: k })} />
        </div>
      )}
      <div>
        <p className="ph-sub" id="ph-find-order">
          First
        </p>
        <div className="pp-tabs" role="group" aria-labelledby="ph-find-order">
          <button type="button" aria-pressed={ui.photoView !== "liked"} onClick={() => setUI({ photoView: "day-stop" })}>
            Newest
          </button>
          <button type="button" aria-pressed={ui.photoView === "liked"} onClick={() => setUI({ photoView: "liked" })}>
            Most loved
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/** Choosing photos from the phone, with what happens to them and how much room is left. */
export function AddPhotosSheet({ onAdded, onClose }: { /** Files were picked and are being read */ onAdded: () => void; onClose: () => void }) {
  const { trip, me, photos, photoCount } = useTripData();
  const full = noRoom(trip, photoCount);
  const limits = tripLimits(trip);
  const left = limits && trip.plan !== "pro" ? limits.photos - photoCount : null;
  function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    const { skipped } = enqueueUploads(trip, me, files, photos);
    if (skipped === files.length) return toast(skipped === 1 ? "That photo is in the album already" : "Those photos are in the album already");
    if (skipped) toast(`${skipped === 1 ? "1 of them was" : `${skipped} of them were`} in the album already, so ${skipped === 1 ? "it was" : "they were"} left out`);
    onAdded();
    onClose();
  }
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Add photos</SheetTitle>}>
      <p className="in-p">{full ? full.line : "Orbit puts them under the right day and stop, by when and where each was taken. Everyone on the trip sees them."}</p>
      <div className="pp-card in-sheet-box">
        <InfoRow icon="image" title={albumLine(trip, photoCount)} sub={left !== null && left > 0 ? `Room for ${left} more in this trip's album` : "In this trip's album"} />
        <InfoRow icon="cloudCheck" title="Full quality is kept" sub="Up to 15 MB each. A quick copy goes first, the originals follow on Wi-Fi." />
      </div>
      {full?.unlock && (
        <PaperButton
          tone="gold"
          className="in-full"
          onClick={() => {
            onClose();
            openUnlock(trip.id, full.unlock!);
          }}
        >
          Get more room
        </PaperButton>
      )}
      <label className={`${paperBtn(full?.unlock ? "line" : "navy")} in-full`}>
        <input type="file" accept="image/*" multiple className="sr-only" onChange={onFiles} />
        <Icon name="image" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        {full ? "Choose photos for my phone" : "Choose photos"}
      </label>
    </Sheet>
  );
}

/** Puts one or more photos on a day and a stop, from the plan. */
export function MoveSheet({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const { trip, photos } = useTripData();
  const [en] = usePlanEnglish(trip);
  const list = photos.filter((p) => ids.includes(p.id));
  const single = ids.length === 1 ? list[0] : undefined;
  const by = single ? trip.members.find((m) => m.id === single.uploaderMemberId) : undefined;
  const wall = single && takenWall(single, trip);
  const [moved, setMoved] = useState<number | null>(null);
  const busy = useRef(false);

  // Opens at the day the photos are on, not at day 1 of a long plan
  const here = useRef<HTMLElement>(null);
  const from = list.reduce<number | null>((first, p) => (p.day === null ? first : Math.min(first ?? p.day, p.day)), null);
  useLayoutEffect(() => {
    if (from === null || from < 2) return;
    const box = here.current?.closest(".overflow-y-auto");
    if (box && here.current) box.scrollTop += here.current.getBoundingClientRect().top - box.getBoundingClientRect().top - 12;
    // Once, as it opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function put(day: number | null, stopId: string | null, label: string) {
    // A second tap while they are on their way started another move on top
    if (busy.current) return;
    busy.current = true;
    setMoved(0);
    const n = list.length;
    try {
      const undo = await tagPhotos(list, day, stopId, setMoved);
      toast(day === null ? "Taken off its day" : `Moved ${n > 1 ? `${many(n, "photo")} ` : ""}to ${label}`, {
        label: "Undo",
        run: () => {
          const note = toastProgress("Moving them back");
          if (n > 5) note.step("Moving them back");
          void undo().then(note.done, () => {
            note.done();
            toastError("Couldn't move all of them back");
          });
        },
      });
      onDone();
      onClose();
    } catch {
      busy.current = false;
      setMoved(null);
      toastError("Couldn't move the photos. Try again in a moment");
    }
  }

  const title = moved !== null && list.length > 1 ? `Moving ${Math.min(moved + 1, list.length)} of ${list.length}` : ids.length > 1 ? `Move ${ids.length} photos` : "Which day and stop?";
  return (
    <Sheet open onClose={onClose} title={<SheetTitle sub={moved !== null ? "One moment" : `Tap a stop to put ${ids.length > 1 ? "them" : "it"} there`}>{title}</SheetTitle>}>
      {moved !== null && list.length > 1 && (
        <span className="ph-bar" role="progressbar" aria-label="Moving photos" aria-valuemin={0} aria-valuemax={list.length} aria-valuenow={moved}>
          <i style={{ transform: `scaleX(${Math.max(0.05, moved / list.length)})` }} />
        </span>
      )}
      {single && (
        <div className="ph-one">
          <span>
            <PhotoThumb photo={single} />
          </span>
          <div className="min-w-0">
            <b>{single.caption || single.fileName}</b>
            <small>
              {by ? greetName(by.name) : "Former member"}, {wall ? takenWords(wall, trip) : "no date in the photo"}
            </small>
          </div>
        </div>
      )}
      <div className={cn("ph-plan", moved !== null && "ph-plan-busy")} inert={moved !== null}>
        {trip.days.map((d, i) => {
          const n = i + 1;
          const title = dayTitle(d, en);
          const date = fmtWeekdayMonthDay(dayDate(trip, n));
          return (
            <section key={n} ref={n === from ? here : undefined} aria-label={`Day ${n}`}>
              <p className="ph-sub">
                {date}
                {title && <span className="font-medium text-muted">, {title}</span>}
              </p>
              <div className="pp-card in-sheet-box">
                {sortStops(d.stops).map((s) => (
                  <InfoRow key={s.id} title={stopPlace(s, en)} sub={fmtTime(s.time)} tag={single && single.day === n && single.stopId === s.id ? "Here now" : undefined} onClick={() => void put(n, s.id, stopPlace(s, en))} />
                ))}
                <InfoRow title={d.stops.length ? "This day, no stop" : "This day"} tag={single && single.day === n && !single.stopId ? "Here now" : undefined} onClick={() => void put(n, null, date)} />
              </div>
            </section>
          );
        })}
      </div>
      {single && single.day !== null && (
        <button type="button" disabled={moved !== null} onClick={() => void put(null, null, "")} className="ph-link block mx-auto">
          Take it off its day
        </button>
      )}
    </Sheet>
  );
}
