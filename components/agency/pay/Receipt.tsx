"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { agencyInitials } from "@/lib/agency";
import { standing, recordsOf } from "@/lib/pay/plan";
import { receiptText } from "@/lib/pay/remind";
import { isClient, receiptOf, stampDay } from "@/lib/pay/view";
import { recordOf } from "@/lib/people";
import type { Member, TripPay } from "@/lib/types";
import { PaperButton, RoundButton } from "../../paper";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { reducedMotion } from "../../ui/motion";
import { useOverlayStatusIcons } from "../../ui/statusIcons";
import { AgencyLogo } from "../AgencyLogo";
import { firstName } from "../kit";
import { deliver, outgoing, useDevice, useDialCountries } from "../share";
import { Due } from "./parts";
import { usePay } from "./usePay";

const SEND = { whatsapp: "Send to", share: "Share with", copy: "Copy for" } as const;

/**
 * One traveller's receipt, printed on paper: the price, every payment, and what is left. The gold button sends it
 * in words to that traveller's own chat; `recordId` is the payment the message is about (the last one if left out).
 * `pay` is passed in, so a receipt just made shows the payment that is still being saved.
 */
export function Receipt({ member, pay, recordId, onClose }: { member: Member; pay: TripPay; recordId?: string; /** `sent`: it went out, or was copied, on the way */ onClose: (sent?: boolean) => void }) {
  const { trip, fmt, today } = usePay();
  const records = recordsOf(pay, member.id);
  const record = records.find((r) => r.id === recordId) ?? records[records.length - 1];
  const paper = useMemo(() => receiptOf(trip, pay, member, records.length > 1 ? (record?.id ?? null) : null, fmt, today), [trip, pay, member, records.length, record?.id, fmt, today]);
  const device = useDevice();
  const countries = useDialCountries(trip);
  const agency = trip.agency;
  const first = firstName(member.name);
  const text = record ? receiptText(trip, member.name, record, standing(pay, member.id, today), fmt, today, isClient(trip, member.id)) : "";
  const out = outgoing(recordOf(trip, member.id).phone, text, countries, device);

  const titleId = useId();
  const root = useRef<HTMLDivElement>(null);
  const { busy, print, skip } = usePrinter(root);
  /** The message in place of the paper: what the gold button sends can be read before it goes */
  const [reading, setReading] = useState(false);
  useEscape(true, () => onClose());
  useOverlayStatusIcons("light");
  useAlone(root);

  async function go(copy: boolean) {
    const r = copy ? ((await copyText(text)) ? "copied" : "failed") : await deliver(out, { title: `${trip.name}: receipt`, text });
    // The share window was closed without choosing anyone: nothing went out
    if (r === "closed") return;
    if (r === "failed") return toastError("Couldn't copy the receipt");
    if (r === "copied") toast("Receipt copied: paste it in your chat");
    if (!copy) onClose(true);
  }

  return (
    <Overlay>
      <div ref={root} role="dialog" aria-modal="true" aria-labelledby={titleId} className={cn("py-rcp", busy && "py-busy")} onClick={busy ? skip : undefined}>
        <header>
          <h1 id={titleId} tabIndex={-1} className="outline-none">
            Receipt
          </h1>
          {!reading && (
            <button type="button" className="py-again" onClick={print}>
              Print again
            </button>
          )}
          <RoundButton label="Close" icon="x" onClick={() => onClose()} />
        </header>
        <div className="py-out">
          {reading && (
            <section className="py-msg" aria-label={`Message to ${member.name}`}>
              {text}
            </section>
          )}
          <article className="py-pap" aria-label={`Receipt for ${member.name}`} hidden={reading}>
            <div className="py-logo" aria-hidden>
              {agency?.logo ? <AgencyLogo name={agency.name} logo={agency.logo} className="w-full h-full rounded-none" /> : agencyInitials(agency?.name || trip.name)}
            </div>
            {agency?.name && <h2>{agency.name}</h2>}
            <p>{paper.trip}</p>
            <div className="py-cut" />
            <div className="py-ln">
              <span>Traveller</span>
              <i aria-hidden />
              <b>{member.name}</b>
            </div>
            {paper.price && (
              <div className="py-ln">
                <span>{paper.price.label}</span>
                <i aria-hidden />
                <b>{paper.price.amount}</b>
              </div>
            )}
            <div className="py-cut" />
            {paper.payments.length === 0 && (
              <div className="py-ln">
                <span>Nothing paid yet</span>
              </div>
            )}
            {paper.payments.map((l, i) => (
              <div key={i}>
                <div className={cn("py-ln", l.now && "py-ln-now")}>
                  <span>{l.label}</span>
                  <i aria-hidden />
                  <b>{l.amount}</b>
                </div>
                {l.ref && <p className="py-ref">Reference {l.ref}</p>}
              </div>
            ))}
            <div className="py-cut" />
            <div data-due>
              <Due bottom={paper.bottom} fmt={fmt} />
            </div>
            {paper.stamped && (
              <div className="py-stamp" data-stamp>
                PAID
                {paper.paidOn && <small>{stampDay(paper.paidOn)}</small>}
              </div>
            )}
          </article>
        </div>
        <div className="py-back" aria-hidden />
        <div className="py-prn">
          <u className="py-head" data-head aria-hidden />
          <i aria-hidden />
          <span role="status">{busy ? "Printing, tap to skip" : "Printed"}</span>
        </div>
        <div className="py-foot" inert={busy}>
          <div className="pp-acts py-acts">
            {record && (
              <PaperButton tone="gold" icon={out.way === "copy" ? "copy" : out.way === "whatsapp" ? "chat" : "share"} onClick={() => void go(false)}>
                <span className="min-w-0 truncate">{`${SEND[out.way]} ${first}`}</span>
              </PaperButton>
            )}
            <PaperButton onClick={() => onClose()}>Done</PaperButton>
          </div>
          <p>
            {!reading && "Orbit never touches the money."}
            {record && (
              <button type="button" className="py-link" onClick={() => setReading((v) => !v)}>
                {reading ? "See the paper" : "Read the message"}
              </button>
            )}
            {reading && out.way !== "copy" && (
              <button type="button" className="py-link" onClick={() => void go(true)}>
                Copy it
              </button>
            )}
          </p>
        </div>
      </div>
    </Overlay>
  );
}

