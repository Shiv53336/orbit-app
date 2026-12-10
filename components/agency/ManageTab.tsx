"use client";

import { useMemo, useState, type FormEvent } from "react";
import { UPDATE_LABEL, feedbackSummary, joinedCount, needsAttention, nowAndNext, parseNames, payState, rollCallState, stayState, ticketsFor, travellers, updateMessage, withUpdate, type Attention } from "@/lib/agency";
import { shareOrCopy } from "@/lib/clipboard";
import { fmtTime, toISODate, tripPhase } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { nextColor } from "@/lib/members";
import { formatMoney } from "@/lib/money";
import { notifyTrip } from "@/lib/push";
import { repo } from "@/lib/repo";
import { switchTab } from "@/lib/router";
import { UPDATE_KINDS, type Member, type UpdateKind } from "@/lib/types";
import { DocSheet, type DocPreset } from "../trip/DocSheet";
import { useTripData } from "../trip/TripContext";
import { shareInvite } from "../trip/actions";
import { SectionLabel, Segmented, TabBody, TripHeader } from "../trip/parts";
import { Button, buttonCls } from "../ui/Button";
import { Select, TextArea } from "../ui/Field";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { FeedbackSheet, InfoSheet, PackSheet, PaymentsSheet, RollCallSheet, RoomingSheet } from "./TripTools";

const ROW = "w-full min-h-14 pl-4 pr-3 py-2 flex items-center gap-3 text-left";

function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w[1]?.[0] ?? "")).toUpperCase();
}

