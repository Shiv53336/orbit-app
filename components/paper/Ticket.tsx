"use client";

import { forwardRef, useImperativeHandle, useRef, type ReactNode } from "react";
import { cn } from "../ui/cn";
import { reducedMotion } from "../ui/motion";

export interface TicketHandle {
  /** Tears the stub off, runs `change` while nothing shows, then the next ticket slides in. With reduced motion only `change` runs. */
  tear: (change: () => void) => Promise<void>;
}

/**
 * A paper ticket: what it says on top, and a stub with its one gold button below a dashed line.
 * It lies over the foot of the picture above it; `flat` puts it on the page instead.
 */
export const Ticket = forwardRef<TicketHandle, { children: ReactNode; stub?: ReactNode; label?: string; live?: boolean; flat?: boolean; row?: boolean; className?: string }>(function Ticket(
  { children, stub, label, live, flat, row, className },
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
      if (reducedMotion() || !t || !s || !s.animate) return change();
      busy.current = true;
      root.current?.classList.add("pp-tk-torn");
      s.style.zIndex = "3";
      try {
        const off = s.animate([{ transform: "none" }, { transform: "translate(4px,8px) rotate(3deg)", offset: 0.3 }, { transform: "translate(70px,210px) rotate(16deg)", opacity: 0 }], {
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
  return (
    <section ref={root} aria-label={label} className={cn("pp-tk", flat && "pp-tk-flat", !stub && "pp-tk-whole", className)}>
      <div ref={top} className={cn("pp-tk-top", row && "pp-tk-row")} aria-live={live ? "polite" : undefined}>
        {children}
      </div>
      {stub && (
        <div ref={foot} className="pp-tk-stub">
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
