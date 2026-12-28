"use client";

import type { ChangeEvent } from "react";
import { photoTime } from "@/lib/album";
import { dayDate, fmtTime, fmtWeekdayMonthDay, sortStops } from "@/lib/dates";
import { greetName } from "@/lib/names";
import { enqueueUploads, tagPhotos } from "@/lib/photos";
import { dayTitle, stopPlace, usePlanEnglish } from "@/lib/planText";
import { useTripUI } from "@/lib/ui-state";
import { paperBtn, PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { InfoRow, SheetTitle } from "../info/rows";
import { useTripData } from "../TripContext";
import { albumLine, many } from "./AlbumStatus";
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
        <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onClose()} placeholder="A place, a caption or a name" aria-label="Search photos" enterKeyHint="search" className="in-field" />
      </div>
      <div>
        <p className="ph-sub" id="ph-find-day">
          Day
        </p>
        <div className="ph-days" role="group" aria-labelledby="ph-find-day">
          <button type="button" aria-pressed={ui.photoDay === "all"} onClick={() => setUI({ photoDay: "all" })}>
            Every day
          </button>
          {trip.days.map((_, i) => {
            const has = photos.some((p) => p.day === i + 1);
            return (
              <button key={i} type="button" disabled={!has && ui.photoDay !== i + 1} aria-pressed={ui.photoDay === i + 1} onClick={() => setUI({ photoDay: i + 1 })}>
                {fmtWeekdayMonthDay(dayDate(trip, i + 1))}
                <span className="sr-only">
                  , day {i + 1}
                  {has ? "" : ", no photos"}
                </span>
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
  const { trip, me, photos } = useTripData();
  function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    enqueueUploads(trip, me, files);
    onAdded();
    onClose();
  }
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Add photos</SheetTitle>}>
      <p className="in-p">Orbit puts them under the right day and stop, by when and where each was taken. Everyone on the trip sees them.</p>
      <div className="pp-card in-sheet-box">
        <InfoRow icon="image" title={albumLine(trip, photos.length)} sub="In this trip's album" />
        <InfoRow icon="cloudCheck" title="Full quality is kept" sub="Up to 15 MB each. A quick copy goes first, the originals follow on Wi-Fi." />
      </div>
      <label className={`${paperBtn("navy")} in-full`}>
        <input type="file" accept="image/*" multiple className="sr-only" onChange={onFiles} />
        <Icon name="image" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
        Choose photos
      </label>
    </Sheet>
  );
}

/** Puts one or more photos on a day and a stop, from the plan. */
export function MoveSheet({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const { trip, photos } = useTripData();
  const [en] = usePlanEnglish(trip);
  const single = ids.length === 1 ? photos.find((p) => p.id === ids[0]) : undefined;
  const by = single ? trip.members.find((m) => m.id === single.uploaderMemberId) : undefined;

  async function put(day: number | null, stopId: string | null, label: string) {
    await tagPhotos(trip.id, ids, day, stopId);
    toast(day === null ? "Taken off its day" : `Moved ${ids.length > 1 ? many(ids.length, "photo") : ""}${ids.length > 1 ? " " : ""}to ${label}`);
    onDone();
    onClose();
  }

  return (
    <Sheet open onClose={onClose} title={<SheetTitle sub={`Tap a stop to put ${ids.length > 1 ? "them" : "it"} there`}>{ids.length > 1 ? `Move ${ids.length} photos` : "Which day and stop?"}</SheetTitle>}>
      {single && (
        <div className="ph-one">
          <span>
            <PhotoThumb photo={single} />
          </span>
          <div className="min-w-0">
            <b>{single.caption || single.fileName}</b>
            <small>
              {by ? greetName(by.name) : "Former member"}, {single.takenAt ? `${fmtWeekdayMonthDay(new Date(single.takenAt))}, ${photoTime(single.takenAt)}` : "no date in the photo"}
            </small>
          </div>
        </div>
      )}
      <div className="ph-plan">
        {trip.days.map((d, i) => {
          const n = i + 1;
          const title = dayTitle(d, en);
          return (
            <section key={n} aria-label={`Day ${n}`}>
              <p className="ph-sub">
                {fmtWeekdayMonthDay(dayDate(trip, n))}
                {title && <span className="font-medium text-muted">, {title}</span>}
              </p>
              <div className="pp-card in-sheet-box">
                {sortStops(d.stops).map((s) => (
                  <InfoRow key={s.id} title={stopPlace(s, en)} sub={fmtTime(s.time)} tag={single && single.day === n && single.stopId === s.id ? "Here now" : undefined} onClick={() => void put(n, s.id, stopPlace(s, en))} />
                ))}
                <InfoRow title={d.stops.length ? "This day, no stop" : "This day"} onClick={() => void put(n, null, `Day ${n}`)} />
              </div>
            </section>
          );
        })}
      </div>
      {single && single.day !== null && (
        <button type="button" onClick={() => void put(null, null, "")} className="ph-link block mx-auto">
          Take it off its day
        </button>
      )}
    </Sheet>
  );
}
