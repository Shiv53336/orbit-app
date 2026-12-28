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

/** Where a picture was tapped, 0 to 1 each way */
export interface Spot {
  x: number;
  y: number;
}
const MIDDLE: Spot = { x: 0.5, y: 0.5 };
export function spotOf(e: { clientX: number; clientY: number }, img: Element | null): Spot {
  const box = img?.getBoundingClientRect();
  // Opened from a keyboard: no place was tapped
  if (!box?.width || !box.height || !e.clientX) return MIDDLE;
  const at = (v: number) => Math.max(0, Math.min(1, v));
  return { x: at((e.clientX - box.left) / box.width), y: at((e.clientY - box.top) / box.height) };
}

/** How much larger the next tap makes the picture */
const CLOSER = 2;

/** The room the picture takes on the screen. `turned`: it lies on its side, and w and h are after the turn. */
interface Size {
  w: number;
  h: number;
  turned: boolean;
}

/**
 * How large the picture opens: always larger than on the paper. A tall one (a phone's own screenshot, a page) filled
 * the paper's width already, so it opens half as large again. A wide one (a boarding pass) is turned on its side where
 * that makes it much larger, as on a phone held upright. `spare` is what the edges and the Close button take.
 */
function openSize(w: number, h: number, box: Element, spare: { x: number; y: number }): Size {
  const room = { w: box.clientWidth - spare.x, h: box.clientHeight - spare.y };
  if (h > w * 1.25) {
    const k = (Math.min(room.w, room.h, 600) / w) * 1.5;
    return { w: w * k, h: h * k, turned: false };
  }
  const flat = Math.min(room.w / w, room.h / h);
  const side = Math.min(room.w / h, room.h / w);
  return side > flat * 1.3 ? { w: h * side, h: w * side, turned: true } : { w: w * flat, h: h * flat, turned: false };
}

/** A ticket's picture alone on a white screen, opened on the spot that was tapped. Another tap goes closer, the next goes back; drag to look around. */
export function BigPicture({ src, alt, at = MIDDLE, onClose }: { src: string; alt: string; at?: Spot; onClose: () => void }) {
  useEscape(true, onClose);
  const pan = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [close, setClose] = useState(false);
  // Kept in the middle of the screen. A tap near the middle of a tall ticket means its code, which is in the middle of it.
  const spot = useRef<Spot>({ x: at.x > 0.25 && at.x < 0.75 ? 0.5 : at.x, y: at.y });
  const k = close ? CLOSER : 1;
  useLayoutEffect(() => {
    const el = pan.current;
    if (!el || !page.current || !size) return;
    const box = page.current.getBoundingClientRect();
    const view = el.getBoundingClientRect();
    el.scrollLeft += box.left + spot.current.x * box.width - (view.left + view.width / 2);
    el.scrollTop += box.top + spot.current.y * box.height - (view.top + view.height / 2);
  }, [k, size]);
  return (
    <div className="vt-big" role="group" aria-label={`${alt}, large`}>
      <div ref={pan} className="vt-big-pan">
        <button
          type="button"
          aria-label={close ? "Smaller" : "Closer"}
          onClick={(e) => {
            spot.current = spotOf(e, page.current);
            setClose((c) => !c);
          }}
        >
          <span ref={page} style={size ? { width: size.w * k, height: size.h * k } : { visibility: "hidden" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt}
              draggable={false}
              onLoad={(e) => {
                const { naturalWidth: w, naturalHeight: h, parentElement } = e.currentTarget;
                if (!pan.current || !w || !h) return;
                const edge = getComputedStyle(parentElement!.parentElement!);
                setSize(openSize(w, h, pan.current, { x: parseFloat(edge.paddingLeft) * 2, y: parseFloat(edge.paddingTop) + parseFloat(edge.paddingBottom) }));
              }}
              style={size ? (size.turned ? { width: size.h * k, height: size.w * k, rotate: "90deg" } : { width: size.w * k, height: size.h * k }) : undefined}
            />
          </span>
        </button>
      </div>
      <RoundButton label="Close the large picture" icon="x" autoFocus onClick={onClose} />
    </div>
  );
}

/** Pages of a PDF read at a time: a long one would fill a phone's memory if it were read in one go */
export const PDF_PAGES = 12;

export interface PdfPages {
  /** The pages read so far, as pictures */
  pages: string[];
  /** How many the file has */
  total: number;
  reading: boolean;
  /** Reads the next few */
  more: () => void;
}

/** A PDF's pages as pictures, read on the phone (lib/import/pdf.ts), so a ticket shows with no other app and no signal. */
export function usePdfPages(blobKey: string | null): PdfPages {
  const [state, setState] = useState({ key: blobKey, pages: [] as string[], total: 0, reading: !!blobKey });
  const [want, setWant] = useState(PDF_PAGES);
  useEffect(() => {
    if (!blobKey) return;
    let alive = true;
    setState((s) => (s.key === blobKey ? { ...s, reading: true } : { key: blobKey, pages: [], total: 0, reading: true }));
    void (async () => {
      const blob = await repo().getBlob(blobKey);
      if (!blob || !alive) return { pages: [], total: 0 };
      const { readPdfText, renderPdfPages } = await import("@/lib/import/pdf");
      const pages = (await renderPdfPages(blob, want, 1200)).map((p) => `data:image/jpeg;base64,${p}`);
      // Only a full batch can have more behind it. Asked for no text, this gives the number of pages alone.
      return { pages, total: pages.length < want ? pages.length : (await readPdfText(blob, 0)).pages };
    })()
      // A PDF this can't read (locked, damaged) still opens with its button; pages already here stay
      .catch(() => null)
      .then((r) => alive && setState((s) => (r ? { ...s, ...r, reading: false } : { ...s, total: s.pages.length, reading: false })));
    return () => {
      alive = false;
    };
  }, [blobKey, want]);
  return { pages: state.pages, total: state.total, reading: state.reading, more: () => setWant((n) => n + PDF_PAGES) };
}
