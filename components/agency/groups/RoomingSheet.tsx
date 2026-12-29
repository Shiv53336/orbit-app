"use client";

/**
 * Rooms: a full page for each hotel of the trip, for a group of any size. Who has no room yet and which rooms
 * still have beds; filling room by room, families together in one tap, the next hotel started from the last one,
 * and the list for the hotel. A room type that says how many it holds (Twin, Triple, Quad) takes no more than that.
 */
import { useMemo, useRef, useState } from "react";
import { guests, stayState, travellers } from "@/lib/agency";
import { mapsPlaceUrl } from "@/lib/geo";
import { groupsOf } from "@/lib/groups/groups";
import { familyNews, stayNames, wantsPeople } from "@/lib/groups/hotel";
import { carryRooms, overfull, placeFamilies, roomCapacity, roomName, staysOf, unplacedBlocks } from "@/lib/groups/rooming";
import { twinNotes } from "@/lib/groups/twins";
import { newId } from "@/lib/ids";
import { findsPerson } from "@/lib/names";
import { LONG_LIST } from "@/lib/people";
import { repo } from "@/lib/repo";
import { stepOf, type Step } from "@/lib/takeBack";
import type { Room, Stay } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { PageAction, PaperButton, PaperPage, Ticket } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { SearchBox } from "../People";
import { firstName } from "../kit";
import { FIRST_ROWS, Face, MenuLine, SheetTitle, SoftButton, datesOf, many, nameLine, people } from "../people/parts";
import { undoing, useLatest } from "../people/records";
import { RoomList } from "../people/RoomList";
import { HotelFront, KeyTag, freeWords, roomLine } from "../people/RoomParts";
import { FillSheet, HotelEdit, HotelForm, ListFilter, PersonRoomSheet, RoomForm, RoomSheet, type RoomsCtx } from "../people/RoomSheets";
import { sendInvite, useDevice, useShares } from "../share";
import { GroupsSheet } from "./GroupsSheet";

type Open = null | { is: "menu" | "hotel" | "rename" | "list" | "groups" } | { is: "fill"; room: string | null } | { is: "person"; id: string } | { is: "room"; id: string } | { is: "form"; id: string | null };

