"use client";

/**
 * The agency's tools on a client trip: roll call, rooming, the leader's pack,
 * "Good to know", payment tracking and feedback. Each is a sheet opened from the
 * Manage tab; the traveller's side of them (their room, the notes, the rating form)
 * lives in AgencyBanner.
 *
 * Payments and other travellers' feedback are kept apart from the trip itself, where
 * the database rules let only the agency and its tour leaders read them (lib/agencyPrivate.ts).
 */
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import { FEEDBACK_QUESTIONS, INFO_STARTERS, feedbackSummary, groupPayReminder, guests, payReminder, payState, placeInRoom, rollCallState, roomingText, roomsOf, stayState, travellers, type FeedbackKey, type PayRow } from "@/lib/agency";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { fmtMonthDay, parseISODate, toISODate, tripEndISO, tripPhase } from "@/lib/dates";
import { newId } from "@/lib/ids";
import { amountNote, CURRENCY_META, currencyForLocale, formatMoney, paiseToInput, parseRupees } from "@/lib/money";
import { findsPerson, greetName } from "@/lib/names";
import { ROLL_FRESH_MS, recordOf, type SendWay } from "@/lib/people";
import { repo } from "@/lib/repo";
import { CURRENCIES, type CurrencyCode, type InfoSection, type Member, type Stay, type TripContact, type TripFeedback } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { Segmented } from "../trip/parts";
import { Button, buttonCls } from "../ui/Button";
import { Select, TextArea, TextField } from "../ui/Field";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { RollingNumber } from "../ui/SlidingTabs";
import { AgencyLogo } from "./AgencyLogo";
import { AgencyPage, CARD, CHOICE, DOCK_BTN, EYEBROW, GOLD_BAR, NAVY_BTN, Progress, RecordNote, Slab, Stars, firstName, initials } from "./kit";
import { PersonPicker, useListSearch } from "./People";
import { outgoing, send, shareOut, useDevice, useDialCountries } from "./share";

const SMALL = "press min-h-11 px-3 rounded-xl bg-orbit-50 text-orbit-700 t-label font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0";
const LINK = "min-h-11 t-label font-semibold text-orbit-700";

/** A coloured dot and a few words (the Payments legend) */
function Legend({ dot, children }: { dot: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 t-caption font-semibold text-muted">
      <span aria-hidden className={cn("w-2 h-2 rounded-full shrink-0", dot)} />
      {children}
    </span>
  );
}

function Avatar({ name, tone = "plain" }: { name: string; tone?: "plain" | "gold" | "red" }) {
  return (
    <span aria-hidden className={cn("w-9 h-9 rounded-full flex items-center justify-center t-caption font-bold shrink-0", tone === "gold" ? "bg-gold-50 text-gold-800" : tone === "red" ? "bg-danger-tint text-danger" : "bg-orbit-100 text-orbit-600 dark:text-orbit-700")}>
      {initials(name)}
    </span>
  );
}

type Edge = "gold" | "green" | "red" | "none";
const EDGE: Record<Edge, string> = { gold: "border-l-[5px] border-l-gold-400", green: "border-l-[5px] border-l-success", red: "border-l-[5px] border-l-danger-solid", none: "" };
const TONE: Record<Edge, string> = { gold: "text-gold-800", green: "text-success", red: "text-danger", none: "text-muted" };

/** A card with a title, a count on the right and a coloured edge: the same shape as on To-do and the Plan. */
function Group({ edge = "none", title, count, action, children }: { edge?: Edge; title: string; count?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={cn("bg-card rounded-card border border-line shadow-xs overflow-hidden divide-y divide-line", EDGE[edge])}>
      <div className="pl-4 pr-3 min-h-11 flex items-center justify-between gap-2">
        <h3 className="t-title text-ink">{title}</h3>
        {action ?? (count ? <span className={cn("t-label font-semibold pr-1", TONE[edge])}>{count}</span> : null)}
      </div>
      {children}
    </section>
  );
}

function Row({ left, title, meta, tone = "text-muted", right }: { left: ReactNode; title: string; meta?: string; tone?: string; right?: ReactNode }) {
  return (
    <div className="min-h-14 pl-4 pr-3 py-2 flex items-center gap-3">
      {left}
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink truncate">{title}</span>
        {meta && <span className={cn("block t-label", tone)}>{meta}</span>}
      </span>
      {right}
    </div>
  );
}

function Bar({ value, total, color = "bg-orbit-600", label }: { value: number; total: number; color?: string; label: string }) {
  return (
    <div role="img" aria-label={label} className="h-2 rounded-full bg-well overflow-hidden">
      <div className={cn("h-full rounded-full transition-[width]", color)} style={{ width: `${total ? Math.round((value / total) * 100) : 0}%` }} />
    </div>
  );
}

function IconTile({ icon }: { icon: IconName }) {
  return (
    <span aria-hidden className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
      <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
    </span>
  );
}

const tel = (phone: string) => phone.replace(/[^\d+]/g, "");

function CallLink({ phone, who }: { phone: string; who: string }) {
  if (!tel(phone)) return null;
  return (
    <a href={`tel:${tel(phone)}`} aria-label={`Call ${who}`} className={SMALL}>
      <Icon name="phone" className="w-4 h-4" strokeWidth={2} />
      Call
    </a>
  );
}

// ---------------------------------------------------------------------------
// Roll call
// ---------------------------------------------------------------------------

/** How long a roll call stays "the current one": after that, opening the sheet starts a fresh count. */
const ROLL_CALL_KEEP_MS = ROLL_FRESH_MS;

const int = (n: number) => String(Math.round(n));

