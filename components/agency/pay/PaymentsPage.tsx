"use client";

import { useMemo, useState } from "react";
import { guests, payState, type PayRow } from "@/lib/agency";
import { findsPerson } from "@/lib/names";
import { howSummary, planLine, standingLine } from "@/lib/pay/lines";
import { stepsFor } from "@/lib/pay/plan";
import { recordOf } from "@/lib/people";
import { Icon } from "../../ui/Icon";
import { RollingNumber } from "../../ui/SlidingTabs";
import { cn } from "../../ui/cn";
import { AgencyPage, CARD, DOCK_BTN, GOLD_BAR, LinkRow, NAVY_BTN, Progress, Slab } from "../kit";
import { useListSearch } from "../People";
import { TripHowSheet } from "./HowSheet";
import { Avatar, Legend } from "./parts";
import { PersonPaySheet } from "./PersonPay";
import { PlanPage } from "./PlanPage";
import { RecordSheet } from "./RecordSheet";
import { RemindSheet } from "./RemindSheet";
import { toast, toastError } from "../../ui/Toast";
import { saveFile } from "@/lib/native";
import { payCsv } from "@/lib/pay/export";
import { usePay } from "./usePay";

/**
 * Who has paid, who still owes, and what is due now: the trip's payments. A record only: Orbit never collects
 * or holds money. Each traveller's row opens their own payments; the plan and how travellers pay are set here.
 */
