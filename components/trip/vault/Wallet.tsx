"use client";

import { formatBytes } from "@/lib/money";
import { isUsed, paperWhen, stopOf } from "@/lib/papers";
import type { StopAt } from "@/lib/soon";
import { vaultCategoryLabel } from "@/lib/theme";
import type { TripDoc } from "@/lib/types";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { useTripData } from "../TripContext";
import { PaperIcon } from "./pictures";

/** Whether the files are on this phone: nothing is claimed until it has been checked (VaultTab). */
export interface Saved {
  checking: boolean;
  files: number;
  missing: number;
  bytes: number;
}

/** The papers standing in a wallet, each showing its top edge; a tap takes one out. The pocket in front says whether they open with no signal. */
export function Wallet({ docs, stops, now, isHere, saved, onOpen }: { docs: TripDoc[]; stops: Map<string, StopAt>; now: Date; isHere: (d: TripDoc) => boolean; saved: Saved; onOpen: (d: TripDoc) => void }) {
  const { trip, me } = useTripData();

  function line(d: TripDoc): string {
    if (!isHere(d)) return "Not on this phone yet";
    if (d.visibility === "private") return "Only you can open it";
    const when = paperWhen(trip, d, stopOf(d, stops), now);
    const forWhom = d.forMemberId ? (d.forMemberId === me.id ? "Just for you" : `For ${trip.members.find((m) => m.id === d.forMemberId)?.name ?? "one traveller"}`) : "";
    return [forWhom, when].filter(Boolean).join(", ") || d.details.split("\n")[0].trim() || vaultCategoryLabel(d.category);
  }

  return (
    <div className="vt-wal">
      <ul>
        {docs.map((d) => {
          const closed = d.visibility === "private" || !!d.forMemberId;
          return (
            <li key={d.id}>
              <button type="button" onClick={() => onOpen(d)} data-paper={d.category} className={cn("vt-card", d.category === "Personal IDs" && "vt-light")}>
                <PaperIcon doc={d} />
                <span>
                  <b>{d.title}</b>
                  <small>{line(d)}</small>
                </span>
                {isUsed(trip, d, stopOf(d, stops), now) ? (
                  <span className="vt-tag">Used</span>
                ) : (
                  closed && (
                    <span className="vt-tag vt-lock" role="img" aria-label={d.visibility === "private" ? "Private" : "For one traveller"}>
                      <Icon name="lock" className="w-4 h-4" strokeWidth={1.9} />
                    </span>
                  )
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="vt-pocket" role="status">
        {saved.checking ? (
          <>
            <b>
              Saving {saved.files} {saved.files === 1 ? "file" : "files"} to this phone
            </b>
            <span>Stay connected until this is finished</span>
          </>
        ) : saved.missing ? (
          <>
            <b className="vt-wait">
              <Icon name="alert" className="w-[18px] h-[18px]" strokeWidth={1.9} />
              {saved.missing} {saved.missing === 1 ? "file is" : "files are"} not here yet
            </b>
            <span>Connect to the internet to save {saved.missing === 1 ? "it" : "them"}</span>
          </>
        ) : (
          <>
            <b>
              <Icon name="check" className="w-[18px] h-[18px]" strokeWidth={2} />
              Saved on this phone
            </b>
            <span>{saved.bytes ? `${formatBytes(saved.bytes)}, opens with no signal` : "Opens with no signal"}</span>
          </>
        )}
      </div>
    </div>
  );
}
