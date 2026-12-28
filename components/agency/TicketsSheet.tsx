"use client";

import { useState } from "react";
import { travellers } from "@/lib/agency";
import { type DocPreset } from "../trip/DocSheet";
import { useTripData } from "../trip/TripContext";
import { Segmented } from "../trip/parts";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { cn } from "../ui/cn";
import { EYEBROW, firstName } from "./kit";
import { PersonPicker } from "./People";

/** Who the tickets are for, before the usual upload sheet opens. */
export function TicketsSheet({ onClose, onPick }: { onClose: () => void; onPick: (preset: DocPreset) => void }) {
  const { trip } = useTripData();
  const all = travellers(trip);
  const [who, setWho] = useState<"all" | "one">("all");
  const [memberId, setMemberId] = useState(all[0]?.id ?? "");
  const one = all.find((m) => m.id === memberId);

  return (
    <Sheet
      open
      onClose={onClose}
      title="Share tickets"
      footer={
        <Button size="lg" full disabled={who === "one" && !one} onClick={() => onPick(who === "one" && one ? { category: "Tickets & Darshan", forMemberId: one.id, forName: one.name } : { category: "Tickets & Darshan" })}>
          <Icon name="upload" className="w-4 h-4" strokeWidth={2.2} />
          {who === "one" && one ? `Choose files for ${firstName(one.name)}` : "Choose files"}
        </Button>
      }
    >
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted">{who === "all" ? "A group ticket lands in every traveller's Vault. You can pick several files and link them to a stop." : "Only this traveller and you see it in the app. It waits for them if they haven't joined yet."}</p>
        <p className={EYEBROW}>Who is it for</p>
        <Segmented
          label="Who is it for"
          value={who}
          onChange={setWho}
          options={[
            { key: "all", label: "Everyone" },
            { key: "one", label: "One traveller" },
          ]}
        />
        {who === "one" &&
          (all.length ? (
            <PersonPicker people={all} value={memberId} onChange={setMemberId} label="Traveller" note={(m) => (m.userId ? null : <span className={cn("font-semibold shrink-0", m.id === memberId ? "opacity-80" : "text-muted")}> · not joined</span>)} />
          ) : (
            <p className="t-label text-gold-800">Add travellers first, then share a ticket with one of them.</p>
          ))}
      </div>
    </Sheet>
  );
}
