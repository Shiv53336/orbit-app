"use client";

import { useState, type ReactNode } from "react";
import { samePeople, type CrewLeader } from "@/lib/crew";
import type { Member, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { Face, SheetTitle } from "../manage/bits";
import { LEADER_CAN, firstName } from "./actions";

interface Question {
  trip: Trip;
  leader: CrewLeader;
  person: Member;
  answer: (yes: boolean | null) => void;
}

/** Trip id and leader id → the row of the client list that is them, when the agency said so */
export type SamePeople = Record<string, Record<string, string>>;

/**
 * "Is this the same person?" for a leader whose name is on a trip already. Asked before anything is saved: a client
 * must not drop out of the count and the payments because a leader is called the same. `ask` gives null when the
 * question is closed without an answer; then nothing is saved. `sheet` is the question on screen, if there is one.
 */
export function useSamePerson(): { ask: (picks: { trip: Trip; leader: CrewLeader }[]) => Promise<SamePeople | null>; sheet: ReactNode } {
  const [q, setQ] = useState<Question | null>(null);

  async function ask(picks: { trip: Trip; leader: CrewLeader }[]) {
    const out: SamePeople = {};
    for (const { trip, leader } of picks)
      for (const person of samePeople(trip, leader)) {
        if (Object.values(out[trip.id] ?? {}).includes(person.id)) continue;
        const yes = await new Promise<boolean | null>((answer) => setQ({ trip, leader, person, answer }));
        setQ(null);
        if (yes === null) return null;
        if (!yes) continue;
        (out[trip.id] ??= {})[leader.id] = person.id;
        break;
      }
    return out;
  }

  return { ask, sheet: q && <SameSheet key={`${q.trip.id}:${q.leader.id}:${q.person.id}`} {...q} /> };
}

function SameSheet({ trip, leader, person, answer }: Question) {
  const joined = !!person.userId;
  const first = firstName(leader.name);
  return (
    <Sheet open onClose={() => answer(null)} title={<SheetTitle>Is this the same person?</SheetTitle>}>
      <div className="space-y-3.5">
        <div className="pp-card mg-list">
          <div className="mg-p">
            <Face name={person.name} />
            <span className="mg-row-t">
              <b>{person.name}</b>
              <small>{joined ? `Has joined ${trip.name}` : `On the traveller list of ${trip.name}`}</small>
            </span>
          </div>
        </div>
        <p className="mg-say">
          You picked {leader.name} to lead. If this is {first}, they are no longer counted as a traveller on this trip or asked to pay for it.{joined ? ` ${LEADER_CAN}` : ""}
        </p>
        <div className="pp-acts">
          <PaperButton tone="navy" onClick={() => answer(true)}>
            {joined ? "Yes, make leader" : "Yes, same person"}
          </PaperButton>
          <PaperButton onClick={() => answer(false)}>Someone else</PaperButton>
        </div>
      </div>
    </Sheet>
  );
}
