"use client";

/**
 * Settle up prints a bill. The paper feeds out of a small machine one line at a time, a print head writes each
 * line, and the amount to pay comes last; then the bill tears off, the machine drops away and the pay buttons
 * come up. A tap skips to the end. With reduced motion the finished bill is simply there.
 *
 * The figures are the app's own ledger (lib/moneyView.ts tripBill). The bill scrolls inside its own area, however
 * long it is, so the buttons under it never leave the screen.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { shareOrCopy } from "@/lib/clipboard";
import { fmtSpan, tripEndISO } from "@/lib/dates";
import { currencyMeta, currencyOf, formatMoney, type Transfer } from "@/lib/money";
import { billText, dueWords, stampDate, tripBill, type BillDue } from "@/lib/moneyView";
import { canShareText, shareLabel } from "@/lib/share";
import type { CurrencyCode } from "@/lib/types";
import { PaperButton, RoundButton } from "../../paper";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { useOverlayStatusIcons } from "../parts";
import { useTripData } from "../TripContext";
import { sentenceCase } from "./CurrencyWallet";
import { len } from "./look";
import { useNames } from "./parts";
import { useSettle, useTakeBack } from "./useSettle";

/** A long bill prints faster instead of longer: never more than this many milliseconds */
const LONGEST_PRINT = 7000;
/** How far the paper may shrink to fit the screen: any more and its small print would be too small to read */
const SMALLEST = 0.93;

const keyOf = (d: BillDue) => `${d.currency}:${d.transfer?.to ?? ""}`;

