"use client";

/**
 * Settle up prints a bill. The paper feeds out of a small machine one line at a time, a print head writes each
 * line, and the amount to pay comes last; then the bill tears off, the machine drops away and the pay buttons
 * come up. A tap skips to the end. With reduced motion the finished bill is simply there.
 *
 * The figures are the app's own ledger (lib/moneyView.ts tripBill). The bill scrolls inside its own area, however
 * long it is, so the buttons under it never leave the screen.
 *
 * The same bill collects: whoever is owed gets the way to ask for it, their UPI code to show, and "Mark received".
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { shareOrCopy } from "@/lib/clipboard";
import { tripSpan } from "@/lib/dates";
import { currencyName, currencyOf, formatMoney, type Transfer } from "@/lib/money";
import { billText, dueWords, remindText, stampDate, tripBill, type BillDue } from "@/lib/moneyView";
import { canShareText, shareLabel } from "@/lib/share";
import type { CurrencyCode } from "@/lib/types";
import { useLeaving } from "../../ui/leave";
import { PaperButton, RoundButton } from "../../paper";
import { Icon, OrbitMark } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { useOverlayStatusIcons } from "../parts";
import { useTripData } from "../TripContext";
import { holdTaps, waitForQuiet } from "./holdTaps";
import { len } from "./look";
import { useNames } from "./parts";
import { useSettle, useTakeBack } from "./useSettle";

/** A long bill prints faster instead of longer: never more than this many milliseconds */
const LONGEST_PRINT = 7000;
/** How far the paper may shrink to fit the screen: any more and its small print would be too small to read */
const SMALLEST = 0.93;

/** After the printing ends, buttons stand where the machine was: none of them takes a tap for this long. Those that pay wait longer (holdTaps.ts waitForQuiet). */
const SETTLE_IN = 600;

const transferKey = (t: Transfer | null, currency: CurrencyCode) => `${currency}:${t ? `${t.from}:${t.to}` : "crowd"}`;
const keyOf = (d: BillDue) => transferKey(d.transfer, d.currency);