/** The dialog has the screen to itself: what is behind it can't be reached, Tab stays in it, and focus goes back after. */
function useAlone(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const box = root.current;
    const host = document.getElementById(OVERLAY_ROOT_ID);
    if (!box || !host) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // The form it was printed from has just closed, and on its way out it handed the screen back to the sheet under it
    box.removeAttribute("inert");
    const marked: Element[] = [];
    const mark = (el: Element) => {
      if (el === box || el.contains(box) || el.hasAttribute("inert")) return;
      el.setAttribute("inert", "");
      marked.push(el);
    };
    for (let el = host.previousElementSibling; el; el = el.previousElementSibling) mark(el);
    for (const el of Array.from(host.children)) mark(el);
    box.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      // The sheet under this one listens for Tab too, and would hold it still: the whole step is made here
      e.preventDefault();
      const items = Array.from(box.querySelectorAll<HTMLElement>("button")).filter((b) => !b.closest("[inert]") && getComputedStyle(b).visibility !== "hidden");
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? (e.shiftKey ? items.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + items.length) % items.length;
      items[next]?.focus();
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      for (const el of marked) el.removeAttribute("inert");
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if (now && now !== document.body && now.isConnected) return;
        // The form this was printed from is gone by now: the page or sheet under it is next best
        const back = opener?.isConnected && opener !== document.body && !opener.closest("[inert]") ? opener : Array.from(host.querySelectorAll<HTMLElement>("[role=dialog] [tabindex='-1']")).filter((el) => !el.closest("[inert]")).pop();
        back?.focus({ preventScroll: true });
      });
    };
  }, [root]);
}

/**
 * Prints the paper: it rises out of the slot line by line while the head runs along each one, then it is let go and
 * swings into place, and the stamp comes down. Everything moves with transform and opacity (each line is uncovered by
 * shrinking a strip of paper that lies over it). With reduced motion the finished paper is simply there.
 */