export function BillScreen({ currencies, first, onClose, onUpi }: { /** The trip's currencies, the chosen one first */ currencies: CurrencyCode[]; /** Opened on this payment of yours */ first?: { transfer: Transfer; currency: CurrencyCode } | null; onClose: () => void; onUpi: (t: Transfer) => void }) {
  const { trip, me, user, expenses, payments } = useTripData();
  const names = useNames();
  const markPaid = useSettle();
  const takeBack = useTakeBack();
  // The last payment recorded with this bill open: its Undo is at the top, where it does not cover the stamp
  const [openedAt] = useState(() => Date.now());
  const mistake = payments.filter((p) => p.createdBy === user.id && p.from === me.id && p.createdAt >= openedAt).sort((a, b) => b.createdAt - a.createdAt)[0];
  const titleId = useId();
  const bill = useMemo(() => tripBill(trip.members, expenses, payments, currencies, me.id), [trip.members, expenses, payments, currencies, me.id]);
  const owe = bill.dues.filter((d) => d.kind === "owe");
  // The buttons are about one payment at a time; when it is paid, the next one takes its place
  const [picked, setPicked] = useState<string | null>(first ? `${first.currency}:${first.transfer.to}` : null);
  const due = owe.find((d) => keyOf(d) === picked) ?? owe[0] ?? null;
  const [saving, setSaving] = useState(false);
  const calm = useRef(reducedMotion()).current;
  const [printing, setPrinting] = useState(!calm);
  /** The bill does not fit and scrolls */
  const [tooLong, setTooLong] = useState(false);

  const out = useRef<HTMLDivElement>(null);
  const pap = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEscape(true, onClose);
  useOverlayStatusIcons("light");
  useBehindInert(title);

  // ---- Fitting the paper: close up the lines, then shrink a little; past that it scrolls, starting at the amount to pay
  const fit = useCallback(() => {
    const o = out.current;
    const p = pap.current;
    if (!o || !p) return;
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
  const sig = JSON.stringify([bill.sections, bill.dues.map((d) => [d.who, d.amount])]);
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
    let h = o.clientHeight;
    const ro = new ResizeObserver(() => {
      if (o.clientHeight === h) return;
      h = o.clientHeight;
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

  // ---- The PAID stamp comes down when the last payment is recorded with the bill open
  const stamp = useRef<HTMLDivElement>(null);
  const stamped = bill.square && bill.lastPaid !== null;
  const wasStamped = useRef(stamped);
  useLayoutEffect(() => {
    if (stamped && !wasStamped.current && !reducedMotion() && stamp.current?.animate) {
      stamp.current.animate(
        [
          { transform: "rotate(4deg) scale(2.3)", opacity: 0 },
          { transform: "rotate(-7deg) scale(.94)", opacity: 1, offset: 0.75 },
          { transform: "rotate(-7deg)", opacity: 0.9 },
        ],
        { duration: 260, easing: "cubic-bezier(.5,0,.9,.5)" },
      );
      pap.current?.animate([{ transform: "none" }, { transform: "translateY(4px) rotate(.4deg)" }, { transform: "none" }], { duration: 170, delay: 200 });
    }
    wasStamped.current = stamped;
  }, [stamped]);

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

  const shares = canShareText();
  const many = bill.sections.length > 1;
  const total = bill.sections[0];
  return (
    <Overlay>
      {/* A tap anywhere while it prints brings the finished bill; the machine's face is the same as a button, for a keyboard */}
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={cn("mn-bill", printing && "mn-busy", tooLong && "mn-long")} onClick={printing ? () => done(true) : undefined}>
        <header>
          <h2 ref={title} id={titleId} tabIndex={-1}>
            {owe.length ? "Settle up" : "Receipt"}
          </h2>
          {mistake && (
            <button type="button" className="mn-again" onClick={() => void takeBack(mistake)} aria-label={`Undo: you paid ${names.plain(mistake.to)} ${formatMoney(mistake.amountPaise, currencyOf(mistake))}`}>
              Undo
            </button>
          )}
          {!calm && (
            <button type="button" className="mn-again" onClick={() => setPrinting(true)}>
              Print again
            </button>
          )}
          <RoundButton label="Close" icon="x" onClick={onClose} />
        </header>

        <div ref={out} className="mn-out" tabIndex={printing ? -1 : 0} role="region" aria-label="The bill">
          <div ref={pap} className={cn("mn-pap", bill.dues.length > 3 && "mn-many")}>
            <svg className="mn-lg" width="44" height="36" viewBox="0 0 44 36" aria-hidden="true">
              <circle cx="19" cy="18" r="13" fill="none" stroke="#e0b13c" strokeWidth="4.5" />
              <circle cx="19" cy="18" r="5" fill="#14213d" />
              <circle cx="39" cy="18" r="3.5" fill="#14213d" />
            </svg>
            <h3>{trip.name}</h3>
            <p>
              {fmtSpan(trip.startDate, tripEndISO(trip))}, {mine}&apos;s share
            </p>
            <hr />
            {bill.sections.map((s) => {
              const fm = (n: number) => formatMoney(n, s.currency);
              // "line-" keeps an expense's own id apart from the names used here for the fixed rows and the rules
              const line = (key: string, label: string, amount: string, strong = false) => (
                <div key={`${s.currency}-line-${key}`} className={cn("mn-ln", strong && "mn-ln-t")}>
                  <span>{label}</span>
                  <b>{amount}</b>
                </div>
              );
              return [
                many && (
                  <p key={`${s.currency}-in`} className="mn-in">
                    {sentenceCase(currencyMeta(s.currency).name)}
                  </p>
                ),
                ...s.lines.map((l) => line(`x-${l.id}`, l.label, fm(l.amount))),
                s.lines.length > 0 && <hr key={`${s.currency}-a`} />,
                line("share", "Your share", fm(s.share), true),
                line("paid", "You paid for the group", s.paid ? `− ${fm(s.paid)}` : fm(0)),
                ...s.sent.map((l) => line(`s-${l.id}`, `Sent to ${l.label}`, `− ${fm(l.amount)}`)),
                ...s.got.map((l) => line(`g-${l.id}`, `Received from ${l.label}`, fm(l.amount))),
                // Too little for anyone to pay, and said, so that the bill still adds up
                s.small !== 0 && line("small", "Small change, left out", s.small < 0 ? `− ${fm(-s.small)}` : fm(s.small)),
                <hr key={`${s.currency}-b`} />,
              ];
            })}
            {bill.square ? (
              <div className="mn-due">
                <span>Nothing left to pay</span>
                <b>{formatMoney(0, total?.currency)}</b>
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
            <span role="status">{printing ? "Printing, tap to skip" : bill.square ? "Printed. Nothing left to pay" : "Printed"}</span>
          </button>
        </div>

        <div className="mn-acts" inert={printing}>
          {owe.length > 1 && <Payees list={owe} value={due ? keyOf(due) : ""} onChange={setPicked} />}
          {due ? (
            due.currency === "INR" ? (
              <>
                <div className="pp-acts">
                  <PaperButton key="upi" tone="gold" onClick={() => due.transfer && onUpi(due.transfer)}>
                    Pay with UPI
                  </PaperButton>
                  <PaperButton key="paid" icon="check" loading={saving} onClick={() => void paid()}>
                    Mark paid
                  </PaperButton>
                </div>
                <p>Orbit never touches the money.</p>
              </>
            ) : (
              <>
                <div className="pp-acts">
                  <PaperButton key="paid" tone="gold" icon="check" loading={saving} onClick={() => void paid()}>
                    Mark paid
                  </PaperButton>
                  <PaperButton key="share" icon={shares ? "share" : "copy"} onClick={() => void share()}>
                    {shareLabel("Share receipt", "Copy receipt")}
                  </PaperButton>
                </div>
                <p>Pay any way you like, then mark it paid.</p>
              </>
            )
          ) : (
            <div className="pp-acts">
              <PaperButton key="share" tone="gold" icon={shares ? "share" : "copy"} onClick={() => void share()}>
                {shareLabel("Share receipt", "Copy receipt")}
              </PaperButton>
              <PaperButton key="done" onClick={onClose}>
                Done
              </PaperButton>
            </div>
          )}
        </div>
      </div>
    </Overlay>
  );
}

/** Whom the buttons are about, when there is more than one person to pay. */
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
  return (
    <div ref={box} role="radiogroup" aria-label="Whom to pay" onKeyDown={onKey} className="mn-payees">
      {list.map((d) => {
        const on = keyOf(d) === value;
        return (
          <button key={keyOf(d)} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => onChange(keyOf(d))}>
            <span>{d.who}</span> {formatMoney(d.amount, d.currency)}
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
