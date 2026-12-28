"use client";

import { useState, type FormEvent } from "react";
import { guests, roomsOf, signOff } from "@/lib/agency";
import { roomIn } from "@/lib/groups/rooming";
import { NAME_MAX } from "@/lib/names";
import { recordOf, tidyPhone } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { TravellerRecord } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { Button, buttonCls } from "../ui/Button";
import { TextField } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AgencyPage, CARD, IconTile, TopAction, firstName } from "./kit";
import { LinkSheet } from "./Linking";
import { removeTraveller } from "./removal";
import { PersonPay } from "./pay/PersonPay";
import { TravellerSafety } from "./safety/SafetyEntry";
import { outgoing, send, sendInvite, useDevice, useDialCountries, useShares } from "./share";

/** One traveller, everything the agency knows about them: how to reach them, money, room, food and ID. */
export function TravellerPage({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const data = useTripData();
  const { trip } = data;
  const [editing, setEditing] = useState(false);
  const [linking, setLinking] = useState(false);
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const member = trip.members.find((m) => m.id === memberId);
  if (!member) return null;
  const rec = recordOf(trip, member.id);
  const rooms = roomsOf(trip, member.id);
  const pay = trip.pay ?? null;
  /** Only the paying travellers have payments: the agency's own people don't */
  const isGuest = guests(trip).some((m) => m.id === member.id);
  // Their chat, only when the number says which country it is from: never a guess (lib/phone.ts)
  const wa = outgoing(rec.phone, "", countries, device).url;
  const first = firstName(member.name);
  const staff = [trip.agency?.ownerId, ...(trip.agency?.leaders ?? [])];
  /** Joined with the invite while names on the list are still waiting: they may be one of those names */
  const canLink = !!member.userId && !staff.includes(member.userId) && trip.members.some((m) => m.userId === null);

  const save = (patch: Partial<TravellerRecord>, name?: string) =>
    repo()
      .updateTrip(trip.id, { people: { ...trip.people, [member.id]: { ...rec, ...patch } }, ...(name && name !== member.name ? { members: trip.members.map((m) => (m.id === member.id ? { ...m, name } : m)) } : {}) }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save"));

  async function askId() {
    const text = `Hi ${first}, please send us a photo ID for ${trip.name}. Thank you!${signOff(trip)}`;
    if ((await send(outgoing(rec.phone, text, countries, device), { title: "Photo ID", text })) === "copied") toast("Message copied: paste it in your chat");
  }

  async function remove() {
    if (await removeTraveller(data, member!)) onClose();
  }

  const facts: [string, string][] = [
    ["Mobile", rec.phone],
    ["Food", rec.food],
    ["Emergency contact", rec.emergency],
    ...rooms.map(({ stay, room, mates }): [string, string] => [stay.hotel || "Room", [room.no.trim() ? `${room.no}${room.kind ? `, ${room.kind}` : ""}` : roomIn(stay, room), mates.length ? `with ${mates.map((x) => x.name).join(", ")}` : ""].filter(Boolean).join(", ")]),
  ];

  return (
    <>
      <AgencyPage title={member.name} backLabel="Back to Travellers" onClose={onClose} action={<TopAction icon="pencil" label="Edit" aria={`Edit ${member.name}'s details`} onClick={() => setEditing(true)} />}>
        <div className="space-y-3 pt-1">
          <p className="t-label font-semibold text-muted">
            {trip.name} · {member.userId ? "In the app" : "Not in the app yet"}
          </p>
          {rec.phone ? (
            <div className="grid grid-cols-2 gap-2.5">
              <a href={`tel:${rec.phone}`} className={buttonCls({ variant: "secondary", size: "lg", full: true })}>
                <Icon name="phone" className="w-[18px] h-[18px]" strokeWidth={2} />
                Call
              </a>
              {wa ? (
                <a href={wa} target="_blank" rel="noopener noreferrer" className={buttonCls({ variant: "primary", size: "lg", full: true })}>
                  <Icon name="send" className="w-[18px] h-[18px]" strokeWidth={2} />
                  WhatsApp
                </a>
              ) : (
                <Button variant="secondary" size="lg" full onClick={() => setEditing(true)}>
                  Add country code
                </Button>
              )}
              {!wa && <p className="col-span-2 t-label text-muted">WhatsApp needs the country code to find this number. Save it with the code in front, like +44.</p>}
            </div>
          ) : (
            <Button variant="secondary" size="lg" full onClick={() => setEditing(true)}>
              <Icon name="plus" className="w-[18px] h-[18px]" strokeWidth={2.2} />
              Add a mobile number
            </Button>
          )}

          {pay && isGuest && (
            <section aria-label="Payment" className={cn(CARD, "p-4")}>
              <PersonPay memberId={member.id} />
            </section>
          )}

          <section aria-label="Details" className={cn(CARD, "p-4")}>
            <h2 className="t-title font-bold text-ink mb-1">Details</h2>
            <dl className="divide-y divide-line">
              {facts.map(([k, v], i) => (
                <div key={`${k}-${i}`} className="py-2.5 flex items-baseline justify-between gap-4">
                  <dt className="t-label text-muted shrink-0">{k}</dt>
                  <dd className={cn("t-body text-right min-w-0 [overflow-wrap:anywhere]", v ? "font-semibold text-ink" : "text-muted")}>{v || "Not added"}</dd>
                </div>
              ))}
            </dl>
          </section>

          <TravellerSafety memberId={member.id} />

          <section aria-label="Photo ID" className={cn(CARD, "p-3.5 flex flex-wrap items-center gap-3")}>
            <IconTile icon="idCard" tone={rec.idReceived ? "navy" : "gold"} />
            <span className="flex-1 min-w-[7rem]">
              <span className="block t-body font-semibold text-ink">Photo ID</span>
              <span className="block t-label text-muted">{rec.idReceived ? "Received" : "Not received yet"}</span>
            </span>
            {!rec.idReceived && (
              <Button variant="secondary" size="md" onClick={() => void askId()}>
                Ask
              </Button>
            )}
            <Button variant="secondary" size="md" onClick={() => void save({ idReceived: !rec.idReceived })}>
              {rec.idReceived ? "Undo" : "Received"}
            </Button>
          </section>
          <p className="rounded-2xl bg-orbit-50 text-orbit-700 p-3.5 flex items-start gap-2.5 t-label font-semibold">
            <Icon name="lock" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
            <span>Only your agency and this trip&apos;s tour leader can see this. Orbit notes that an ID came in; don&apos;t type ID numbers here.</span>
          </p>

          {canLink && (
            <button type="button" onClick={() => setLinking(true)} className="min-h-12 px-1 t-label font-semibold text-orbit-600 text-left">
              On your list under another name? Link them
            </button>
          )}
          {!member.userId && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={() => void sendInvite(trip, device, rec.phone, countries)} className="min-h-12 px-1 t-label font-semibold text-orbit-600">
                {wa ? "Send the invite on WhatsApp" : shares ? "Send the invite" : "Copy the invite"}
              </button>
              <button type="button" onClick={() => void remove()} className="min-h-12 px-1 t-label font-semibold text-danger">
                Remove from the list
              </button>
            </div>
          )}
          {/* Only the trip's owner can take someone's access away */}
          {member.userId && data.isOwner && (
            <button type="button" onClick={() => void remove()} className="min-h-12 px-1 t-label font-semibold text-danger text-left block">
              Remove from this trip
            </button>
          )}
        </div>
      </AgencyPage>
      {editing && <EditSheet name={member.name} rec={rec} onSave={save} onClose={() => setEditing(false)} />}
      {linking && <LinkSheet joined={member} onClose={() => setLinking(false)} />}
    </>
  );
}

function EditSheet({ name: saved, rec, onSave, onClose }: { name: string; rec: TravellerRecord; onSave: (p: Partial<TravellerRecord>, name?: string) => Promise<unknown>; onClose: () => void }) {
  const [name, setName] = useState(saved);
  const [phone, setPhone] = useState(rec.phone);
  const [food, setFood] = useState(rec.food);
  const [emergency, setEmergency] = useState(rec.emergency);
  function submit(e: FormEvent) {
    e.preventDefault();
    void onSave({ phone: tidyPhone(phone), food: food.trim(), emergency: emergency.trim() }, name.trim().replace(/\s+/g, " ") || saved);
    onClose();
  }
  return (
    <Sheet
      open
      onClose={onClose}
      title="Traveller details"
      footer={
        <Button type="submit" form="traveller-edit" size="lg" full>
          Save
        </Button>
      }
    >
      <form id="traveller-edit" onSubmit={submit} className="space-y-3">
        <TextField id="tr-name" label="Full name" required maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} helper="As it should read on the rooming list and in reminders." autoComplete="off" />
        <TextField id="tr-phone" label="Mobile" type="tel" maxLength={24} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="With country code" autoFocus />
        <TextField id="tr-food" label="Food" maxLength={60} value={food} onChange={(e) => setFood(e.target.value)} placeholder="Veg, Jain, no nuts" />
        <TextField id="tr-emergency" label="Emergency contact" maxLength={80} value={emergency} onChange={(e) => setEmergency(e.target.value)} placeholder="Name and number" />
      </form>
    </Sheet>
  );
}
