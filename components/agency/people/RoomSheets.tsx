"use client";

/**
 * The sheets of the Rooms page: filling room by room, a room for one person, one room, a room's number and beds,
 * and a hotel. They never save by themselves: each hands the new rooms to the page, which saves them and offers Undo.
 */
import { useMemo, useState, type FormEvent } from "react";
import { guests } from "@/lib/agency";
import { fmtMonthDay, dayDate } from "@/lib/dates";
import { bedsIn, countsFor, hasSpaceFor, kindForBeds, nextRoom, nextRoomNo, planStay, roomsFrom, stayNames, stayWhen, wantsPeople, type RoomCounts } from "@/lib/groups/hotel";
import { nameFit } from "@/lib/groups/nameFit";
import { bedsFree, carryRooms, placeMany, roomCapacity, roomName } from "@/lib/groups/rooming";
import { shortNames } from "@/lib/groups/twins";
import { newId } from "@/lib/ids";
import { findsPerson } from "@/lib/names";
import { LONG_LIST } from "@/lib/people";
import type { Member, Room, Stay, SubGroup, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { Switch } from "../../ui/Toggle";
import { cn } from "../../ui/cn";
import { SearchBox } from "../People";
import { firstName } from "../kit";
import { Face, Field, MenuLine, SheetTitle, SoftButton, many, nameLine, people as countPeople } from "./parts";
import { Beds, KeyTag, freeWords, roomLine } from "./RoomParts";

export interface RoomsCtx {
  trip: Trip;
  stays: Stay[];
  stay: Stay;
  /** Everyone who sleeps at the hotel, tour leaders too */
  all: Member[];
  /** Travellers with no room at this hotel */
  unplaced: Member[];
  /** Tour leaders with no room here: nobody waits for one, and they can be given one */
  staff: Member[];
  families: SubGroup[];
  /** Buses and lists, to show only some of the people waiting */
  lists: SubGroup[];
  /** Words that tell two people with the same name apart */
  twins: Map<string, string>;
}

const WAIT_ROWS = 24;

/** Pills that show only a bus or a list, when the trip has any */
export function ListFilter({ lists, value, onChange }: { lists: SubGroup[]; value: string; onChange: (id: string) => void }) {
  if (!lists.length) return null;
  return (
    <div className="tv-pick" role="group" aria-label="Show only">
      <button type="button" aria-pressed={!value} onClick={() => onChange("")}>
        Everyone
      </button>
      {lists.map((g) => (
        <button key={g.id} type="button" aria-pressed={value === g.id} onClick={() => onChange(g.id)}>
          {g.name}
        </button>
      ))}
    </div>
  );
}

/** Room by room: tap who sleeps here, then go on to the next room. */
export function FillSheet({ ctx, start, onSave, onDone, onAddRoom }: { ctx: RoomsCtx; start: string | null; onSave: (next: Stay[]) => void; onDone: (changed: boolean) => void; onAddRoom: () => void }) {
  const { stays, stay, all, unplaced, staff, families, lists, twins } = ctx;
  const first = (start && stay.rooms.find((r) => r.id === start)) || stay.rooms.find(wantsPeople);
  const [roomId, setRoomId] = useState(first?.id ?? "");
  /** Who was in the room when it was opened: only the people put in since can be tapped out again here */
  const [had, setHad] = useState<string[]>(first?.members ?? []);
  const [query, setQuery] = useState("");
  const [list, setList] = useState("");
  const [whole, setWhole] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const room = stay.rooms.find((r) => r.id === roomId);
  const waiting = useMemo(() => new Set(unplaced.map((m) => m.id)), [unplaced]);

  if (!room)
    return (
      <Sheet open onClose={() => onDone(changed)} title={<SheetTitle>Every bed is taken</SheetTitle>}>
        <p className="tv-p">Add a room for the {countPeople(unplaced.length)} still waiting.</p>
        <PaperButton tone="navy" className="w-full" onClick={onAddRoom}>
          Add a room
        </PaperButton>
      </Sheet>
    );

  const index = stay.rooms.indexOf(room);
  const here = room.members.filter((id) => !had.includes(id));
  // Tour leaders come after the travellers who wait
  const clients = new Set(guests(ctx.trip).map((m) => m.id));
  const pool = all.filter((m) => waiting.has(m.id) || here.includes(m.id) || staff.includes(m)).sort((a, b) => Number(!clients.has(a.id)) - Number(!clients.has(b.id)));
  const label = shortNames(pool, twins);
  const inList = lists.find((g) => g.id === list);
  const long = pool.length > LONG_LIST;
  const found = pool.filter((m) => here.includes(m.id) || ((!inList || inList.members.includes(m.id)) && (!long || findsPerson(query, m.name))));
  const shown = whole || query ? found : found.slice(0, WAIT_ROWS);
  const full = !hasSpaceFor(room, 1);
  const next = unplaced.length ? nextRoom(stay.rooms, room.id) : null;
  // Families still waiting together: one tap for all of them, while the room has the beds
  const together = families.filter((f) => f.members.length > 1 && f.members.filter((id) => waiting.has(id)).length > 1 && hasSpaceFor(room, f.members.filter((id) => waiting.has(id)).length)).slice(0, 6);
  const inRoom = room.members.flatMap((id) => all.find((m) => m.id === id) ?? []);

  function put(ids: string[]) {
    const out = placeMany(stays, stay.id, room!.id, ids);
    if (!out.ok) return setRefused(out.reason);
    setRefused(null);
    setChanged(true);
    onSave(out.stays);
  }
  function takeOut(id: string) {
    setRefused(null);
    setChanged(true);
    onSave(stays.map((s) => (s.id !== stay.id ? s : { ...s, rooms: s.rooms.map((r) => (r.id === room!.id ? { ...r, members: r.members.filter((x) => x !== id) } : r)) })));
  }
  function go(r: Room) {
    setRoomId(r.id);
    setHad(r.members);
    setRefused(null);
    setQuery("");
  }

  return (
    <Sheet
      open
      onClose={() => onDone(changed)}
      title={<SheetTitle>{roomName(room, index)}</SheetTitle>}
      footer={
        next ? (
          <PaperButton tone="navy" className="w-full" onClick={() => go(next)}>
            Next, {roomName(next, stay.rooms.indexOf(next)).replace(/^Room/, "room")}
          </PaperButton>
        ) : (
          <PaperButton tone="navy" className="w-full" onClick={() => onDone(changed)}>
            Done
          </PaperButton>
        )
      }
    >
      <Beds room={room} people={inRoom} label={(m) => label.get(m.id) ?? firstName(m.name)} />
      {refused && (
        <p role="alert" className="tv-err">
          {refused}
        </p>
      )}
      <div>
        <p className="tv-label">{pool.length ? "Who sleeps here?" : "Everyone has a room"}</p>
        <div className="space-y-3">
          {together.length > 0 && (
            <div className="tv-pick" role="group" aria-label="Families together">
              {together.map((f) => (
                <button key={f.id} type="button" onClick={() => put(f.members.filter((id) => waiting.has(id)))}>
                  {f.name}, {f.members.filter((id) => waiting.has(id)).length}
                </button>
              ))}
            </div>
          )}
          {long && <SearchBox value={query} onChange={setQuery} label="Search travellers with no room yet" placeholder="Find a traveller" />}
          {long && <ListFilter lists={lists} value={list} onChange={setList} />}
          <div className="rm-pool" role="group" aria-label="People with no room">
            {shown.map((m) => {
              const on = here.includes(m.id);
              return (
                <button key={m.id} type="button" aria-pressed={on} aria-label={[m.name, twins.get(m.id), clients.has(m.id) ? "" : "tour leader"].filter(Boolean).join(", ")} disabled={full && !on} onClick={() => (on ? takeOut(m.id) : put([m.id]))}>
                  <Face name={m.name} />
                  <span style={nameFit(label.get(m.id) ?? "")}>{label.get(m.id)}</span>
                </button>
              );
            })}
          </div>
          {!shown.length && pool.length > 0 && <p className="tv-p">Nobody here by that name.</p>}
          {shown.length < found.length && (
            <button type="button" className="tv-more" onClick={() => setWhole(true)}>
              Show {found.length - shown.length} more
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** One person: pick the room, or take them out of theirs. Their family can come along. */
export function PersonRoomSheet({ ctx, memberId, onSave, onClose, onAddRoom }: { ctx: RoomsCtx; memberId: string; onSave: (next: Stay[], say: string) => void; onClose: () => void; onAddRoom: () => void }) {
  const { stays, stay, all, families, twins } = ctx;
  const m = all.find((x) => x.id === memberId);
  const inRoom = stay.rooms.find((r) => r.members.includes(memberId)) ?? null;
  const family = families.find((f) => f.members.includes(memberId));
  // The ones who are where this person is: also with no room, or in the same one
  const kin = (family?.members ?? []).filter((id) => id !== memberId && all.some((x) => x.id === id) && (inRoom ? inRoom.members.includes(id) : !stay.rooms.some((r) => r.members.includes(id))));
  /** All of them in one room is offered only when a room has the beds for it */
  const allFit = stay.rooms.some((r) => r !== inRoom && hasSpaceFor(r, kin.length + 1));
  const [wanted, setAlong] = useState(true);
  const along = wanted && allFit;
  const [refused, setRefused] = useState<string | null>(null);
  if (!m) return null;
  const ids = [memberId, ...(along ? kin : [])];
  const name = (id: string) => all.find((x) => x.id === id)?.name ?? "";
  const rooms = stay.rooms.filter((r) => r !== inRoom && hasSpaceFor(r, 1)).sort((a, b) => Number(hasSpaceFor(b, ids.length)) - Number(hasSpaceFor(a, ids.length)));
  const who = ids.length > 1 ? nameLine(ids.map((id) => firstName(name(id)))) : firstName(m.name);
  const called = (r: Room) => roomName(r, stay.rooms.indexOf(r)).replace(/^Room/, "room");

  function put(r: Room) {
    const out = placeMany(stays, stay.id, r.id, ids);
    if (!out.ok) return setRefused(out.reason);
    onSave(out.stays, `${who} ${ids.length > 1 ? "are" : "is"} in ${called(r)}`);
    onClose();
  }

  if (!rooms.length && !inRoom)
    return (
      <Sheet open onClose={onClose} title={<SheetTitle>{stay.rooms.length ? "Every bed is taken" : "No rooms yet"}</SheetTitle>}>
        <p className="tv-p">Add a room, then put {firstName(m.name)} in it.</p>
        <PaperButton tone="navy" className="w-full" onClick={onAddRoom}>
          Add a room
        </PaperButton>
      </Sheet>
    );

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>{inRoom ? `Move ${firstName(m.name)}` : `A room for ${firstName(m.name)}`}</SheetTitle>}
      footer={
        inRoom ? (
          <PaperButton
            className="w-full"
            onClick={() => {
              onSave(
                stays.map((s) => (s.id !== stay.id ? s : { ...s, rooms: s.rooms.map((r) => (r.id === inRoom.id ? { ...r, members: r.members.filter((id) => id !== memberId) } : r)) })),
                `${firstName(m.name)} has no room now`,
              );
              onClose();
            }}
          >
            Take out of {called(inRoom)}
          </PaperButton>
        ) : undefined
      }
    >
      {(m.name !== firstName(m.name) || twins.has(m.id)) && <p className="tv-p">{[m.name, twins.get(m.id)].filter(Boolean).join(", ")}</p>}
      {kin.length > 0 && !allFit && <p className="tv-tint">{`No free room has beds for ${nameLine([memberId, ...kin].map((id) => firstName(name(id))))} together.`}</p>}
      {kin.length > 0 && allFit && (
        <label htmlFor="rm-along-sw" className="flex items-center gap-3 min-h-14">
          <span className="flex-1 min-w-0" id="rm-along">
            <b className="tv-name">{family!.name} together</b>
            <span className="tv-sub">With {nameLine(kin.map(name))}</span>
          </span>
          <Switch id="rm-along-sw" checked={along} onChange={setAlong} labelledBy="rm-along" />
        </label>
      )}
      {refused && (
        <p role="alert" className="tv-err">
          {refused}
        </p>
      )}
      {rooms.length > 0 ? (
        <div className="pp-card tv-in">
          {rooms.map((r) => {
            const free = freeWords(r);
            const fits = hasSpaceFor(r, ids.length);
            return (
              <button key={r.id} type="button" disabled={!fits} onClick={() => put(r)} aria-label={`${roomName(r, stay.rooms.indexOf(r))}, ${roomLine(r)}, ${free.text}${r.members.length ? `, with ${nameLine(r.members.map(name))}` : ""}`} className={cn("tv-ex", !fits && "opacity-55")}>
                <KeyTag no={r.no} />
                <span>
                  <b className="tv-name">{r.members.length ? `With ${nameLine(r.members.map((id) => firstName(name(id))))}` : r.no.trim() ? "Empty" : roomName(r, stay.rooms.indexOf(r))}</b>
                  <span className="tv-sub">{roomLine(r)}</span>
                </span>
                <span className={cn("tv-end", fits && free.tone ? "tv-pos" : "text-muted")}>{fits ? free.text : `Only ${free.text}`}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="tv-p">Every other bed is taken.</p>
      )}
    </Sheet>
  );
}

/** One room: who is in it, moving them, adding someone, and changing or removing the room */
export function RoomSheet({ ctx, roomId, onMove, onFill, onEdit, onRemove, onClose }: { ctx: RoomsCtx; roomId: string; onMove: (memberId: string) => void; onFill: () => void; onEdit: () => void; onRemove: () => void; onClose: () => void }) {
  const { stay, all, unplaced, staff, twins } = ctx;
  const room = stay.rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const inRoom = room.members.flatMap((id) => all.find((m) => m.id === id) ?? []);
  const free = bedsFree(room);
  const cap = roomCapacity(room.kind);
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>{roomName(room, stay.rooms.indexOf(room))}</SheetTitle>}>
      {inRoom.length > 0 && (
        <div className="pp-card tv-in">
          {inRoom.map((m) => (
            <div key={m.id} className="tv-row">
              <Face name={m.name} />
              <span className="flex-1 min-w-0">
                <b className="tv-name">{m.name}</b>
                {twins.has(m.id) && <span className="tv-sub">{twins.get(m.id)}</span>}
              </span>
              <SoftButton onClick={() => onMove(m.id)} aria-label={`Move ${m.name}`}>
                Move
              </SoftButton>
            </div>
          ))}
        </div>
      )}
      {free != null && free < 0 ? (
        <p className="tv-tint" role="status">
          {many(cap ?? 0, "bed")} for {countPeople(room.members.length)}. Move someone, or change the beds.
        </p>
      ) : (
        <p className="tv-hint">{free == null ? `${room.kind.trim() || "This room"} takes as many people as you put in it.` : !inRoom.length ? `Empty, with ${many(cap ?? 0, "bed")}.` : free ? `${many(free, "free bed")}.` : "Full."}</p>
      )}
      {hasSpaceFor(room, 1) && unplaced.length + staff.length > 0 && (
        <PaperButton tone="navy" icon="plus" className="w-full" onClick={onFill}>
          Add someone
        </PaperButton>
      )}
      <div className="tv-menu">
        <MenuLine icon="pencil" onClick={onEdit}>
          Change number or beds
        </MenuLine>
        <MenuLine icon="trash" red onClick={onRemove} note={inRoom.length ? "Its people go back to having no room" : undefined}>
          Remove this room
        </MenuLine>
      </div>
    </Sheet>
  );
}

/** A room's number and beds: a new room, or one that is there. A type of its own ("Suite") can be typed. */
export function RoomForm({ stay, room, onSave, onClose }: { stay: Stay; room: Room | null; /** `again`: the sheet stays for another room, and gets the way to take this one back */ onSave: (patch: Pick<Room, "no" | "kind">, again: boolean) => (() => void) | void; onClose: () => void }) {
  const [no, setNo] = useState(room ? room.no : nextRoomNo(stay.rooms));
  const [kind, setKind] = useState(room?.kind ?? "Twin");
  const [typing, setTyping] = useState(!!room && ![1, 2, 3, 4].includes(roomCapacity(room.kind) ?? 0));
  const [bad, setBad] = useState<{ no?: string; kind?: string }>({});
  /** The room just added while the sheet stays open: said here, where it covers nothing */
  const [added, setAdded] = useState<{ no: string; undo: () => void } | null>(null);
  const cap = roomCapacity(kind);
  /** The number offered, or the room as it is: only what was changed from it is asked about when the sheet closes */
  const [was, setWas] = useState({ no, kind });
  const changed = no.trim() !== was.no.trim() || kind.trim() !== was.kind.trim();

  function save(again: boolean) {
    const n = no.trim();
    const inside = room?.members.length ?? 0;
    // A room copied from the last hotel has no number until this hotel gives one
    if (!n && !(room && !room.no.trim())) return setBad({ no: "Enter the room number." });
    if (n && stay.rooms.some((r) => r.id !== room?.id && r.no.trim().toLowerCase() === n.toLowerCase())) return setBad({ no: `Room ${n} is already here.` });
    if (cap != null && inside > cap) return setBad({ kind: `${countPeople(inside)} sleep here. Move someone first.` });
    setBad({});
    const undo = onSave({ no: n, kind: kind.trim() }, again);
    if (!again) return;
    setAdded(undo ? { no: n, undo } : null);
    const offer = nextRoomNo([...stay.rooms, { no: n }]);
    setNo(offer);
    setWas({ no: offer, kind });
  }

  return (
    <Sheet
      open
      onClose={onClose}
      guard={changed}
      dirty={changed}
      title={<SheetTitle>{room ? roomName(room, stay.rooms.indexOf(room)) : "Add a room"}</SheetTitle>}
      footer={
        <div className="pp-acts">
          <PaperButton tone="navy" type="submit" form="room-form">
            {room ? "Save" : "Add room"}
          </PaperButton>
          {!room && <PaperButton onClick={() => save(true)}>Add, then another</PaperButton>}
        </div>
      }
    >
      <form
        id="room-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        <div>
          <div role="status">
            {added && (
              <p key={added.no} className="tv-tint rm-added">
                <span>Room {added.no} added</span>
                <button
                  type="button"
                  onClick={() => {
                    added.undo();
                    setNo(added.no);
                    setWas({ no: added.no, kind });
                    setAdded(null);
                  }}
                >
                  Undo
                </button>
              </p>
            )}
          </div>
          <Field id="rm-no" label="Room number" maxLength={12} value={no} onChange={(e) => (setNo(e.target.value), setBad({}))} placeholder="201" error={bad.no} help={!room && stay.rooms.length ? `${many(stay.rooms.length, "room")} so far.` : undefined} autoFocus={!room} />
        </div>
        <div>
          <p className="tv-label" id="rm-beds">
            Beds
          </p>
          <div className="rm-num" role="group" aria-labelledby="rm-beds">
            {[1, 2, 3, 4].map((n) => (
              <button key={n} type="button" aria-pressed={!typing && cap === n} onClick={() => (setTyping(false), setBad({}), setKind(kindForBeds(n, typing ? "" : kind)))}>
                {n}
              </button>
            ))}
            <button type="button" aria-pressed={typing} onClick={() => (setTyping(true), setBad({}))}>
              Other
            </button>
          </div>
          {bad.kind && (
            <p role="alert" className="tv-err mt-2 mx-1">
              {bad.kind}
            </p>
          )}
        </div>
        {typing && <Field id="rm-kind" label="Kind of room" maxLength={16} value={kind} onChange={(e) => (setKind(e.target.value), setBad({}))} placeholder="Suite, 6-bed dorm" help={cap ? `Takes up to ${cap}.` : "Takes as many people as you put in it."} />}
      </form>
    </Sheet>
  );
}

/** A number with − and + beside it */
function Step({ title, note, n, min = 0, max = 99, hidden, onChange, less, more }: { title: string; note?: string; n: number; min?: number; max?: number; /** The number is said in `note` instead */ hidden?: boolean; onChange: (by: 1 | -1) => void; less: string; more: string }) {
  return (
    <div className="rm-step">
      <span>
        <b>{title}</b>
        {note && <small aria-live="polite">{note}</small>}
      </span>
      <div>
        <button type="button" aria-label={less} disabled={n <= min} onClick={() => onChange(-1)}>
          <Icon name="minus" className="w-5 h-5" strokeWidth={1.9} />
        </button>
        {!hidden && <b aria-live="polite">{n}</b>}
        <button type="button" aria-label={more} disabled={n >= max} onClick={() => onChange(1)}>
          <Icon name="plus" className="w-5 h-5" strokeWidth={1.9} />
        </button>
      </div>
    </div>
  );
}

/** A hotel: its name, the nights, and its rooms: the same people together as at the last hotel, or so many of each size. */
export function HotelForm({ trip, stays, all, onSave, onClose }: { trip: Trip; stays: Stay[]; all: Member[]; onSave: (stay: Stay, say: string) => void; onClose: () => void }) {
  const planned = useMemo(() => planStay(trip), [trip]);
  /** The last hotel with people in its rooms: where a new one starts from */
  const last = [...stays].reverse().find((s) => s.rooms.some((r) => r.members.length));
  const lastDay = Math.max(1, trip.days.length);
  const [hotel, setHotel] = useState(planned?.hotel ?? "");
  const [day, setDay] = useState(planned?.day ?? 1);
  const [nights, setNights] = useState(planned?.nights ?? Math.max(1, lastDay - 1));
  const [carry, setCarry] = useState(true);
  const [counts, setCounts] = useState<RoomCounts>(() => countsFor(all.length));
  const [first, setFirst] = useState("");
  const [bad, setBad] = useState("");
  const same = !!last && carry;
  const beds = bedsIn(counts);
  /** What the form opened with: anything else is work, and closing asks before it goes */
  const [was] = useState(() => JSON.stringify([hotel, day, nights, carry, counts, first]));
  const changed = JSON.stringify([hotel, day, nights, carry, counts, first]) !== was;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!hotel.trim()) return setBad("Enter the hotel's name.");
    const rooms = same ? carryRooms(last!, all, newId) : roomsFrom(counts, first, newId);
    onSave({ id: newId(), hotel: hotel.trim(), when: stayWhen(trip, day, nights), rooms }, same ? `${many(rooms.length, "room")} copied from ${stayNames(stays).get(last!.id)}` : `${hotel.trim()} added`);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      guard={changed}
      dirty={changed}
      title={<SheetTitle>{stays.length ? "Add another hotel" : "Add the hotel"}</SheetTitle>}
      footer={
        <PaperButton tone="navy" type="submit" form="hotel-form" className="w-full">
          Save hotel
        </PaperButton>
      }
    >
      <form id="hotel-form" onSubmit={submit} className="space-y-3.5">
        <Field id="st-hotel" label="Hotel name" maxLength={50} value={hotel} onChange={(e) => (setHotel(e.target.value), setBad(""))} placeholder="Lake View Hotel" error={bad} help={planned && hotel === planned.hotel ? "From your day plan." : undefined} />
        <div className="pp-card tv-in">
          <Step title="Check in" note={fmtMonthDay(dayDate(trip, day))} hidden n={day} min={1} max={lastDay} onChange={(by) => setDay(day + by)} less="One day earlier" more="One day later" />
          <Step title="Nights" n={nights} min={1} max={60} onChange={(by) => setNights(nights + by)} less="One night less" more="One night more" />
        </div>
        {last && (
          <label htmlFor="st-carry-sw" className="flex items-center gap-3 min-h-14">
            <span className="flex-1 min-w-0" id="st-carry">
              <b className="tv-name">Same people together</b>
              <span className="tv-sub">Copies the rooms from {stayNames(stays).get(last.id)}. You add the new numbers later.</span>
            </span>
            <Switch id="st-carry-sw" checked={carry} onChange={setCarry} labelledBy="st-carry" />
          </label>
        )}
        {!same && (
          <>
            <div className="pp-card tv-in">
              {([2, 3, 1] as const).map((size) => (
                <Step key={size} title={`Rooms for ${size}`} n={counts[size]} onChange={(by) => setCounts({ ...counts, [size]: counts[size] + by })} less={`One room for ${size} less`} more={`One room for ${size} more`} />
              ))}
            </div>
            <p className="tv-hint" role="status">
              {beds < all.length ? (
                <>
                  <strong className="tv-neg">{many(all.length - beds, "bed")} short</strong> for {countPeople(all.length)}.
                </>
              ) : beds === all.length ? (
                all.length ? `${many(beds, "bed")}, one for each person.` : "You can add rooms one by one later."
              ) : (
                `${many(beds, "bed")} for ${countPeople(all.length)}.`
              )}
            </p>
            <Field id="st-first" label="First room number, if you have it" maxLength={12} value={first} onChange={(e) => setFirst(e.target.value)} placeholder="201" help="The rooms are numbered on from it. You can change each one." />
          </>
        )}
      </form>
    </Sheet>
  );
}

/** The hotel's name and nights, as written on the list for the hotel */
export function HotelEdit({ stay, onSave, onClose }: { stay: Stay; onSave: (patch: Pick<Stay, "hotel" | "when">) => void; onClose: () => void }) {
  const [hotel, setHotel] = useState(stay.hotel);
  const [when, setWhen] = useState(stay.when);
  const [was] = useState(stay);
  const changed = hotel !== was.hotel || when !== was.when;
  return (
    <Sheet
      open
      onClose={onClose}
      guard={changed}
      dirty={changed}
      title={<SheetTitle>Name and nights</SheetTitle>}
      footer={
        <PaperButton tone="navy" type="submit" form="hotel-edit" className="w-full" disabled={!hotel.trim()}>
          Save
        </PaperButton>
      }
    >
      <form
        id="hotel-edit"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!hotel.trim()) return;
          onSave({ hotel: hotel.trim(), when: when.trim() });
          onClose();
        }}
      >
        <Field id="se-hotel" label="Hotel name" maxLength={50} value={hotel} onChange={(e) => setHotel(e.target.value)} />
        <Field id="se-when" label="Nights" maxLength={40} value={when} onChange={(e) => setWhen(e.target.value)} placeholder="9 to 12 January, 3 nights" />
      </form>
    </Sheet>
  );
}