export function RoomingSheet({ onClose }: { onClose: () => void }) {
  const { trip } = useTripData();
  const live = useLatest(trip);
  const device = useDevice();
  const shares = useShares();
  const stays = useMemo(() => staysOf(trip), [trip]);
  const [stayId, setStayId] = useState(stays[0]?.id ?? "");
  const [tab, setTab] = useState<"left" | "rooms">("left");
  const [open, setOpen] = useState<Open>(null);
  const [whole, setWhole] = useState(false);
  const [query, setQuery] = useState("");
  const [list, setList] = useState("");
  const stay = stays.find((s) => s.id === stayId) ?? stays[0];
  const all = useMemo(() => travellers(trip), [trip]);
  const groups = useMemo(() => groupsOf(trip), [trip]);
  const families = useMemo(() => groups.filter((g) => g.kind === "family"), [groups]);
  // Lists and buses narrow the people still to place: "Women", "Bus A"
  const lists = groups.filter((g) => g.kind !== "family" && g.members.length);
  const twins = useMemo(() => twinNotes(trip, all), [trip, all]);
  const name = (id: string) => all.find((m) => m.id === id)?.name ?? "";
  const close = () => setOpen(null);

  /** What was done while the room by room sheet was open: one Undo for all of it when it closes */
  const filled = useRef<Step[]>([]);
  const names = useMemo(() => stayNames(stays), [stays]);

  /** Saves the rooms. With `say` it also says so, and Undo takes back this one change: a person placed since keeps their bed. */
  function save(next: Stay[], say?: string): Step {
    const was = live.current;
    const step = stepOf(was, { stays: next });
    void repo()
      .updateTrip(was.id, { stays: next }, was)
      .catch((e: Error) => toastError(e.message || "Couldn't save the rooms"));
    if (say) toast(say, { label: "Undo", run: undoing(was.id, [step]) });
    return step;
  }
  const setRooms = (rooms: Room[], say: string) => save(stays.map((s) => (s.id === stay!.id ? { ...s, rooms } : s)), say);

  function openStay(id: string) {
    setStayId(id);
    setTab("left");
    setWhole(false);
    setQuery("");
  }

  const st = stay ? stayState(trip, stay) : null;
  const left = st?.unplaced ?? [];
  const none = !stay;
  // Travellers only: a leader with no room is not somebody left over, and can still be given one
  const total = st?.total ?? guests(trip).length;
  const settled = !!stay && total > 0 && left.length === 0;
  const showing = left.length ? tab : "rooms";
  const inList = lists.find((g) => g.id === list);
  const ctx: RoomsCtx | null = stay ? { trip, stays, stay, all, unplaced: left, staff: st?.staff ?? [], families, lists, twins } : null;
  /** The last hotel before this one that has people in its rooms: an empty hotel can start from it */
  const before = stay && !stay.rooms.length ? [...stays.slice(0, stays.indexOf(stay))].reverse().find((s) => s.rooms.some((r) => r.members.length)) : undefined;
  const over = stay ? overfull(stay) : [];
  const { apart, can, cannot } = useMemo(() => familyNews(stays, stay?.id ?? "", families), [stays, stay?.id, families]);

  /** Each family that can be put in one room is; the button is there only when at least one can (familyNews). */
  function together() {
    if (!stay) return;
    const { stays: next, placed } = placeFamilies(stays, stay.id, families);
    if (placed.length) save(next, placed.length === 1 ? `${placed[0].name} is in one room` : `${placed.length} families have a room each`);
  }

  const blocks = unplacedBlocks(
    left.filter((m) => (!inList || inList.members.includes(m.id)) && findsPerson(query, m.name)),
    families,
  );
  const queue = blocks.flatMap((b) => b.people.map((m) => ({ m, family: b.family })));
  // Rooms that still want people come first, in the hotel's own order otherwise
  const rooms = stay ? [...stay.rooms].sort((a, b) => Number(wantsPeople(b)) - Number(wantsPeople(a))).filter((r) => !query || r.no.toLowerCase().includes(query.trim().toLowerCase()) || r.members.some((id) => findsPerson(query, name(id)))) : [];
  const count = showing === "left" ? queue.length : rooms.length;
  const cut = whole || query ? count : FIRST_ROWS;
  const long = showing === "left" ? left.length > LONG_LIST : (stay?.rooms.length ?? 0) > LONG_LIST * 2;
  const bedCount = stay ? stay.rooms.reduce((n, r) => n + (roomCapacity(r.kind) ?? r.members.length), 0) : 0;

  return (
    <>
      <PaperPage
        className="tv-page ag-page"
        title="Rooms"
        backLabel="Back to Manage"
        onClose={onClose}
        trip={trip}
        pill={<span className="truncate max-w-[70vw]">{trip.name}</span>}
        heading={stay ? <span className="rm-name">{stay.hotel}</span> : "Rooms"}
        sub={stay ? stay.when || many(stay.rooms.length, "room") : datesOf(trip)}
        action={none ? undefined : <PageAction label="Add a room" onClick={() => setOpen({ is: "form", id: null })}>Add</PageAction>}
        onMenu={() => setOpen({ is: "menu" })}
        menuLabel="More for rooms"
      >
        <Ticket
          live
          label="Rooms so far"
          stub={
            none ? (
              <PaperButton tone="gold" className="w-full" onClick={() => setOpen({ is: "hotel" })}>
                Add the hotel
              </PaperButton>
            ) : (
              <div className="pp-acts">
                {!total ? (
                  <PaperButton tone="gold" icon={shares ? "users" : "copy"} onClick={() => void sendInvite(trip, device)}>
                    {shares ? "Invite" : "Copy invite"}
                  </PaperButton>
                ) : !stay.rooms.length && before ? (
                  <PaperButton tone="gold" icon="copy" onClick={() => setRooms(carryRooms(before, all, newId), `Rooms copied from ${names.get(before.id)}`)}>
                    Copy the rooms
                  </PaperButton>
                ) : settled ? (
                  <PaperButton tone="gold" icon={shares ? "send" : "copy"} onClick={() => setOpen({ is: "list" })}>
                    {shares ? "Send to hotel" : "Copy for hotel"}
                  </PaperButton>
                ) : (
                  <PaperButton tone="gold" icon="bed" onClick={() => setOpen(stay.rooms.length ? { is: "fill", room: null } : { is: "form", id: null })}>
                    {stay.rooms.length ? `Place ${left.length}` : "Add rooms"}
                  </PaperButton>
                )}
                <PaperButton icon="plus" onClick={() => setOpen({ is: "form", id: null })}>
                  Add room
                </PaperButton>
              </div>
            )
          }
        >
          {none ? (
            <>
              <h2 className="tv-h">No hotel yet</h2>
              <p className="pp-note">Add the hotel and its rooms, then put people in them.</p>
            </>
          ) : (
            <div className="tv-side">
              <div>
                <h2 className="tv-h">{!total ? `${many(stay.rooms.length, "room")} ready` : settled ? "Everyone has a room" : left.length === 1 ? "1 person needs a room" : `${left.length} people need a room`}</h2>
                <p className="pp-note">
                  {!total ? "Names show here as people join." : settled ? `${people(st!.heads)} in ${many(stay.rooms.filter((r) => r.members.length).length, "room")}` : !stay.rooms.length ? (before ? `Start from ${names.get(before.id)}, or add its rooms` : "This hotel has no rooms yet") : left.length === total ? "Nobody is placed yet" : `${total - left.length} of ${total} have one`}
                </p>
              </div>
              <HotelFront rooms={stay.rooms} />
            </div>
          )}
        </Ticket>

        {stay && (
          <div>
            {stays.length > 1 && (
              <div className="tv-pick px-4 pt-[18px]" role="group" aria-label="Which hotel">
                {stays.map((s) => (
                  <button key={s.id} type="button" aria-pressed={s.id === stay.id} onClick={() => openStay(s.id)}>
                    {names.get(s.id)}
                  </button>
                ))}
              </div>
            )}

            {left.length > 0 ? (
              <div className="tv-tabs">
                <div role="group" aria-label="What to show" className="pp-tabs">
                  <button type="button" aria-pressed={showing === "left"} onClick={() => (setTab("left"), setWhole(false), setQuery(""))}>
                    No room, {left.length}
                  </button>
                  <button type="button" aria-pressed={showing === "rooms"} onClick={() => (setTab("rooms"), setWhole(false), setQuery(""))}>
                    Rooms, {stay.rooms.length}
                  </button>
                </div>
              </div>
            ) : (
              stay.rooms.length > 0 && (
                <p className="tv-line pt-5">
                  {many(stay.rooms.length, "room")} <b>{many(bedCount, "bed")}</b>
                </p>
              )
            )}

            {(over.length > 0 || apart.length > 0) && (
              <div className="tv-tint mx-4 mt-2.5 space-y-1" role="status">
                {over.map((r) => (
                  <p key={r.id}>
                    {roomName(r, stay.rooms.indexOf(r))} has {people(r.members.length)}; a {r.kind.trim()} holds {roomCapacity(r.kind)}.
                  </p>
                ))}
                {apart.map((s) => (
                  <p key={s.family.id}>
                    {s.family.name} is not together: {[...s.rooms.map((r) => roomName(r, stay.rooms.indexOf(r))), ...(s.unplaced ? [`${s.unplaced} with no room`] : [])].join(", ")}.
                  </p>
                ))}
              </div>
            )}

            {can.length > 0 && (
              <div className="tv-tint mx-4 mt-2.5 flex items-center gap-3">
                <p className="flex-1 min-w-0">{can.length === 1 ? `${can[0].name} can share a room.` : `${can.length} families can share a room each.`}</p>
                <SoftButton solid onClick={together} aria-label={can.length === 1 ? `Put ${can[0].name} in one room` : `Put ${can.length} families in a room each`}>
                  Room together
                </SoftButton>
              </div>
            )}
            {showing === "left" && cannot.length > 0 && <p className="tv-tint mx-4 mt-2.5">{`No empty room is big enough for ${nameLine(cannot.map((f) => f.name))}.`}</p>}

            {long && (
              <div className="px-4 pt-2.5">
                <SearchBox value={query} onChange={setQuery} label={showing === "left" ? "Search travellers with no room yet" : "Search rooms by number or name"} placeholder={showing === "left" ? "Find a traveller" : "Find a room or a name"} />
              </div>
            )}
            {showing === "left" && lists.length > 0 && (
              <div className="px-4 pt-3">
                <ListFilter lists={lists} value={list} onChange={setList} />
              </div>
            )}

            {count > 0 ? (
              <div className={cn("pp-card tv-box", showing === "left" && !long && !lists.length && !can.length && !cannot.length && !over.length && !apart.length && "mt-1.5")}>
                {showing === "left"
                  ? queue.slice(0, cut).map(({ m, family }) => (
                      <div key={m.id} className="tv-row">
                        <button type="button" onClick={() => setOpen({ is: "person", id: m.id })} className="tv-who">
                          <Face name={m.name} />
                          <span>
                            <b className="tv-name">{m.name}</b>
                            <span className="tv-sub">{[family?.name ?? "No room yet", twins.get(m.id)].filter(Boolean).join(", ")}</span>
                          </span>
                        </button>
                        <SoftButton onClick={() => setOpen({ is: "person", id: m.id })} aria-label={`Choose a room for ${m.name}`}>
                          Place
                        </SoftButton>
                      </div>
                    ))
                  : rooms.slice(0, cut).map((r) => {
                      const free = freeWords(r);
                      const inside = r.members.map(name).filter(Boolean);
                      const called = roomName(r, stay.rooms.indexOf(r));
                      return (
                        <button key={r.id} type="button" onClick={() => setOpen({ is: "room", id: r.id })} className="tv-ex" aria-label={`${called}, ${inside.length ? nameLine(inside, 9) : "empty"}, ${roomLine(r)}, ${free.text}`}>
                          <KeyTag no={r.no} />
                          <span>
                            <b className="tv-name">{inside.length ? nameLine(inside.map(firstName), 4) : r.no.trim() ? "Empty" : called}</b>
                            <span className="tv-sub">{roomLine(r)}</span>
                          </span>
                          <span className={cn("tv-end", free.tone || "text-muted")}>{free.text}</span>
                        </button>
                      );
                    })}
                {cut < count && (
                  <button type="button" onClick={() => setWhole(true)} className="tv-more">
                    Show {count - cut} more
                  </button>
                )}
              </div>
            ) : (
              (query || inList || showing === "rooms") && <p className="tv-line pt-4">{query ? "Nothing here by that name." : showing === "rooms" ? "No rooms yet." : "Nobody in this list is waiting for a room."}</p>
            )}
          </div>
        )}
        <p className="tv-foot">Each traveller sees only their own room.</p>
      </PaperPage>

      {open?.is === "menu" && (
        <Sheet open onClose={close} title={<SheetTitle>Rooms</SheetTitle>}>
          <div className="tv-menu">
            {stay && (
              <MenuLine icon={shares ? "send" : "copy"} onClick={() => setOpen({ is: "list" })}>
                {shares ? "Send the list to the hotel" : "Copy the list for the hotel"}
              </MenuLine>
            )}
            <MenuLine icon="plus" onClick={() => setOpen({ is: "hotel" })}>
              {stay ? "Add another hotel" : "Add the hotel"}
            </MenuLine>
            {stay && (
              <MenuLine icon="pencil" onClick={() => setOpen({ is: "rename" })}>
                Change the hotel&apos;s name or nights
              </MenuLine>
            )}
            <MenuLine icon="users" onClick={() => setOpen({ is: "groups" })} note={families.length ? `${many(families.length, "family or pair", "families and pairs")}` : "People who share a room, placed in one tap"}>
              {families.length ? "Families and pairs" : "Set up families and pairs"}
            </MenuLine>
            {stay && (
              <MenuLine icon="navigate" href={mapsPlaceUrl({ place: stay.hotel, coords: null })} onClick={close}>
                Find the hotel on Google Maps
              </MenuLine>
            )}
          </div>
        </Sheet>
      )}
      {open?.is === "hotel" && (
        <HotelForm
          trip={trip}
          stays={stays}
          all={all}
          onClose={close}
          onSave={(s, say) => {
            save([...stays, s], say);
            openStay(s.id);
          }}
        />
      )}
      {open?.is === "rename" && stay && <HotelEdit stay={stay} onClose={close} onSave={(patch) => save(stays.map((s) => (s.id === stay.id ? { ...s, ...patch } : s)), "Hotel saved")} />}
      {open?.is === "list" && stay && <RoomList stay={stay} onClose={close} />}
      {open?.is === "groups" && <GroupsSheet start="family" onClose={close} />}
      {ctx && open?.is === "fill" && (
        <FillSheet
          key={open.room ?? "next"}
          ctx={ctx}
          start={open.room}
          onSave={(next) => void filled.current.push(save(next))}
          onDone={(changed) => {
            close();
            const steps = filled.current.splice(0);
            if (changed) toast(left.length ? `${people(left.length)} still ${left.length === 1 ? "needs" : "need"} a room` : "Everyone has a room", { label: "Undo", run: undoing(trip.id, steps) });
          }}
          onAddRoom={() => {
            filled.current = [];
            setOpen({ is: "form", id: null });
          }}
        />
      )}
      {ctx && open?.is === "person" && <PersonRoomSheet key={open.id} ctx={ctx} memberId={open.id} onSave={save} onClose={close} onAddRoom={() => setOpen({ is: "form", id: null })} />}
      {ctx && open?.is === "room" && (
        <RoomSheet
          ctx={ctx}
          roomId={open.id}
          onClose={close}
          onMove={(id) => setOpen({ is: "person", id })}
          onFill={() => setOpen({ is: "fill", room: open.id })}
          onEdit={() => setOpen({ is: "form", id: open.id })}
          onRemove={() => {
            const r = stay!.rooms.find((x) => x.id === open.id)!;
            setRooms(
              stay!.rooms.filter((x) => x.id !== r.id),
              `${roomName(r, stay!.rooms.indexOf(r))} removed`,
            );
            close();
          }}
        />
      )}
      {stay && open?.is === "form" && (
        <RoomForm
          stay={stay}
          room={stay.rooms.find((r) => r.id === open.id) ?? null}
          onClose={close}
          onSave={(patch, again) => {
            const old = stay.rooms.find((r) => r.id === open.id);
            // The sheet stays open for the next room and says it itself: a note at the bottom would lie over its buttons
            if (!old && again) {
              const step = save(stays.map((s) => (s.id === stay.id ? { ...s, rooms: [...s.rooms, { id: newId(), ...patch, members: [] }] } : s)));
              return undoing(trip.id, [step]);
            }
            if (old) setRooms(stay.rooms.map((r) => (r.id === old.id ? { ...r, ...patch } : r)), `${patch.no ? `Room ${patch.no}` : "Room"} saved`);
            else setRooms([...stay.rooms, { id: newId(), ...patch, members: [] }], `Room ${patch.no} added`);
            close();
          }}
        />
      )}
    </>
  );
}
