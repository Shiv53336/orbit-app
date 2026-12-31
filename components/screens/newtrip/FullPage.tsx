"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";
import { useOverlayStatusIcons } from "../../ui/statusIcons";
import { OVERLAY_ROOT_ID, Overlay, useEscape } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { useLeaving } from "../../ui/leave";

/**
 * A full screen over the app that is not a sheet: New trip and Import a plan. It behaves like a dialog all the
 * same: what is behind can't be reached, focus starts on its heading (the element with `data-page-head`) and goes
 * back to what opened it, and Escape (Android's Back too) is `onBack`. Sheets opened from it stack on top.
 * On a wide window it is a page in the middle (components/desk/desk.css).
 */
export function FullPage({ labelledBy, onBack, onClickCapture, children, className }: { labelledBy: string; onBack: () => void; /** See useQuiet */ onClickCapture?: (e: MouseEvent) => void; children: ReactNode; className?: string }) {
  const page = useRef<HTMLDivElement>(null);
  useEscape(true, onBack);
  useLeaving(page, "fade");
  // White status bar icons: the picture and the navy bar are dark in both themes
  useOverlayStatusIcons("light");
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.getElementById(OVERLAY_ROOT_ID);
    const marked: Element[] = [];
    const mark = (from: Element | null | undefined) => {
      for (let el = from; el; el = el.previousElementSibling) {
        if (el.hasAttribute("inert")) continue;
        el.setAttribute("inert", "");
        marked.push(el);
      }
    };
    mark(root?.previousElementSibling);
    if (page.current?.parentElement === root) mark(page.current?.previousElementSibling);
    if (!page.current?.contains(document.activeElement)) page.current?.querySelector<HTMLElement>("[data-page-head]")?.focus({ preventScroll: true });
    return () => {
      for (const el of marked) el.removeAttribute("inert");
      requestAnimationFrame(() => {
        const now = document.activeElement;
        if ((!now || now === document.body || !now.isConnected) && opener?.isConnected && !opener.closest("[inert]")) opener.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <Overlay>
      <div ref={page} role="dialog" aria-modal="true" aria-labelledby={labelledBy} onClickCapture={onClickCapture} className={cn("nt-page animate-fade-up motion-reduce:animate-none", className)}>
        {children}
      </div>
    </Overlay>
  );
}
