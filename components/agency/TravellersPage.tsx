"use client";

import { useMemo, useState, type FormEvent } from "react";
import { payState, ticketsFor, travellers } from "@/lib/agency";
import { toISODate } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { nextColor } from "@/lib/members";
import { formatMoney } from "@/lib/money";
import { repo } from "@/lib/repo";
import { findsPerson } from "@/lib/names";
import { EMPTY_RECORD, idsMissing, readPeople, recordOf } from "@/lib/people";
import { type Member } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { Button } from "../ui/Button";
import { TextArea } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { AgencyPage, DOCK_BTN, CARD, TopAction, initials } from "./kit";
import { LinkHints } from "./Linking";
import { useListSearch } from "./People";
import { outgoing, sendInvite, useDevice, useDialCountries, useShares } from "./share";
import { TravellerPage } from "./TravellerPage";

export type Show = "all" | "in" | "out" | "owes" | "ids";

/** Names pasted from the agency's list: they are on the trip at once and join with the invite. */
function AddPeopleSheet({ onClose }: { onClose: () => void }) {
  const { trip } = useTripData();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const read = useMemo(
    () =>
      readPeople(
        text,
        trip.members.map((m) => m.name),
      ),
    [text, trip.members],
  );
  const fresh = read.people;

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!fresh.length) return;
    setBusy(true);
    try {
      const members: Member[] = [...trip.members];
      const people = { ...trip.people };
      for (const p of fresh) {
        const id = newId();
        members.push({ id, name: p.name, color: nextColor(members), userId: null, role: "member" });
        if (p.phone) people[id] = { ...EMPTY_RECORD, phone: p.phone };
      }
      await repo().updateTrip(trip.id, { members, ...(fresh.some((p) => p.phone) ? { people } : {}) }, trip);
      toast(`Added ${fresh.length} traveller${fresh.length === 1 ? "" : "s"}`);
      onClose();
    } catch (err) {
      toastError((err as Error).message || "Couldn't add those names");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title="Add travellers"
      footer={
        <Button type="submit" form="add-names" size="lg" full disabled={!fresh.length} loading={busy}>
          {fresh.length ? `Add ${fresh.length} traveller${fresh.length === 1 ? "" : "s"}` : "Add travellers"}
        </Button>
      }
    >
      <form id="add-names" onSubmit={add} className="space-y-3">
        <p className="t-label font-semibold text-muted">They are on your list straight away. Each one joins the app with the invite and takes their name.</p>
        <TextArea
          id="names"
          label="Names and mobile numbers, one person on each line"
          rows={7}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Paste from your list or sheet:\nSunita Kale, 98220 11111\nVikram Nair"}
          helper={fresh.length ? `${fresh.length} new name${fresh.length === 1 ? "" : "s"} found, ${fresh.filter((p) => p.phone).length} with a mobile number.` : "Only your agency and the tour leader see the numbers."}
          autoFocus
        />
        {/* What was read, by name, so a line read wrongly is seen before it is added; and everyone left out, with the reason */}
        {fresh.length > 0 && (
          <p className="t-label text-ink/80">
            <span className="font-semibold text-ink">Will add: </span>
            {fresh
              .slice(0, 12)
              .map((p) => p.name)
              .join(", ")}
            {fresh.length > 12 ? ` and ${fresh.length - 12} more` : ""}
          </p>
        )}
        {read.skipped.length > 0 && (
          <p className="t-label text-ink/80" role="status">
            <span className="font-semibold text-ink">Left out: </span>
            {read.skipped.map((s) => `${s.name} (${s.why === "on_trip" ? "already on the trip" : "twice in this list"})`).join(", ")}. Add a mobile number to tell two people with the same name apart.
          </p>
        )}
      </form>
    </Sheet>
  );
}

