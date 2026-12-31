"use client";

import { forwardRef, useImperativeHandle, useRef, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "../ui/cn";
import { reducedMotion } from "../ui/motion";

export interface TicketHandle {
  /** Tears the stub off, runs `change` while nothing shows, then the next ticket slides in. With reduced motion only `change` runs. */
  tear: (change: () => void) => Promise<void>;
}

/** How far the stub is pulled, in px, before letting go tears it off; and the first few, which may still be a tap */
const TEARS = 90;
const STARTS = 10;

/**
 * A paper ticket: what it says on top, and a stub with its one gold button below a dashed line.
 * It lies over the foot of the picture above it; `flat` puts it on the page instead.
 * `onPull`: the stub can be pulled off sideways with a finger. It should do what a button on the stub does, and `tear`.
 */
export const Ticket = forwardRef<TicketHandle, { children: ReactNode; stub?: ReactNode; label?: string; live?: boolean; flat?: boolean; row?: boolean; className?: string; onPull?: () => void }>(function Ticket(
  { children, stub, label, live, flat, row, className, onPull },
  ref,
) {
  const root = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  useImperativeHandle(ref, () => ({
    async tear(change) {
      const t = top.current;
      const s = foot.current;
      if (busy.current) return;
      // Pulled with a finger: it goes on from where it was let go
      const from = s?.style.transform || "none";
      if (reducedMotion() || !t || !s || !s.animate) {
        letGo();
        return change();
      }
      busy.current = true;
      root.current?.classList.add("pp-tk-torn");
      s.style.zIndex = "3";
      try {
        const off = s.animate([{ transform: from }, { transform: from === "none" ? "translate(4px,8px) rotate(3deg)" : from, offset: 0.3 }, { transform: "translate(70px,210px) rotate(16deg)", opacity: 0 }], {
          duration: 430,
          easing: "cubic-bezier(.45,.05,.8,.5)",
          fill: "forwards",
        });
        const out = t.animate(
          [
            { opacity: 1, transform: "none" },
            { opacity: 0, transform: "translateX(-28px)" },
          ],
          { duration: 190, delay: 230, easing: "ease-in", fill: "forwards" },
        );
        await Promise.all([off.finished, out.finished]).catch(() => {});
        change();
        // One frame, so the new words are there before they slide in
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        s.style.transform = "";
        off.cancel();
        out.cancel();
        t.animate(
          [
            { opacity: 0, transform: "translateX(36px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" },
        );
        s.animate(
          [
            { opacity: 0, transform: "translateY(-16px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: 300, delay: 90, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" },
        );
      } finally {
        s.style.zIndex = "";
        root.current?.classList.remove("pp-tk-torn");
        busy.current = false;
      }
    },
  }));
  /** Under a finger: where it came down, how far it went, and whether it is a pull by now */
  const pull = useRef<{ x: number; dx: number; on: boolean } | null>(null);
  /** The click that ends a pull is not a tap on a button */
  const pulled = useRef(false);
  function letGo() {
    if (foot.current) foot.current.style.transform = "";
    root.current?.classList.remove("pp-tk-torn");
  }
  function onDown(e: PointerEvent) {
    pulled.current = false;
    if (!busy.current && e.isPrimary && e.button === 0) pull.current = { x: e.clientX, dx: 0, on: false };
  }
  function onMove(e: PointerEvent<HTMLElement>) {
    const p = pull.current;
    const s = foot.current;
    if (!p || !s) return;
    p.dx = Math.max(0, e.clientX - p.x);
    if (!p.on && p.dx > STARTS) {
      p.on = true;
      s.setPointerCapture(e.pointerId);
      root.current?.classList.add("pp-tk-torn");
    }
    if (p.on) s.style.transform = `translate(${p.dx * 0.55}px, ${p.dx * 0.2}px) rotate(${Math.min(11, p.dx * 0.07)}deg)`;
  }
  function onEnd(off: boolean) {
    const p = pull.current;
    const s = foot.current;
    pull.current = null;
    if (!p?.on || !s) return;
    pulled.current = off;
    if (off && p.dx > TEARS && onPull) return onPull();
    const from = s.style.transform;
    letGo();
    if (!reducedMotion()) s.animate?.([{ transform: from }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2,.9,.3,1)" });
  }
  function onClickCapture(e: MouseEvent) {
    if (!pulled.current) return;
    pulled.current = false;
    e.preventDefault();
    e.stopPropagation();
  }
  const byHand = onPull && { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: () => onEnd(true), onPointerCancel: () => onEnd(false), onClickCapture, onDragStart: (e: { preventDefault: () => void }) => e.preventDefault() };
  return (
    <section ref={root} data-ticket aria-label={label} className={cn("pp-tk", flat && "pp-tk-flat", !stub && "pp-tk-whole", className)}>
      <div ref={top} className={cn("pp-tk-top", row && "pp-tk-row")} aria-live={live ? "polite" : undefined}>
        {children}
      </div>
      {stub && (
        <div ref={foot} className={cn("pp-tk-stub", onPull && "pp-tk-pull")} {...byHand}>
          {stub}
        </div>
      )}
    </section>
  );
});

/** Up to three short facts side by side: Time, Distance, Stop. */
export function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="pp-facts">
      {items.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The small line over a ticket's title: what it is on the left, when on the right. */
export function Kick({ children, tint }: { children: ReactNode; tint?: ReactNode }) {
  return (
    <div className="pp-kick">
      <span>{children}</span>
      {tint && <b className="pp-tint">{tint}</b>}
    </div>
  );
}
