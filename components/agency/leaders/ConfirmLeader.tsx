"use client";

import { useState } from "react";
import { leadsOf, type CrewLeader, type TripLead } from "@/lib/crew";
import type { Trip, TripDoc } from "@/lib/types";
import { readJSON, writeJSON } from "@/lib/storage";
import { PaperButton } from "../../paper";
import { Face } from "../manage/bits";
import { sayYes, type Crew } from "./actions";

const NOT_KEY = (tripId: string) => `orbit.v1.notLeader.${tripId}`;
const pair = (l: TripLead) => `${l.key}:${l.account?.userId ?? l.request?.userId ?? ""}`;

/** Picked leaders whose account is on the trip, or asks to be: each one waits for the owner's yes. "Someone else" is remembered on this phone. */
export function useToConfirm(trip: Trip, crew: CrewLeader[]): { list: TripLead[]; notThem: (l: TripLead) => void } {
  const [not, setNot] = useState<string[]>(() => readJSON<string[]>(NOT_KEY(trip.id), []));
  const list = leadsOf(trip, crew).filter((l) => (l.state === "joined" || l.state === "asked") && !not.includes(pair(l)));
  return {
    list,
    notThem: (l) => {
      const next = [...not, pair(l)];
      setNot(next);
      writeJSON(NOT_KEY(trip.id), next);
    },
  };
}

/** "Nisha V joined": what stands on the account, so the owner sees who it is before saying yes */
export const whoCame = (l: TripLead): string => (l.account ? `${l.account.name} joined` : `${l.request?.name ?? l.name} asks to join`);
/** "Is this your tour leader, Nisha Verma?" */
export const askWho = (l: TripLead): string => `${l.request?.email ? `${l.request.email}. ` : ""}Is this your tour leader, ${l.name}?`;

/** The two buttons under "Rohini joined": yes makes them a leader, no leaves them a traveller. */
export function ConfirmButtons({ trip, lead, crew: { crew, saveCrew }, docs, onNo, tone = "gold" }: { trip: Trip; lead: TripLead; crew: Pick<Crew, "crew" | "saveCrew">; docs?: TripDoc[]; onNo: () => void; tone?: "gold" | "navy" }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="pp-acts">
      <PaperButton
        tone={tone}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          await sayYes(trip, lead, crew, saveCrew, docs);
          setBusy(false);
        }}
      >
        {lead.state === "asked" ? "Let in, make leader" : "Make leader"}
      </PaperButton>
      <PaperButton disabled={busy} onClick={onNo}>
        Someone else
      </PaperButton>
    </div>
  );
}

/** On Manage: "Rohini joined. Is this your tour leader?" Rights are given by this tap and never by a matching name. */
export function ConfirmLeaders({ trip, crew, docs }: { trip: Trip; crew: Crew; docs: TripDoc[] }) {
  const { list, notThem } = useToConfirm(trip, crew.crew);
  return (
    <>
      {list.map((l) => (
        <section key={pair(l)} className="mg-ask" aria-label={`${l.name}, tour leader`}>
          <div>
            <Face name={l.name} big />
            <p>
              <b>{whoCame(l)}</b>
              <small>{askWho(l)}</small>
            </p>
          </div>
          <ConfirmButtons trip={trip} lead={l} crew={crew} docs={docs} onNo={() => notThem(l)} tone="navy" />
        </section>
      ))}
    </>
  );
}
