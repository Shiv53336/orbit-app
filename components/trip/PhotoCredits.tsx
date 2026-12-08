"use client";

import { creditLine, type PlacePhoto } from "@/lib/placePhoto";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";

/** Who made each place photo, with a link to the original. Opened from wherever the photos are shown. */
export function PhotoCreditsSheet({ photos, onClose }: { photos: PlacePhoto[]; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="Photo credits">
      <p className="t-caption font-medium text-muted mb-3">These photos come from Wikipedia and Wikimedia Commons. Tap one to see the original, its author and its licence.</p>
      <ul className="space-y-2">
        {photos.map((p) => (
          <li key={p.source}>
            <a href={p.source} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-2.5 rounded-2xl border border-line bg-card hover:border-orbit-500 transition">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.thumb} alt="" referrerPolicy="no-referrer" className="w-12 h-12 rounded-xl object-cover bg-well shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block t-label font-bold text-ink truncate">{p.title}</span>
                <span className="block t-caption font-medium text-muted line-clamp-2">{creditLine(p)}</span>
              </span>
              <Icon name="external" className="w-4 h-4 text-muted shrink-0" strokeWidth={1.9} />
            </a>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