export function BillScreen({
  currencies,
  first,
  covered,
  onClose,
  onUpi,
  onCrowd,
}: {
  /** The trip's currencies, the chosen one first */
  currencies: CurrencyCode[];
  /** Opened on this payment of yours */
  first?: { transfer: Transfer; currency: CurrencyCode } | null;
  /** A sheet is open over the bill */
  covered: boolean;
  onClose: () => void;
  /** Pay by UPI, or show your code to be paid */
  onUpi: (t: Transfer, mode: "pay" | "collect") => void;
  /** Dozens owe you: the Balances view, with the one tap that collects from all of them */
  onCrowd: () => void;
}) {
  const { trip, me, user, expenses, payments } = useTripData();
  const names = useNames();
  const markPaid = useSettle();
  const takeBack = useTakeBack();
  // The last payment recorded with this bill open: its Undo is at the top, where it does not cover the stamp
  const [openedAt] = useState(() => Date.now());
  const last = payments.filter((p) => p.createdBy === user.id && (p.from === me.id || p.to === me.id) && p.createdAt >= openedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
  const lastKey = last ? `${last.id}:${last.createdAt}` : null;
  const lastWords = !last ? "" : last.from === me.id ? `Paid ${formatMoney(last.amountPaise, currencyOf(last))} to ${names.plain(last.to)}` : `Received ${formatMoney(last.amountPaise, currencyOf(last))} from ${names.plain(last.from)}`;
  const titleId = useId();
  const bill = useMemo(() => tripBill(trip.members, expenses, payments, currencies, me.id, !!trip.agency), [trip.members, trip.agency, expenses, payments, currencies, me.id]);
  // The buttons are about one payment at a time: what you owe first, then what you are owed
  const dues = bill.dues;
  const [picked, setPicked] = useState<string | null>(first ? transferKey(first.transfer, first.currency) : null);
  const due = dues.find((d) => keyOf(d) === picked) ?? dues[0] ?? null;
  // One payment recorded and more to go: the bill says PAID and waits. The next person's buttons come only when asked for.
  const [movedOn, setMovedOn] = useState<string | null>(null);
  const resting = !!last && !!due && lastKey !== movedOn;
  const [saving, setSaving] = useState(false);
  const calm = useRef(reducedMotion()).current;
  const [printing, setPrinting] = useState(!calm);
  /** The bill does not fit and scrolls */
  const [tooLong, setTooLong] = useState(false);

  const out = useRef<HTMLDivElement>(null);
  /** The room the bill was last fitted to. On a phone on its side the machine takes some of it while it prints */
  const fitted = useRef(0);
  const pap = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** The whole screen: it goes down again as it came up, like Add expense */
  const page = useRef<HTMLDivElement>(null);
  const acts = useRef<HTMLDivElement>(null);
  /** What a screen reader says as the bill changes */
  const [said, setSaid] = useState("");
  /** To the button that comes next. A frame later: a sheet that is just closing still holds the bill inert. */
  const focusNext = useCallback(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => acts.current?.querySelector<HTMLElement>("[data-next]")?.focus({ preventScroll: true })));
  }, []);

  useEscape(true, onClose);
  useOverlayStatusIcons("light");
  useBehindInert(title);
  useLeaving(page, "down");

  // ---- Fitting the paper: close up the lines, then shrink a little; past that it scrolls, starting at the amount to pay
  const fit = useCallback(() => {
    const o = out.current;
    const p = pap.current;
    if (!o || !p) return;
    fitted.current = o.clientHeight;
    const room = o.clientHeight - 16;
    const tall = () => p.getBoundingClientRect().height;
    p.classList.remove("mn-tight");
    p.style.zoom = "";
    if (tall() > room) p.classList.add("mn-tight");
    for (let z = 0.98; tall() > room && z >= SMALLEST; z -= 0.01) p.style.zoom = z.toFixed(2);
    const long = tall() > room + 1;
    // Shrinking a bill that has to scroll anyway gains nothing
    if (long) p.style.zoom = "";
    setTooLong(long);
    o.scrollTop = o.scrollHeight;
  }, []);
  const sig = JSON.stringify([bill.sections, bill.dues.map((d) => [d.who, d.amount]), resting]);
  const lastSig = useRef(sig);
  useLayoutEffect(() => {
    // Someone paid or added something while it was printing: the finished bill, with the new figures
    if (lastSig.current !== sig) setPrinting(false);
    lastSig.current = sig;
    fit();
  }, [sig, fit]);
  useEffect(() => {
    const o = out.current;
    if (!o || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (o.clientHeight === fitted.current) return;
      setPrinting(false);
      fit();
    });
    ro.observe(o);
    return () => ro.disconnect();
  }, [fit]);

  // ---- The printer
  const done = useCallback((pop: boolean) => {
    setPrinting(false);
    if (!pop || reducedMotion()) return;
    // The amounts to pay give a small jump as the bill comes free
    pap.current?.querySelectorAll(".mn-due b").forEach((b) => b.animate([{ transform: "none" }, { transform: "scale(1.13)" }, { transform: "none" }], { duration: 320, easing: "ease-out" }));
  }, []);
  useLayoutEffect(() => {
    if (!printing) return;
    const o = out.current;
    const p = pap.current;
    const h = head.current;
    if (!o || !p || !h || !p.animate) return setPrinting(false);
    // The second tap of the double tap that opened it, or asked to print again, is not a tap to skip
    holdTaps(400);
    setSaid("Printing");
    fit();
    const job = printBill(o, p, h);
    job[0].onfinish = () => done(true);
    return () => {
      for (const a of job) {
        a.onfinish = null;
        a.cancel();
      }
    };
  }, [printing, fit, done]);

  // ---- The printing is over, by itself or skipped, or there was none
  const wasPrinting = useRef(false);
  useLayoutEffect(() => {
    if (!printing) {
      holdTaps(SETTLE_IN, ".mn-acts");
      waitForQuiet();
      if (wasPrinting.current) {
        setSaid("Printed");
        // Skipped from the machine or the paper: neither is a place to be any more
        const at = document.activeElement;
        if (!at || at === document.body || at.closest(".mn-front, .mn-out")) focusNext();
      }
    }
    wasPrinting.current = printing;
  }, [printing, focusNext]);

  // ---- A payment recorded with the bill open: the PAID stamp comes down, it is read out, and focus goes on.
  // One made in the UPI sheet waits until the sheet has gone, so the stamp is seen.
  const stamp = useRef<HTMLDivElement>(null);
  // PAID over the whole bill only once nothing is left on it. Until then the payment's own line is ticked.
  const stamped = bill.square && bill.lastPaid !== null;
  const known = useRef<{ key: string | null; at: number }>({ key: null, at: 0 });
  useLayoutEffect(() => {
    if (covered || known.current.key === lastKey) return;
    const fresh = !!last && last.createdAt > known.current.at;
    known.current = { key: lastKey, at: last?.createdAt ?? 0 };
    setSaid(fresh ? lastWords : "Payment taken back");
    if (fresh) holdTaps();
    focusNext();
    if (!fresh || reducedMotion()) return;
    if (!stamp.current) return void pap.current?.querySelector(".mn-ln-new")?.animate([{ transform: "none" }, { transform: "scale(1.06)" }, { transform: "none" }], { duration: 420, easing: "ease-out" });
    stamp.current.animate(
      [
        { transform: "rotate(4deg) scale(2.3)", opacity: 0 },
        { transform: "rotate(-7deg) scale(.94)", opacity: 1, offset: 0.75 },
        { transform: "rotate(-7deg)", opacity: 0.9 },
      ],
      { duration: 260, easing: "cubic-bezier(.5,0,.9,.5)" },
    );
    pap.current?.animate([{ transform: "none" }, { transform: "translateY(4px) rotate(.4deg)" }, { transform: "none" }], { duration: 170, delay: 200 });
  }, [covered, lastKey, last, lastWords, focusNext]);

  // ---- The payment buttons have come up, or are about someone else now: after "Next", an Undo, or a change by the group
  const paysWhom = due && !resting ? `${keyOf(due)}:${due.amount}` : null;
  const byHand = useRef(false);
  useLayoutEffect(() => {
    // Picked from the row above them, only that place on the screen has moved
    if (paysWhom) waitForQuiet({ spotOnly: byHand.current });
    byHand.current = false;
  }, [paysWhom]);
  // Closing the bill, what lies under the finger is the Balances list with its own "Mark paid"
  useEffect(() => () => waitForQuiet({ spotOnly: true }), []);

  function goOn() {
    // "Pay" and "Mark paid" come up under the finger that is on "Next"
    holdTaps();
    setMovedOn(lastKey);
    focusNext();
  }

  async function paid() {
    if (!due?.transfer) return;
    setSaving(true);
    await markPaid(due.transfer, due.currency, true);
    setSaving(false);
  }

  const mine = me.name.trim().split(/\s+/)[0];
  async function share() {
    const r = await shareOrCopy({ title: `${trip.name}, ${mine}'s share`, text: billText(bill, trip.name, mine) });
    if (r === "copied") toast("Receipt copied. Paste it in any chat");
    if (r === "failed") toast("Couldn't copy the receipt");
  }
  async function remind(d: BillDue) {
    const upi = d.currency === "INR" ? (me.upiId ?? user.upiId) : null;
    const r = await shareOrCopy({ title: trip.name, text: remindText(d, mine, trip.name, upi) });
    if (r === "copied") toast("Reminder copied. Paste it in your chat");
    if (r === "failed") toast("Couldn't copy the reminder");
  }

  const shares = canShareText();
  const many = bill.sections.length > 1;
  const total = bill.sections[0];
  return (
    <Overlay>
      {/* A tap anywhere while it prints brings the finished bill; the machine's face is the same as a button, for a keyboard */}
      <div ref={page} role="dialog" aria-modal="true" aria-labelledby={titleId} className={cn("mn-bill animate-sheet motion-reduce:animate-none", printing && "mn-busy", tooLong && "mn-long")} onClick={printing ? () => done(true) : undefined}>
        <header>
          <h2 ref={title} id={titleId} tabIndex={-1}>
            {due ? "Settle up" : "Receipt"}
          </h2>
          {last && (
            <button type="button" className="mn-again" onClick={() => void takeBack(last)} aria-label={`Undo: ${lastWords}`}>
              Undo
            </button>
          )}
          {/* One word beside the title at a time: on a small phone both left it no room */}
          {!calm && !last && (
            <button type="button" className="mn-again" onClick={() => setPrinting(true)}>
              Print again
            </button>
          )}
          <RoundButton label="Close" icon="x" onClick={onClose} />
        </header>

        <p role="status" className="sr-only">
          {said}
        </p>

        <div ref={out} className="mn-out" tabIndex={printing ? -1 : 0} role="region" aria-label="The bill">
          <div ref={pap} className={cn("mn-pap", bill.dues.length > 3 && "mn-many")}>
            <span className="mn-lg" aria-hidden>
              <OrbitMark className="w-9 h-9" onPaper />
            </span>
            <h3>{trip.name}</h3>
            <p>
              {tripSpan(trip)}, {mine}&apos;s share
            </p>
            <hr />
            {bill.sections.map((s) => {
              // One of them has paise: then all do, so the column can be added up by eye
              const cents = [s.share, s.paid, s.small, ...s.lines.map((l) => l.amount), ...s.sent.map((l) => l.amount), ...s.got.map((l) => l.amount)].some((n) => n % 100 !== 0);
              const fm = (n: number) => formatMoney(n, s.currency, cents);
              // "line-" keeps an expense's own id apart from the names used here for the fixed rows and the rules
              const line = (key: string, label: string, amount: string, strong = false, fresh = false) => (
                <div key={`${s.currency}-line-${key}`} className={cn("mn-ln", strong && "mn-ln-t", fresh && "mn-ln-new")}>
                  <span>
                    <span>
                      {fresh && <Icon name="check" className="inline w-4 h-4 mr-1 -mt-0.5" strokeWidth={2.8} />}
                      {label}
                    </span>
                  </span>
                  <b>{amount}</b>
                </div>
              );
              return [
                many && (
                  <p key={`${s.currency}-in`} className="mn-in">
                    {currencyName(s.currency)}
                  </p>
                ),
                ...s.lines.map((l) => line(`x-${l.id}`, l.label, fm(l.amount))),
                s.lines.length > 0 && <hr key={`${s.currency}-a`} />,
                line("share", "Your share", fm(s.share), true),
                line("paid", "You paid for the group", s.paid ? `− ${fm(s.paid)}` : fm(0)),
                ...s.sent.map((l) => line(`s-${l.id}`, `Sent to ${l.label}`, `− ${fm(l.amount)}`, false, resting && l.id === last?.id)),
                ...s.got.map((l) => line(`g-${l.id}`, `Received from ${l.label}`, fm(l.amount), false, resting && l.id === last?.id)),
                // Too little for anyone to pay, and said, so that the bill still adds up
                s.small !== 0 && line("small", "Small change, left out", s.small < 0 ? `− ${fm(-s.small)}` : fm(s.small)),
                <hr key={`${s.currency}-b`} />,
              ];
            })}
            {bill.square ? (
              <div className="mn-due">
                <span>Nothing left to pay</span>
                <b className="mn-zero">{formatMoney(0, total?.currency)}</b>
              </div>
            ) : (
              bill.dues.map((d) => (
                <div key={`${d.kind}-${d.currency}-${d.who}-${d.transfer?.from ?? ""}-${d.transfer?.to ?? ""}`} className="mn-due">
                  <span>{dueWords(d)}</span>
                  <b className={d.kind === "owe" ? "mn-neg" : "mn-pos"} style={len(formatMoney(d.amount, d.currency))}>
                    {formatMoney(d.amount, d.currency)}
                  </b>
                </div>
              ))
            )}
            {stamped && (
              <div ref={stamp} className="mn-stamp">
                PAID
                <small>{stampDate(bill.lastPaid!)}</small>
              </div>
            )}
          </div>
        </div>

        <div className="mn-back" aria-hidden />
        <div className="mn-front">
          <span ref={head} className="mn-head" aria-hidden />
          <button type="button" tabIndex={printing ? 0 : -1}>
            <i aria-hidden />
            <span>{printing ? "Printing, tap to skip" : "Printed"}</span>
          </button>
        </div>

        <div ref={acts} className="mn-acts" inert={printing}>
          {!due ? (
            <div className="pp-acts">
              <PaperButton key="share" tone="gold" icon={shares ? "share" : "copy"} onClick={() => void share()}>
                {shareLabel("Share receipt", "Copy receipt")}
              </PaperButton>
              <PaperButton key="done" data-next onClick={onClose}>
                Done
              </PaperButton>
            </div>
          ) : resting ? (
            <>
              <PaperButton key="next" data-next tone="gold" onClick={goOn} className="w-full !mx-0">
                Next: {due.who}, {formatMoney(due.amount, due.currency)}
              </PaperButton>
              <p>{lastWords}.</p>
            </>
          ) : (
            <>
              {dues.length > 1 && (
                <Payees
                  list={dues}
                  value={keyOf(due)}
                  onChange={(key) => {
                    byHand.current = key !== keyOf(due);
                    setPicked(key);
                  }}
                />
              )}
              <DueActions due={due} canUpi={!!(due.transfer && names.member(due.transfer.to)?.upiId)} saving={saving} shares={shares} onUpi={onUpi} onDone={() => void paid()} onShare={() => void share()} onRemind={() => void remind(due)} onCrowd={onCrowd} />
            </>
          )}
        </div>
      </div>
    </Overlay>
  );
}

