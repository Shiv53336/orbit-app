"use client";

import { useState, type FormEvent } from "react";
import { guests, payState, roomsOf, signOff, type PayRow } from "@/lib/agency";
import { fmtMonthDay, parseISODate, toISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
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
import { AgencyPage, CARD, Chip, GOLD_BAR, IconTile, Progress, TopAction, firstName } from "./kit";
import { LinkSheet } from "./Linking";
import { RecordSheet, RemindSheet } from "./TripTools";
import { TravellerSafety } from "./safety/SafetyEntry";
import { outgoing, send, sendInvite, useDevice, useDialCountries } from "./share";

/** One traveller, everything the agency knows about them: how to reach them, money, room, food and ID. */
export function TravellerPage({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { trip } = useTripData();
  const [editing, setEditing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [reminding, setReminding] = useState<PayRow | null>(null);
  const [linking, setLinking] = useState(false);
  const device = useDevice();
  const countries = useDialCountries(trip);
  const member = trip.members.find((m) => m.id === memberId);
  if (!member) return null;
  const rec = recordOf(trip, member.id);
  const rooms = roomsOf(trip, member.id);
  const pay = trip.pay ?? null;
  const state = payState(trip, toISODate(new Date()));
  const late = state.overdue.some((r) => r.member.id === member.id);
  const row = [...state.overdue, ...state.pending, ...state.full].find((r) => r.member.id === member.id);
  const fmt = (n: number) => formatMoney(n, pay?.currency ?? "INR");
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
    const before = trip.members;
    await repo().updateTrip(trip.id, { members: trip.members.filter((x) => x.id !== memberId), people: { ...trip.people, [memberId]: { phone: "", food: "", emergency: "", idReceived: false } } }, trip);
    toast(`Removed ${member!.name}`, { label: "Undo", run: () => void repo().updateTrip(trip.id, { members: before, people: { ...trip.people, [memberId]: rec } }) });
    onClose();
  }

  const facts: [string, string][] = [
    ["Mobile", rec.phone],
    ["Food", rec.food],
    ["Emergency contact", rec.emergency],
    ...rooms.map(({ stay, room, mates }): [string, string] => [stay.hotel || "Room", [`${room.no}${room.kind ? `, ${room.kind}` : ""}`, mates.length ? `with ${mates.map((x) => x.name).join(", ")}` : ""].filter(Boolean).join(", ")]),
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

          {pay && row && (
            <section aria-label="Payment" className={cn(CARD, "p-4 space-y-3")}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="t-title font-bold text-ink">Payment</h2>
                <Chip tone={row.owes === 0 ? "ok" : late ? "bad" : "warn"}>{row.owes === 0 ? "Paid" : late ? "Overdue" : "To pay"}</Chip>
              </div>
              <div>
                <p className="t-headline font-bold text-ink tabular-nums">{row.owes ? `${fmt(row.owes)} due` : "Paid in full"}</p>
                <p className="t-label text-muted tabular-nums">
                  {fmt(row.paid)} of {fmt(pay.price)} paid{pay.due ? `, due ${fmtMonthDay(parseISODate(pay.due))}` : ""}
                </p>
              </div>
              <Progress value={row.paid} total={pay.price} fill={GOLD_BAR} height="h-2" label={`${fmt(row.paid)} of ${fmt(pay.price)} paid`} />
              {row.owes > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  <Button variant="secondary" size="md" full onClick={() => setReminding(row)}>
                    Send reminder
                  </Button>
                  <Button variant="secondary" size="md" full onClick={() => setRecording(true)}>
                    Record payment
                  </Button>
                </div>
              )}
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
                {wa ? "Send the invite on WhatsApp" : device === "computer" ? "Copy the invite" : "Send the invite"}
              </button>
              <button type="button" onClick={() => void remove()} className="min-h-12 px-1 t-label font-semibold text-danger">
                Remove from the list
              </button>
            </div>
          )}
        </div>
      </AgencyPage>
      {editing && <EditSheet name={member.name} rec={rec} onSave={save} onClose={() => setEditing(false)} />}
      {linking && <LinkSheet joined={member} onClose={() => setLinking(false)} />}
      {recording && row && <RecordSheet who={member.id} owing={[row]} all={guests(trip)} onClose={() => setRecording(false)} />}
      {reminding && <RemindSheet rows={[reminding]} fmt={fmt} dueLabel={pay?.due ? fmtMonthDay(parseISODate(pay.due)) : null} onClose={() => setReminding(null)} />}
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
