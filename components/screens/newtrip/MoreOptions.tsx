"use client";

import type { TripAgency } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { SwitchRow } from "../../ui/Toggle";
import { CoverFields, CoverPreview, OnTheInvite, type BadgeDraft, type CoverOf } from "./badge";

/** What most people leave as it is: the cover, who may join, and who from the last trip comes along again. */
export function MoreOptions({
  badge,
  of,
  approve,
  onApprove,
  group,
  coming,
  onComing,
  agency,
  onDone,
  onClose,
}: {
  badge: BadgeDraft;
  /** The trip being made, for its drawing */
  of: CoverOf;
  approve: boolean;
  onApprove: (on: boolean) => void;
  /** The last trip's group, all on the list to start with */
  group: string[];
  coming: string[];
  onComing: (names: string[]) => void;
  agency?: TripAgency;
  /** Closed with "Done", which lies right over the main button behind it */
  onDone: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      open
      onClose={onClose}
      title={<span className="t-headline">More options</span>}
      footer={
        <PaperButton tone="navy" className="w-full" onClick={onDone}>
          Done
        </PaperButton>
      }
    >
      <h3 className="nt-h !mt-0">Cover</h3>
      <div className="space-y-3.5">
        <CoverPreview badge={badge} of={of} />
        {/* The compass, the camera and the colours leave the picture as it is: this is what they change */}
        {badge.tab === "icon" && !badge.shown && <OnTheInvite badge={badge.badge} />}
        <CoverFields badge={badge} of={of} />
      </div>
      {group.length > 0 && (
        <>
          <h3 className="nt-h">Already on the list</h3>
          <div className="nt-box">
            {group.map((n) => {
              const on = coming.includes(n);
              return (
                <button key={n} type="button" role="checkbox" aria-checked={on} className="nt-hit !min-h-14" onClick={() => onComing(on ? coming.filter((x) => x !== n) : group.filter((x) => x === n || coming.includes(x)))}>
                  <span className="nt-grow">
                    <b>{n}</b>
                  </span>
                  <span className={on ? "text-success" : "text-control"} aria-hidden>
                    <Icon name={on ? "check" : "plus"} className="w-5 h-5" strokeWidth={2.4} />
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <h3 className="nt-h">Who can join</h3>
      <div className="nt-box px-4 py-3.5">
        <SwitchRow
          id="nt-approve"
          title="Ask me about each person"
          description={approve ? `You say yes to each person who uses the code${agency ? ", as on every client trip" : ""}` : "Anyone with the invite joins right away"}
          checked={approve}
          onChange={onApprove}
        />
      </div>
    </Sheet>
  );
}
