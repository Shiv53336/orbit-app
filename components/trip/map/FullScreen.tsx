"use client";

import { useId, useRef, type ReactNode } from "react";
import { IconButton } from "../../ui/Button";
import { Overlay, useDialog, useEscape } from "../../ui/Sheet";
import type { IconName } from "../../ui/Icon";
import { useOverlayStatusIcons } from "../../ui/statusIcons";

/**
 * A map over the whole screen: a title bar with Close, the map filling the rest, and what belongs to it at the bottom.
 * A dialog like the app's other full pages: the screen behind is inert, focus comes back to the button that opened it,
 * and Escape (Android Back) closes it. The phone's own icons are dark on its light bar.
 */
export function FullScreen({ title, sub, icon = "collapse", closeLabel, action, top, footer, onClose, children }: { title: string; sub?: ReactNode; icon?: IconName; closeLabel: string; action?: ReactNode; /** Under the title bar, over the map */ top?: ReactNode; footer?: ReactNode; onClose: () => void; children: ReactNode }) {
  useEscape(true, onClose);
  useOverlayStatusIcons("page");
  const titleId = useId();
  const page = useRef<HTMLDivElement>(null);
  const inside = useRef<HTMLDivElement>(null);
  useDialog(true, page, inside);
  return (
    <Overlay>
      <div ref={page} data-map-page data-whole-window className="absolute inset-0 bg-warmbg text-ink animate-fade-up [animation-duration:0.15s] motion-reduce:animate-none">
        <div ref={inside} role="dialog" aria-modal="true" aria-labelledby={titleId} className="absolute inset-0 flex flex-col outline-none">
          <header className="shrink-0 flex items-center gap-2 px-2.5 pt-[max(0.5rem,calc(var(--safe-t)+0.25rem))] pb-2 border-b border-line">
            <IconButton icon={icon} label={closeLabel} className="w-12 h-12" iconClassName="w-[18px] h-[18px]" onClick={onClose} />
            <div className="flex-1 min-w-0 px-1">
              <h2 id={titleId} tabIndex={-1} className="t-title font-bold text-ink line-clamp-2 [overflow-wrap:anywhere] outline-none">
                {title}
              </h2>
              {sub && <p className="t-label text-muted">{sub}</p>}
            </div>
            {action}
          </header>
          {top}
          <div className="relative flex-1 min-h-0">{children}</div>
          {footer && <div className="shrink-0 bg-card border-t border-line pb-[var(--safe-b)]">{footer}</div>}
        </div>
      </div>
    </Overlay>
  );
}
