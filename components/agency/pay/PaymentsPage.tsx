"use client";

import { useMemo, useState, type ReactNode } from "react";
import { guests, payState, type PayRow } from "@/lib/agency";
import { twinNotes } from "@/lib/groups/twins";
import { findsPerson } from "@/lib/names";
import { saveFile } from "@/lib/native";
import { fileStem, payCsv } from "@/lib/pay/export";
import { howSummary, planLine } from "@/lib/pay/lines";
import { stepsFor } from "@/lib/pay/plan";
import { byName, leadingLine, owingGroups, owingLine, paidAndFree, paidLine, payTotals } from "@/lib/pay/view";
import { recordOf } from "@/lib/people";
import { PageAction, PaperButton, PaperPage, People, Ticket } from "../../paper";
import { Icon, type IconName } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { RollingNumber } from "../../ui/SlidingTabs";
import { toast, toastError } from "../../ui/Toast";
import { AgencyHowSheet, TripHowSheet } from "./HowSheet";
import { Face, FindBox, FitAmount, amountSize } from "./parts";
import { PersonPaySheet } from "./PersonPay";
import { PriceSheet } from "./PriceSheet";
import { RecordSheet } from "./RecordSheet";
import { RemindSheet } from "./RemindSheet";
import { usePay } from "./usePay";

/** How many people a list shows before "Show more": a trip of 150 opens as fast as a trip of 8 */
const FIRST = 8;
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
const travellers = (n: number) => (n === 1 ? "1 traveller" : `${n} travellers`);

type Open = { kind: "price" | "how" | "menu" } | { kind: "add"; who: string } | { kind: "remind"; rows: PayRow[] } | { kind: "person"; id: string };

/**
 * Who has paid, who still owes, and what is due now: the trip's payments. A record only: Orbit never collects
 * or holds money. The ticket has the two numbers that matter and one gold button; each traveller's row opens
 * their own payments; the price, how travellers pay and the saved list are behind the menu.
 */
