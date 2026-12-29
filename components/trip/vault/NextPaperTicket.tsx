"use client";

import { useState } from "react";
import { useBlobUrl } from "@/lib/hooks";
import { codeName, maskCode, paperFacts, paperKind, stayDays, type NextPaper } from "@/lib/papers";
import { whenShort } from "@/lib/soon";
import type { TripDoc } from "@/lib/types";
import { Facts, Kick, PaperButton, Ticket } from "../../paper";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { copyWithToast } from "../actions";
import { shortPlace } from "../placeName";
import { useTripData } from "../TripContext";
import { FitCode } from "./pictures";

/**
 * The paper needed next, its number to copy, and one gold button to show it. Within the hour the ticket itself is on
 * the card, small: a tap shows it full screen. `here` is false when its file is not on this phone.
 */
export function NextPaperTicket({ next, now, here, onShow }: { next: NextPaper<TripDoc>; now: Date; here: boolean; onShow: (d: TripDoc) => void }) {
  const { trip } = useTripData();
  const { doc: d, at, inMin, staying, soon } = next;
  const kind = paperKind(d);
  const closed = d.visibility === "private";
  const [bad, setBad] = useState(false);
  const file = useBlobUrl(soon && !closed && d.file?.mime.startsWith("image/") ? d.file.blobKey : null);
  // A picture this phone can't draw (an iPhone's HEIC): the number is shown instead
  const picture = bad ? null : file;
  /** A phone's own screenshot is a thin strip when all of it is in the square: its middle is shown, where the code mostly is */
  const [tall, setTall] = useState(false);
  const stay = stayDays(trip, d, at);
  const code = d.code ? (closed ? maskCode(d.code) : d.code) : "";
  const what = codeName(d, at.stop);
  const place = at.stop.place ? shortPlace(at.stop.place) : "";
  // Within the hour, with no picture to show, the number itself is what gets shown
  const loud = soon && !picture && !!code && !closed;
  const own = paperFacts(trip, d, at, now);
  // Its day and time stand over the name already: alone, they are not said twice
  const said = !soon && own.length === 1 && own[0].label === "Time" && own[0].value !== "Not in the plan";
  const facts = [
    ...(said ? [] : own.slice(0, 4)),
    ...(!stay && d.details && place && own.length < 3 ? [{ label: "For", value: place }] : []),
    ...(!stay && code && !loud ? [{ label: what === "PNR" ? "PNR" : "Number", value: code }] : []),
  ];
  const kick = staying ? "Your stay" : d.category === "Hotels & Stays" ? "Next stay" : d.category !== "Tickets & Darshan" ? "Next paper" : !soon && inMin < 0 ? "Today's ticket" : "Next ticket";
  return (
    <Ticket
      label={staying ? "Your stay" : "The paper you need next"}
      live
      className="vt-ticket"
      stub={
        <div className="pp-acts">
          <PaperButton tone="gold" onClick={() => onShow(d)}>
            {soon && here ? "Full screen" : kind.show}
          </PaperButton>
          {d.code && (
            <PaperButton icon="copy" onClick={() => void copyWithToast(d.code, closed ? `the ${what}` : d.code)}>
              Copy {what}
            </PaperButton>
          )}
        </div>
      }
    >
      <Kick tint={staying ? "Now" : soon ? (inMin > 0 ? `in ${inMin} min` : "Now") : whenShort(trip, at, now)}>{kick}</Kick>
      <h2 className="pp-tk-title">{d.title}</h2>
      {(d.details || place) && <p className="pp-note line-clamp-3">{d.details || place}</p>}
      {picture ? (
        <button type="button" onClick={() => onShow(d)} aria-label={`Show ${d.title} full screen`} className="vt-now">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture} alt="" draggable={false} onError={() => setBad(true)} onLoad={(e) => setTall(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth * 1.25)} className={cn(tall && "vt-now-tall")} />
          <small>Tap to show it full screen</small>
        </button>
      ) : (
        loud && (
          <button type="button" onClick={() => onShow(d)} aria-label={`${what} ${code}. Show it full screen`} className="vt-now-code">
            <FitCode code={code} />
            {d.file && here && <small>Tap to show the ticket full screen</small>}
          </button>
        )
      )}
      {!here && (
        <p role="status" className="vt-gone">
          <Icon name="alert" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
          The file is not on this phone yet. Connect to the internet to save it.
        </p>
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