function usePrinter(root: React.RefObject<HTMLDivElement | null>) {
  const [busy, setBusy] = useState(false);
  const job = useRef<Animation[]>([]);

  const stop = useCallback((stamp: boolean) => {
    const running = job.current;
    job.current = [];
    for (const a of running) {
      a.onfinish = null;
      a.cancel();
    }
    setBusy(false);
    if (!stamp || reducedMotion()) return;
    const box = root.current;
    box?.querySelector("[data-due] b")?.animate([{ transform: "none" }, { transform: "scale(1.13)" }, { transform: "none" }], { duration: 320, easing: "ease-out" });
    box?.querySelector("[data-stamp]")?.animate(
      [
        { transform: "rotate(4deg) scale(2.3)", opacity: 0 },
        { transform: "rotate(-7deg) scale(.94)", opacity: 1, offset: 0.75 },
        { transform: "rotate(-7deg)", opacity: 0.9 },
      ],
      { duration: 260, easing: "cubic-bezier(.5,0,.9,.5)" },
    );
  }, [root]);

  const print = useCallback(() => {
    stop(false);
    const box = root.current;
    const out = box?.querySelector<HTMLElement>(".py-out");
    const paper = box?.querySelector<HTMLElement>(".py-pap");
    const head = box?.querySelector<HTMLElement>("[data-head]");
    if (!out || !paper || !head || reducedMotion() || !paper.animate) return;
    // The end of the paper is what comes out last: a long one is shown from there
    out.scrollTop = out.scrollHeight;
    const O = out.getBoundingClientRect();
    const P = paper.getBoundingClientRect();
    const left = head.parentElement!.getBoundingClientRect().left;
    const y0 = O.bottom - P.top;
    const end = O.bottom - P.bottom;
    const x0 = P.left - left + 14;
    const x1 = P.right - left - 48;
    const feed: [number, number][] = [
      [y0, 0],
      [y0, 260],
    ];
    const run: [number, number][] = [[x0, 0]];
    const lines: [HTMLElement, number, number][] = [];
    let y = y0;
    let t = 260;
    // A long account prints faster, so it never keeps anyone waiting
    const kids = Array.from(paper.children) as HTMLElement[];
    const pace = Math.min(1, 12 / kids.length);
    for (const k of kids) {
      const to = y0 - (k.getBoundingClientRect().bottom - P.top) - 9;
      const big = "due" in k.dataset;
      const w = (big ? 300 : k.classList.contains("py-cut") ? 80 : 115) * pace;
      run.push([x0, t]);
      t += (45 + (y - to) * 1.05) * pace;
      feed.push([to, t]);
      y = to;
      if (big) t += 200;
      run.push([x0, t]);
      lines.push([k, t, w]);
      t += w;
      run.push([x1, t]);
      t += 20;
      feed.push([to, t]);
      run.push([x1, t]);
    }
    const typed = t;
    t += 150;
    feed.push([end, t]);
    t += 230;
    feed.push([end, t]);
    const T = t + 480;
    const main = paper.animate(
      [
        ...feed.map(([v, m]) => ({ transform: `translateY(${v.toFixed(1)}px)`, offset: m / T, easing: "cubic-bezier(.35,0,.25,1)" })),
        { transform: `translateY(${(end - 9).toFixed(1)}px) rotate(-1.6deg)`, offset: (t + 130) / T, easing: "cubic-bezier(.2,.8,.2,1)" },
        { transform: "none", offset: 1 },
      ],
      { duration: T },
    );
    job.current = [
      main,
      head.animate(
        [...run.map(([x, m]) => ({ transform: `translateX(${x.toFixed(1)}px)`, opacity: 1, offset: m / T })), { transform: `translateX(${x1.toFixed(1)}px)`, opacity: 0, offset: Math.min(1, (typed + 120) / T) }, { transform: `translateX(${x1.toFixed(1)}px)`, opacity: 0, offset: 1 }],
        { duration: T },
      ),
      ...lines.map(([k, m, w]) => k.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: w, delay: m, fill: "backwards", easing: "linear", pseudoElement: "::after" })),
    ];
    main.onfinish = () => stop(true);
    setBusy(true);
  }, [root, stop]);

  // Fits the paper to the screen, and prints it once when it opens
  useLayoutEffect(() => {
    const box = root.current;
    const out = box?.querySelector<HTMLElement>(".py-out");
    const paper = box?.querySelector<HTMLElement>(".py-pap");
    if (!box || !out || !paper) return;
    const fit = () => {
      out.classList.remove("py-tight");
      if (paper.offsetHeight > out.clientHeight - 16) out.classList.add("py-tight");
    };
    fit();
    print();
    const again = () => {
      stop(false);
      fit();
    };
    window.addEventListener("resize", again);
    return () => {
      window.removeEventListener("resize", again);
      for (const a of job.current) a.cancel();
      job.current = [];
    };
  }, [root, print, stop]);

  return { busy, print, skip: () => stop(true) };
}
