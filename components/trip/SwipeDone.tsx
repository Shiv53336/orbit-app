"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../ui/Icon";
import { cn } from "../ui/cn";

/** Reduced motion: no follow, no spring; the swipe still works, the row just jumps */
function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A physical spring for the hand-off after the finger lets go (keeps the finger's speed).
 * Returns a stop function. Under reduced motion it lands at once.
 */
function springTo(from: number, to: number, v0: number, k: number, c: number, on: (x: number) => void, done?: () => void): () => void {
  if (reducedMotion()) {
    on(to);
    done?.();
    return () => {};
  }
  let x = from;
  let v = v0;
  let last = performance.now();
  let id = 0;
  const step = (now: number) => {
    const dt = Math.min(0.032, (now - last) / 1000);
    last = now;
    for (let s = 0; s < 4; s++) {
      const a = -k * (x - to) - c * v;
      v += (a * dt) / 4;
      x += (v * dt) / 4;
    }
    on(x);
    if (Math.abs(x - to) < 0.4 && Math.abs(v) < 4) {
      on(to);
      done?.();
      return;
    }
    id = requestAnimationFrame(step);
  };
  id = requestAnimationFrame(step);
  return () => cancelAnimationFrame(id);
}

/** Shown once per app session: the first stop on the live day nudges right, so people see it moves */
let hinted = false;

/**
 * Swipe a stop right to mark it done (the live day in Plan). The row follows the finger, horizontally only
 * (touch-action: pan-y leaves vertical scrolling to the page), and past a third of its width it slides out,
 * the stop is marked done and the row springs back. A short buzz on Android where the WebView allows it.
 * Tapping the stop's dot does the same, for anyone who can't or won't swipe.
 */
export function SwipeDone({ enabled, onDone, hint = false, children }: { enabled: boolean; onDone: () => void; hint?: boolean; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  const slide = useRef<HTMLDivElement>(null);
  const under = useRef<HTMLDivElement>(null);
  const g = useRef({ id: -1, x0: 0, y0: 0, dx: 0, vx: 0, t: 0, mode: "idle" as "idle" | "pending" | "drag" | "scroll", stop: () => {} });
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const set = (x: number) => {
    const w = row.current?.clientWidth || 1;
    if (slide.current) slide.current.style.transform = x ? `translateX(${x}px)` : "";
    if (under.current) under.current.style.opacity = String(Math.min(1, x / (w * 0.33)));
  };

  useEffect(() => () => g.current.stop(), []);

  // The one-time nudge on the first open stop of the live day
  useEffect(() => {
    if (!hint || !enabled || hinted || reducedMotion()) return;
    const t = setTimeout(() => {
      const el = slide.current;
      if (!el || hinted || typeof el.animate !== "function") return;
      hinted = true;
      el.animate([{ transform: "none" }, { transform: "translateX(44px)" }, { transform: "none" }], { duration: 900, easing: "cubic-bezier(.3,1.2,.5,1)" });
      under.current?.animate([{ opacity: 0 }, { opacity: 0.8 }, { opacity: 0 }], { duration: 900 });
    }, 900);
    return () => clearTimeout(t);
  }, [hint, enabled]);

  function down(e: React.PointerEvent) {
    if (!enabled || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    g.current.stop();
    g.current = { ...g.current, id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, vx: 0, t: e.timeStamp, mode: "pending" };
  }
  function move(e: React.PointerEvent) {
    const s = g.current;
    if (e.pointerId !== s.id || s.mode === "idle" || s.mode === "scroll") return;
    const dx = e.clientX - s.x0;
    const dy = e.clientY - s.y0;
    if (s.mode === "pending") {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        s.mode = "scroll";
        return;
      }
      if (dx > 10 && dx > Math.abs(dy) * 1.3) {
        s.mode = "drag";
        s.x0 = e.clientX;
        try {
          row.current?.setPointerCapture(e.pointerId);
        } catch {
          /* the pointer may already be gone */
        }
      } else return;
    }
    const w = row.current?.clientWidth || 300;
    let x = Math.max(0, e.clientX - s.x0);
    // Past 60% it stretches less, like pulling against a band
    if (x > w * 0.6) x = w * 0.6 + (x - w * 0.6) * 0.3;
    const dt = Math.max(1, e.timeStamp - s.t);
    s.vx = ((x - s.dx) / dt) * 1000;
    s.t = e.timeStamp;
    s.dx = x;
    set(x);
  }
  function up(e: React.PointerEvent) {
    const s = g.current;
    if (e.pointerId !== s.id) return;
    const was = s.mode;
    s.mode = "idle";
    if (was !== "drag") return;
    // The drag ends here: the click that follows (on the stop's name) must not open it
    const eat = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    row.current?.addEventListener("click", eat, { capture: true, once: true });
    setTimeout(() => row.current?.removeEventListener("click", eat, { capture: true }), 50);
    const w = row.current?.clientWidth || 300;
    const from = s.dx;
    s.dx = 0;
    if (from > w * 0.33 || (from > w * 0.15 && s.vx > 900)) {
      s.stop = springTo(from, w, s.vx, 400, 38, set, () => {
        try {
          navigator.vibrate?.(12);
        } catch {
          /* no vibration here */
        }
        doneRef.current();
        s.stop = springTo(w, 0, 0, 300, 26, set);
      });
    } else s.stop = springTo(from, 0, s.vx, 420, 22, set);
  }

  return (
    <div
      ref={row}
      data-swipe={enabled ? "" : undefined}
      className={cn("relative", enabled && "select-none")}
      style={enabled ? { touchAction: "pan-y" } : undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {enabled && (
        <div ref={under} aria-hidden className="absolute inset-y-0.5 inset-x-0 rounded-xl bg-success-tint text-success flex items-center gap-1.5 pl-3 t-caption font-bold opacity-0 pointer-events-none">
          <Icon name="check" className="w-3.5 h-3.5" strokeWidth={3} />
          Done
        </div>
      )}
      <div ref={slide} className={cn("relative", enabled && "bg-card rounded-xl will-change-transform")}>
        {children}
      </div>
    </div>
  );
}
