"use client";

import { useState } from "react";
import { canManage } from "@/lib/agency";
import { copyText } from "@/lib/clipboard";
import { toISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { isNative } from "@/lib/native";
import { recordAmount, recordLine } from "@/lib/pay/lines";
import { howToPay, tidyHow } from "@/lib/pay/remind";
import { bottomLine, ownView, payDay } from "@/lib/pay/view";
import { notYetClients } from "@/lib/toLead";
import { NO_UPI_APP, openUpi } from "@/lib/upi";
import { paperBtn } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { MethodPic } from "./MethodPic";
import { Due, NeverHolds, PayQr, StepList } from "./parts";

/**
 * A traveller's own payments on a trip an agency runs: what they are to pay, by when, what the agency has
 * recorded from them, and how to pay. Their phone only ever receives their own part (lib/pay/copies.ts), and
 * this card reads nothing but their own row. Shows nothing until the agency has set a price.
 */
export function MyPayment() {
  const { trip, user, me } = useTripData();
  const [open, setOpen] = useState(false);
  const pay = trip.pay;
  // Someone the agency has picked to lead the trip and not confirmed yet is not asked to pay for it
  if (!trip.agency || !pay || canManage(trip, user.id) || notYetClients(trip).has(me.id)) return null;
  const today = toISODate(new Date());
  const fmt = (n: number) => formatMoney(n, pay.currency);
  const day = (iso: string) => payDay(iso, today);
  const { standing: s, records } = ownView(pay, me.id, today);
  const bottom = bottomLine(s, fmt, day);
  const agency = trip.agency.name;
  const how = howToPay(pay.how, { currency: pay.currency, amount: s.ask, payee: agency, traveller: me.name, trip: trip.name });
  const { link, bank } = tidyHow(pay.how);
  const onPhone = isNative() || (typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent));
  const paid = s.owes === 0;

  return (
    <>
      <section aria-label="Your payment" className="pp-card py-mine-card">
        <button type="button" onClick={() => setOpen(true)} className="py-mine w-full text-left">
          <MethodPic kind="cash" currency={pay.currency} />
          <span>
            <b>{paid ? (bottom.tone === "paid" ? "Paid in full" : `${bottom.label}${bottom.amount ? ` ${fmt(bottom.amount)}` : ""}`) : `Pay ${fmt(s.ask)}`}</b>
            <small className={s.late > 0 ? "py-neg" : undefined}>{paid ? (bottom.tone === "paid" ? fmt(s.paid) : bottom.note || "Your payment") : s.late > 0 ? `Overdue${s.askBy ? ` since ${day(s.askBy)}` : ""}` : s.askBy ? `By ${day(s.askBy)}` : s.paid ? `${fmt(s.paid)} paid so far` : "Nothing paid yet"}</small>
          </span>
          {bottom.tone === "paid" ? (
            <span className="py-tick" role="img" aria-label="Done">
              <Icon name="check" className="w-[17px] h-[17px]" strokeWidth={3} />
            </span>
          ) : (
            <span className="py-send inline-flex items-center justify-center" data-soft={paid ? "" : undefined} aria-hidden>
              {paid ? "See" : "Pay"}
            </span>
          )}
        </button>
      </section>

      {open && (
        <Sheet open onClose={() => setOpen(false)} title={paid ? "Your payment" : `Pay ${agency}`}>
          <div>
            <Due bottom={bottom} fmt={fmt} />
            <ul className="py-lt mt-1.5">
              <li>
                <span className="py-what">
                  {s.own ? "Your price" : "Trip price"}
                  {s.why && <small>{s.why}</small>}
                </span>
                <b>{fmt(s.price)}</b>
              </li>
            </ul>

            {s.steps.length > 1 && (
              <section aria-label="When to pay" className="border-t border-line">
                <StepList steps={s.steps} fmt={fmt} date={day} />
              </section>
            )}

            {s.owes > 0 &&
              (how.upiId || link || bank ? (
                <section aria-label={`How to pay ${agency}`} className="mt-3 space-y-2.5">
                  {how.upiUrl && how.upiId && (
                    <div className="py-upi">
                      <PayQr url={how.upiUrl} label={`UPI code to pay ${fmt(s.ask)} to ${agency}`} />
                      <div>
                        <b>Scan with any UPI app</b>
                        <small>{`To pay ${fmt(s.ask)}`}</small>
                        <small>{how.upiId}</small>
                        <CopyLink text={how.upiId} said="UPI ID copied">
                          Copy the ID
                        </CopyLink>
                      </div>
                    </div>
                  )}
                  {link && (
                    <div className="py-upi">
                      <div>
                        <b>Pay page</b>
                        <small>{`${link}. ${agency} gave this page: check it is theirs before you pay.`}</small>
                      </div>
                    </div>
                  )}
                  {bank && (
                    <div className="py-upi">
                      <div>
                        <b>Bank details</b>
                        <small className="whitespace-pre-wrap">{bank}</small>
                        <CopyLink text={bank} said="Copied">
                          Copy
                        </CopyLink>
                      </div>
                    </div>
                  )}
                </section>
              ) : (
                <p className="py-hint">{`Ask ${agency} how to pay.`}</p>
              ))}

            <section aria-labelledby="mine-paid">
              <div className="py-lab mt-1.5">
                <h3 id="mine-paid">Paid so far</h3>
                {s.over === 0 && s.price > 0 && <small className="tabular-nums">{`${fmt(s.paid)} of ${fmt(s.price)} paid`}</small>}
              </div>
              {records.length === 0 ? (
                <p className="py-none">{s.paid ? `${fmt(s.paid)}, recorded by ${agency}` : `Nothing yet. ${agency} adds what you pay.`}</p>
              ) : (
                <ul className="py-lt">
                  {records.map((r) => (
                    <li key={r.id}>
                      <span className="py-what">{recordLine(r, day)}</span>
                      <b>{recordAmount(r, fmt)}</b>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="mt-3 space-y-2.5">
              {s.owes > 0 && how.upiUrl && onPhone && (
                <a
                  href={how.upiUrl}
                  onClick={(e) => {
                    e.preventDefault();
                    openUpi(how.upiUrl!, () => toast(NO_UPI_APP));
                  }}
                  className={paperBtn("navy", "w-full")}
                >
                  {/* It opens the person's own UPI app: said so, since Orbit takes no payment itself */}
                  Open my UPI app
                </a>
              )}
              {s.owes > 0 && link && (
                <a href={link} target="_blank" rel="noopener noreferrer" className={paperBtn(how.upiUrl && onPhone ? "line" : "navy", "w-full")}>
                  Open the pay page
                  <Icon name="external" className="w-[18px] h-[18px]" strokeWidth={2} />
                </a>
              )}
              {/* The ID is what the organiser typed, and nobody checked it */}
              {s.owes > 0 && how.upiUrl && <p className="py-hint text-center">{`${agency} entered this UPI ID; Orbit has not checked it. Before you pay, make sure your UPI app shows their name.`}</p>}
              <NeverHolds>{`You pay ${agency} directly. Orbit never holds the money.`}</NeverHolds>
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}

function CopyLink({ text, said, children }: { text: string; said: string; children: string }) {
  return (
    <button type="button" className="py-link" onClick={async () => toast((await copyText(text)) ? said : text.length < 60 ? text : "Couldn't copy")}>
      <Icon name="copy" className="w-4 h-4" strokeWidth={2} />
      {children}
    </button>
  );
}