export function RollCallSheet({ place, onClose }: { place?: string; onClose: () => void }) {
  const { trip, user } = useTripData();
  const fresh = !trip.rollCall || Date.now() - trip.rollCall.at > ROLL_CALL_KEEP_MS;
  const [label, setLabel] = useState(fresh ? (place ?? "") : (trip.rollCall?.label ?? ""));
  const [started, setStarted] = useState(!fresh);
  const state = rollCallState(started ? trip : { ...trip, rollCall: null });
  const everyone = guests(trip);
  const search = useListSearch(everyone.length, `Search ${everyone.length} travellers`);
  const listed = everyone.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone));
  const room = (m: Member) => {
    const r = roomsOf(trip, m.id);
    return r.length === 1 ? `Room ${r[0].room.no}` : undefined;
  };

  // Every tap is saved, so a second leader or the office sees the same count
  function save(here: string[]) {
    setStarted(true);
    void repo()
      .updateTrip(trip.id, { rollCall: { label: label.trim() || "Roll call", here, at: Date.now(), by: user.id } }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save the roll call"));
  }
  const ticked = state.here.map((m) => m.id);
  const isHere = new Set(ticked);
  const toggle = (m: Member) => save(isHere.has(m.id) ? ticked.filter((id) => id !== m.id) : [...ticked, m.id]);

  return (
    <Sheet
      open
      onClose={onClose}
      title="Roll call"
      snapPoints={["half", "full"]}
      initialSnap="full"
      footer={
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="lg" disabled={!state.missing.length} onClick={() => save(everyone.map((m) => m.id))}>
              Everyone is here
            </Button>
            <Button size="lg" onClick={onClose}>
              Done
            </Button>
          </div>
          <p className="t-label text-muted text-center">Names come from your list, app or no app.</p>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted">Count the group before the bus moves. Tap each person who is here.</p>
        <TextField id="rc-label" label="Where" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => started && save(ticked)} placeholder="e.g., Hotel lobby" />
        <div className="text-center space-y-2 py-1">
          <p className="flex items-baseline justify-center gap-1.5" aria-live="polite">
            <RollingNumber value={state.here.length} format={int} className="t-hero text-ink" />
            <span className="t-body font-bold text-muted">of {state.total} here</span>
          </p>
          <Progress value={state.here.length} total={state.total} fill={{ background: "var(--color-success)" }} label={`${state.here.length} of ${state.total} travellers are here`} />
          <p className={cn("t-label font-bold", state.missing.length ? "text-gold-800" : "text-success")}>{state.total === 0 ? "" : state.missing.length ? `${state.missing.length} missing` : "Everyone is here"}</p>
        </div>
        {state.total === 0 && <p className="t-label text-muted">Add travellers to the trip first: the roll call uses that list.</p>}
        {search.box}
        {search.query && listed.length === 0 && <p className="t-label text-muted">No one by that name on this trip.</p>}
        <div className="grid grid-cols-2 gap-1.5">
          {listed.map((m) => {
            const on = isHere.has(m.id);
            const r = room(m);
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(m)}
                className={cn("press min-h-12 px-3 py-1.5 rounded-xl border-[1.5px] flex items-center gap-2 text-left transition-colors duration-200", on ? "bg-success-tint border-success-line text-success" : "bg-card border-line text-ink")}
              >
                <span aria-hidden className={cn("w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors duration-200", on ? "bg-success border-success text-card" : "border-control")}>
                  {on && <Icon name="check" className="w-3 h-3" strokeWidth={3.6} />}
                </span>
                <span className="min-w-0">
                  <span className="block t-label font-bold truncate">{m.name}</span>
                  {r && <span className="block t-label text-muted truncate">{r}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Rooming
// ---------------------------------------------------------------------------

export function RoomingSheet({ onClose }: { onClose: () => void }) {
  const { trip } = useTripData();
  const device = useDevice();
  const stays = useMemo(() => trip.stays ?? [], [trip.stays]);
  const [stayId, setStayId] = useState(stays[0]?.id ?? "");
  const [addingStay, setAddingStay] = useState(stays.length === 0);
  const [hotel, setHotel] = useState("");
  const [when, setWhen] = useState("");
  const [addingRoom, setAddingRoom] = useState(false);
  const [no, setNo] = useState("");
  const [kind, setKind] = useState("Twin");
  const stay = stays.find((s) => s.id === stayId) ?? stays[0];
  const name = (id: string) => trip.members.find((m) => m.id === id)?.name ?? "Removed";

  const save = (next: Stay[]) =>
    repo()
      .updateTrip(trip.id, { stays: next }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save the rooming list"));

  function addStay(e: FormEvent) {
    e.preventDefault();
    if (!hotel.trim()) return;
    const s: Stay = { id: newId(), hotel: hotel.trim(), when: when.trim(), rooms: [] };
    void save([...stays, s]);
    setStayId(s.id);
    setHotel("");
    setWhen("");
    setAddingStay(false);
    setAddingRoom(true);
  }

  function addRoom(e: FormEvent) {
    e.preventDefault();
    if (!stay || !no.trim()) return;
    void save(stays.map((s) => (s.id === stay.id ? { ...s, rooms: [...s.rooms, { id: newId(), no: no.trim(), kind: kind.trim(), members: [] }] } : s)));
    // The next room number is usually the next one up
    setNo(/^\d+$/.test(no.trim()) ? String(Number(no.trim()) + 1) : "");
  }

  const st = stay ? stayState(trip, stay) : null;
  const search = useListSearch(st?.unplaced.length ?? 0, "Search travellers with no room yet");

  return (
    <Sheet
      open
      onClose={onClose}
      title="Rooming"
      footer={
        stay && !addingStay ? (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={async () => {
                const r = await shareOut(device, { title: `${trip.name}: rooming list`, text: roomingText(trip, stay) });
                if (r === "copied") toast("Rooming list copied");
              }}
              className={buttonCls({ variant: "primary", size: "lg", className: "flex-1" })}
            >
              <Icon name={device === "computer" ? "copy" : "share"} className="w-4 h-4" strokeWidth={2.2} />
              {device === "computer" ? "Copy for the hotel" : "Share with the hotel"}
            </button>
            <Button variant="secondary" size="lg" onClick={() => setAddingRoom(true)}>
              Add room
            </Button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-3">
        {stays.length > 1 && !addingStay && <Segmented label="Hotel stay" value={stay?.id ?? ""} onChange={setStayId} options={stays.map((s) => ({ key: s.id, label: s.when ? `${s.hotel} · ${s.when}` : s.hotel }))} />}

        {addingStay ? (
          <form onSubmit={addStay} className="bg-card rounded-2xl border border-line p-4 space-y-3">
            <h3 className="t-title text-ink">{stays.length ? "Another hotel stay" : "Which hotel?"}</h3>
            <TextField id="st-hotel" label="Hotel" required maxLength={50} value={hotel} onChange={(e) => setHotel(e.target.value)} placeholder="e.g., Hotel Ganges View" autoFocus />
            <TextField id="st-when" label="Nights" maxLength={30} value={when} onChange={(e) => setWhen(e.target.value)} placeholder="e.g., 2 nights, Dec 18 – 20" />
            <div className="flex gap-2">
              <Button type="submit" size="md" className="flex-1" disabled={!hotel.trim()}>
                Add stay
              </Button>
              {stays.length > 0 && (
                <Button variant="secondary" size="md" onClick={() => setAddingStay(false)}>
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
                <Bar value={st.placed} total={st.total} label={`${st.placed} of ${st.total} travellers have a room`} />
                <div className="flex items-center justify-between gap-2">
                  <span className="t-label text-muted">{[stay.when, `${stay.rooms.length} room${stay.rooms.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</span>
                  <button type="button" onClick={() => setAddingStay(true)} className={LINK}>
                    Add another stay
                  </button>
                </div>
              </div>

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
                  <div className="flex gap-2">
                    <Button type="submit" size="md" className="flex-1" disabled={!no.trim()}>
                      Add room
                    </Button>
                    <Button variant="secondary" size="md" onClick={() => setAddingRoom(false)}>
                      Done
                    </Button>
                  </div>
                </form>
              )}

              {st.unplaced.length > 0 && (
                <Group edge="gold" title="No room yet" count={`${st.unplaced.length} left`}>
                  {search.box && <div className="p-2.5">{search.box}</div>}
                  {st.unplaced.filter((m) => findsPerson(search.query, m.name)).map((m) => (
                    <Row
                      key={m.id}
                      left={<Avatar name={m.name} tone="gold" />}
                      title={m.name}
                      right={
                        stay.rooms.length ? (
                          <select
                            aria-label={`Room for ${m.name}`}
                            value=""
                            onChange={(e) => e.target.value && void save(placeInRoom(stays, stay.id, m.id, e.target.value))}
                            className="min-h-9 max-w-[7.5rem] pl-3 pr-1 rounded-full border border-orbit-200 bg-card text-orbit-700 t-label font-semibold shrink-0"
                          >
                            <option value="">Place</option>
                            {stay.rooms.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.no} ({r.members.length})
                              </option>
                            ))}
                          </select>
                        ) : undefined
                      }
                    />
                  ))}
                </Group>
              )}

              {stay.rooms.length > 0 ? (
                <Group edge="green" title="Rooms" count={`${stay.rooms.filter((r) => r.members.length).length} filled`}>
                  {stay.rooms.map((r) => (
                    <div key={r.id} className="pl-4 pr-3 py-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="t-body font-semibold text-ink">Room {r.no}</span>
                        <span className="flex items-center gap-2 t-label text-muted">
                          {r.kind}
                          {r.members.length === 0 && (
                            <button type="button" onClick={() => void save(stays.map((s) => (s.id === stay.id ? { ...s, rooms: s.rooms.filter((x) => x.id !== r.id) } : s)))} className="min-h-9 t-label font-semibold text-orbit-700">
                              Remove
                            </button>
                          )}
                        </span>
                      </div>
                      {r.members.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {r.members.map((id) => (
                            <button key={id} type="button" onClick={() => void save(placeInRoom(stays, stay.id, id, null))} aria-label={`Take ${name(id)} out of room ${r.no}`} className="min-h-9 max-w-full pl-3 pr-2 rounded-full bg-orbit-50 text-ink t-label font-semibold inline-flex items-center gap-1.5">
                              <span className="min-w-0 truncate">{name(id)}</span>
                              <Icon name="x" className="w-3.5 h-3.5 text-muted shrink-0" strokeWidth={2.4} />
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="t-label text-muted">Empty. Use “Place” on a traveller to put them here.</p>
                      )}
                    </div>
                  ))}
                </Group>
              ) : (
                !addingRoom && <p className="t-label text-muted">Add the rooms the hotel has given you, then place each traveller.</p>
              )}
            </>
          )
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Tour leader and leader's pack
// ---------------------------------------------------------------------------

export function PackSheet({ onClose }: { onClose: () => void }) {
  const { trip, user } = useTripData();
  const agency = trip.agency!;
  const owner = agency.ownerId === user.id;
  const leaders = agency.leaders ?? [];
  const contacts = trip.contacts ?? [];
  const canLead = travellers(trip).filter((m) => m.userId && !leaders.includes(m.userId));
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState<null | "contact" | "urgent">(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");

  const saveLeaders = (next: string[]) =>
    repo()
      .updateTrip(trip.id, { agency: { ...agency, leaders: next } }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save"));
  const saveContacts = (next: TripContact[]) =>
    repo()
      .updateTrip(trip.id, { contacts: next }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save"));

  function addContact(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    void saveContacts([...contacts, { id: newId(), name: name.trim(), note: note.trim(), phone: phone.trim(), ...(adding === "urgent" ? { urgent: true } : {}) }]);
    setName("");
    setNote("");
    setPhone("");
    setAdding(null);
  }

  const contactRow = (c: TripContact) => (
    <Row
      key={c.id}
      left={<IconTile icon={c.urgent ? "alert" : "users"} />}
      title={c.name}
      meta={c.note || undefined}
      right={
        <span className="flex items-center shrink-0">
          <CallLink phone={c.phone} who={c.name} />
          <button type="button" onClick={() => void saveContacts(contacts.filter((x) => x.id !== c.id))} aria-label={`Remove ${c.name}`} className="w-11 h-11 -mr-2 rounded-full text-muted flex items-center justify-center">
            <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
          </button>
        </span>
      }
    />
  );

  const form = (
    <form onSubmit={addContact} className="p-4 space-y-3">
      <TextField id="ct-name" label="Who" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder={adding === "urgent" ? "e.g., Nearest hospital" : "e.g., Suresh, bus driver"} autoFocus />
      <TextField id="ct-note" label="Details" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} placeholder={adding === "urgent" ? "e.g., Heritage Hospital, Lanka" : "e.g., MH 12 AB 1234, or booking GV-48213"} />
      <TextField id="ct-phone" label="Phone" type="tel" inputMode="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="With country code" />
      <div className="flex gap-2">
        <Button type="submit" size="md" className="flex-1" disabled={!name.trim()}>
          Add
        </Button>
        <Button variant="secondary" size="md" onClick={() => setAdding(null)}>
          Cancel
        </Button>
      </div>
    </form>
  );

  return (
    <Sheet open onClose={onClose} title="Leader's pack">
      <div className="space-y-3">
        <Group
          title="Who runs this trip"
          action={
            owner && canLead.length > 0 && !picking ? (
              <button type="button" onClick={() => setPicking(true)} className={SMALL}>
                Add a leader
              </button>
            ) : undefined
          }
        >
          <Row left={<AgencyLogo name={agency.name} logo={agency.logo} className="w-10 h-10 t-label font-semibold" />} title={agency.name} meta="Owner" />
          {leaders.map((uid) => {
            const m = trip.members.find((x) => x.userId === uid);
            return m ? (
              <Row
                key={uid}
                left={<Avatar name={m.name} />}
                title={m.name}
                meta="Tour leader · on this trip only"
                right={
                  owner ? (
                    <button type="button" onClick={() => void saveLeaders(leaders.filter((x) => x !== uid))} aria-label={`${m.name} is no longer a leader`} className="w-11 h-11 -mr-2 rounded-full text-muted flex items-center justify-center shrink-0">
                      <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
                    </button>
                  ) : undefined
                }
              />
            ) : null;
          })}
          {picking && (
            <div className="p-4 space-y-3">
              <Select
                id="ld-who"
                label="Make a tour leader"
                value=""
                onChange={(e) => {
                  if (e.target.value) void saveLeaders([...leaders, e.target.value]);
                  setPicking(false);
                }}
              >
                <option value="">Choose a traveller who has joined</option>
                {canLead.map((m) => (
                  <option key={m.id} value={m.userId!}>
                    {m.name}
                  </option>
                ))}
              </Select>
              <button type="button" onClick={() => setPicking(false)} className={LINK}>
                Cancel
              </button>
            </div>
          )}
          <p className="px-4 py-3 t-label text-muted">
            A leader can take roll call, send updates, share tickets and edit the plan. They can&apos;t see your other trips.
            {owner && canLead.length === 0 && leaders.length === 0 ? " Ask your leader to join the trip with the invite first." : ""}
          </p>
        </Group>

        <Group
          title="Contacts and bookings"
          action={
            adding !== "contact" ? (
              <button type="button" onClick={() => setAdding("contact")} className={SMALL}>
                Add
              </button>
            ) : undefined
          }
        >
          {contacts.filter((c) => !c.urgent).map(contactRow)}
          {adding === "contact" ? form : contacts.filter((c) => !c.urgent).length === 0 && <p className="px-4 py-3 t-label text-muted">Hotel desk, driver, guide, with a booking or vehicle number.</p>}
        </Group>

        <Group
          edge="red"
          title="In an emergency"
          action={
            adding !== "urgent" ? (
              <button type="button" onClick={() => setAdding("urgent")} className={SMALL}>
                Add
              </button>
            ) : undefined
          }
        >
          {agency.phone && <Row left={<IconTile icon="phone" />} title="Agency office" meta={[agency.name, agency.city].filter(Boolean).join(", ")} right={<CallLink phone={agency.phone} who="the agency office" />} />}
          {contacts.filter((c) => c.urgent).map(contactRow)}
          {adding === "urgent" ? form : contacts.filter((c) => c.urgent).length === 0 && <p className="px-4 py-3 t-label text-muted">Add the nearest hospital and a local helper for each town.</p>}
        </Group>
        <p className="t-label text-muted text-center">Saved with the trip, so it opens without signal.</p>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Good to know
// ---------------------------------------------------------------------------

/** What travellers read. Lines starting a new line become separate points. */
export function InfoCards({ sections }: { sections: InfoSection[] }) {
  return (
    <>
      {sections
        .filter((s) => s.text.trim())
        .map((s) => (
          <section key={s.id} className="bg-card rounded-2xl border border-line shadow-xs px-4 py-3.5 space-y-1.5">
            <h3 className="t-title text-ink">{s.title}</h3>
            <ul className="list-disc pl-[18px] space-y-1 t-body text-ink">
              {s.text
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean)
                .map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
            </ul>
          </section>
        ))}
    </>
  );
}

export function InfoSheet({ edit, onClose }: { edit: boolean; onClose: () => void }) {
  const { trip } = useTripData();
  const [sections, setSections] = useState<InfoSection[]>(() => (trip.info?.length ? trip.info : edit ? INFO_STARTERS.map((title) => ({ id: newId(), title, text: "" })) : []));
  const [busy, setBusy] = useState(false);
  const patch = (id: string, p: Partial<InfoSection>) => setSections((list) => list.map((s) => (s.id === id ? { ...s, ...p } : s)));

  async function save() {
    setBusy(true);
    try {
      await repo().updateTrip(trip.id, { info: sections.map((s) => ({ ...s, title: s.title.trim(), text: s.text.trim() })).filter((s) => s.title && s.text) }, trip);
      toast("Saved. Travellers see it on their Plan");
      onClose();
    } catch (e) {
      toastError((e as Error).message || "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  if (!edit) {
    return (
      <Sheet open onClose={onClose} title="Good to know">
        <div className="space-y-3">
          <p className="t-label text-muted">From {trip.agency?.name ?? "your agency"}</p>
          <InfoCards sections={trip.info ?? []} />
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Good to know"
      footer={
        <Button size="lg" full loading={busy} onClick={() => void save()}>
          Save
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="t-label text-muted">The questions every group asks, answered once. One point per line. Empty sections are left out.</p>
        {sections.map((s) => (
          <div key={s.id} className="bg-card rounded-2xl border border-line p-4 space-y-3">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextField id={`in-t-${s.id}`} label="Heading" maxLength={40} value={s.title} onChange={(e) => patch(s.id, { title: e.target.value })} />
              </div>
              <button type="button" onClick={() => setSections((list) => list.filter((x) => x.id !== s.id))} aria-label={`Remove ${s.title || "this section"}`} className="w-11 h-12 rounded-full text-muted flex items-center justify-center shrink-0">
                <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
              </button>
            </div>
            <TextArea id={`in-x-${s.id}`} label="Points" rows={3} maxLength={600} value={s.text} onChange={(e) => patch(s.id, { text: e.target.value })} placeholder={s.title === "Meeting point" ? "Pune station, platform 1\nFriday at 4:30 AM" : "One point per line"} />
          </div>
        ))}
        <button type="button" onClick={() => setSections((list) => [...list, { id: newId(), title: "", text: "" }])} className={SMALL}>
          <Icon name="plus" className="w-4 h-4" strokeWidth={2.6} />
          Add a section
        </button>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Payment tracking (a record only: Orbit never collects or holds money)
// ---------------------------------------------------------------------------

const SEND_ONE: Record<SendWay, string> = { whatsapp: "Send on WhatsApp", share: "Share reminder", copy: "Copy reminder" };
const SEND_NOTE: Record<SendWay, string> = {
  whatsapp: "Opens their WhatsApp chat with this message ready. You press send.",
  share: "You send it in your own chat, the way you always do.",
  copy: "Copies the message, to paste into your own chat or email.",
};

/** What every reminder on this trip needs: the texts, and how each would go out from this device. */
function useReminders(fmt: (n: number) => string, dueLabel: string | null) {
  const { trip } = useTripData();
  const device = useDevice();
  const countries = useDialCountries(trip);
  // The agency's own UPI ID, when its profile has one: the client can copy it straight into any UPI app
  const upi = trip.pay?.currency === "INR" ? trip.members.find((m) => m.userId === trip.agency?.ownerId)?.upiId : null;
  const title = `${trip.name}: payment reminder`;
  const textFor = (r: PayRow) => payReminder(trip, r, fmt, dueLabel, upi);
  const outFor = (r: PayRow) => outgoing(recordOf(trip, r.member.id).phone, textFor(r), countries, device);
  return { trip, device, title, textFor, outFor, groupText: groupPayReminder(trip, dueLabel, upi) };
}

/**
 * Payment reminders. One traveller: their message, sent their way. Several: one private message each, sent one
 * after another from the list, so nobody sees what anyone else owes; the group message names no one and no amount.
 */
export function RemindSheet({ rows, fmt, dueLabel, onClose }: { rows: PayRow[]; fmt: (n: number) => string; dueLabel: string | null; onClose: () => void }) {
  return rows.length === 1 ? <RemindOne row={rows[0]} fmt={fmt} dueLabel={dueLabel} onClose={onClose} /> : <RemindMany rows={rows} fmt={fmt} dueLabel={dueLabel} onClose={onClose} />;
}

function RemindOne({ row, fmt, dueLabel, onClose }: { row: PayRow; fmt: (n: number) => string; dueLabel: string | null; onClose: () => void }) {
  const { trip, title, textFor, outFor } = useReminders(fmt, dueLabel);
  const text = textFor(row);
  const out = outFor(row);
  const phone = recordOf(trip, row.member.id).phone;

  async function go(copy: boolean) {
    const r = copy ? ((await copyText(text)) ? "copied" : "failed") : await send(out, { title, text });
    if (r === "copied") toast("Reminder copied: paste it in your chat");
    if (r === "failed") toastError("Couldn't copy the reminder");
    else onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Payment reminder"
      footer={
        <div className="space-y-2">
          <Button size="lg" full onClick={() => void go(false)}>
            <Icon name={out.way === "copy" ? "copy" : out.way === "whatsapp" ? "send" : "share"} className="w-4 h-4" strokeWidth={2.2} />
            {SEND_ONE[out.way]}
          </Button>
          {out.way === "whatsapp" && (
            <Button variant="secondary" size="lg" full onClick={() => void go(true)}>
              Copy the message
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted break-words">{`For ${row.member.name} · ${fmt(row.owes)} still due`}</p>
        <p className="bg-card rounded-2xl border border-line p-3.5 t-label font-semibold font-mono text-ink whitespace-pre-wrap break-words">{text}</p>
        <p className="t-label text-muted">{SEND_NOTE[out.way]}</p>
        {phone && out.way !== "whatsapp" && <p className="t-label text-muted">{`To open their WhatsApp chat from here, save their number with its country code, like +44.`}</p>}
      </div>
    </Sheet>
  );
}

function RemindMany({ rows, fmt, dueLabel, onClose }: { rows: PayRow[]; fmt: (n: number) => string; dueLabel: string | null; onClose: () => void }) {
  const { trip, device, title, textFor, outFor, groupText } = useReminders(fmt, dueLabel);
  /** Member id → what happened when their reminder was sent from here */
  const [done, setDone] = useState<Record<string, "opened" | "copied">>({});
  const search = useListSearch(rows.length, `Search ${rows.length} travellers`);
  const listed = rows.filter((r) => findsPerson(search.query, r.member.name, recordOf(trip, r.member.id).phone));
  const next = rows.find((r) => !done[r.member.id]);
  const count = Object.keys(done).length;

  async function sendTo(r: PayRow) {
    const result = await send(outFor(r), { title, text: textFor(r) });
    if (result === "failed") {
      toastError("Couldn't copy the reminder");
      return;
    }
    setDone((d) => ({ ...d, [r.member.id]: result }));
    if (result === "copied") toast(`Reminder for ${greetName(r.member.name)} copied: paste it in your chat with them`);
  }

  async function sendGroup() {
    const r = await shareOut(device, { title, text: groupText });
    if (r === "copied") toast("Group message copied: paste it in your group");
    if (r === "failed") toastError("Couldn't copy the message");
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Payment reminders"
      snapPoints={["half", "full"]}
      initialSnap="full"
      footer={
        <div className="space-y-2">
          {next ? (
            <Button size="lg" full onClick={() => void sendTo(next)}>
              <Icon name={outFor(next).way === "copy" ? "copy" : "send"} className="w-4 h-4 shrink-0" strokeWidth={2.2} />
              <span className="min-w-0 truncate">{`${outFor(next).way === "copy" ? "Copy for" : "Send to"} ${greetName(next.member.name)}`}</span>
            </Button>
          ) : (
            <Button size="lg" full onClick={onClose}>
              Done
            </Button>
          )}
          <Button variant="secondary" size="lg" full onClick={() => void sendGroup()}>
            {device === "computer" ? "Copy a group message" : "Share a group message"}
          </Button>
          <p className="t-label text-muted text-center">The group message names no one and no amount.</p>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted">One private message each, so nobody sees what anyone else owes. Send them one after another.</p>
        <p className="t-label font-bold text-ink tabular-nums" aria-live="polite">{`${count} of ${rows.length} done`}</p>
        {search.box}
        {search.query && listed.length === 0 && <p className="t-label text-muted">No one by that name still owes.</p>}
        {listed.length > 0 && (
          <ul className={cn(CARD, "overflow-hidden divide-y divide-line")}>
            {listed.map((r) => {
              const way = outFor(r).way;
              const state = done[r.member.id];
              return (
                <li key={r.member.id} className="min-h-[62px] pl-3.5 pr-2.5 py-2.5 flex items-center gap-3">
                  <Avatar name={r.member.name} />
                  <span className="flex-1 min-w-0">
                    <span className="block t-body font-semibold text-ink break-words">{r.member.name}</span>
                    <span className="flex flex-wrap items-center gap-x-2 t-caption font-medium text-muted tabular-nums">
                      {`${fmt(r.owes)} due`}
                      {state && (
                        <span className="inline-flex items-center gap-1 font-bold text-success">
                          <Icon name="check" className="w-3.5 h-3.5" strokeWidth={2.8} />
                          {state === "copied" ? "Copied" : way === "whatsapp" ? "Chat opened" : "Shared"}
                        </span>
                      )}
                    </span>
                  </span>
                  <button type="button" onClick={() => void sendTo(r)} aria-label={`${way === "copy" ? "Copy the reminder for" : "Send the reminder to"} ${r.member.name}`} className={SMALL}>
                    {way === "copy" ? "Copy" : state ? "Again" : "Send"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/** What came in from one traveller. Saved on the trip as a record; no money moves. */
export function RecordSheet({ who: initial, owing, all, onClose }: { who: string; owing: PayRow[]; all: Member[]; onClose: () => void }) {
  const { trip } = useTripData();
  const pay = trip.pay!;
  const fmt = (n: number) => formatMoney(n, pay.currency);
  const choices = owing.length ? owing.map((r) => r.member) : all;
  const [who, setWho] = useState(choices.some((m) => m.id === initial) ? initial : (choices[0]?.id ?? ""));
  const [amount, setAmount] = useState("");
  const m = all.find((x) => x.id === who);
  const owes = Math.max(0, pay.price - (pay.paid[who] ?? 0));
  const got = parseRupees(amount) ?? 0;
  const amountRead = amountNote(amount, pay.currency);
  const quick = [...new Set([owes, Math.round(owes / 2)])].filter((v) => v > 0);

  function record(e: FormEvent) {
    e.preventDefault();
    if (!m || !got) return;
    void repo()
      .updateTrip(trip.id, { pay: { ...pay, paid: { ...pay.paid, [who]: (pay.paid[who] ?? 0) + got } } }, trip)
      .catch((err: Error) => toastError(err.message || "Couldn't save"));
    toast(`Recorded ${fmt(got)} from ${m.name}`);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Record a payment"
      footer={
        <Button type="submit" form="pay-record" size="lg" full disabled={!got || !m}>
          {got && m ? `Save · ${fmt(got)} from ${firstName(m.name)}` : "Enter the amount"}
        </Button>
      }
    >
      <form id="pay-record" onSubmit={record} className="space-y-3">
        <p className={EYEBROW}>Received from</p>
        <div className="-mt-1">
          <PersonPicker people={choices} value={who} onChange={setWho} label="Received from" phoneOf={(c) => recordOf(trip, c.id).phone} />
        </div>
        <label htmlFor="pay-amt" className={cn(EYEBROW, "block")}>
          Amount received
        </label>
        <div className="-mt-1 flex items-center gap-2 bg-card rounded-2xl border-[1.5px] border-line focus-within:border-orbit-600 shadow-xs pl-4 pr-2 transition-colors">
          <span aria-hidden className="t-display text-muted">
            {CURRENCY_META[pay.currency].symbol}
          </span>
          <input id="pay-amt" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus aria-describedby={amountRead ? "pay-amt-read" : undefined} className="flex-1 min-w-0 min-h-14 bg-transparent outline-none t-display text-ink placeholder:text-placeholder" />
        </div>
        {amountRead && (
          <p id="pay-amt-read" role="status" className="t-label font-semibold text-muted">
            {amountRead}
          </p>
        )}
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {quick.map((v, i) => (
              <button key={v} type="button" onClick={() => setAmount(paiseToInput(v))} className="press min-h-11 px-3 rounded-xl bg-orbit-50 text-orbit-700 t-label font-extrabold">
                {i === 0 ? `Full balance ${fmt(v)}` : fmt(v)}
              </button>
            ))}
          </div>
        )}
        <p className="t-label text-muted">{m ? (got ? (got >= owes ? `${firstName(m.name)} will show as paid in full.` : `${fmt(owes - got)} will still be due after this.`) : owes ? `${m.name} still owes ${fmt(owes)}.` : `${m.name} has paid in full.`) : ""}</p>
        <RecordNote />
      </form>
    </Sheet>
  );
}

export function PaymentsSheet({ onClose }: { onClose: () => void }) {
  const { trip } = useTripData();
  const pay = trip.pay ?? null;
  const [setup, setSetup] = useState(!pay);
  const [price, setPrice] = useState(pay ? paiseToInput(pay.price) : "");
  const [currency, setCurrency] = useState<CurrencyCode>(pay?.currency ?? currencyForLocale(typeof navigator === "undefined" ? undefined : navigator.language));
  const [due, setDue] = useState(pay?.due ?? "");
  const [recording, setRecording] = useState<string | null>(null);
  const [reminding, setReminding] = useState<PayRow[] | null>(null);
  const [showFull, setShowFull] = useState(true);
  const today = toISODate(new Date());
  const state = useMemo(() => payState(trip, today), [trip, today]);
  const all = guests(trip);
  const fmt = (n: number) => formatMoney(n, pay?.currency ?? currency);
  const dueLabel = pay?.due ? fmtMonthDay(parseISODate(pay.due)) : null;
  const pastDue = !!pay?.due && today > pay.due;
  const owing = [...state.overdue, ...state.pending];
  const total = state.received + state.due;
  const search = useListSearch(all.length, `Search ${all.length} travellers`);
  const found = (list: PayRow[]) => (search.query ? list.filter((r) => findsPerson(search.query, r.member.name, recordOf(trip, r.member.id).phone)) : list);
  const overdue = found(state.overdue);
  const pending = found(state.pending);
  const full = found(state.full);

  const save = (next: NonNullable<typeof trip.pay>) =>
    repo()
      .updateTrip(trip.id, { pay: next }, trip)
      .catch((e: Error) => toastError(e.message || "Couldn't save"));

  function saveSetup(e: FormEvent) {
    e.preventDefault();
    const p = parseRupees(price);
    if (!p) return;
    void save({ price: p, currency, due: due || null, paid: pay?.paid ?? {} });
    setSetup(false);
  }

  const row = (r: PayRow, i: number) => (
    <div key={r.member.id} style={{ "--i": Math.min(i, 12) } as React.CSSProperties} className="min-h-[62px] pl-3.5 pr-2.5 py-2.5 flex items-center gap-3">
      <Avatar name={r.member.name} />
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink break-words">{r.member.name}</span>
        <span className="block t-caption font-medium text-muted tabular-nums">{r.paid ? `Paid ${fmt(r.paid)} · ${fmt(r.owes)} due` : `${fmt(r.owes)} due`}</span>
      </span>
      <span className="flex items-center gap-0.5 shrink-0">
        <button type="button" onClick={() => setReminding([r])} aria-label={`Remind ${r.member.name}`} className="press min-h-11 px-2.5 rounded-full text-orbit-600 dark:text-orbit-300 t-caption font-bold">
          Remind
        </button>
        <button type="button" onClick={() => setRecording(r.member.id)} aria-label={`Record a payment from ${r.member.name}`} className={cn("press min-h-11 px-3.5 rounded-full t-caption font-bold", NAVY_BTN)}>
          Record
        </button>
      </span>
    </div>
  );

  if (setup) {
    return (
      <AgencyPage
        title="Payments"
        backLabel={pay ? "Back to Payments" : "Back to Manage"}
        onClose={pay ? () => setSetup(false) : onClose}
        footer={
          <Button type="submit" form="pay-setup" size="lg" full disabled={!parseRupees(price)}>
            {pay ? "Save" : "Start tracking"}
          </Button>
        }
      >
        <form id="pay-setup" onSubmit={saveSetup} className="space-y-4 pt-1">
          <p className="t-body font-semibold text-muted">Set what each traveller pays. Then record what comes in and see who still owes.</p>
          <div className="flex gap-2">
            <div className="flex-1">
              <TextField id="pay-price" label="Price per person" required inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g., 18500" autoFocus helper={amountNote(price, currency) ?? undefined} />
            </div>
            <div className="w-28">
              <Select id="pay-cur" label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c} {CURRENCY_META[c].symbol}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <TextField id="pay-due" label="Pay in full by (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} helper="After this date, anyone who still owes shows as overdue." />
          <RecordNote>A record only. Orbit never collects or holds money. Travellers pay you the way they always do.</RecordNote>
        </form>
      </AgencyPage>
    );
  }

  return (
    <>
      <AgencyPage
        title="Payments"
        backLabel="Back to Manage"
        onClose={onClose}
        dock={
          owing.length > 0 && (
            <button type="button" onClick={() => setReminding(owing)} className={DOCK_BTN}>
              <Icon name="bell" className="w-[18px] h-[18px]" strokeWidth={2.2} />
              Remind everyone who owes
            </button>
          )
        }
      >
        <div className="space-y-3 pt-1.5">
          <section aria-label="Received so far" className={cn(CARD, "px-4 pt-4 pb-4")}>
            <div className="flex items-start justify-between gap-2">
              <p className="t-caption font-medium text-muted">Received so far</p>
              <button type="button" onClick={() => setSetup(true)} aria-label="Change the price or the due date" className="-mt-3 -mr-2 min-h-11 px-2 t-label font-bold text-orbit-600 dark:text-orbit-300">
                Change
              </button>
            </div>
            <RollingNumber value={state.received} format={fmt} className="block t-hero font-bold text-ink -mt-2.5" />
            <p className="t-caption font-medium text-muted tabular-nums mt-0.5">
              of {fmt(total)} · {fmt(pay!.price)} per person
            </p>
            <Progress value={state.received} total={total} fill={GOLD_BAR} height="h-1.5" className="mt-3.5" label={`${fmt(state.received)} of ${fmt(total)} received`} />
            <div className="flex flex-wrap gap-x-3.5 gap-y-1 mt-3">
              <Legend dot="bg-gold-500">{`${state.full.length} paid in full`}</Legend>
              {state.overdue.length > 0 && <Legend dot="bg-danger">{`${state.overdue.length} overdue`}</Legend>}
              {state.pending.length > 0 && <Legend dot="bg-orbit-400">{`${state.pending.length} still to pay`}</Legend>}
              {dueLabel && <Legend dot="bg-control/50">{pastDue ? `Was due ${dueLabel}` : `Due ${dueLabel}`}</Legend>}
            </div>
          </section>

          <p className="flex items-start gap-2 mx-1 t-caption font-medium text-muted">
            <Icon name="info" className="w-4 h-4 shrink-0 mt-px" strokeWidth={2} />
            <span>A record only. Orbit never collects or holds money. Travellers pay you the way they always do.</span>
          </p>

          {all.length === 0 && <p className="t-label text-muted">Add travellers to the trip first.</p>}
          {search.box}
          {search.query && overdue.length + pending.length + full.length === 0 && <p className="t-label text-muted">No one by that name on this trip.</p>}
          {overdue.length > 0 && (
            <section className="space-y-2">
              <Slab title="Overdue" note={overdue.length} />
              <div className={cn(CARD, "overflow-hidden divide-y divide-line stagger")}>{overdue.map((r, i) => row(r, i))}</div>
            </section>
          )}
          {pending.length > 0 && (
            <section className="space-y-2">
              <Slab title="Still to pay" note={pending.length} />
              <div className={cn(CARD, "overflow-hidden divide-y divide-line stagger")}>{pending.map((r, i) => row(r, i))}</div>
            </section>
          )}
          {full.length > 0 && (
            <section className="space-y-1">
              <button type="button" onClick={() => setShowFull((v) => !v)} aria-expanded={showFull} className="w-full min-h-11 px-1 flex items-center justify-between gap-2">
                <span className="t-title font-bold text-ink">Paid in full</span>
                <span className="inline-flex items-center gap-1 t-label font-semibold text-muted">
                  {full.length}
                  <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform duration-300 motion-reduce:transition-none", showFull && "rotate-180")} strokeWidth={2.2} />
                </span>
              </button>
              <div className="fold" data-open={showFull}>
                <div>
                  <div className={cn("fold-in overflow-hidden divide-y divide-line", CARD)}>
                    {full.map((r) => (
                      <div key={r.member.id} className="min-h-[62px] pl-3.5 pr-4 py-2 flex items-center gap-3">
                        <Avatar name={r.member.name} />
                        <span className="flex-1 min-w-0">
                          <span className="block t-body font-semibold text-ink break-words">{r.member.name}</span>
                          <span className="block t-caption font-medium text-muted tabular-nums">Paid {fmt(r.paid)}</span>
                        </span>
                        <span className="text-success shrink-0">
                          <Icon name="check" className="w-5 h-5" strokeWidth={2.6} />
                          <span className="sr-only">Paid in full</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </AgencyPage>
      {recording && <RecordSheet who={recording} owing={owing} all={all} onClose={() => setRecording(null)} />}
      {reminding && <RemindSheet rows={reminding} fmt={fmt} dueLabel={dueLabel} onClose={() => setReminding(null)} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------

/** "Meghna R." */
function shortName(name: string): string {
  const w = name.trim().split(/\s+/);
  return w.length > 1 ? `${w[0]} ${w[w.length - 1][0]}.` : name;
}

/** "Today", "Yesterday", "3 days ago", then the date */
function daysAgo(at: number, now: number): string {
  const d = Math.floor((now - at) / 86_400_000);
  if (d < 1) return "Today";
  if (d === 1) return "Yesterday";
  if (d < 14) return `${d} days ago`;
  return fmtMonthDay(new Date(at));
}

export function FeedbackSheet({ onClose, onCopy }: { onClose: () => void; onCopy?: () => void }) {
  const { trip } = useTripData();
  const s = useMemo(() => feedbackSummary(trip), [trip]);
  const waiting = Math.max(0, s.total - s.answered);
  const now = Date.now();
  const p = tripPhase(trip, new Date(now));
  const end = parseISODate(tripEndISO(trip));
  const people = guests(trip).length;
  const sub = [trip.name, p.phase === "done" ? `finished ${fmtMonthDay(end)}` : p.phase === "live" ? `Day ${p.day} of ${trip.days.length}` : "not started yet", `${people} traveller${people === 1 ? "" : "s"}`].join(" · ");

  const ask = async () => {
    const r = await shareOrCopy({ title: `${trip.name}: how was the trip?`, text: `How was ${trip.name}? Open the trip in the Orbit app and tap “Rate the trip”. It takes a minute and helps us plan the next one.${trip.agency?.name ? `\n\n${trip.agency.name}` : ""}` });
    if (r === "copied") toast("Message copied: paste it in your group");
  };

  return (
    <AgencyPage
      title="Feedback"
      backLabel="Back to Manage"
      onClose={onClose}
      dock={
        (waiting > 0 || onCopy) && (
          <>
            {waiting > 0 && (
              <button
                type="button"
                onClick={() => void ask()}
                className={cn("press pointer-events-auto min-h-[54px] px-5 rounded-full bg-card text-ink t-body font-bold whitespace-nowrap shadow-deep dark:border dark:border-line", onCopy ? "shrink-0" : "flex-1")}
              >
                {onCopy ? "Ask the rest" : `Ask the ${waiting} who haven't answered`}
              </button>
            )}
            {onCopy && (
              <button type="button" onClick={onCopy} className={DOCK_BTN}>
                <Icon name="copy" className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} />
                Copy as template
              </button>
            )}
          </>
        )
      }
    >
      <p className="t-label font-semibold text-muted mt-0.5 mb-2.5 truncate">{sub}</p>
      <div className="space-y-2.5">
        {s.answered === 0 ? (
          <div className={cn(CARD, "p-5 text-center space-y-1")}>
            <p className="t-title text-ink">No answers yet</p>
            <p className="t-label text-muted">Travellers are asked on the last day of the trip, and can answer for two weeks after.</p>
          </div>
        ) : (
          <>
            <div className={cn(CARD, "p-4 flex items-center gap-4")}>
              <span className="t-hero text-ink tabular-nums leading-none" style={{ fontSize: "2.875rem", letterSpacing: "-0.04em" }}>
                {s.avg.overall.toFixed(1)}
              </span>
              <span className="min-w-0 space-y-1.5">
                <Stars value={s.avg.overall} size="w-[22px] h-[22px]" dim="fill-gold-200" />
                <span className="block t-label font-semibold text-muted">
                  {s.answered} of {s.total} traveller{s.total === 1 ? "" : "s"} rated the trip
                </span>
              </span>
            </div>
            <div className={cn(CARD, "px-4 py-3.5 space-y-[11px]")}>
              {FEEDBACK_QUESTIONS.map((q) => (
                <div key={q.key} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="t-body font-semibold text-ink">{q.label}</span>
                    <span className="t-body font-semibold text-muted tabular-nums">{s.avg[q.key] ? s.avg[q.key].toFixed(1) : "–"}</span>
                  </div>
                  <Progress value={s.avg[q.key]} total={5} fill={GOLD_BAR} height="h-2" label={`${q.label}: ${s.avg[q.key] || "no ratings"} out of 5`} />
                </div>
              ))}
            </div>
            {s.comments.length > 0 && (
              <section className="space-y-2">
                <Slab title="In their words" note="Newest first" />
                <div className="stagger space-y-2">
                  {s.comments.map((c, i) => (
                    <div key={i} style={{ "--i": Math.min(i, 12) } as React.CSSProperties} className="bg-card rounded-2xl border border-line p-3.5 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="t-label font-extrabold text-ink truncate">{c.member ? shortName(c.member.name) : "A traveller"}</span>
                        <Stars value={c.stars} size="w-3.5 h-3.5" dim="fill-gold-200" />
                        <span className="ml-auto t-label font-semibold text-muted shrink-0">{daysAgo(c.at, now)}</span>
                      </div>
                      <p className="t-body text-ink whitespace-pre-line break-words">{c.text}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </AgencyPage>
  );
}

/** The traveller's side: four ratings and a line or two. */
export function FeedbackForm({ onClose }: { onClose: () => void }) {
  const { trip, me, user } = useTripData();
  const mine = trip.feedback?.[me.id];
  const [stars, setStars] = useState<Record<FeedbackKey, number>>({ overall: mine?.overall ?? 0, stay: mine?.stay ?? 0, food: mine?.food ?? 0, leader: mine?.leader ?? 0 });
  const [text, setText] = useState(mine?.text ?? "");
  const [busy, setBusy] = useState(false);
  const agency = trip.agency?.name ?? "the agency";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!stars.overall) return;
    setBusy(true);
    try {
      const entry: TripFeedback = { ...stars, text: text.trim().slice(0, 600), at: Date.now() };
      await repo().saveFeedback(trip.id, user.id, me.id, entry);
      toast("Thank you for the feedback");
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't send your feedback");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Rate the trip"
      footer={
        <Button type="submit" form="fb-form" size="lg" full disabled={!stars.overall} loading={busy}>
          {stars.overall ? `Send to ${agency}` : "Pick a rating"}
        </Button>
      }
    >
      <form id="fb-form" onSubmit={submit} className="space-y-3">
        <p className="t-label font-semibold text-muted">Four quick ratings for {agency}. You can change your answers.</p>
        <div className="bg-card rounded-card border border-line shadow-xs px-4 divide-y divide-line">
          {FEEDBACK_QUESTIONS.map((q) => (
            <div key={q.key} role="radiogroup" aria-label={q.label} className="min-h-14 py-1.5 flex items-center justify-between gap-3">
              <span className="t-body font-bold text-ink">{q.label}</span>
              <span className="flex -mr-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={stars[q.key] === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} onClick={() => setStars((s) => ({ ...s, [q.key]: n }))} className="press w-10 h-11 flex items-center justify-center">
                    <svg aria-hidden viewBox="0 0 24 24" className={cn("w-7 h-7 transition-colors duration-200", n <= stars[q.key] ? "fill-gold-400" : "fill-line")}>
                      <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z" />
                    </svg>
                  </button>
                ))}
              </span>
            </div>
          ))}
        </div>
        <TextArea id="fb-text" label="Anything to add? (optional)" rows={3} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} placeholder="What went well, what could be better" />
        <p className="t-label text-muted">Only {agency} and its tour leaders can see your answers.</p>
      </form>
    </Sheet>
  );
}
