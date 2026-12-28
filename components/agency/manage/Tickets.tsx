"use client";

import type { ReactNode } from "react";
import { guestsJoined } from "@/lib/crew";
import { fmtMonthDay, fmtTime, minutesOf, parseISODate, tripEndISO } from "@/lib/dates";
import { feedbackSummary, rollCallState } from "@/lib/agency";
import { carriesOn } from "@/lib/groups/roll";
import type { LiveStop } from "@/lib/liveStop";
import { labelFor } from "@/lib/groups/seats";
import { meetingFor, noteLine } from "@/lib/manage";
import { fmtWait } from "@/lib/location/meetingPoint";
import { ROLL_FRESH_MS } from "@/lib/people";
import { stopNote, stopPlace, usePlanEnglish } from "@/lib/planText";
import { photoKey } from "@/lib/placePhoto";
import { useOnline } from "@/lib/hooks";
import { usePlacePhotos } from "@/lib/usePlacePhotos";
import type { Stop, Trip } from "@/lib/types";
import { Img, Kick, PaperButton, Ticket, TripThumb } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Stars } from "../kit";
import { sendInvite, useDevice, useShares } from "../share";
import { Glyph, drawing, many } from "./bits";

/** Before the trip: how many have joined, and the one thing that moves it on. */
export function JoinTicket({ onRemind, onAdd, onUpdate }: { /** Each one who has not joined, with their own Send */ onRemind: () => void; /** Type or paste the names */ onAdd: () => void; onUpdate: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const shares = useShares();
  const { joined, total, out } = guestsJoined(trip);
  const left = out.length;
  const pct = total ? Math.round((joined / total) * 100) : 0;
  const invite = () => void sendInvite(trip, device);
  const word = shares ? "Invite" : "Copy invite";
  let stub: ReactNode;
  if (!total)
    stub = (
      <div className="pp-acts">
        <PaperButton tone="gold" onClick={invite}>
          <Glyph name="userPlus" />
          {shares ? "Invite travellers" : "Copy invite"}
        </PaperButton>
        <PaperButton icon="plus" onClick={onAdd}>
          Add names
        </PaperButton>
      </div>
    );
  else if (!joined)
    stub = (
      <PaperButton tone="gold" className="w-full" onClick={onRemind}>
        <Glyph name="userPlus" />
        Invite travellers
      </PaperButton>
    );
  else if (left)
    stub = (
      <div className="pp-acts">
        <PaperButton tone="gold" onClick={onRemind}>
          <Glyph name="chat" />
          Remind {left}
        </PaperButton>
        <PaperButton onClick={invite}>
          <Glyph name="userPlus" />
          {word}
        </PaperButton>
      </div>
    );
  else
    stub = (
      <div className="pp-acts">
        <PaperButton tone="gold" icon="send" onClick={onUpdate}>
          Send an update
        </PaperButton>
        <PaperButton onClick={invite}>
          <Glyph name="userPlus" />
          {word}
        </PaperButton>
      </div>
    );
  return (
    <Ticket label="Who has joined" stub={stub}>
      <div className="mg-join">
        <div>
          <h2 className="pp-tk-title">{!joined ? "Nobody has joined yet" : left ? `${joined} of ${total} joined` : total === 1 ? "Your traveller joined" : `All ${total} joined`}</h2>
          <p className="pp-note">{!joined ? "Share the invite to start" : left ? `${left} still to join` : "Everyone sees the plan"}</p>
        </div>
        <span className="mg-ring" style={{ "--v": `${pct}%` } as React.CSSProperties} role="img" aria-label={`${pct} percent joined`}>
          {pct}%
        </span>
      </div>
    </Ticket>
  );
}

/** A photo of the stop when there is one, a drawing of the bus when it is a ride, else the trip's own picture */
function StopPicture({ trip, stop }: { trip: Trip; stop: Stop | null }) {
  const online = useOnline();
  const place = stop?.coords ? { name: stop.place.split(/\s[—–-]\s|,|\(/)[0].trim(), coords: stop.coords } : null;
  const photos = usePlacePhotos(place ? [place] : [], online);
  const photo = place ? photos[photoKey(place.name, place.coords)] : undefined;
  if (stop && /\b(bus|coach|cab|taxi|jeep|van|transfer|drive)\b/i.test(stop.place)) return <Pic src={drawing("m-bus")} />;
  if (stop && /\btrain\b/i.test(stop.place)) return <Pic src={drawing("s-train")} />;
  if (photo) return <Pic src={photo.thumb} />;
  return <TripThumb trip={trip} className="pp-tk-pic" />;
}
const Pic = ({ src }: { src: string }) => (
  <span className="pp-thumb pp-tk-pic" aria-hidden>
    <Img sources={[src]} />
  </span>
);

/** A meeting point's name is never made shorter than this: "Temple gate" is not "Temple" */
const MEET_MAX = 40;

/** During the trip: the next stop, roll call for it, and what to do when the group is late. */
export function LiveTicket({ live, day, now, onRoll, onLate }: { live: LiveStop; day: number; now: Date; onRoll: () => void; onLate: () => void }) {
  const { trip } = useTripData();
  const [en] = usePlanEnglish(trip);
  const { stop, here } = live;
  const next = stop ?? live.tomorrow;
  const point = stop ? meetingFor(trip, live, now) : null;
  const wait = stop && !here && stop.time ? minutesOf(stop.time) - live.nowMin : 0;
  const roll = rollCallState(trip);
  const counting = carriesOn(trip.rollCall, now.getTime(), ROLL_FRESH_MS) && roll.here.length > 0 && roll.missing.length > 0;
  const meet = point ? `${labelFor(point.name, MEET_MAX)}${point.leavesAt ? ` at ${fmtTime(point.leavesAt)}` : ""}` : "";
  const text = next ? noteLine(trip, stop ? day : day + 1, stopNote(next, en)) : "";
  const note = !next ? "" : meet ? [next.time ? fmtTime(next.time) : "", meet].filter(Boolean).join(", ") : [next.time ? fmtTime(next.time) : "", text].filter(Boolean).join(". ");
  return (
    <Ticket
      live
      row
      className="mg-next"
      label={stop ? "Next stop" : "What comes next"}
      stub={
        <div className="pp-acts">
          <PaperButton tone="gold" onClick={onRoll}>
            <Glyph name="flag" />
            {counting ? `Roll call, ${roll.missing.length} missing` : "Roll call"}
          </PaperButton>
          <PaperButton icon="clock" onClick={onLate}>
            Running late
          </PaperButton>
        </div>
      }
    >
      <StopPicture trip={trip} stop={next} />
      <div className="flex-1 min-w-0">
        <Kick tint={wait > 0 ? `in ${fmtWait(wait)}` : undefined}>{stop ? (here ? "Now" : "Next stop") : live.tomorrow ? "Tomorrow" : "Today"}</Kick>
        <h2 className="pp-tk-title">{next ? stopPlace(next, en) : live.count ? "Nothing more today" : "A free day"}</h2>
        {note && <p className="pp-note">{note}</p>}
      </div>
    </Ticket>
  );
}

/** After the trip: what people said, and the same trip again. */
export function DoneTicket({ onFeedback, onCopy }: { onFeedback: () => void; onCopy?: () => void }) {
  const { trip } = useTripData();
  const fb = feedbackSummary(trip);
  const some = fb.answered > 0;
  return (
    <Ticket
      label="After the trip"
      stub={
        <div className="pp-acts">
          <PaperButton tone="gold" icon="star" onClick={onFeedback}>
            {some ? "See feedback" : "Ask for feedback"}
          </PaperButton>
          {onCopy && (
            <PaperButton icon="copy" onClick={onCopy}>
              Copy trip
            </PaperButton>
          )}
        </div>
      }
    >
      <div className="mg-join">
        <div>
          <h2 className="pp-tk-title">{some ? `${fb.avg.overall.toFixed(1)} out of 5` : "How was the trip?"}</h2>
          <p className="pp-note">{some ? `${fb.answered} of ${many(fb.total, "traveller")} answered` : `It ended on ${fmtMonthDay(parseISODate(tripEndISO(trip)))}. Nobody has answered yet`}</p>
        </div>
        {some && <Stars value={fb.avg.overall} />}
      </div>
    </Ticket>
  );
}
