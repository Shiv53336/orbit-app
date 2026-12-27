"use client";

/**
 * Rooming, for a group of any size. Rooms come first, then people: pick several travellers and tap a room, start
 * the next hotel from the last one, room families together in one tap, and see who still has no room. A room
 * type that says how many it holds (Twin, Triple, Quad) takes no more than that.
 */
import { useMemo, useState, type FormEvent } from "react";
import { placeInRoom, stayState, travellers } from "@/lib/agency";
import { groupsOf } from "@/lib/groups/groups";
import { bedsFree, carryRooms, overfull, placeFamilies, placeMany, roomCapacity, roomFill, roomName, roomingListText, splitFamilies, unplacedBlocks } from "@/lib/groups/rooming";
import { newId } from "@/lib/ids";
import { findsPerson } from "@/lib/names";
import { LONG_LIST } from "@/lib/people";
import { repo } from "@/lib/repo";
import type { Member, Room, Stay } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { Segmented } from "../../trip/parts";
import { Button, buttonCls } from "../../ui/Button";
import { FilterChip } from "../../ui/Chip";
import { TextField } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { SwitchRow } from "../../ui/Toggle";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { SearchBox } from "../People";
import { Chip, Progress } from "../kit";
import { shareOut, useDevice, useShares } from "../share";
import { GroupsSheet } from "./GroupsSheet";
import { Block, LINK, Note, Tick } from "./parts";

const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

