"use client";

import { NO_UPI_APP, openUpi } from "@/lib/upi";
import { useState } from "react";
import { canManage } from "@/lib/agency";
import { copyText } from "@/lib/clipboard";
import { toISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { isNative } from "@/lib/native";
import { recordAmount, askLine, laterLine, recordLine } from "@/lib/pay/lines";
import { recordsOf, standing } from "@/lib/pay/plan";
import { howToPay, payDate, tidyHow } from "@/lib/pay/remind";
import { useTripData } from "../../trip/TripContext";
import { buttonCls } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { Chip, EYEBROW, GOLD_BAR, IconTile, Progress } from "../kit";
import { NeverHolds, PayQr, SMALL, StepList, standingChip } from "./parts";

/**
 * A traveller's own payments on a trip an agency runs: what they are to pay, by when, what the agency has
 * recorded from them, and how to pay. Their phone only ever receives their own part (lib/pay/copies.ts), and
 * this card reads nothing but their own row. Shows nothing until the agency has set a price.
 */
export function MyPayment() {
  const { trip, user, me } = useTripData();
  const [open, setOpen] = useState(false);
  const pay = trip.pay;
  if (!trip.agency || !pay || canManage(trip, user.id)) return null;
  const today = toISODate(new Date());
  const fmt = (n: number) => formatMoney(n, pay.currency);
  const date = (iso: string) => payDate(iso, today);
  const s = standing(pay, me.id, today);
  const chip = standingChip(s);
  const records = recordsOf(pay, me.id);
  const later = laterLine(s, fmt, date);
  const agency = trip.agency.name;
  const how = howToPay(pay.how, { currency: pay.currency, amount: s.ask, payee: agency, traveller: me.name, trip: trip.name });
  const { link, bank } = tidyHow(pay.how);
  const onPhone = isNative() || (typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent));

  return (
    <>
      <section aria-label="Your payment" className="bg-card rounded-card border border-line shadow-xs">
        <button type="button" onClick={() => setOpen(true)} className="press w-full min-h-14 px-3.5 py-2.5 flex items-center gap-3 text-left">
          <IconTile icon="wallet" tone={s.late > 0 ? "gold" : "navy"} />
          <span className="flex-1 min-w-0">
            <span className="block t-body font-semibold text-ink tabular-nums">{askLine(s, fmt, date)}</span>
            <span className="block t-label text-muted tabular-nums">{`Your payment · ${fmt(s.paid)} of ${fmt(s.price)} paid`}</span>
          </span>
          <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
        </button>
      </section>

      {open && (
        <Sheet open onClose={() => setOpen(false)} title="Your payment" snapPoints={["half", "full"]} initialSnap="full">
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="t-headline font-bold text-ink tabular-nums">{askLine(s, fmt, date)}</p>
                <p className="t-label text-muted tabular-nums">
                  {fmt(s.paid)} of {fmt(s.price)} paid{later ? `. ${later}` : ""}
                </p>
                {s.why && <p className="t-label text-muted break-words">{`Your price: ${fmt(s.price)}, ${s.why}`}</p>}
              </div>
              <Chip tone={chip.tone}>{chip.text}</Chip>
            </div>
            <Progress value={s.paid} total={s.price} fill={GOLD_BAR} height="h-2" label={`${fmt(s.paid)} of ${fmt(s.price)} paid`} />

            {s.steps.length > 1 && (
              <section aria-label="When to pay" className="border-t border-line">
                <StepList steps={s.steps} fmt={fmt} date={date} />
              </section>
            )}

            <section className="border-t border-line pt-2.5">
              <h3 className={EYEBROW}>{`What ${agency} has recorded from you`}</h3>
              {records.length === 0 ? (
                <p className="t-label text-muted mt-1">{s.paid ? `${fmt(s.paid)} so far.` : "Nothing yet."}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {records.map((r) => (
                    <li key={r.id} className="py-2 flex items-baseline justify-between gap-3">
                      <span className="min-w-0 t-label text-muted break-words">{recordLine(r, date)}</span>
                      <span className="t-body font-semibold text-ink tabular-nums shrink-0">{recordAmount(r, fmt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {s.owes > 0 && (how.upiUrl || link || bank) && (
              <section className="border-t border-line pt-2.5 space-y-2.5">
                <h3 className={EYEBROW}>{`How to pay ${agency}`}</h3>
                {how.upiUrl && how.upiId && (
                  <>
                    {onPhone ? (
                      <a
                        href={how.upiUrl}
                        onClick={(e) => {
                          e.preventDefault();
                          openUpi(how.upiUrl!, () => toast(NO_UPI_APP));
                        }}
                        className={buttonCls({ variant: "primary", size: "lg", full: true })}
                      >
                        {/* It opens the person's own UPI app: said so, since Orbit takes no payment itself */}
                        {`Open your UPI app: ${fmt(s.ask)}`}
                        <Icon name="external" className="w-4 h-4" />
                      </a>
                    ) : (
                      <div className="flex items-center gap-3">
                        <PayQr url={how.upiUrl} label={`UPI code to pay ${fmt(s.ask)} to ${agency}`} className="w-28 h-28 shrink-0 border border-line" />
                        <p className="t-label text-muted">{`Scan with the UPI app on your phone to pay ${fmt(s.ask)}.`}</p>
                      </div>
                    )}
                    <p className="flex flex-wrap items-center gap-x-2 t-label text-muted">
                      <span className="font-semibold text-ink [overflow-wrap:anywhere]">{how.upiId}</span>
                      <button type="button" onClick={async () => toast((await copyText(how.upiId!)) ? "UPI ID copied" : how.upiId!)} className={SMALL}>
                        Copy
                      </button>
                    </p>
                    {/* The same caution the pay page gets: the ID is what the organiser typed, and nobody checked it */}
                    <p className="t-label text-muted">{`This UPI ID is the one ${agency} entered; Orbit has not checked it. Make sure the name your UPI app shows is theirs before you pay.`}</p>
                  </>
                )}
                {link && (
                  <a href={link} target="_blank" rel="noopener noreferrer" className={buttonCls({ variant: how.upiUrl ? "secondary" : "primary", size: "lg", full: true })}>
                    Open the pay page
                    <Icon name="external" className="w-4 h-4" />
                  </a>
                )}
                {link && <p className="t-label text-muted [overflow-wrap:anywhere]">{`It opens ${link}, a page ${agency} gave. Check it is theirs before you pay.`}</p>}
                {bank && (
                  <div className="rounded-2xl bg-well border border-line p-3 space-y-2">
                    <p className="t-label font-semibold text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">{bank}</p>
                    <button type="button" onClick={async () => toast((await copyText(bank)) ? "Copied" : "Couldn't copy")} className={SMALL}>
                      <Icon name="copy" className="w-4 h-4" strokeWidth={2.2} />
                      Copy
                    </button>
                  </div>
                )}
              </section>
            )}
            <NeverHolds>{`You pay ${agency} directly. Orbit never holds the money. After you pay, ${agency} records it and it shows here.`}</NeverHolds>
          </div>
        </Sheet>
      )}
    </>
  );
}