/** Everyone on the agency's list: who is in the app, who still needs the invite, who still owes, and what tickets each has. */
export function TravellersPage({ start, onClose }: { start: Show; onClose: () => void }) {
  const { trip, docs } = useTripData();
  const [show, setShow] = useState<Show>(start);
  const [viewing, setViewing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const now = useNow(60_000);
  const device = useDevice();
  const shares = useShares();
  const countries = useDialCountries(trip);
  const all = travellers(trip);
  const search = useListSearch(all.length, `Search ${all.length} travellers by name or number`);
  const out = all.filter((m) => !m.userId);
  const inn = all.filter((m) => m.userId);
  const pay = useMemo(() => (trip.pay ? payState(trip, toISODate(now)) : null), [trip, now]);
  const fmt = (n: number) => formatMoney(n, trip.pay?.currency ?? "INR");
  const owing = new Map<string, { owes: number; late: boolean }>();
  for (const r of pay?.overdue ?? []) owing.set(r.member.id, { owes: r.owes, late: true });
  for (const r of pay?.pending ?? []) owing.set(r.member.id, { owes: r.owes, late: false });
  const paid = new Set(pay?.full.map((r) => r.member.id) ?? []);
  const staff = trip.agency?.leaders ?? [];

  const noId = new Set(idsMissing(trip).map((m) => m.id));
  const group = show === "ids" ? all.filter((m) => noId.has(m.id)) : show === "in" ? inn : show === "out" ? out : show === "owes" ? all.filter((m) => owing.has(m.id)) : all;
  const list = search.query ? group.filter((m) => findsPerson(search.query, m.name, recordOf(trip, m.id).phone)) : group;

  /** Where their money stands, in a word on the right: green, red when overdue, gold while due */
  const payNote = (m: Member) => {
    if (!pay) return null;
    const o = owing.get(m.id);
    if (o) return <span className={cn("t-caption font-bold tabular-nums", o.late ? "text-danger" : "text-gold-800")}>{o.late ? "Overdue" : `${fmt(o.owes)} due`}</span>;
    if (paid.has(m.id)) return <span className="t-caption font-bold text-success">Paid</span>;
    return null;
  };

  const filters: { key: Show; label: string; n: number }[] = [
    { key: "all", label: "All", n: all.length },
    { key: "in", label: "Joined", n: inn.length },
    { key: "out", label: "Not joined", n: out.length },
    ...(pay ? [{ key: "owes" as const, label: "Still owes", n: owing.size }] : []),
    { key: "ids", label: "ID missing", n: noId.size },
  ];

  return (
    <>
      <AgencyPage
        title="Travellers"
        backLabel="Back to Manage"
        onClose={onClose}
        action={<TopAction label="Add" aria="Add travellers" onClick={() => setAdding(true)} />}
        dock={
          <button type="button" onClick={() => void sendInvite(trip, device)} className={DOCK_BTN}>
            <Icon name={shares ? "share" : "copy"} className="w-[18px] h-[18px]" strokeWidth={2.2} />
            {shares ? "Share the invite on WhatsApp" : "Copy the invite"}
          </button>
        }
      >
        <p className="t-label font-semibold text-muted mt-0.5 mb-2.5 truncate">
          {trip.name} · {all.length === 0 ? "no travellers yet" : `${all.length} on the list, ${inn.length} joined`}
        </p>
        <div role="group" aria-label="Which travellers" className="flex gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 py-0.5 mb-3">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              aria-pressed={show === f.key}
              aria-label={`${f.label}, ${f.n}`}
              onClick={() => setShow(f.key)}
              className={cn("press shrink-0 min-h-11 px-[13px] rounded-full border t-label font-bold transition-colors duration-200 motion-reduce:transition-none", show === f.key ? "bg-navy border-navy text-white dark:bg-orbit-600 dark:border-orbit-600" : "bg-card border-line text-muted")}
            >
              {f.label}
            </button>
          ))}
        </div>
        <LinkHints />
        {search.box && <div className="mb-3">{search.box}</div>}
        {all.length === 0 ? (
          <div className={cn(CARD, "p-4 text-center space-y-1")}>
            <p className="t-title text-ink">No travellers yet</p>
            <p className="t-label text-muted">Add their names from your list, or share the invite and they appear here as they join.</p>
          </div>
        ) : list.length === 0 ? (
          <div className={cn(CARD, "px-4 py-3")}>
            <p className="t-body font-semibold text-ink">{search.query && group.length ? "No one by that name here" : show === "owes" ? "Nobody owes anything" : show === "out" ? "Everyone has joined" : show === "ids" ? "Every ID has come in" : "Nobody here yet"}</p>
          </div>
        ) : (
          <div className={cn(CARD, "overflow-hidden divide-y divide-line stagger")} key={show}>
            {list.map((m, i) => {
              const t = ticketsFor(m.id, docs);
              const tix = t.own + t.shared;
              const phone = recordOf(trip, m.id).phone;
              // Their own WhatsApp chat when the number says where it is from; else the share sheet, or a copy on a computer
              const way = m.userId ? null : outgoing(phone, "", countries, device).way;
              return (
                <div key={m.id} style={{ "--i": Math.min(i, 12) } as React.CSSProperties} className="relative min-h-[62px] pl-3.5 pr-3 py-2.5 flex items-center gap-3">
                  <span aria-hidden className={cn("w-9 h-9 rounded-full flex items-center justify-center t-caption font-bold shrink-0", m.userId ? "bg-orbit-100 text-orbit-600 dark:text-orbit-700" : "bg-well text-muted")}>
                    {initials(m.name)}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                      {/* The whole row opens their record; Remind sits on top of it */}
                      <button type="button" onClick={() => setViewing(m.id)} className="text-left t-body font-semibold text-ink break-words min-w-0 after:absolute after:inset-0 after:content-['']">
                        {m.name}
                      </button>
                      {m.userId && staff.includes(m.userId) && <span className="shrink-0 px-[7px] rounded-full bg-gold-50 text-gold-800 t-caption font-bold">Tour leader</span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                      <span className="inline-flex items-center gap-1.5 t-caption font-medium text-muted">
                        <span aria-hidden className={cn("w-1.5 h-1.5 rounded-full shrink-0", m.userId ? "bg-success" : "bg-gold-500")} />
                        {m.userId ? "Joined" : "Not joined yet"}
                      </span>
                      {m.userId && tix > 0 && (
                        <span className="inline-flex items-center gap-1 t-caption font-medium text-muted" aria-label={`${tix} ticket${tix === 1 ? "" : "s"}`}>
                          <Icon name="ticket" className="w-3.5 h-3.5" strokeWidth={2} />
                          {tix}
                        </span>
                      )}
                      {phone && (
                        <span className="inline-flex items-center gap-1 t-caption font-medium text-muted tabular-nums">
                          <Icon name="phone" className="w-3 h-3" strokeWidth={2} />
                          {phone}
                        </span>
                      )}
                      {!m.userId && payNote(m)}
                    </span>
                  </span>
                  {m.userId ? (
                    <span className="shrink-0 text-right">{payNote(m)}</span>
                  ) : (
                    <span className="relative z-[1] flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => void sendInvite(trip, device, phone, countries)} aria-label={way === "copy" ? `Copy the invite for ${m.name}` : `Send ${m.name} the invite`} className="press min-h-11 px-3 rounded-xl bg-orbit-50 text-orbit-700 t-label font-extrabold">
                        {way === "copy" ? "Copy invite" : "Remind"}
                      </button>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </AgencyPage>
      {viewing && <TravellerPage memberId={viewing} onClose={() => setViewing(null)} />}
      {adding && <AddPeopleSheet onClose={() => setAdding(false)} />}
    </>
  );
}