export function RoomingSheet({ onClose }: { onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  // One rule for share-or-copy on every screen: the button says what will happen here
  const shares = useShares();
  const stays = useMemo(() => trip.stays ?? [], [trip.stays]);
  const [stayId, setStayId] = useState(stays[0]?.id ?? "");
  const [addingStay, setAddingStay] = useState(stays.length === 0);
  const [hotel, setHotel] = useState("");
  const [when, setWhen] = useState("");
  const [carry, setCarry] = useState(true);
  const [addingRoom, setAddingRoom] = useState(false);
  const [no, setNo] = useState("");
  const [kind, setKind] = useState("Twin");
  const [picked, setPicked] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [groupsOpen, setGroupsOpen] = useState(false);
  const stay = stays.find((s) => s.id === stayId) ?? stays[0];
  const all = useMemo(() => travellers(trip), [trip]);
  const name = (id: string) => trip.members.find((m) => m.id === id)?.name ?? "Removed";
  const groups = useMemo(() => groupsOf(trip), [trip]);
  const families = groups.filter((g) => g.kind === "family");
  // Lists and buses narrow the people still to place: "Women", "Bus A"
  const filters = groups.filter((g) => g.kind !== "family" && g.members.length);
  /** The last hotel that has rooms: where a new stay starts from */
  const last = [...stays].reverse().find((s) => s.rooms.some((r) => r.members.length));

  const save = (next: Stay[]) =>
    repo()
      .updateTrip(trip.id, { stays: next }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save the rooming list"));

  function addStay(e: FormEvent) {
    e.preventDefault();
    if (!hotel.trim()) return;
    const rooms = carry && last ? carryRooms(last, all, newId) : [];
    const s: Stay = { id: newId(), hotel: hotel.trim(), when: when.trim(), rooms };
    void save([...stays, s]);
    setStayId(s.id);
    setHotel("");
    setWhen("");
    setAddingStay(false);
    setPicked([]);
    setAddingRoom(!rooms.length);
    if (rooms.length) toast(`${rooms.length} rooms copied from ${last!.hotel}`);
  }

  function addRoom(e: FormEvent) {
    e.preventDefault();
    if (!stay || !no.trim()) return;
    void save(stays.map((s) => (s.id === stay.id ? { ...s, rooms: [...s.rooms, { id: newId(), no: no.trim(), kind: kind.trim(), members: [] }] } : s)));
    // The next room number is usually the next one up
    setNo(/^\d+$/.test(no.trim()) ? String(Number(no.trim()) + 1) : "");
  }

  function put(roomId: string): string | null {
    if (!stay) return null;
    const out = placeMany(stays, stay.id, roomId, picked);
    if (!out.ok) return out.reason;
    void save(out.stays);
    setPicked([]);
    setChoosing(false);
    return null;
  }

  function together() {
    if (!stay) return;
    const out = placeFamilies(stays, stay.id, families);
    if (out.placed.length) void save(out.stays);
    const left = out.left.map((f) => f.name);
    const said = out.placed.length ? `${out.placed.length} ${out.placed.length === 1 ? "family" : "families"} roomed together.` : "";
    const rest = left.length ? ` No empty room is big enough for ${left.slice(0, 3).join(", ")}${left.length > 3 ? ` and ${left.length - 3} more` : ""}. Add rooms, then try again.` : "";
    if (left.length) toastError((said + rest).trim());
    else if (said) toast(said);
    else toast("Every family already shares a room");
    setPicked([]);
  }

  /** Copies who shares with whom from the last hotel into this one, which has no rooms yet. */
  function copyFrom(from: Stay) {
    if (!stay) return;
    const rooms = carryRooms(from, all, newId);
    void save(stays.map((s) => (s.id === stay.id ? { ...s, rooms } : s)));
    toast(`${rooms.length} rooms copied from ${from.hotel}`);
  }

  const st = stay ? stayState(trip, stay) : null;
  const before = stay ? [...stays.slice(0, stays.indexOf(stay))].reverse().find((s) => s.rooms.some((r) => r.members.length)) : undefined;
  const inFilter = filters.find((g) => g.id === filter);
  const pool = st ? st.unplaced.filter((m) => (!inFilter || inFilter.members.includes(m.id)) && findsPerson(query, m.name)) : [];
  const blocks = unplacedBlocks(pool, families);
  const on = new Set(picked);
  const toggle = (ids: string[]) => setPicked((cur) => (ids.every((id) => cur.includes(id)) ? cur.filter((id) => !ids.includes(id)) : [...cur, ...ids.filter((id) => !cur.includes(id))]));
  const split = stay ? splitFamilies(stay, families) : [];
  const over = stay ? overfull(stay) : [];
  const waitingFamilies = st ? families.filter((f) => f.members.length > 1 && f.members.some((id) => st.unplaced.some((m) => m.id === id))).length : 0;

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title="Rooming"
        snapPoints={["half", "full"]}
        initialSnap="full"
        footer={
          stay && !addingStay ? (
            picked.length ? (
              <div className="flex gap-2">
                <button type="button" onClick={() => setChoosing(true)} className={buttonCls({ variant: "primary", size: "lg", className: "flex-1 min-w-0" })}>
                  <Icon name="bed" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                  <span className="truncate">Choose a room for {picked.length}</span>
                </button>
                <Button variant="secondary" size="lg" onClick={() => setPicked([])}>
                  Clear
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const r = await shareOut(device, { title: `${trip.name}: rooming list`, text: roomingListText(trip, stay) });
                    if (r === "copied") toast("Rooming list copied");
                  }}
                  className={buttonCls({ variant: "primary", size: "lg", className: "flex-1" })}
                >
                  <Icon name={shares ? "share" : "copy"} className="w-4 h-4" strokeWidth={2.2} />
                  {shares ? "Share with the hotel" : "Copy for the hotel"}
                </button>
                <Button variant="secondary" size="lg" onClick={() => setAddingRoom(true)}>
                  Add room
                </Button>
              </div>
            )
          ) : undefined
        }
      >
        <div className="space-y-3">
          {stays.length > 1 && !addingStay && <Segmented label="Hotel stay" value={stay?.id ?? ""} onChange={(id) => (setStayId(id), setPicked([]))} options={stays.map((s) => ({ key: s.id, label: s.when ? `${s.hotel} · ${s.when}` : s.hotel }))} />}

          {addingStay ? (
            <form onSubmit={addStay} className="bg-card rounded-2xl border border-line p-4 space-y-3">
              <h3 className="t-title text-ink">{stays.length ? "Another hotel stay" : "Which hotel?"}</h3>
              <TextField id="st-hotel" label="Hotel" required maxLength={50} value={hotel} onChange={(e) => setHotel(e.target.value)} placeholder="e.g., Hotel Ganges View" autoFocus />
              <TextField id="st-when" label="Nights" maxLength={30} value={when} onChange={(e) => setWhen(e.target.value)} placeholder="e.g., 2 nights, Dec 18 – 20" />
              {last && <SwitchRow id="st-carry" title={`Start from ${last.hotel}`} description="The same people share again. You add the new room numbers when the hotel sends them." checked={carry} onChange={setCarry} />}
              <div className="flex gap-2">
                <Button type="submit" size="lg" className="flex-1" disabled={!hotel.trim()}>
                  Add stay
                </Button>
                {stays.length > 0 && (
                  <Button variant="secondary" size="lg" onClick={() => setAddingStay(false)}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>
          ) : (
            stay &&
            st && (
              <>
                <div className="bg-card rounded-2xl border border-line shadow-xs p-4 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="t-title text-ink truncate">{stay.hotel}</span>
                    <span className={cn("t-label font-semibold shrink-0", st.unplaced.length ? "text-gold-800" : "text-success")}>
                      {st.placed} of {st.total} placed
                    </span>
                  </div>
                  <Progress value={st.placed} total={st.total} height="h-2" label={`${st.placed} of ${st.total} travellers have a room`} />
                  <div className="flex items-center justify-between gap-2">
                    <span className="t-label text-muted">{[stay.when, `${stay.rooms.length} room${stay.rooms.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</span>
                    <button type="button" onClick={() => setAddingStay(true)} className={LINK}>
                      Add another stay
                    </button>
                  </div>
                </div>

                {stay.rooms.length === 0 && before && (
                  <div className="bg-card rounded-2xl border border-line p-4 space-y-2.5">
                    <h3 className="t-title text-ink">Start from {before.hotel}?</h3>
                    <p className="t-label text-muted">Copies who shares with whom, {before.rooms.filter((r) => r.members.length).length} rooms. You add this hotel&apos;s room numbers afterwards.</p>
                    <Button size="lg" full onClick={() => copyFrom(before)}>
                      Copy the rooms from {before.hotel}
                    </Button>
                  </div>
                )}

                {(over.length > 0 || split.length > 0) && (
                  <div className="rounded-2xl bg-gold-50 border border-gold-200 px-3.5 py-3 space-y-1">
                    {over.map((r) => (
                      <Note key={r.id} tone="warn">
                        {roomName(r, stay.rooms.indexOf(r))} has {r.members.length} people; a {r.kind.trim()} holds {roomCapacity(r.kind)}.
                      </Note>
                    ))}
                    {split.map((s) => (
                      <Note key={s.family.id} tone="warn">
                        {s.family.name} is not together: {[...s.rooms.map((r) => roomName(r, stay.rooms.indexOf(r))), ...(s.unplaced ? [`${s.unplaced} with no room`] : [])].join(", ")}.
                      </Note>
                    ))}
                  </div>
                )}

                {addingRoom && (
                  <form onSubmit={addRoom} className="bg-card rounded-2xl border border-line p-4 space-y-3">
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <TextField id="rm-no" label="Room" required maxLength={12} value={no} onChange={(e) => setNo(e.target.value)} placeholder="e.g., 201" autoFocus />
                      </div>
                      <div className="flex-1">
                        <TextField id="rm-kind" label="Type" maxLength={16} value={kind} onChange={(e) => setKind(e.target.value)} placeholder="Twin, Triple…" />
                      </div>
                    </div>
                    <Note>{roomCapacity(kind) ? `A ${kind.trim()} takes up to ${roomCapacity(kind)}.` : "Twin, Triple and Quad set how many the room takes."}</Note>
                    <div className="flex gap-2">
                      <Button type="submit" size="lg" className="flex-1" disabled={!no.trim()}>
                        Add room
                      </Button>
                      <Button variant="secondary" size="lg" onClick={() => setAddingRoom(false)}>
                        Done
                      </Button>
                    </div>
                  </form>
                )}

                {st.unplaced.length > 0 && (
                  <Block edge="gold" title="No room yet" count={`${st.unplaced.length} left`}>
                    <div className="p-3 space-y-2.5">
                      {stay.rooms.length > 0 && <p className="t-label font-semibold text-muted">Tap the people who share, then choose their room.</p>}
                      {st.unplaced.length > LONG_LIST && <SearchBox value={query} onChange={setQuery} label="Search travellers with no room yet" />}
                      {filters.length > 0 && (
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show only">
                          <FilterChip active={!inFilter} onClick={() => setFilter("")}>
                            All
                          </FilterChip>
                          {filters.map((g) => (
                            <FilterChip key={g.id} active={inFilter?.id === g.id} onClick={() => setFilter(g.id)}>
                              {g.name}
                            </FilterChip>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-x-3">
                        {waitingFamilies > 0 && stay.rooms.length > 0 && (
                          <button type="button" onClick={together} className={LINK}>
                            <Icon name="users" className="w-4 h-4" strokeWidth={2.2} />
                            Room {waitingFamilies === 1 ? "the family" : `${waitingFamilies} families`} together
                          </button>
                        )}
                        <button type="button" onClick={() => setGroupsOpen(true)} className={LINK}>
                          {families.length ? "Families and pairs" : "Set up families and pairs"}
                        </button>
                      </div>
                    </div>
                    {pool.length === 0 && <p className="px-4 py-3 t-label text-muted">{query ? "No one by that name is waiting for a room." : "Nobody in this list is waiting for a room."}</p>}
                    {blocks.map((b) => (
                      <div key={b.family?.id ?? "rest"}>
                        {b.family && (
                          <button type="button" onClick={() => toggle(b.people.map((m) => m.id))} aria-pressed={b.people.every((m) => on.has(m.id))} className="press w-full min-h-12 pl-4 pr-3 flex items-center justify-between gap-2 bg-well text-left">
                            <span className="t-label font-bold text-ink min-w-0 truncate">{b.family.name}</span>
                            <span className="t-label font-semibold text-orbit-700 shrink-0">{b.people.every((m) => on.has(m.id)) ? "Picked" : `Pick all ${b.people.length}`}</span>
                          </button>
                        )}
                        {b.people.map((m) => (
                          <PersonTick key={m.id} m={m} on={on.has(m.id)} onToggle={() => toggle([m.id])} />
                        ))}
                      </div>
                    ))}
                  </Block>
                )}

                {stay.rooms.length > 0 ? (
                  <Block edge="green" title="Rooms" count={`${stay.rooms.filter((r) => r.members.length).length} filled`}>
                    {stay.rooms.map((r, i) =>
                      editing === r.id ? (
                        <RoomEdit
                          key={r.id}
                          room={r}
                          onSave={(patch) => (void save(stays.map((s) => (s.id === stay.id ? { ...s, rooms: s.rooms.map((x) => (x.id === r.id ? { ...x, ...patch } : x)) } : s))), setEditing(null))}
                          onRemove={r.members.length ? undefined : () => (void save(stays.map((s) => (s.id === stay.id ? { ...s, rooms: s.rooms.filter((x) => x.id !== r.id) } : s))), setEditing(null))}
                          onCancel={() => setEditing(null)}
                        />
                      ) : (
                        <div key={r.id} className="pl-4 pr-1.5 py-2 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="flex-1 min-w-0">
                              <span className="block t-body font-semibold text-ink break-words">{roomName(r, i)}</span>
                              <span className="block t-label text-muted">{[r.no.trim() ? r.kind : "No number yet", roomFill(r)].filter(Boolean).join(" · ")}</span>
                            </span>
                            {(bedsFree(r) ?? 0) < 0 && <Chip tone="warn">Too many</Chip>}
                            <button type="button" onClick={() => setEditing(r.id)} aria-label={`Change ${roomName(r, i)}`} className="press w-12 h-12 rounded-full text-muted flex items-center justify-center shrink-0">
                              <Icon name="pencil" className="w-4 h-4" strokeWidth={2.2} />
                            </button>
                          </div>
                          {r.members.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 pr-2 pb-1">
                              {r.members.map((id) => (
                                <button key={id} type="button" onClick={() => void save(placeInRoom(stays, stay.id, id, null))} aria-label={`Take ${name(id)} out of ${roomName(r, i)}`} className="press min-h-12 max-w-full pl-3.5 pr-2.5 rounded-full bg-orbit-50 text-ink t-label font-semibold inline-flex items-center gap-1.5">
                                  <span className="min-w-0 truncate">{name(id)}</span>
                                  <Icon name="x" className="w-3.5 h-3.5 text-muted shrink-0" strokeWidth={2.4} />
                                </button>
                              ))}
                            </div>
                          ) : (
                            <p className="t-label text-muted pb-1">Empty. Pick people above, then choose this room.</p>
                          )}
                        </div>
                      ),
                    )}
                  </Block>
                ) : (
                  !addingRoom && <p className="t-label text-muted">Add the rooms the hotel has given you, then place each traveller.</p>
                )}
              </>
            )
          )}
        </div>
      </Sheet>

      {choosing && stay && <RoomChooser stay={stay} count={picked.length} names={picked.map(name)} onPick={put} onClose={() => setChoosing(false)} />}
      {groupsOpen && <GroupsSheet start="family" onClose={() => setGroupsOpen(false)} />}
    </>
  );
}

function PersonTick({ m, on, onToggle }: { m: Member; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onToggle} className={cn("press w-full min-h-14 pl-4 pr-3 py-2 flex items-center gap-3 text-left border-t border-line transition-colors duration-200", on && "bg-success-tint")}>
      <Tick on={on} square />
      <span className="flex-1 min-w-0 t-body font-semibold text-ink break-words">{m.name}</span>
    </button>
  );
}

/** The room's number and type, changed in place: a room copied from the last hotel has no number yet. */
function RoomEdit({ room, onSave, onRemove, onCancel }: { room: Room; onSave: (patch: Pick<Room, "no" | "kind">) => void; onRemove?: () => void; onCancel: () => void }) {
  const [no, setNo] = useState(room.no);
  const [kind, setKind] = useState(room.kind);
  const cap = roomCapacity(kind);
  const tooSmall = cap != null && room.members.length > cap;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!tooSmall) onSave({ no: no.trim(), kind: kind.trim() });
      }}
      className="p-4 space-y-3"
    >
      <div className="flex gap-2">
        <div className="flex-1">
          <TextField id={`re-no-${room.id}`} label="Room" maxLength={12} value={no} onChange={(e) => setNo(e.target.value)} placeholder="e.g., 201" autoFocus />
        </div>
        <div className="flex-1">
          <TextField id={`re-kind-${room.id}`} label="Type" maxLength={16} value={kind} onChange={(e) => setKind(e.target.value)} placeholder="Twin, Triple…" />
        </div>
      </div>
      {tooSmall && (
        <Note tone="bad">
          A {kind.trim()} holds {cap}, and {people(room.members.length)} are in this room. Take someone out first.
        </Note>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="lg" className="flex-1" disabled={tooSmall}>
          Save
        </Button>
        <Button variant="secondary" size="lg" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {onRemove && (
        <button type="button" onClick={onRemove} className="press w-full min-h-12 t-label font-semibold text-danger">
          Remove this room
        </button>
      )}
    </form>
  );
}

/** The rooms of a stay, to put the picked people in. A room that cannot take them says why and stays as it is. */
function RoomChooser({ stay, count, names, onPick, onClose }: { stay: Stay; count: number; names: string[]; onPick: (roomId: string) => string | null; onClose: () => void }) {
  const { trip } = useTripData();
  const [refused, setRefused] = useState<string | null>(null);
  const name = (id: string) => trip.members.find((m) => m.id === id)?.name ?? "Removed";
  // Rooms with space for all of them first
  const rooms = stay.rooms.map((room, index) => ({ room, index, free: bedsFree(room) })).sort((a, b) => Number((b.free ?? 99) >= count) - Number((a.free ?? 99) >= count));
  return (
    <Sheet open onClose={onClose} title={`A room for ${people(count)}`} snapPoints={["half", "full"]} initialSnap="full">
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted [overflow-wrap:anywhere]">
          {names.slice(0, 4).join(", ")}
          {names.length > 4 ? ` and ${names.length - 4} more` : ""}
        </p>
        {refused && (
          <p role="alert" className="flex items-start gap-2.5 px-3.5 py-3 rounded-2xl bg-danger-tint t-label font-bold text-danger">
            <Icon name="alert" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.2} />
            <span>{refused}</span>
          </p>
        )}
        <div className="bg-card rounded-2xl border border-line divide-y divide-line overflow-hidden">
          {rooms.map(({ room, index, free }) => {
            const fits = free == null || free >= count;
            return (
              <button key={room.id} type="button" onClick={() => setRefused(onPick(room.id))} className={cn("press w-full min-h-16 pl-4 pr-3 py-2.5 flex items-center gap-3 text-left", !fits && "opacity-60")}>
                <span className="flex-1 min-w-0">
                  <span className="block t-body font-semibold text-ink break-words">
                    {roomName(room, index)}
                    {room.no.trim() && room.kind ? ` · ${room.kind}` : ""}
                  </span>
                  <span className="block t-label text-muted [overflow-wrap:anywhere]">{room.members.length ? room.members.map(name).join(", ") : "Empty"}</span>
                </span>
                <Chip tone={!fits ? "warn" : room.members.length ? "navy" : "ok"}>{free == null ? people(room.members.length) : free <= 0 ? "Full" : `${free} free`}</Chip>
              </button>
            );
          })}
        </div>
        <p className="t-label text-muted">A Twin holds 2, a Triple 3, a Quad 4. A type without a size, like Suite, takes whoever you put in it.</p>
      </div>
    </Sheet>
  );
}
