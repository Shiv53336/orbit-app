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
import { outgoing, send, shareOut, useDevice, useDialCountries, useShares } from "./share";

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

// One list, or bus by bus on a trip split into buses: components/agency/groups/RollCallSheet.tsx
export { RollCallSheet } from "./groups/RollCallSheet";

// ---------------------------------------------------------------------------
// Rooming
// ---------------------------------------------------------------------------

// Pick several people then a room, room sizes, the next hotel from the last: components/agency/groups/RoomingSheet.tsx
export { RoomingSheet } from "./groups/RoomingSheet";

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

/** The payments screens live in ./pay: the plan, each traveller's payments, reminders, receipts and how to pay. */
export { PaymentsSheet } from "./pay/PaymentsPage";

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