export function PaymentsSheet({ onClose }: { onClose: () => void }) {
  const { trip, pay, today, fmt, date, how, currency } = usePay();
  const [setup, setSetup] = useState(!pay);
  const [recording, setRecording] = useState<string | null>(null);
  const [reminding, setReminding] = useState<PayRow[] | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const [showFull, setShowFull] = useState(true);
  const state = useMemo(() => payState(trip, today), [trip, today]);
  const all = guests(trip);
  const owing = [...state.overdue, ...state.pending];
  const total = state.received + state.due;
  const search = useListSearch(all.length, `Search ${all.length} travellers`);
  const found = (list: PayRow[]) => (search.query ? list.filter((r) => findsPerson(search.query, r.member.name, recordOf(trip, r.member.id).phone)) : list);
  const overdue = found(state.overdue);
  const pending = found(state.pending);
  const full = found(state.full);

  if (setup || !pay) return <PlanPage onClose={pay ? () => setSetup(false) : onClose} onSaved={() => setSetup(false)} />;

  const plan = planLine(stepsFor(pay, pay.price), fmt, date);
  const ownPrices = all.filter((m) => pay.own?.[m.id]).length;
  const lateSum = state.overdue.reduce((n, r) => n + r.late, 0);

  const row = (r: PayRow, i: number) => (
    <div key={r.member.id} style={{ "--i": Math.min(i, 12) } as React.CSSProperties} className="min-h-[62px] pl-3.5 pr-2.5 flex items-center gap-1">
      <button type="button" onClick={() => setPerson(r.member.id)} aria-label={`${r.member.name}'s payments`} className="press flex-1 min-w-0 min-h-[62px] py-2.5 flex items-center gap-3 text-left">
        <Avatar name={r.member.name} />
        <span className="flex-1 min-w-0">
          <span className="block t-body font-semibold text-ink break-words">{r.member.name}</span>
          <span className="block t-caption font-medium text-muted tabular-nums">
            {standingLine(r, fmt, date)}
            {r.own ? ` · ${r.why || "own price"}` : ""}
          </span>
        </span>
      </button>
      <span className="flex items-center gap-0.5 shrink-0">
        <button type="button" onClick={() => setReminding([r])} aria-label={`Remind ${r.member.name}`} className="press min-h-12 px-2.5 rounded-full text-orbit-600 dark:text-orbit-300 t-caption font-bold">
          Remind
        </button>
        <button type="button" onClick={() => setRecording(r.member.id)} aria-label={`Record a payment from ${r.member.name}`} className={cn("press min-h-12 px-3.5 rounded-full t-caption font-bold", NAVY_BTN)}>
          Record
        </button>
      </span>
    </div>
  );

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
              <button type="button" onClick={() => setSetup(true)} aria-label="Change the price, the dates or the plan" className="-mt-3.5 -mr-2 min-h-12 px-2 t-label font-bold text-orbit-600 dark:text-orbit-300">
                Change
              </button>
            </div>
            <RollingNumber value={state.received} format={fmt} className="block t-hero font-bold text-ink -mt-2.5" />
            <p className="t-caption font-medium text-muted tabular-nums mt-0.5">
              of {fmt(total)} · {fmt(pay.price)} per person{ownPrices ? ` · ${ownPrices} with their own price` : ""}
            </p>
            <Progress value={state.received} total={total} fill={GOLD_BAR} height="h-1.5" className="mt-3.5" label={`${fmt(state.received)} of ${fmt(total)} received`} />
            {state.due > 0 && <p className="t-label font-semibold text-ink tabular-nums mt-3">{`${fmt(state.due)} still to come from ${owing.length} traveller${owing.length === 1 ? "" : "s"}${lateSum ? `, ${fmt(lateSum)} of it overdue` : ""}`}</p>}
            {state.fromLeft.amount > 0 && (
              <p className="t-label font-semibold text-gold-800 tabular-nums mt-3" role="status">
                {`Also ${fmt(state.fromLeft.amount)} received from ${state.fromLeft.people} ${state.fromLeft.people === 1 ? "person" : "people"} no longer on this trip. It is not counted above: give it back, or keep it as you agreed.`}
              </p>
            )}
            <button
              type="button"
              className="mt-2 min-h-11 -ml-1 px-1 t-label font-bold text-orbit-600 dark:text-orbit-300 inline-flex items-center gap-1.5"
              onClick={async () => {
                // Every traveller's standing and every payment and refund, as a file a spreadsheet opens
                const file = new Blob([payCsv(trip, today)], { type: "text/csv;charset=utf-8" });
                const r = await saveFile(file, `${trip.name.replace(/[^\w]+/g, "-").slice(0, 40) || "trip"}-payments-${today}.csv`, `${trip.name}: payments`);
                if (r === "failed") toastError("Couldn't save the file");
                else if (r === "downloaded") toast("Payments saved as a file");
              }}
            >
              <Icon name="download" className="w-4 h-4" strokeWidth={2.2} />
              Export payments (CSV)
            </button>
            <div className="flex flex-wrap gap-x-3.5 gap-y-1 mt-3">
              <Legend dot="bg-gold-500">{`${state.full.length} paid in full`}</Legend>
              {state.overdue.length > 0 && <Legend dot="bg-danger">{`${state.overdue.length} overdue`}</Legend>}
              {state.pending.length > 0 && <Legend dot="bg-orbit-400">{`${state.pending.length} still to pay`}</Legend>}
              {plan && <Legend dot="bg-control/50">{plan}</Legend>}
            </div>
          </section>

          <div className={cn(CARD, "overflow-hidden")}>
            <LinkRow icon="wallet" title="How travellers pay you" text={howSummary(how, currency === "INR")} onClick={() => setHowOpen(true)} />
          </div>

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
              <button type="button" onClick={() => setShowFull((v) => !v)} aria-expanded={showFull} className="w-full min-h-12 px-1 flex items-center justify-between gap-2">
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
                      <button key={r.member.id} type="button" onClick={() => setPerson(r.member.id)} aria-label={`${r.member.name}'s payments`} className="press w-full min-h-[62px] pl-3.5 pr-4 py-2 flex items-center gap-3 text-left">
                        <Avatar name={r.member.name} />
                        <span className="flex-1 min-w-0">
                          <span className="block t-body font-semibold text-ink break-words">{r.member.name}</span>
                          <span className="block t-caption font-medium text-muted tabular-nums">
                            {standingLine(r, fmt, date)}
                            {r.own ? ` · ${r.why || "own price"}` : ""}
                          </span>
                        </span>
                        <span className="text-success shrink-0">
                          <Icon name="check" className="w-5 h-5" strokeWidth={2.6} />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      </AgencyPage>
      {person && <PersonPaySheet memberId={person} onClose={() => setPerson(null)} />}
      {recording && <RecordSheet who={recording} choices={owing.length ? owing.map((r) => r.member) : all} onClose={() => setRecording(null)} />}
      {reminding && <RemindSheet rows={reminding} onClose={() => setReminding(null)} />}
      {howOpen && <TripHowSheet onClose={() => setHowOpen(false)} />}
    </>
  );
}
