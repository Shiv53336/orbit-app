"use client";

import type { FeedbackKey } from "@/lib/agency";
import { lowOn, spread, type Answer } from "@/lib/feedback";
import type { TripPicture } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { Postcard } from "./Postcard";
import { StarShape } from "./stars";

/** One thing they rated: how the stars fell, and what the people who gave it three or fewer wrote. */
export function RowSheet({ title, field, list, picture, onOpen, onClose }: { title: string; field: FeedbackKey; list: Answer[]; picture: TripPicture; onOpen: (a: Answer) => void; onClose: () => void }) {
  const fall = spread(list, field);
  const most = Math.max(1, ...fall.map((s) => s.count));
  const low = lowOn(list, field);
  const said = low.filter((a) => a.f.text.trim());
  return (
    <Sheet open onClose={onClose} title={title}>
      <div className="fb-fall" role="img" aria-label={fall.map((s) => `${s.count} gave ${s.stars}`).join(", ")}>
        {fall.map((s) => (
          <div key={s.stars}>
            <b>{s.stars}</b>
            <StarShape />
            <i>
              <u style={{ width: `${(s.count / most) * 100}%` }} />
            </i>
            <span>{s.count || ""}</span>
          </div>
        ))}
      </div>
      {said.length > 0 ? (
        <section>
          <h3 className="fb-lab">From people who gave 3 or less</h3>
          <div className="fb-cards !m-0">
            {said.map((a) => (
              <Postcard key={a.member.id} answer={a} picture={picture} onOpen={() => onOpen(a)} />
            ))}
          </div>
        </section>
      ) : (
        <p className="t-label text-muted text-center">{low.length ? "Nobody who gave 3 or less wrote why." : "Nobody gave 3 or less."}</p>
      )}
    </Sheet>
  );
}