export function PaymentsSheet({ onClose }: { onClose: () => void }) {
  const { trip, user, agency, owner, pay, today, fmt, day, how, currency } = usePay();
  const [open, setOpen] = useState<Open | null>(null);
  const [tab, setTab] = useState<"owe" | "paid">("owe");
  const [whole, setWhole] = useState(false);
  const [query, setQuery] = useState("");
  const state = useMemo(() => {
    const s = payState(trip, today);
    return { ...s, overdue: byName(s.overdue), pending: byName(s.pending), full: byName(s.full) };
  }, [trip, today]);
  const total = useMemo(() => payTotals(state), [state]);
  const { paid: paidUp, free } = useMemo(() => paidAndFree(state), [state]);
  const all = guests(trip);
  /** Which of two people with the same name: "number ends 0037" */
  const twins = useMemo(() => twinNotes(trip, guests(trip)), [trip]);
  const owing = [...state.overdue, ...state.pending];
  const everyone = !!pay && all.length > 0 && owing.length === 0;
  const some = !!pay && owing.length > 0;
  const add = () => setOpen({ kind: "add", who: (owing[0]?.member ?? all[0]).id });

  const has = (r: PayRow) => findsPerson(query.trim(), r.member.name, recordOf(trip, r.member.id).phone);
  // Whoever is on the tab that is left empty is on the other one
  const onPaid = tab === "paid" ? state.full.length > 0 || !owing.length : !owing.length;
  // Money to give back needs doing: those people are first among the ones who have paid
  const full = [...paidUp.filter((r) => r.over > 0), ...paidUp.filter((r) => r.over === 0), ...free];
  /** Every price is 0, or cancelled: nobody paid, and nobody has to */
  const nothing = everyone && !paidUp.length;
  const list = onPaid ? full : owing;
  const long = list.length > FIRST;
  const finding = long && !!query.trim();
  const limit = whole || finding ? Infinity : FIRST;

  async function saveList() {
    setOpen(null);
    // Every traveller's standing and every payment and refund, as a file a spreadsheet opens
    const file = new Blob([payCsv(trip, today)], { type: "text/csv;charset=utf-8" });
    const r = await saveFile(file, `${fileStem(trip.name)}-payments-${today}.csv`, `${trip.name}: payments`);
    if (r === "failed") toastError("Couldn't save the file");
    else if (r === "downloaded") toast("The list is saved as a spreadsheet");
  }

  const row = (r: PayRow, paid: boolean) => {
    const own = r.own && !/^cancel/i.test(r.why) ? ` · ${r.why || "own price"}` : "";
    return (
      <button key={r.member.id} type="button" onClick={() => setOpen({ kind: "person", id: r.member.id })} className="py-ex">
        <Face member={r.member} />
        <span>
          <b>{r.member.name}</b>
          <small>
            {twins.has(r.member.id) && `${twins.get(r.member.id)} · `}
            {paid ? paidLine(pay!, r, r.member.id, fmt, day) : owingLine(r, fmt, day)}
            {own}
          </small>
        </span>
        <span className="py-side">
          <b>{fmt(paid ? r.paid : r.owes)}</b>
          {paid ? (
            r.over > 0 ? (
              <small className="py-neg">{fmt(r.over)} over</small>
            ) : (
              // Someone who cancelled and has everything back is not a free place: there is nothing left to settle
              <small className={/^cancel/i.test(r.why) ? undefined : "py-pos"}>{/^cancel/i.test(r.why) ? (r.paid ? "Kept" : "Settled") : r.price === 0 ? "Free" : "Paid"}</small>
            )
          ) : (
            <small className={r.late > 0 && r.late === r.owes ? "py-neg" : undefined}>{r.late > 0 && r.late === r.owes ? "overdue" : "to pay"}</small>
          )}
        </span>
      </button>
    );
  };

  /** The groups under the tabs, cut to the first few people over all of them together */
  function lists(): ReactNode {
    const settled = (fits: (r: PayRow) => boolean) => [
      { title: "Paid in full", late: false, rows: full.filter((r) => !free.includes(r) && fits(r)), sum: 0, paid: true },
      { title: "Nothing to pay", late: false, rows: free.filter(fits), sum: 0, paid: true },
    ];
    const groups = finding
      ? // A name is looked for in both lists, whichever is open
        [...owingGroups({ overdue: state.overdue.filter(has), pending: state.pending.filter(has) }, day).map((g) => ({ ...g, paid: false })), ...settled(has)]
      : onPaid
        ? settled(() => true)
        : owingGroups(state, day).map((g) => ({ ...g, paid: false }));
    let room = limit;
    const shown = groups.filter((g) => g.rows.length).map((g) => {
      const rows = g.rows.slice(0, room);
      room -= rows.length;
      return { ...g, shown: rows };
    });
    const hidden = finding ? 0 : list.length - Math.min(list.length, limit);
    if (!shown.length) return <p className="py-empty">No one by that name on this trip.</p>;
    return shown
      .filter((g) => g.shown.length)
      .map((g, i, seen) => (
        <section key={g.title} aria-label={g.title}>
          <div className="py-gh">
            <h2 className={g.late ? "py-neg" : undefined}>{g.title}</h2>
            <b>{fmt(g.paid ? g.rows.reduce((n, r) => n + r.paid, 0) : g.sum)}</b>
          </div>
          <div className="pp-card py-box">
            {g.shown.map((r) => row(r, g.paid))}
            {hidden > 0 && i === seen.length - 1 && (
              <button type="button" className="py-more" onClick={() => setWhole(true)}>
                Show {hidden} more
              </button>
            )}
          </div>
        </section>
      ));
  }

  // Without what someone paid too much: that belongs to them, and would hide what another still owes
  const received = fmt(state.received - total.over);
  const due = fmt(state.due);
  const ownPrices = all.filter((m) => pay?.own?.[m.id]).length;
  const plan = pay ? planLine(stepsFor(pay, pay.price), fmt, day) : "";

  return (
    <>
      <PaperPage
        title="Payments"
        className="py-page"
        backLabel="Back to the trip"
        onClose={onClose}
        trip={trip}
        action={some && <PageAction label="Add a payment" onClick={add}>Add</PageAction>}
        onMenu={() => setOpen({ kind: "menu" })}
        menuLabel="More for payments"
        pill={<span className="truncate max-w-[70vw]">{trip.name}</span>}
        heading={
          <span className="py-total" data-size={amountSize(received)}>
            <span className="sr-only">Payments, </span>
            <FitAmount>
              <RollingNumber value={state.received - total.over} format={fmt} />
            </FitAmount>
          </span>
        }
        sub={!all.length ? "No travellers yet" : !pay ? travellers(all.length) : nothing ? "nothing to pay" : everyone ? "received, in full" : `received out of ${fmt(total.price)}`}
        side={pay && all.length > 0 && <People trip={{ ...trip, members: all }} />}
      >
        {!pay ? (
          <Ticket
            label="Price"
            stub={
              <PaperButton tone="gold" className="w-full" onClick={() => setOpen({ kind: "price" })}>
                Set the price
              </PaperButton>
            }
          >
            <h2 className="py-h3">No price yet</h2>
            <p className="pp-note">Set what each person pays, and Orbit keeps track of who has paid.</p>
          </Ticket>
        ) : all.length === 0 ? (
          <Ticket
            label="Payments"
            stub={
              <PaperButton className="w-full" onClick={() => setOpen({ kind: "price" })}>
                Change price
              </PaperButton>
            }
          >
            <h2 className="py-h3">Nobody to pay yet</h2>
            <p className="pp-note">{`Each person pays ${fmt(pay.price)}. Add travellers to the trip, and they show here.`}</p>
          </Ticket>
        ) : everyone ? (
          <Ticket
            label="Payments"
            live
            stub={
              <div className="pp-acts py-acts">
                <PaperButton tone="gold" icon="download" onClick={() => void saveList()}>
                  Save the list
                </PaperButton>
                <PaperButton onClick={() => setOpen({ kind: "price" })}>Change price</PaperButton>
              </div>
            }
          >
            <div className="py-ok">
              <i aria-hidden>
                <Icon name="check" className="w-7 h-7" strokeWidth={2.6} />
              </i>
              <div>
                <h2 className="py-h3">{nothing ? "Nobody has anything to pay" : "Everyone has paid"}</h2>
                <p className="pp-note">
                  {nothing ? "Each price on this trip is 0. No money has come in." : all.length === 1 ? "Your one traveller, in full." : free.length ? `${people(paidUp.length)} in full. ${free.length === 1 ? "1 has" : `${free.length} have`} nothing to pay.` : `All ${all.length} travellers, in full.`}
                </p>
              </div>
            </div>
          </Ticket>
        ) : (
          <Ticket
            label="Payments"
            live
            stub={
              <div className="pp-acts py-acts">
                <PaperButton tone="gold" icon="chat" aria-label={`Remind ${people(owing.length)} who still owe`} onClick={() => setOpen({ kind: "remind", rows: owing })}>
                  Remind {owing.length}
                </PaperButton>
                <PaperButton icon="plus" onClick={add}>
                  Add payment
                </PaperButton>
              </div>
            }
          >
            <dl className="py-two">
              <div>
                <dt>Still due</dt>
                <dd className="py-neg" data-size={amountSize(`${due}..`)}>
                  <FitAmount>{due}</FitAmount>
                </dd>
                <dd className="py-sub">
                  from {people(owing.length)}
                  {total.late > 0 && <b className="py-neg">{total.late === state.due ? "all overdue" : `${state.overdue.length} overdue, ${fmt(total.late)}`}</b>}
                </dd>
              </div>
              <div>
                <dt>Paid in full</dt>
                <dd className={paidUp.length ? "py-pos" : "py-nil"}>{paidUp.length}</dd>
                <dd className="py-sub">of {travellers(all.length)}</dd>
              </div>
            </dl>
          </Ticket>
        )}

        {pay && total.over > 0 && (
          <p className="py-note" role="status">
            {`${fmt(total.over)} to give back to ${people(total.overPeople)}: more came in than their price. It is not counted above. When you have returned it, add the refund to their payments.`}
          </p>
        )}
        {pay && state.fromLeft.amount > 0 && (
          <p className="py-note" role="status">
            {`Also ${fmt(state.fromLeft.amount)} received from ${people(state.fromLeft.people)} no longer on this trip. It is not counted above: give it back, or keep it as you agreed.`}
          </p>
        )}

        {state.leading.length > 0 && (
          <div className="py-note py-note-list">
            {state.leading.map((r) => (
              <button key={r.member.id} type="button" onClick={() => setOpen({ kind: "person", id: r.member.id })}>
                <span>{leadingLine(trip, r.member, r.paid, fmt)}</span>
                <Icon name="chevronRight" className="w-[18px] h-[18px] shrink-0" strokeWidth={2} />
              </button>
            ))}
            <p>This is counted above. Keep it as you agreed, or give it back.</p>
          </div>
        )}

        {pay && all.length > 0 && (
          <>
            {owing.length > 0 && state.full.length > 0 ? (
              <div className="py-tabs">
                <div className="pp-tabs" role="group" aria-label="Which travellers">
                  {(
                    [
                      ["owe", `To pay, ${owing.length}`],
                      ["paid", paidUp.length ? `Paid, ${paidUp.length}` : `Nothing to pay, ${free.length}`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={onPaid === (key === "paid")}
                      onClick={() => {
                        setTab(key);
                        setWhole(false);
                        setQuery("");
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="h-3" />
            )}
            {long && <FindBox value={query} onChange={setQuery} />}
            {lists()}
          </>
        )}
        <p className="py-end">A record only. Orbit never touches the money.</p>
      </PaperPage>

      {open?.kind === "menu" && (
        <Sheet open onClose={() => setOpen(null)} title="Payments">
          <div className="pb-1">
            {everyone && (
              <MenuLine icon="plus" title="Add a payment" onClick={add}>
                Someone paid more, or paid again
              </MenuLine>
            )}
            <MenuLine icon="pencil" title={pay ? "Change the price or due date" : "Set the price"} onClick={() => setOpen({ kind: "price" })}>
              {pay ? `${fmt(pay.price)} for each person${plan ? `. ${plan}` : ""}${ownPrices ? `. ${people(ownPrices)} with a price of their own` : ""}` : "What each person pays, and by when"}
            </MenuLine>
            {(pay || (owner && agency)) && (
              <MenuLine icon="wallet" title="How travellers pay you" onClick={() => setOpen({ kind: "how" })}>
                {howSummary(how, currency === "INR")}
              </MenuLine>
            )}
            {pay && (
              <MenuLine icon="download" title="Save the list" onClick={() => void saveList()}>
                Everyone and every payment, as a spreadsheet
              </MenuLine>
            )}
          </div>
        </Sheet>
      )}
      {open?.kind === "price" && <PriceSheet onClose={() => setOpen(null)} />}
      {open?.kind === "how" && (pay ? <TripHowSheet onClose={() => setOpen(null)} /> : agency && <AgencyHowSheet uid={user.id} agency={agency} onClose={() => setOpen(null)} />)}
      {open?.kind === "person" && <PersonPaySheet memberId={open.id} onClose={() => setOpen(null)} />}
      {open?.kind === "add" && <RecordSheet who={open.who} choices={owing.length ? owing.map((r) => r.member) : all} onClose={() => setOpen(null)} />}
      {open?.kind === "remind" && <RemindSheet rows={open.rows} onClose={() => setOpen(null)} />}
    </>
  );
}

function MenuLine({ icon, title, children, onClick }: { icon: IconName; title: string; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="py-o" onClick={onClick}>
      <Icon name={icon} className="w-[22px] h-[22px] shrink-0 text-ink" strokeWidth={1.9} />
      <span>
        {title}
        <small>{children}</small>
      </span>
    </button>
  );
}
