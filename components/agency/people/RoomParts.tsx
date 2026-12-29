"use client";

import { bedsLine, hotelWindows, windowColumns } from "@/lib/groups/hotel";
import { nameFit } from "@/lib/groups/nameFit";
import { bedsFree, roomCapacity } from "@/lib/groups/rooming";
import type { Member, Room } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { Face, many } from "./parts";

/** 0 nobody, 1 some, 2 full. A room that does not say how many it holds is full once someone is in it. */
const lit = (r: Room): 0 | 1 | 2 => (!r.members.length ? 0 : (bedsFree(r) ?? 0) > 0 ? 1 : 2);

/**
 * The hotel on the ticket: a window lights up when its room is full, and half of it while there is a bed left. A big
 * hotel has more rooms than windows: then a window stands for the next one or two of them.
 */
export function HotelFront({ rooms }: { rooms: Room[] }) {
  const shown = hotelWindows(rooms.map(lit));
  const cols = windowColumns(shown.length);
  const rows = Math.ceil(shown.length / cols) || 1;
  const W = cols * 19 + 10;
  const H = rows * 19 + 28;
  const full = rooms.filter((r) => lit(r) === 2).length;
  return (
    <svg className="rm-hotel" viewBox={`-8 -12 ${W + 16} ${H + 16}`} role="img" aria-label={`${full} of ${many(rooms.length, "room")} full`}>
      <rect x="-8" y={H - 1} width={W + 16} height="3" rx="1.5" fill="var(--pp-edge)" />
      <rect x={W / 2 - 15} y="-9" width="30" height="10" rx="3" fill="#e9c46a" />
      <path d={`M${W / 2 - 8} -4h16`} stroke="#14213d" strokeWidth="2" strokeLinecap="round" strokeDasharray="3 3.5" />
      <rect x="-3" y="0" width={W + 6} height="6" rx="2" fill="#14213d" />
      <rect x="0" y="4" width={W} height={H - 4} fill="#25427a" />
      {shown.map((on, i) => {
        const x = 8 + (i % cols) * 19;
        const y = 10 + Math.floor(i / cols) * 19;
        return (
          <g key={i}>
            <rect x={x} y={y} width="13" height="13" rx="3" fill="#0f1c3c" />
            {on > 0 && <rect key={on} className={on === 2 ? "rm-lit" : undefined} x={x} y={on === 2 ? y : y + 6.5} width="13" height={on === 2 ? 13 : 6.5} rx="3" fill={on === 2 ? "#ffd778" : "#c9a04e"} />}
          </g>
        );
      })}
      <path d={`M${W / 2 - 8} ${H}v-11a8 8 0 0 1 16 0v11z`} fill="#8a4b2c" />
      <circle cx={W / 2 + 4} cy={H - 6} r="1.2" fill="#ffd778" />
    </svg>
  );
}

/** The room's key with its number, or a bed until the hotel has given one */
export function KeyTag({ no }: { no: string }) {
  return (
    <span className="rm-key" aria-hidden>
      {no.trim() || <Icon name="bed" className="w-5 h-5" strokeWidth={2} />}
    </span>
  );
}

/** "1 free", "Full", "Too many", or how many are in a room that does not say what it holds */
export function freeWords(r: Room): { text: string; tone: "tv-pos" | "tv-neg" | "" } {
  const free = bedsFree(r);
  if (free == null) return { text: r.members.length ? many(r.members.length, "person", "people") : "Empty", tone: "" };
  if (free < 0) return { text: "Too many", tone: "tv-neg" };
  return free ? { text: `${free} free`, tone: "tv-neg" } : { text: "Full", tone: "tv-pos" };
}

/** "2 beds", and that the hotel has not numbered it yet */
export const roomLine = (r: Room) => [bedsLine(r), r.no.trim() ? "" : "no number yet"].filter(Boolean).join(", ");

/** The beds of a room as faces, with an empty ring for each free one */
export function Beds({ room, people, label }: { room: Room; people: Member[]; label: (m: Member) => string }) {
  const cap = roomCapacity(room.kind);
  const free = Math.max(0, bedsFree(room) ?? (people.length ? 0 : 1));
  return (
    <div className="rm-beds" role="img" aria-label={cap == null ? many(people.length, "person", "people") : `${people.length} of ${many(cap, "bed")} taken`}>
      {people.map((m) => (
        <span key={m.id}>
          <Face name={m.name} />
          <small>
            <span className="block overflow-hidden text-ellipsis" style={nameFit(label(m))}>
              {label(m)}
            </span>
          </small>
        </span>
      ))}
      {Array.from({ length: free }, (_, i) => (
        <span key={i}>
          <span className="tv-face rm-free" />
          <small>Free</small>
        </span>
      ))}
    </div>
  );
}
