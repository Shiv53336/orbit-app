"use client";

import { creditLine, type PlacePhoto } from "@/lib/placePhoto";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { SheetTitle } from "./info/rows";

/** Who made each place photo, with a link to the original. Opened from wherever the photos are shown. */
export function PhotoCreditsSheet({ photos, onClose }: { photos: PlacePhoto[]; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Photo credits</SheetTitle>}>
      <p className="in-p">These photos come from Wikipedia and Wikimedia Commons. Tap one to see the original, its author and its licence.</p>
      <ul className="pp-card in-sheet-box">
        {photos.map((p) => (
          <li key={p.source}>
            <a href={p.source} target="_blank" rel="noopener noreferrer" className="in-row in-credit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumb} alt="" referrerPolicy="no-referrer" />
              <span>
                <b>{p.title}</b>
                <small>{creditLine(p)}</small>
              </span>
              <Icon name="external" strokeWidth={1.9} />
            </a>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
