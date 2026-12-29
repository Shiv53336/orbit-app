"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useBlobUrl, useBlobUrlHere, useBlobUrlState } from "@/lib/hooks";
import type { Photo } from "@/lib/types";
import { Icon } from "../../ui/Icon";

/** One observer for each scrolling area, however many photos are in it */
const watched = new WeakMap<Element, { io: IntersectionObserver; seen: Map<Element, () => void> }>();

/** True once the element is about a screen and a half away from view, and from then on. */
export function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const box = el.closest("main, [data-paper-scroll], .overflow-y-auto");
    if (!box || typeof IntersectionObserver === "undefined") return setNear(true);
    let w = watched.get(box);
    if (!w) {
      const seen = new Map<Element, () => void>();
      const io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) if (e.isIntersecting) seen.get(e.target)?.();
        },
        { root: box, rootMargin: "1100px 0px" },
      );
      watched.set(box, (w = { io, seen }));
    }
    const { io, seen } = w;
    seen.set(el, () => {
      io.unobserve(el);
      seen.delete(el);
      setNear(true);
    });
    io.observe(el);
    return () => {
      io.unobserve(el);
      seen.delete(el);
    };
  }, [ref, near]);
  return near;
}

/**
 * A photo in a print or a tile: nothing is read from the phone (or the cloud) until it is near the screen.
 * `wide`: shown across the page, so the bigger copy replaces the small one: fetched when `sharp`, else (mobile data)
 * only if this phone has it already.
 */
export function LazyPhoto({ photo, wide, sharp }: { photo: Photo; wide?: boolean; sharp?: boolean }) {
  const at = useRef<HTMLSpanElement>(null);
  const near = useNear(at);
  const { url, missing } = useBlobUrlState(near ? photo.thumbKey : null);
  const bigKey = near && wide && photo.blobKey !== photo.thumbKey ? photo.blobKey : null;
  const fetched = useBlobUrl(sharp ? bigKey : null);
  const here = useBlobUrlHere(sharp ? null : bigKey);
  const big = fetched ?? here;
  return (
    <span ref={at} className="absolute inset-0 block">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" draggable={false} decoding="async" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {big && <img src={big} alt="" draggable={false} decoding="async" />}
      {!url && !big && !missing && <span className="ph-film" />}
      {missing && !big && (
        <span className="ph-gone">
          <Icon name="image" strokeWidth={1.7} />
        </span>
      )}
    </span>
  );
}
