"use client";

import { useState, type FormEvent } from "react";
import { leaderProblem, withLeader, type CrewLeader } from "@/lib/crew";
import { NAME_MAX } from "@/lib/names";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { Glyph, SheetTitle } from "../manage/bits";
import { LEADER_CAN } from "./actions";

/** A tour leader's name and number: a new one, or a change. The invite goes out for a trip, so `forTrip` says which. */
export function LeaderForm({
  crew,
  leader,
  forTrip,
  sends,
  onSave,
  onClose,
}: {
  crew: CrewLeader[];
  leader?: CrewLeader;
  forTrip?: string;
  /** Whether the invite can be sent from here to this number, or only copied */ sends?: (phone: string) => boolean;
  onSave: (next: CrewLeader[], leader: CrewLeader) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(leader?.name ?? "");
  const [phone, setPhone] = useState(leader?.phone ?? "");
  const [wrong, setWrong] = useState<ReturnType<typeof leaderProblem>>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const problem = leaderProblem(crew, { name, phone }, leader?.id);
    setWrong(problem);
    if (problem) return document.getElementById(problem.field === "name" ? "ld-name" : "ld-phone")?.focus();
    const next = withLeader(crew, { name, phone }, Date.now(), leader?.id);
    onSave(next.crew, next.leader);
  }

  return (
    <Sheet open guard onClose={onClose} title={<SheetTitle>{leader ? "Change details" : "Add a tour leader"}</SheetTitle>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <label htmlFor="ld-name" className="mg-lab">
            Name
          </label>
          <input
            id="ld-name"
            className="mg-field"
            autoComplete="off"
            maxLength={NAME_MAX}
            autoFocus
            value={name}
            aria-invalid={wrong?.field === "name"}
            aria-describedby={wrong ? "ld-wrong" : undefined}
            onChange={(e) => (setName(e.target.value), setWrong(null))}
          />
        </div>
        <div>
          <label htmlFor="ld-phone" className="mg-lab">
            Mobile
          </label>
          <input
            id="ld-phone"
            className="mg-field"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            maxLength={24}
            placeholder="With country code"
            value={phone}
            aria-invalid={wrong?.field === "phone"}
            aria-describedby={wrong ? "ld-wrong" : undefined}
            onChange={(e) => (setPhone(e.target.value), setWrong(null))}
          />
        </div>
        {!leader && (
          <p className="mg-hint">
            {LEADER_CAN} Only on the trips you choose{forTrip ? `, first ${forTrip}` : ""}.
          </p>
        )}
        {wrong && (
          <p id="ld-wrong" role="alert" className="mg-err">
            {wrong.text}
          </p>
        )}
        <PaperButton type="submit" tone="navy" className="w-full">
          {leader ? (
            "Save"
          ) : forTrip ? (
            <>
              <Glyph name="chat" />
              {sends?.(phone) === false ? "Add and copy invite" : "Add and send invite"}
            </>
          ) : (
            "Add leader"
          )}
        </PaperButton>
      </form>
    </Sheet>
  );
}
