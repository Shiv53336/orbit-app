"use client";

import { stayState } from "@/lib/agency";
import { roomName, roomingListText } from "@/lib/groups/rooming";
import type { Stay } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { PaperButton } from "../../paper";
import { toast } from "../../ui/Toast";
import { AgencyLogo } from "../AgencyLogo";
import { shareOut, useDevice, useShares } from "../share";
import { HeldUp, datesOf, many } from "./parts";

/** The rooming list as the hotel gets it, on paper, before it is sent: rooms and names, nothing private. */
export function RoomList({ stay, onClose }: { stay: Stay; onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const shares = useShares();
  const { unplaced } = stayState(trip, stay);
  const name = (id: string) => trip.members.find((m) => m.id === id)?.name ?? "";
  const rooms = stay.rooms.map((r, i) => ({ id: r.id, no: r.no.trim() || roomName(r, i), kind: r.no.trim() ? r.kind.trim() : "", names: r.members.map(name).filter(Boolean) })).filter((r) => r.names.length);
  // Everyone the hotel will see, tour leaders too
  const placed = rooms.reduce((n, r) => n + r.names.length, 0);

  async function share() {
    const r = await shareOut(device, { title: `${trip.name}: rooming list`, text: roomingListText(trip, stay) });
    if (r === "copied") toast("Room list copied: paste it in your message to the hotel");
  }

  return (
    <HeldUp
      title="Room list"
      onClose={onClose}
      foot={
        <>
          <div className="pp-acts pt-3 pb-2.5">
            <PaperButton tone="gold" icon={shares ? "send" : "copy"} onClick={() => void share()}>
              {shares ? "Send to hotel" : "Copy for hotel"}
            </PaperButton>
            <PaperButton onClick={onClose}>Done</PaperButton>
          </div>
          <p>Names only. None of their phone numbers or ID details.</p>
        </>
      }
    >
      <div className="tv-held-in no-scrollbar">
        <div className="tv-held-first px-2">
          <section className="rm-paper" aria-label={`Room list for ${stay.hotel}`}>
            {trip.agency && <AgencyLogo name={trip.agency.name} logo={trip.agency.logo} className="w-11 h-11 rounded-xl t-title mx-auto" />}
            <h2>{stay.hotel}</h2>
            <p>
              {trip.name}, {stay.when || datesOf(trip)}
            </p>
            <hr />
            <ul>
              {rooms.map((r) => (
                <li key={r.id}>
                  <b>{r.no}</b>
                  <span>
                    {r.names.join(", ")}
                    {r.kind && <span className="font-medium text-paper-muted"> ({r.kind})</span>}
                  </span>
                </li>
              ))}
            </ul>
            <hr />
            <div className="rm-total">
              <span>{many(rooms.length, "room")}</span>
              <b>
                {placed} <small>{placed === 1 ? "person" : "people"}</small>
              </b>
            </div>
            {unplaced.length > 0 && <p className="pt-1">No room yet: {unplaced.map((m) => m.name).join(", ")}</p>}
          </section>
        </div>
      </div>
    </HeldUp>
  );
}
