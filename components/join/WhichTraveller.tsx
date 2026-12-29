"use client";

import type { Trip } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";
import "../screens/newtrip/newtrip.css";

/**
 * Names on the list that nobody has joined as. On an agency's trip nobody takes a name by joining (a name carries
 * that client's tickets and payments): the agency links them (lib/members.ts addMember).
 */
export const freeNames = (trip: Pick<Trip, "members" | "agency">) => (trip.agency ? [] : trip.members.filter((m) => m.userId === null));

/** Who runs the trip, as every joining screen calls them: the agency, or the organiser's name. */
export const organiserOf = (trip: Pick<Trip, "members" | "agency">): string => trip.agency?.name || (trip.members.find((m) => m.role === "owner")?.name ?? "The organiser");

/** "Which traveller are you?": the names nobody has taken yet, or someone new. The same question by code and by link. */
export function WhichTraveller({ trip, userName, value, onChange, disabled }: { trip: Trip; userName: string; /** A member's id, or "new" */ value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const who = [...freeNames(trip).map((m) => ({ id: m.id, title: `I'm ${m.name}`, face: m as Trip["members"][number] | null })), { id: "new", title: "I'm someone new", face: null }];
  return (
    <div>
      <h3 id="nt-who" className="nt-h !mt-0">
        Which traveller are you?
      </h3>
      <div className="nt-box" role="radiogroup" aria-labelledby="nt-who">
        {who.map((w) => (
          <label key={w.id} className="nt-opt !min-h-[60px] cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-orbit-600">
            <input type="radio" name="claim" className="sr-only" disabled={disabled} checked={value === w.id} onChange={() => onChange(w.id)} />
            {w.face ? (
              <Avatar member={w.face} className="nt-face w-9 h-9 t-label" />
            ) : (
              <span className="nt-face w-9 h-9 rounded-full bg-orbit-50 text-orbit-600 grid place-items-center" aria-hidden>
                <Icon name="plus" className="w-4 h-4" strokeWidth={2.2} />
              </span>
            )}
            <span>
              <b>{w.title}</b>
              {w.id === "new" && <small>Join as {userName}</small>}
            </span>
            <i aria-hidden className={cn(value === w.id && "nt-opt-on")} />
          </label>
        ))}
      </div>
    </div>
  );
}
