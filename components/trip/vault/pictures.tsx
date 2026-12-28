"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEscape } from "../../ui/Sheet";
import { RoundButton } from "../../paper";
import { repo } from "@/lib/repo";
import { VAULT_STYLE } from "@/lib/theme";
import type { TripDoc } from "@/lib/types";
import { Icon } from "../../ui/Icon";

/** Small copies made for the wallet, by file. A ticket photo is several megabytes, and thirty of them at full size would be heavy for a phone. */
const small = new Map<string, Promise<string | null>>();

function smallPicture(key: string): Promise<string | null> {
  let p = small.get(key);
  if (!p) {
    p = (async () => {
      const blob = await repo().getBlob(key);
      if (!blob) return null;
      const bmp = await createImageBitmap(blob, { resizeWidth: 160, resizeQuality: "medium" });
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      canvas.getContext("2d")!.drawImage(bmp, 0, 0);
      bmp.close();
      return canvas.toDataURL("image/jpeg", 0.8);
    })().catch(() => null);
    small.set(key, p);
    // Not on this phone yet: look again next time
    void p.then((u) => !u && small.delete(key));
  }
  return p;
}

/** A paper's own picture, small, or what kind of paper it is. A private paper never shows its picture here. */
export function PaperIcon({ doc }: { doc: TripDoc }) {
  const key = doc.file?.mime.startsWith("image/") && doc.visibility !== "private" && doc.category !== "Personal IDs" ? doc.file.blobKey : null;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (key) void smallPicture(key).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [key]);
  return (
    <span className="vt-im" aria-hidden>
      <Icon name={VAULT_STYLE[doc.category]?.icon ?? "ticket"} className="w-6 h-6" strokeWidth={1.8} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" draggable={false} />}
    </span>
  );
}

/** How much larger a tap makes the picture */
const CLOSER = 2.6;

/** A ticket's picture alone on a white screen. A tap goes closer on that spot, another goes back; drag to look around. */
export function BigPicture({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useEscape(true, onClose);
  const pan = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [close, setClose] = useState(false);
  /** Where on the picture the tap was, 0 to 1 each way: kept in the middle of the screen */
  const spot = useRef({ x: 0.5, y: 0.5 });
  useLayoutEffect(() => {
    const el = pan.current;
    if (!el || !close || !size) return;
    el.scrollLeft = spot.current.x * size.w * CLOSER - el.clientWidth / 2;
    el.scrollTop = spot.current.y * size.h * CLOSER - el.clientHeight / 2;
  }, [close, size]);
  const k = close ? CLOSER : 1;
  return (
    <div className="vt-big" role="group" aria-label={`${alt}, large`}>
      <div ref={pan} className="vt-big-pan">
        <button
          type="button"
          aria-label={close ? "Smaller" : "Closer"}
          onClick={(e) => {
            const img = e.currentTarget.querySelector("img")!.getBoundingClientRect();
            const at = (v: number) => Math.max(0, Math.min(1, v));
            spot.current = e.clientX ? { x: at((e.clientX - img.left) / img.width), y: at((e.clientY - img.top) / img.height) } : { x: 0.5, y: 0.5 };
            setClose((c) => !c);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            draggable={false}
            onLoad={(e) => {
              const el = pan.current;
              const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
              if (!el || !w || !h) return;
              const fit = Math.min((el.clientWidth - 16) / w, (el.clientHeight - 16) / h);
              setSize({ w: w * fit, h: h * fit });
            }}
            style={size ? { width: size.w * k, height: size.h * k } : { maxWidth: "100%" }}
          />
        </button>
      </div>
      <RoundButton label="Close the large picture" icon="x" autoFocus onClick={onClose} />
    </div>
  );
}

/** The most pages of a PDF shown in the app; the rest are a tap away in the phone's own PDF reader */
const MAX_PAGES = 12;

/** A PDF's pages as pictures, read on the phone (lib/import/pdf.ts), so a ticket shows with no other app and no signal. */
export function usePdfPages(blobKey: string | null): { pages: string[]; reading: boolean } {
  const [state, setState] = useState<{ pages: string[]; reading: boolean }>({ pages: [], reading: false });
  useEffect(() => {
    if (!blobKey) return;
    let alive = true;
    setState({ pages: [], reading: true });
    void (async () => {
      const blob = await repo().getBlob(blobKey);
      if (!blob || !alive) return [];
      const { renderPdfPages } = await import("@/lib/import/pdf");
      return (await renderPdfPages(blob, MAX_PAGES, 1200)).map((p) => `data:image/jpeg;base64,${p}`);
    })()
      // A PDF this can't read (locked, damaged) still opens with its button
      .catch(() => [])
      .then((pages) => alive && setState({ pages, reading: false }));
    return () => {
      alive = false;
    };
  }, [blobKey]);
  return state;
}