/** What can be done about one line of the bill. UPI carries rupees only; other currencies are settled any way the two like. */
function DueActions({
  due,
  canUpi,
  saving,
  shares,
  onUpi,
  onDone,
  onShare,
  onRemind,
  onCrowd,
}: {
  due: BillDue;
  /** You owe someone whose UPI ID Orbit knows: the payment can be filled in */
  canUpi: boolean;
  saving: boolean;
  /** This device has a share menu: without one the words are copied, and the button says so */
  shares: boolean;
  onUpi: (t: Transfer, mode: "pay" | "collect") => void;
  onDone: () => void;
  onShare: () => void;
  onRemind: () => void;
  onCrowd: () => void;
}) {
  const t = due.transfer;
  const upi = due.currency === "INR";
  const toShare = shares ? "share" : "copy";
  if (!t)
    return (
      <>
        <div className="pp-acts">
          <PaperButton key="crowd" data-next tone="gold" onClick={onCrowd}>
            See who owes you
          </PaperButton>
          <PaperButton key="remind" icon={toShare} onClick={onRemind}>
            {shares ? "Remind them" : "Copy reminder"}
          </PaperButton>
        </div>
        <p>Mark them all paid in one tap from there.</p>
      </>
    );
  const done = (
    <PaperButton key="paid" data-money icon="check" loading={saving} onClick={onDone}>
      {due.kind === "owe" ? "Mark paid" : "Mark received"}
    </PaperButton>
  );
  if (due.kind === "owe")
    return upi && canUpi ? (
      <>
        <div className="pp-acts">
          <PaperButton key="upi" data-next data-money tone="gold" onClick={() => onUpi(t, "pay")}>
            Pay with UPI
          </PaperButton>
          {done}
        </div>
        <p>Orbit never touches the money.</p>
      </>
    ) : (
      <>
        <div className="pp-acts">
          <PaperButton key="paid" data-next data-money tone="gold" icon="check" loading={saving} onClick={onDone}>
            Mark paid
          </PaperButton>
          <PaperButton key="share" icon={toShare} onClick={onShare}>
            {shares ? "Share receipt" : "Copy receipt"}
          </PaperButton>
        </div>
        <p>{upi ? `${due.who} hasn't added a UPI ID. ` : ""}Pay any way you like, then mark it paid.</p>
      </>
    );
  const words = shares ? `Remind ${due.who}` : `Copy a reminder for ${due.who}`;
  return upi ? (
    <>
      <div className="pp-acts">
        <PaperButton key="qr" data-next data-money tone="gold" onClick={() => onUpi(t, "collect")}>
          Show my UPI QR
        </PaperButton>
        {done}
      </div>
      <button type="button" className="mn-remind" onClick={onRemind}>
        <Icon name={toShare} className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} />
        <span className="min-w-0">{words}</span>
      </button>
    </>
  ) : (
    <>
      <div className="pp-acts">
        <PaperButton key="remind" data-next tone="gold" icon={toShare} onClick={onRemind}>
          {shares ? "Remind" : "Copy reminder"}
        </PaperButton>
        {done}
      </div>
      <p>Mark it received once {due.who} has paid you.</p>
    </>
  );
}

