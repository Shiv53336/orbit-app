"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Trip } from "@/lib/types";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { useOverlayStatusIcons } from "../ui/statusIcons";
import { PlaceHero, useTripPicture, type TripPicture } from "./Picture";
import { Dock, HeroText, RoundButton, StatusPill } from "./parts";

/**
 * A full screen that slides in over the one before it (Payments, Travellers, Trip info): the picture of the place
 * with back, the page's one action and its menu on it, the page's own words at its foot, then the ticket and the
 * rest. It behaves like a dialog: the screen behind is inert, focus moves to the heading and back to the opener,
 * and Escape (Android Back) closes it. Sheets opened from it stack on top.
 *
 * `title` names the page in the bar once the picture has scrolled away. `picture`: pass a trip for its picture, or one
 * already looked up. `dock`: the page's main button, kept at the bottom.
 */
export function PaperPage({
  title,
  onClose,
  backLabel = "Back",
  action,
  onMenu,
  menuLabel = "More",
  trip,
  picture,
  tall,
  pill,
  heading,
  sub,
  side,
  under,
  dock,
  children,
  className,
}: {
  title: string;
  onClose: () => void;
  backLabel?: string;
  /** The white button on the picture: <PageAction> */
  action?: ReactNode;
  onMenu?: () => void;
  menuLabel?: string;
  trip?: Pick<Trip, "name" | "days" | "badge" | "destinations">;
  picture?: TripPicture;
  /** The taller picture, as on Home */
  tall?: boolean;
  pill?: ReactNode;
  heading: ReactNode;
  sub?: ReactNode;
  /** On the right of `sub`, such as <People> */
  side?: ReactNode;
  /** Under the words, such as <DayBars> */
  under?: ReactNode;
  dock?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  useEscape(true, onClose);
  useOverlayStatusIcons("light");
  const own = useTripPicture(trip ?? { name: "", days: [] });
  const titleId = useId();
  const head = useRef<HTMLHeadingElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.getElementById(OVERLAY_ROOT_ID);
    const marked: Element[] = [];
    for (let el = root?.previousElementSibling; el; el = el.previousElementSibling) {
      if (el.hasAttribute("inert")) continue;
      el.setAttribute("inert", "");
      marked.push(el);
    }
    head.current?.focus({ preventScroll: true });
    return () => {
      for (const el of marked) el.removeAttribute("inert");
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if ((!now || now === document.body || !now.isConnected) && opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
      });
    };
  }, []);
  useEffect(() => {
    const el = head.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setGone(!e.isIntersecting), { root: el.closest("[data-paper-scroll]"), rootMargin: `-${Math.round(bar.current?.offsetHeight || 60)}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Overlay>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={cn("absolute inset-0 isolate bg-warmbg text-ink flex flex-col animate-drawer motion-reduce:animate-none", className)}>
        <div data-paper-scroll className={cn("flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar", dock ? "pb-6" : "pb-[max(2rem,var(--safe-b))]")}>
          <div ref={bar} className={cn("pp-bar", gone && "pp-bar-on")}>
            <RoundButton label={backLabel} icon="chevronLeft" onClick={onClose} />
            <p className="pp-bar-title" aria-hidden>
              {title}
            </p>
            {action}
            {onMenu && <RoundButton label={menuLabel} icon="more" onClick={onMenu} />}
          </div>
          <PlaceHero picture={picture ?? own} small={!tall}>
            <HeroText>
              {pill && <StatusPill>{pill}</StatusPill>}
              <h1 ref={head} id={titleId} tabIndex={-1} className="pp-hero-title mt-2 outline-none">
                {heading}
              </h1>
              {(sub || side) && (
                <div className="pp-hero-sub">
                  <span>{sub}</span>
                  {side}
                </div>
              )}
              {under}
            </HeroText>
          </PlaceHero>
          {children}
        </div>
        {dock && <Dock>{dock}</Dock>}
      </div>
    </Overlay>
  );
}
