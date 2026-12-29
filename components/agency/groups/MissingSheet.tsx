"use client";

import { useState } from "react";
import { roomsOf } from "@/lib/agency";
import { andList } from "@/lib/crew";
import { roomIn } from "@/lib/groups/rooming";
import { findsPerson } from "@/lib/names";
import { recordOf } from "@/lib/people";
import type { Member, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { firstName } from "../kit";
import { Call, Face, Glyph, SheetEnd, SheetTitle, Tick } from "../manage/bits";
import { useListSearch } from "../People";
import { outgoing, send, shareOut, useDevice, useDialCountries } from "../share";

/** "Room 103, with Pooja", or that they are not in the app: what helps to find someone */
export function whereabouts(trip: Trip, m: Member): string {
  const r = roomsOf(trip, m.id);
  if (r.length !== 1) return m.userId ? "" : "Not in the app";
  return `${roomIn(r[0].stay, r[0].room)}${r[0].mates.length ? `, with ${andList(r[0].mates.map((x) => firstName(x.name)))}` : ""}`;
}

/** Who is missing, with a way to reach each one, and what became of them: here after all, or not coming. */
export function MissingSheet({ people, label, onHere, onAway, onClose }: { people: Member[]; /** Where everyone is being counted */ label: string; onHere: (m: Member) => void; onAway: (list: Member[]) => void; onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const countries = useDialCountries(trip);
  const [picking, setPicking] = useState(false);
  const [off, setOff] = useState<string[]>([]);
  const search = useListSearch(people.length, `Search ${people.length} people`);
  const shown = people.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone));
  const n = people.length;

  async function message() {
    const at = label.trim();
    const names = andList(people.map((m) => firstName(m.name)));
    const text = `${n > 12 ? "" : `${names}: `}${n > 12 ? "We" : "we"} are counting everyone${at ? ` for ${at}` : ""} and ${n > 12 ? "some of you are" : "you are"} not here yet. Please come now, or call us.${trip.agency?.phone ? `\n\n${trip.agency.name}, ${trip.agency.phone}` : ""}`;
    const data = { title: at || trip.name, text };
    const r = n === 1 && recordOf(trip, people[0].id).phone ? await send(outgoing(recordOf(trip, people[0].id).phone, text, countries, device), data) : await shareOut(device, data);
    if (r === "copied") toast("Message copied: paste it in your group");
  }

  if (picking)
    return (
      <Sheet open onClose={() => setPicking(false)} title={<SheetTitle>Who is not coming?</SheetTitle>}>
        {search.box}
        <div className="pp-card mg-list">
          {shown.map((m) => (
            <Tick key={m.id} on={off.includes(m.id)} left={<Face name={m.name} />} title={m.name} note={whereabouts(trip, m) || undefined} onClick={() => setOff((s) => (s.includes(m.id) ? s.filter((x) => x !== m.id) : [...s, m.id]))} />
          ))}
        </div>
        <SheetEnd>
          <PaperButton tone="navy" className="w-full" disabled={!off.length} onClick={() => onAway(people.filter((m) => off.includes(m.id)))}>
            {off.length ? `${off.length} not coming` : "Pick them first"}
          </PaperButton>
        </SheetEnd>
      </Sheet>
    );

  return (
    <Sheet open onClose={onClose} title={<SheetTitle>{n === 1 ? "1 person is missing" : `${n} people are missing`}</SheetTitle>}>
      {search.box}
      <div className="pp-card mg-list">
        {shown.map((m) => {
          const note = whereabouts(trip, m);
          return (
            <div key={m.id} className="mg-p">
              <Face name={m.name} />
              <span className="mg-row-t">
                <b>{m.name}</b>
                {note && <small>{note}</small>}
              </span>
              <Call phone={recordOf(trip, m.id).phone} who={m.name} />
              <button type="button" onClick={() => onHere(m)} aria-label={`${m.name} is here`} className="mg-do mg-do-round mg-do-ok press">
                <Icon name="check" className="w-[19px] h-[19px]" strokeWidth={2.4} />
              </button>
            </div>
          );
        })}
        {shown.length === 0 && <p className="mg-p mg-say">No one by that name is missing.</p>}
      </div>
      <SheetEnd>
        <div className="pp-acts">
          <PaperButton tone="navy" onClick={() => void message()}>
            <Glyph name="chat" />
            Message {n === 1 ? firstName(people[0].name) : n}
          </PaperButton>
          <PaperButton onClick={() => (n === 1 ? onAway(people) : setPicking(true))}>Not coming</PaperButton>
        </div>
      </SheetEnd>
    </Sheet>
  );
}
