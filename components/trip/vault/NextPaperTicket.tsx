"use client";

import { fmtTime } from "@/lib/dates";
import { useBlobUrl } from "@/lib/hooks";
import { codeName, maskCode, paperKind, type NextPaper } from "@/lib/papers";
import { whenShort } from "@/lib/soon";
import type { TripDoc } from "@/lib/types";
import { Facts, Kick, PaperButton, Ticket } from "../../paper";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { copyWithToast } from "../actions";
import { shortPlace } from "../placeName";
import { useTripData } from "../TripContext";

/** Within this many minutes the ticket itself is on the card, ready for the gate */
const SOON_MIN = 60;

/** The paper needed next, its number to copy, and one gold button to show it. */
export function NextPaperTicket({ next, now, onShow }: { next: NextPaper<TripDoc>; now: Date; onShow: (d: TripDoc) => void }) {
  const { trip } = useTripData();
  const { doc: d, at, inMin, staying } = next;
  const kind = paperKind(d);
  const closed = d.visibility === "private";
  const soon = !staying && inMin <= SOON_MIN;
  const picture = useBlobUrl(soon && !closed && d.file?.mime.startsWith("image/") ? d.file.blobKey : null);
  const code = d.code ? (closed ? maskCode(d.code) : d.code) : "";
  const what = codeName(d);
  const place = shortPlace(at.stop.place);
  // Within the hour, with no picture to show, the number itself is what gets shown
  const loud = soon && !picture && !!code && !closed;
  const facts = [
    ...(at.stop.time ? [{ label: "Time", value: fmtTime(at.stop.time) }] : []),
    ...(d.details ? [{ label: "For", value: place }] : []),
    ...(code && !loud ? [{ label: what === "PNR" ? "PNR" : "Number", value: code }] : []),
  ];
  return (
    <Ticket
      label={staying ? "Your stay" : "The paper you need next"}
      live
      className="vt-ticket"
      stub={
        <div className="pp-acts">
          <PaperButton tone="gold" onClick={() => onShow(d)}>
            {soon ? "Full screen" : kind.show}
          </PaperButton>
          {d.code && (
            <PaperButton icon="copy" onClick={() => void copyWithToast(d.code, closed ? `the ${what}` : d.code)}>
              Copy {what}
            </PaperButton>
          )}
        </div>
      }
    >
      <Kick tint={staying ? "Now" : soon ? (inMin > 0 ? `in ${inMin} min` : "Now") : whenShort(trip, at, now)}>{staying ? "Your stay" : d.category === "Hotels & Stays" ? "Next stay" : d.category === "Tickets & Darshan" ? "Next ticket" : "Next paper"}</Kick>
      <h2 className="pp-tk-title">{d.title}</h2>
      <p className="pp-note line-clamp-3">{d.details || place}</p>
      {picture ? (
        <button type="button" onClick={() => onShow(d)} aria-label={`Show ${d.title} full screen`} className="vt-now">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture} alt="" draggable={false} />
        </button>
      ) : (
        loud && (
          <button type="button" onClick={() => onShow(d)} aria-label={`${what} ${code}. Show it full screen`} className={cn("vt-now-code", code.length > 12 && "vt-now-long")}>
            {code}
          </button>
        )
      )}
      {facts.length > 0 && <Facts items={facts} />}
    </Ticket>
  );
}

/** No paper is needed next, or there is none at all. */
export function QuietTicket({ title, note, action, onAdd }: { title: string; note: string; action: string; onAdd: () => void }) {
  return (
    <Ticket
      label={title}
      stub={
        <PaperButton tone="gold" onClick={onAdd} className="w-full">
          <Icon name="plus" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          {action}
        </PaperButton>
      }
    >
      <h2 className="pp-tk-title">{title}</h2>
      <p className="pp-note">{note}</p>
    </Ticket>
  );
}
