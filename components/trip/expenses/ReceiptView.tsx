"use client";

import { useEffect, useRef, useState } from "react";
import { RoundButton } from "../../paper";
import { cn } from "../../ui/cn";
import { Overlay, useEscape } from "../../ui/Sheet";
import { useOverlayStatusIcons } from "../parts";

/**
 * A receipt over the whole screen: as wide as the phone, so a long bill is read by scrolling down it. A tap makes it
 * twice as large around the place that was tapped, another tap takes it back.
 */
export function ReceiptView({ url, title, onClose }: { url: string; title: string; onClose: () => void }) {
  const [near, setNear] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const x = useRef<HTMLDivElement>(null);
  useEscape(true, onClose);
  useOverlayStatusIcons("light");
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    x.current?.querySelector("button")?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []);
  function zoom(e: React.MouseEvent<HTMLImageElement>) {
    const el = box.current;
    const r = e.currentTarget.getBoundingClientRect();
    const at = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    const pic = e.currentTarget;
    setNear((v) => !v);
    requestAnimationFrame(() => {
      if (!el) return;
      el.scrollLeft = pic.offsetLeft + at.x * pic.offsetWidth - el.clientWidth / 2;
      el.scrollTop = pic.offsetTop + at.y * pic.offsetHeight - el.clientHeight / 2;
    });
  }
  return (
    <Overlay>
      <div role="dialog" aria-modal="true" aria-label={`Receipt for ${title}`} className="mn-view">
        <div ref={box} tabIndex={0} role="region" aria-label="The receipt">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={`Receipt for ${title}`} onClick={zoom} className={cn(near && "mn-near")} />
        </div>
        <div ref={x} className="mn-view-x">
          <RoundButton label="Close" icon="x" onClick={onClose} />
        </div>
      </div>
    </Overlay>
  );
}