/** Whom the buttons are about, when there is more than one line still open. */
function Payees({ list, value, onChange }: { list: BillDue[]; value: string; onChange: (key: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = (list.findIndex((d) => keyOf(d) === value) + by + list.length) % list.length;
    onChange(keyOf(list[next]));
    box.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  }
  // Owing one and owed by another (in two currencies): say which is which
  const mixed = new Set(list.map((d) => d.kind)).size > 1;
  return (
    <div ref={box} role="radiogroup" aria-label={mixed ? "Whom to settle with" : list[0].kind === "owe" ? "Whom to pay" : "Who owes you"} onKeyDown={onKey} className="mn-payees">
      {list.map((d) => {
        const on = keyOf(d) === value;
        return (
          <button key={keyOf(d)} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => onChange(keyOf(d))}>
            <span>
              {mixed ? (d.kind === "owe" ? "To " : "From ") : ""}
              {d.who}
            </span>{" "}
            {formatMoney(d.amount, d.currency)}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Starts the printing and returns its animations; the first one ends when the bill is out. Each line has three
 * steps: the paper feeds up by its height, the head runs across, and the line is wiped in behind it. Only
 * transforms and a clip on each line, so it stays smooth on a slow phone.
 */
function printBill(out: HTMLElement, pap: HTMLElement, head: HTMLElement): Animation[] {
  out.scrollTop = out.scrollHeight;
  const kids = [...pap.children] as HTMLElement[];
  const O = out.getBoundingClientRect();
  const P = pap.getBoundingClientRect();
  const left = head.parentElement!.getBoundingClientRect().left;
  // A shrunk paper (fit) shrinks its own movements too: distances are measured on the screen and set on the paper
  const zoom = Number(pap.style.zoom) || 1;
  const y0 = O.bottom - P.top;
  const end = O.bottom - P.bottom;
  const x0 = P.left - left + 14;
  const x1 = P.right - left - 48;

  const feed: [number, number][] = [
    [y0, 0],
    [y0, 260],
  ];
  const run: [number, number][] = [[x0, 0]];
  const write: [HTMLElement, number, number][] = [];
  let y = y0;
  let t = 260;
  kids.forEach((k, i) => {
    const ny = y0 - (k.getBoundingClientRect().bottom - P.top) - 9;
    const due = k.classList.contains("mn-due");
    const w = due ? 300 : k.tagName === "HR" ? 80 : 115;
    run.push([x0, t]);
    t += 45 + Math.max(0, y - ny) * 1.05;
    feed.push([ny, t]);
    y = ny;
    // A breath before the amount to pay
    if (due && !kids[i - 1]?.classList.contains("mn-due")) t += 260;
    run.push([x0, t]);
    write.push([k, t, w]);
    t += w;
    run.push([x1, t]);
    t += 20;
    feed.push([ny, t]);
    run.push([x1, t]);
  });
  const written = t;
  t += 150;
  feed.push([end, t]);
  t += 230;
  feed.push([end, t]);
  const T = t + 480;

  const paper: Keyframe[] = feed.map(([v, m]) => ({ transform: `translateY(${(v / zoom).toFixed(1)}px)`, offset: m / T, easing: "cubic-bezier(.35,0,.25,1)" }));
  // It comes free: a small tilt, then it rests
  paper.push({ transform: `translateY(${((end - 9) / zoom).toFixed(1)}px) rotate(-1.6deg)`, offset: (t + 130) / T, easing: "cubic-bezier(.2,.8,.2,1)" }, { transform: "none", offset: 1 });
  const at = (x: number, o: number, m: number): Keyframe => ({ transform: `translateX(${x.toFixed(1)}px)`, opacity: o, offset: Math.min(1, m / T) });
  const job = [
    pap.animate(paper, { duration: T }),
    head.animate([...run.map(([x, m]) => at(x, 1, m)), at(x1, 0, written + 120), at(x1, 0, T)], { duration: T }),
    ...write.map(([k, m, w]) => k.animate([{ clipPath: "inset(-6px 100% -6px -6px)" }, { clipPath: "inset(-6px -6px -6px -6px)" }], { duration: w, delay: m, fill: "backwards", easing: "linear" })),
  ];
  if (T > LONGEST_PRINT) for (const a of job) a.playbackRate = T / LONGEST_PRINT;
  return job;
}

/** The trip behind the bill can't be reached while it is open; focus starts at its title and goes back to the button after. */
function useBehindInert(title: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const marked: Element[] = [];
    for (let el = document.getElementById(OVERLAY_ROOT_ID)?.previousElementSibling; el; el = el.previousElementSibling) {
      if (el.hasAttribute("inert")) continue;
      el.setAttribute("inert", "");
      marked.push(el);
    }
    title.current?.focus({ preventScroll: true });
    return () => {
      for (const el of marked) el.removeAttribute("inert");
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if ((!now || now === document.body || !now.isConnected) && opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
      });
    };
  }, [title]);
}