function ActionRow({ icon, title, text, onClick }: { icon: IconName; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={ROW}>
      <span aria-hidden className="w-10 h-10 rounded-xl bg-orbit-50 text-orbit-600 flex items-center justify-center shrink-0">
        <Icon name={icon} className="w-5 h-5" strokeWidth={1.9} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink">{title}</span>
        <span className="block t-label text-muted truncate">{text}</span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
}

/** The agency's own tab on a client trip: who has joined, what still needs doing, and what to send the group. */
export function ManageTab() {
  const { trip, bookings, docs } = useTripData();
  const [people, setPeople] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [tickets, setTickets] = useState(false);
  const [upload, setUpload] = useState<DocPreset | null>(null);
  const [tool, setTool] = useState<null | "roll" | "rooms" | "pack" | "info" | "pay" | "feedback">(null);
  const now = useNow(60_000);

  const { joined, total } = joinedCount(trip);
  const phase = tripPhase(trip, now);
  const today = phase.phase === "live" ? trip.days[phase.day - 1] : null;
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const going = today ? nowAndNext(today.stops, hhmm) : null;
  const roll = rollCallState(trip);
  const rollFresh = !!trip.rollCall && now.getTime() - trip.rollCall.at < 2 * 60 * 60_000;
  const stays = trip.stays ?? [];
  const unplaced = stays.reduce((n, s) => n + stayState(trip, s).unplaced.length, 0);
  const pay = useMemo(() => payState(trip, toISODate(now)), [trip, now]);
  const fb = useMemo(() => feedbackSummary(trip), [trip]);
  const info = (trip.info ?? []).length;
  const leaders = trip.agency?.leaders?.length ?? 0;
  const contacts = (trip.contacts ?? []).length;
  const attention = useMemo(() => needsAttention(trip, bookings, docs), [trip, bookings, docs]);
  const pct = total ? Math.round((joined / total) * 100) : 0;

  function open(a: Attention) {
    if (a.key === "join") setPeople(true);
    else if (a.key === "tickets") setTickets(true);
    else switchTab(trip.id, "todo");
  }

  return (
    <>
      <TripHeader title="Manage" />
      <TabBody>
        <div className="p-3.5 space-y-3">
          {today && phase.phase === "live" && (
            <section aria-labelledby="mg-today" className="bg-card rounded-2xl border border-line border-l-[5px] border-l-success shadow-xs overflow-hidden divide-y divide-line">
              <div className="pl-4 pr-4 py-3 space-y-0.5">
                <p className="t-label font-semibold text-success">
                  Today · Day {phase.day} of {trip.days.length}
                </p>
                <h2 id="mg-today" className="t-title text-ink truncate">
                  {today.title || `Day ${phase.day}`}
                </h2>
              </div>
              {going?.now && (
                <div className="min-h-12 px-4 py-2 flex items-center gap-3">
                  <span className="w-16 shrink-0 t-label font-semibold text-success">Now</span>
                  <span className="flex-1 min-w-0 t-body font-semibold text-ink truncate">{going.now.place}</span>
                  <span className="t-label text-muted shrink-0">{fmtTime(going.now.time)}</span>
                </div>
              )}
              {going?.next && (
                <div className="min-h-12 px-4 py-2 flex items-center gap-3">
                  <span className="w-16 shrink-0 t-label font-semibold text-muted">Next</span>
                  <span className="flex-1 min-w-0 t-body text-ink truncate">{going.next.place}</span>
                  <span className="t-label text-muted shrink-0">{fmtTime(going.next.time)}</span>
                </div>
              )}
              {today.stay && (
                <div className="min-h-12 px-4 py-2 flex items-center gap-3">
                  <span className="w-16 shrink-0 t-label font-semibold text-muted">Tonight</span>
                  <span className="flex-1 min-w-0 t-body text-ink truncate">{today.stay}</span>
                </div>
              )}
            </section>
          )}

          <section aria-labelledby="mg-roll" className="bg-card rounded-2xl border border-line shadow-xs p-4 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <h2 id="mg-roll" className="t-title text-ink">
                Roll call
              </h2>
              <p className={cn("t-label truncate", rollFresh && roll.missing.length ? "text-gold-800 font-semibold" : "text-muted")}>
                {rollFresh ? `${trip.rollCall!.label}: ${roll.here.length} of ${roll.total} here${roll.missing.length ? `, ${roll.missing.length} missing` : ""}` : "Count the group before the bus moves"}
              </p>
            </div>
            <button type="button" onClick={() => setTool("roll")} className={buttonCls({ variant: rollFresh ? "secondary" : "primary", size: "md", className: "shrink-0" })}>
              {rollFresh ? "Open" : "Start"}
            </button>
          </section>

          <section aria-labelledby="mg-people" className="bg-card rounded-2xl border border-line shadow-xs p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="mg-people" className="t-title text-ink">
                Travellers
              </h2>
              <span className="t-label font-semibold text-ink">{total === 0 ? "None yet" : `${joined} of ${total} joined`}</span>
            </div>
            <div role="img" aria-label={`${joined} of ${total} travellers have joined`} className="h-2 rounded-full bg-well overflow-hidden">
              <div className="h-full rounded-full bg-orbit-600 transition-[width]" style={{ width: `${pct}%` }} />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => void shareInvite(trip)} className={buttonCls({ variant: "primary", size: "md", className: "flex-1" })}>
                <Icon name="share" className="w-4 h-4" strokeWidth={2.2} />
                Share invite
              </button>
              <button type="button" onClick={() => setPeople(true)} className={buttonCls({ variant: "secondary", size: "md" })}>
                See list
              </button>
            </div>
          </section>

          {attention.length > 0 ? (
            <section aria-labelledby="mg-attn" className={cn("bg-card rounded-2xl border border-line border-l-[5px] shadow-xs overflow-hidden divide-y divide-line", attention[0].tone === "red" ? "border-l-danger-solid" : "border-l-gold-400")}>
              <div className="px-4 min-h-11 flex items-center justify-between gap-2">
                <h2 id="mg-attn" className="t-title text-ink">
                  Needs attention
                </h2>
                <span className={cn("t-label font-semibold", attention[0].tone === "red" ? "text-danger" : "text-gold-800")}>
                  {attention.length} thing{attention.length === 1 ? "" : "s"}
                </span>
              </div>
              {attention.map((a) => (
                <button key={a.key} type="button" onClick={() => open(a)} className={ROW}>
                  <span aria-hidden className={cn("w-2 h-2 rounded-full shrink-0", a.tone === "red" ? "bg-danger-solid" : "bg-gold-400")} />
                  <span className="flex-1 min-w-0">
                    <span className="block t-body font-semibold text-ink">{a.title}</span>
                    <span className="block t-label text-muted truncate">{a.text}</span>
                  </span>
                  <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
                </button>
              ))}
            </section>
          ) : (
            <section className="bg-card rounded-2xl border border-line border-l-[5px] border-l-success shadow-xs px-4 py-3 flex items-center gap-2">
              <Icon name="check" className="w-4 h-4 text-success shrink-0" strokeWidth={2.8} />
              <p className="t-body font-semibold text-ink">Nothing needs attention</p>
            </section>
          )}

          <SectionLabel>For the whole group</SectionLabel>
          <div className="bg-card rounded-2xl border border-line shadow-xs overflow-hidden divide-y divide-line">
            <ActionRow icon="send" title="Send update to everyone" text="A change of time, a meeting point, a reminder" onClick={() => setUpdating(true)} />
            <ActionRow icon="ticket" title="Share tickets" text="For everyone, or for one traveller" onClick={() => setTickets(true)} />
            <ActionRow icon="pencil" title="Edit plan" text="Everyone sees the change at once" onClick={() => switchTab(trip.id, "itinerary")} />
            <ActionRow icon="info" title="Good to know" text={info ? `${info} section${info === 1 ? "" : "s"} on every traveller's Plan` : "Meeting point, what to carry, dress code"} onClick={() => setTool("info")} />
          </div>

          <SectionLabel>Running the trip</SectionLabel>
          <div className="bg-card rounded-2xl border border-line shadow-xs overflow-hidden divide-y divide-line">
            <ActionRow icon="bed" title="Rooming" text={stays.length ? (unplaced ? `${unplaced} without a room` : "Everyone has a room") : "Who shares with whom, ready for the hotel"} onClick={() => setTool("rooms")} />
            <ActionRow
              icon="users"
              title="Leader's pack"
              text={leaders || contacts ? [leaders ? `${leaders} tour leader${leaders === 1 ? "" : "s"}` : "", contacts ? `${contacts} contact${contacts === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") : "Tour leader, driver, hotel desk, emergency numbers"}
              onClick={() => setTool("pack")}
            />
            <ActionRow
              icon="card"
              title="Payments"
              text={trip.pay ? (pay.due ? `${formatMoney(pay.due, trip.pay.currency)} still due${pay.overdue.length ? ` · ${pay.overdue.length} overdue` : ""}` : "Everyone has paid in full") : "Who has paid, who still owes"}
              onClick={() => setTool("pay")}
            />
            <ActionRow icon="star" title="Feedback" text={fb.answered ? `${fb.avg.overall.toFixed(1)} stars · ${fb.answered} of ${fb.total} answered` : "Travellers rate the trip on the last day"} onClick={() => setTool("feedback")} />
          </div>
        </div>
      </TabBody>

      {tool === "roll" && <RollCallSheet place={going?.now?.place} onClose={() => setTool(null)} />}
      {tool === "rooms" && <RoomingSheet onClose={() => setTool(null)} />}
      {tool === "pack" && <PackSheet onClose={() => setTool(null)} />}
      {tool === "info" && <InfoSheet edit onClose={() => setTool(null)} />}
      {tool === "pay" && <PaymentsSheet onClose={() => setTool(null)} />}
      {tool === "feedback" && <FeedbackSheet onClose={() => setTool(null)} />}
      {people && <TravellersSheet onClose={() => setPeople(false)} />}
      {updating && <UpdateSheet onClose={() => setUpdating(false)} />}
      {tickets && (
        <TicketsSheet
          onClose={() => setTickets(false)}
          onPick={(preset) => {
            setTickets(false);
            setUpload(preset);
          }}
        />
      )}
      {upload && <DocSheet doc={null} preset={upload} onClose={() => setUpload(null)} />}
    </>
  );
}

type Show = "all" | "in" | "out";

/** Everyone on the agency's list: who is in the app, who still needs the invite, and what tickets each has. */
function TravellersSheet({ onClose }: { onClose: () => void }) {
  const { trip, docs } = useTripData();
  const [show, setShow] = useState<Show>("all");
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const all = travellers(trip);
  const out = all.filter((m) => !m.userId);
  const inn = all.filter((m) => m.userId);
  const fresh = useMemo(
    () =>
      parseNames(
        text,
        trip.members.map((m) => m.name),
      ),
    [text, trip.members],
  );

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!fresh.length) return;
    setBusy(true);
    try {
      const members: Member[] = [...trip.members];
      for (const name of fresh) members.push({ id: newId(), name, color: nextColor(members), userId: null, role: "member" });
      await repo().updateTrip(trip.id, { members });
      toast(`Added ${fresh.length} traveller${fresh.length === 1 ? "" : "s"}`);
      setText("");
      setAdding(false);
    } catch (err) {
      toastError((err as Error).message || "Couldn't add those names");
    } finally {
      setBusy(false);
    }
  }

  async function remove(m: Member) {
    await repo().updateTrip(trip.id, { members: trip.members.filter((x) => x.id !== m.id) });
    toast(`Removed ${m.name}`);
  }

  const ticketLine = (m: Member) => {
    const t = ticketsFor(m.id, docs);
    const n = t.own + t.shared;
    return n ? { text: `${n} ticket${n === 1 ? "" : "s"} received`, tone: "text-success" } : { text: "No tickets yet", tone: "text-gold-800" };
  };

  const person = (m: Member, right: React.ReactNode, meta: { text: string; tone: string }, pale = false) => (
    <div key={m.id} className="min-h-14 pl-4 pr-3 py-2 flex items-center gap-3">
      <span aria-hidden className={cn("w-10 h-10 rounded-full flex items-center justify-center t-label font-semibold shrink-0", pale ? "bg-gold-50 text-gold-800" : "bg-orbit-50 text-orbit-700")}>
        {initials(m.name)}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink truncate">{m.name}</span>
        <span className={cn("block t-label", meta.tone)}>{meta.text}</span>
      </span>
      {right}
    </div>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      title="Travellers"
      footer={
        adding ? (
          <Button type="submit" form="add-names" size="lg" full disabled={!fresh.length} loading={busy}>
            {fresh.length ? `Add ${fresh.length} traveller${fresh.length === 1 ? "" : "s"}` : "Add travellers"}
          </Button>
        ) : (
          <div className="flex gap-2">
            <button type="button" onClick={() => void shareInvite(trip)} className={buttonCls({ variant: "primary", size: "lg", className: "flex-1" })}>
              <Icon name="share" className="w-4 h-4" strokeWidth={2.2} />
              Share invite
            </button>
            <button type="button" onClick={() => setAdding(true)} className={buttonCls({ variant: "secondary", size: "lg" })}>
              Add names
            </button>
          </div>
        )
      }
    >
      {adding ? (
        <form id="add-names" onSubmit={add} className="space-y-3">
          <TextArea
            id="names"
            label="Names, one on each line"
            rows={7}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"Paste from your list or sheet:\nSunita Kale\nVikram Nair"}
            helper={fresh.length ? `${fresh.length} new name${fresh.length === 1 ? "" : "s"} found. Numbers and repeats are left out.` : "Numbering and phone numbers are left out."}
            autoFocus
          />
          <p className="t-label text-muted">They are on your list straight away. Each one joins the app with the invite and takes their name.</p>
          <button type="button" onClick={() => setAdding(false)} className="min-h-11 t-label font-semibold text-orbit-700">
            Back to the list
          </button>
        </form>
      ) : (
        <div className="space-y-3">
          <p className="t-label text-muted">
            {trip.name} · {all.length === 0 ? "no travellers yet" : `${inn.length} of ${all.length} joined`}
          </p>
          <Segmented
            label="Which travellers"
            value={show}
            onChange={setShow}
            options={[
              { key: "all", label: `All ${all.length}` },
              { key: "in", label: `Joined ${inn.length}` },
              { key: "out", label: `Not yet ${out.length}` },
            ]}
          />
          {all.length === 0 && (
            <div className="bg-card rounded-2xl border border-line p-4 text-center space-y-1">
              <p className="t-title text-ink">No travellers yet</p>
              <p className="t-label text-muted">Add their names from your list, or share the invite and they appear here as they join.</p>
            </div>
          )}
          {show !== "in" && out.length > 0 && (
            <section className="bg-card rounded-2xl border border-line border-l-[5px] border-l-gold-400 overflow-hidden divide-y divide-line">
              <div className="px-4 min-h-11 flex items-center justify-between gap-2">
                <h3 className="t-title text-ink">Not joined yet</h3>
                <span className="t-label font-semibold text-gold-800">{out.length} left</span>
              </div>
              {out.map((m) =>
                person(
                  m,
                  <span className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => void shareInvite(trip)} className="min-h-9 px-3.5 rounded-full border border-orbit-200 bg-card text-orbit-700 t-label font-semibold">
                      Remind
                    </button>
                    <button type="button" onClick={() => void remove(m)} aria-label={`Remove ${m.name} from the list`} className="w-11 h-11 -mr-2 rounded-full text-muted flex items-center justify-center">
                      <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
                    </button>
                  </span>,
                  { text: "On your list, not in the app yet", tone: "text-muted" },
                  true,
                ),
              )}
            </section>
          )}
          {show !== "out" && inn.length > 0 && (
            <section className="bg-card rounded-2xl border border-line border-l-[5px] border-l-success overflow-hidden divide-y divide-line">
              <div className="px-4 min-h-11 flex items-center justify-between gap-2">
                <h3 className="t-title text-ink">Joined</h3>
                <span className="t-label font-semibold text-success">{inn.length} in</span>
              </div>
              {inn.map((m) => person(m, null, ticketLine(m)))}
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}

/** A message from the agency that sits at the top of every traveller's Plan. */
function UpdateSheet({ onClose }: { onClose: () => void }) {
  const { trip, user } = useTripData();
  const [kind, setKind] = useState<UpdateKind>("time");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const { joined, total } = joinedCount(trip);
  const valid = text.trim().length >= 3;

  async function send(share: boolean) {
    if (!valid) return;
    setBusy(true);
    try {
      await repo().updateTrip(trip.id, { updates: withUpdate(trip.updates, kind, text, user.id, Date.now()) });
      notifyTrip(trip.id, "update");
      if (share) {
        const r = await shareOrCopy({ title: `${trip.name}: ${UPDATE_LABEL[kind].toLowerCase()}`, text: updateMessage(trip, kind, text) });
        if (r === "copied") toast("Update sent. Message copied: paste it in your group");
        else toast("Update sent");
      } else toast(joined ? `Update sent to ${joined} traveller${joined === 1 ? "" : "s"}` : "Update saved on the trip");
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't send the update");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Send update"
      footer={
        <div className="space-y-2">
          <Button size="lg" full disabled={!valid} loading={busy} onClick={() => void send(false)}>
            {joined ? `Send to ${joined} traveller${joined === 1 ? "" : "s"}` : "Save on the trip"}
          </Button>
          <Button variant="secondary" size="lg" full disabled={!valid || busy} onClick={() => void send(true)}>
            Send and share on WhatsApp
          </Button>
        </div>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(false);
        }}
        className="space-y-3"
      >
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kind of update">
          {UPDATE_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={k === kind}
              onClick={() => setKind(k)}
              className={cn("min-h-9 px-3.5 rounded-full border t-label font-semibold", k === kind ? "bg-orbit-600 border-orbit-600 text-white" : "bg-card border-line text-ink")}
            >
              {UPDATE_LABEL[k]}
            </button>
          ))}
        </div>
        <TextArea id="up-text" label="Message" rows={4} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g., The bus leaves the hotel at 5:30 AM tomorrow, not 6:00." autoFocus />
        <p className="t-label text-muted">
          {joined === 0
            ? "Nobody has joined the app yet: share it on WhatsApp so they hear about it. It also waits at the top of the trip for when they join."
            : `Shows at the top of the trip for ${joined === total ? "every traveller" : `the ${joined} who have joined`}.${total > joined ? ` Share it on WhatsApp to reach the other ${total - joined}.` : ""}`}
        </p>
      </form>
    </Sheet>
  );
}

/** Who the tickets are for, before the usual upload sheet opens. */
function TicketsSheet({ onClose, onPick }: { onClose: () => void; onPick: (preset: DocPreset) => void }) {
  const { trip } = useTripData();
  const all = travellers(trip);
  const [who, setWho] = useState<"all" | "one">("all");
  const [memberId, setMemberId] = useState(all[0]?.id ?? "");
  const one = all.find((m) => m.id === memberId);

  return (
    <Sheet
      open
      onClose={onClose}
      title="Share tickets"
      footer={
        <Button size="lg" full disabled={who === "one" && !one} onClick={() => onPick(who === "one" && one ? { category: "Tickets & Darshan", forMemberId: one.id, forName: one.name } : { category: "Tickets & Darshan" })}>
          Choose files
        </Button>
      }
    >
      <div className="space-y-3">
        <Segmented
          label="Who is it for"
          value={who}
          onChange={setWho}
          options={[
            { key: "all", label: "Everyone" },
            { key: "one", label: "One traveller" },
          ]}
        />
        {who === "one" &&
          (all.length ? (
            <Select id="tk-who" label="Traveller" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              {all.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.userId ? "" : " (not joined yet)"}
                </option>
              ))}
            </Select>
          ) : (
            <p className="t-label text-gold-800">Add travellers first, then share a ticket with one of them.</p>
          ))}
        <p className="t-label text-muted">
          {who === "all"
            ? "A group ticket lands in every traveller's Vault. You can pick several files and link them to a stop."
            : "Only this traveller and you see it in the app. It waits for them if they haven't joined yet."}
        </p>
      </div>
    </Sheet>
  );
}
