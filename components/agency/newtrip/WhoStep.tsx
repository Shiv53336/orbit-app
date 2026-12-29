"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { namesRead, namesSkipped, readSeats, seatsTaken } from "@/lib/clientTrip";
import { amountChars, amountNote, currencyChoices, currencyMeta, formatMoney, parseRupees } from "@/lib/money";
import type { PastedPerson, SkippedPerson } from "@/lib/people";
import { type CurrencyCode } from "@/lib/types";
import { cn } from "../../ui/cn";

const LISTED = 12;

/** Question 3: who is on the list, and what each of them pays. Both can be left for later. */
export function WhoStep({
  names,
  onNames,
  people,
  skipped,
  seats,
  onSeats,
  price,
  onPrice,
  currency,
  onCurrency,
  payBy,
  note,
}: {
  names: string;
  onNames: (text: string) => void;
  people: PastedPerson[];
  skipped: SkippedPerson[];
  /** How many can come, as typed; "": not said */
  seats: string;
  onSeats: (text: string) => void;
  price: string;
  onPrice: (text: string) => void;
  currency: CurrencyCode;
  onCurrency: (c: CurrencyCode) => void;
  /** Asked when the pay date a copy brought along has gone; null: nothing to ask */
  payBy: { value: string; today: string; gone: string; hint: string; onChange: (iso: string) => void } | null;
  /** What a copied payment plan does with this price */
  note: string;
}) {
  const [typing, setTyping] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  // The words in the box change as it takes focus ("₹18,500" to "18500"): all of it is picked, so typing replaces it
  useLayoutEffect(() => {
    if (typing) box.current?.select();
  }, [typing]);
  const amount = parseRupees(price, currency);
  // As money once it is typed, as plain figures while it is being changed
  const shown = !typing && amount ? formatMoney(amount, currency) : price;
  const room = readSeats(seats);
  const over = !!room && people.length > room;
  const read = namesRead(people);
  const left = namesSkipped(skipped);
  const wrong = amountNote(price, currency);
  return (
    <>
      <h2>The group</h2>
      <div className="ah-box">
        <div className="ah-line">
          <span>
            <b>Travellers</b>
            <small>From your list below</small>
          </span>
          <span className={cn("ah-tally", !people.length && "ah-tally-none")}>{people.length ? seatsTaken(people.length, room) : "None yet"}</span>
        </div>
        <div className="ah-line ah-line-wrap">
          <span>
            <label htmlFor="ah-seats">Seats</label>
            <small>How many can come</small>
          </span>
          <input id="ah-seats" inputMode="numeric" autoComplete="off" placeholder="Optional" maxLength={3} aria-describedby={over ? "ah-seats-note" : undefined} value={seats} onChange={(e) => onSeats(e.target.value.replace(/\D/g, ""))} />
        </div>
        <div className="ah-line ah-line-wrap">
          <span>
            <label htmlFor="ah-price">Price each</label>
            <small>Each sees their own</small>
          </span>
          <input
            ref={box}
            id="ah-price"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Optional"
            aria-describedby="ah-price-note"
            value={shown}
            // The box is as wide as what is in it: "Rp 15,000,000" is checked as a whole
            style={{ "--n": shown.length } as CSSProperties}
            onFocus={() => setTyping(true)}
            onBlur={() => setTyping(false)}
            onChange={(e) => onPrice(amountChars(e.target.value))}
          />
        </div>
        {payBy && (
          <div className="ah-line ah-line-wrap">
            <span>
              <label htmlFor="ah-pay-by">Pay by</label>
              <small>{payBy.gone}</small>
            </span>
            <input id="ah-pay-by" type="date" min={payBy.today} value={payBy.value} aria-describedby="ah-price-note" onChange={(e) => payBy.onChange(e.target.value)} />
          </div>
        )}
      </div>
      {over && (
        <p id="ah-seats-note" role="status" className="ah-hint">
          Your list has {people.length - room!} more {people.length - room! === 1 ? "name" : "names"} than seats.
        </p>
      )}
      {price.trim() && (
        <label className="ah-money">
          <span>In</span>
          <select value={currency} onChange={(e) => onCurrency(e.target.value as CurrencyCode)} aria-label="Currency">
            {currencyChoices().rest.map((c) => (
              <option key={c} value={c}>
                {currencyMeta(c).name} ({c})
              </option>
            ))}
          </select>
        </label>
      )}
      <div id="ah-price-note" role="status">
        {(wrong || note) && <p className="ah-hint">{[wrong, note].filter(Boolean).join(". ")}</p>}
        {payBy && <p className="ah-hint">{payBy.hint}</p>}
      </div>

      <h2 id="ah-names">Their names</h2>
      <textarea className="ah-names" aria-labelledby="ah-names" aria-describedby="ah-names-note" placeholder="Paste your list here, one name on each line" autoComplete="off" value={names} onChange={(e) => onNames(e.target.value)} />
      <div id="ah-names-note" role="status">
        {read ? (
          <>
            <p className="ah-hint">{read}. Only your agency and the tour leader see the numbers.</p>
            {/* By name, so a line read wrongly is seen before the trip is made */}
            <p className="ah-hint">
              <b>On the list:</b> {people.slice(0, LISTED).map((p) => p.name).join(", ")}
              {people.length > LISTED && ` and ${people.length - LISTED} more`}
            </p>
          </>
        ) : (
          <p className="ah-hint">Or leave it empty. Names appear when people join.</p>
        )}
        {left && (
          <p className="ah-hint">
            <b>Left out:</b> {left}. Add a mobile number to tell two people with the same name apart.
          </p>
        )}
      </div>
    </>
  );
}
