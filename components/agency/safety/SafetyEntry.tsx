"use client";

import { useMemo, useState } from "react";
import { canManage } from "@/lib/agency";
import { latestOf, mayFillFor, overviewLine, signOverview, canFillFor } from "@/lib/safetyFile/signed";
import { formKey } from "@/lib/safetyFile/form";
import type { Member } from "@/lib/types";
import { useTripData } from "../../trip/TripContext";
import { Button, buttonCls } from "../../ui/Button";
import { Sheet } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { CARD, Chip, IconTile, LinkRow } from "../kit";
import { fmtWhen } from "./parts";
import { PersonSheet, SafetyPage, SignedSheet } from "./SafetyPage";
import { SignRemindSheet } from "./Remind";
import { SignFlow } from "./SignFlow";
import { useKeepRolls, useSafety } from "./useSafety";

/**
 * The safety file's row on the Manage tab, and the page it opens. While the Manage tab is on screen this
 * also keeps every roll call taken on this phone (useKeepRolls).
 */
export function SafetyEntry() {
  const { trip } = useTripData();
  const data = useSafety();
  useKeepRolls(data);
  const [open, setOpen] = useState(false);
  const o = useMemo(() => signOverview(trip, data.form, data.signed), [trip, data.form, data.signed]);
  return (
    <>
      <LinkRow icon="shield" title="Safety file" text={data.loaded ? overviewLine(o, !!data.form) : "Risk form, roll calls and incidents, in one file"} onClick={() => setOpen(true)} />
      {open && <SafetyPage data={data} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The traveller's own card, at the top of their Plan on a trip an agency runs: fill in and sign the form,
 * read what they signed, change an answer by signing again, and fill it in for someone who has no phone.
 * Nothing shows until the agency has set up a form.
 */
export function SafetyCard() {
  const { trip, user, me } = useTripData();
  const data = useSafety();
  const [filling, setFilling] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [others, setOthers] = useState(false);
  const form = data.form;
  // The people who run the trip have the whole file on their Manage tab
  if (!trip.agency || canManage(trip, user.id) || !form) return null;
  const mine = latestOf(data.signed, me.id);
  const old = !!mine && formKey(mine.form) !== formKey(form);
  const waiting = !!mine && data.unsent.includes(mine.id);
  const noPhone = canFillFor(trip, user.id);

  return (
    <>
      <section aria-label={form.title} className={cn(CARD, "p-3.5 space-y-3")}>
        <div className="flex items-start gap-3">
          <IconTile icon="shield" tone={mine && !old ? "navy" : "gold"} />
          <div className="flex-1 min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="t-body font-bold text-ink [overflow-wrap:anywhere]">{form.title}</span>
              {mine && !old && (
                <Chip tone="ok" icon="check">
                  Signed
                </Chip>
              )}
            </p>
            <p className="t-label text-muted [overflow-wrap:anywhere]" aria-live="polite">
              {!mine ? (
                `${trip.agency.name} asks every traveller to fill this in and sign it before the trip.`
              ) : old ? (
                `${trip.agency.name} changed the form after you signed. Please read it and sign again.`
              ) : (
                <>
                  You signed <span className="tabular-nums">{fmtWhen(mine.signedAt)}</span>. {waiting ? "Saved on this phone. Sends when you have signal." : ""}
                </>
              )}
            </p>
          </div>
        </div>
        {!mine || old ? (
          <Button size="lg" full onClick={() => setFilling(me.id)}>
            {old ? "Read and sign again" : "Fill in and sign"}
          </Button>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="secondary" size="lg" full onClick={() => setViewing(me.id)}>
              Read it
            </Button>
            <Button variant="secondary" size="lg" full onClick={() => setFilling(me.id)}>
              Change an answer
            </Button>
          </div>
        )}
        {noPhone.length > 0 && (
          <button type="button" onClick={() => setOthers(true)} className="press min-h-12 -my-1.5 px-0.5 t-label font-bold text-orbit-600 dark:text-orbit-300 text-left">
            Fill it in for someone who has no phone
          </button>
        )}
      </section>

      {others && (
        <OthersSheet
          people={noPhone}
          signedIds={new Set(data.signed.map((s) => s.memberId))}
          onClose={() => setOthers(false)}
          onPick={(m) => {
            setOthers(false);
            if (mayFillFor(trip, user.id, m)) setFilling(m.id);
          }}
        />
      )}
      {filling && <SignFlow memberId={filling} onClose={() => setFilling(null)} />}
      {viewing && <SignedSheet memberId={viewing} data={data} onClose={() => setViewing(null)} />}
    </>
  );
}

/** The travellers on the list who have no phone in the app: someone travelling with them can fill the form in for them. */
function OthersSheet({ people, signedIds, onClose, onPick }: { people: Member[]; signedIds: Set<string>; onClose: () => void; onPick: (m: Member) => void }) {
  return (
    <Sheet open onClose={onClose} title="Who is it for?">
      <div className="space-y-3">
        <p className="t-label font-semibold text-muted">These travellers are on the list without the app. Fill the form in with them, on your phone. Their form will say it was filled in on your phone.</p>
        <ul className={cn(CARD, "overflow-hidden divide-y divide-line")}>
          {people.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onPick(m)} className="press w-full min-h-[56px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left">
                <span className="t-body font-semibold text-ink [overflow-wrap:anywhere]">{m.name}</span>
                <span className="t-label font-semibold text-muted shrink-0">{signedIds.has(m.id) ? "You filled it in" : "Not signed"}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  );
}

/** On one traveller's page, for the people who run the trip: where this traveller stands with the form. */
export function TravellerSafety({ memberId }: { memberId: string }) {
  const { trip } = useTripData();
  const data = useSafety();
  const [open, setOpen] = useState(false);
  const [filling, setFilling] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [reminding, setReminding] = useState(false);
  const row = useMemo(() => signOverview(trip, data.form, data.signed).rows.find((r) => r.member.id === memberId), [trip, data.form, data.signed, memberId]);
  // Nothing to show for a tour leader, or before the agency has a form
  if (!data.form || !row) return null;
  const look = row.flags.length;
  return (
    <>
      <section aria-label={data.form.title} className={cn(CARD, "p-3.5 flex flex-wrap items-center gap-3")}>
        <IconTile icon="shield" tone={row.state === "signed" && !look ? "navy" : "gold"} />
        <span className="flex-1 min-w-[7rem]">
          <span className="block t-body font-semibold text-ink [overflow-wrap:anywhere]">{data.form.title}</span>
          <span className="block t-label text-muted [overflow-wrap:anywhere]">
            {row.state === "none" ? "Not signed yet" : row.state === "old" ? "Signed an earlier wording" : "Signed"}
            {look ? ` · ${look === 1 ? "1 answer needs" : `${look} answers need`} a look` : ""}
          </span>
        </span>
        <button type="button" onClick={() => setOpen(true)} className={buttonCls({ variant: "secondary", size: "md", className: "min-h-12" })}>
          Open
        </button>
      </section>
      {open && (
        <PersonSheet
          row={row}
          hasForm
          onClose={() => setOpen(false)}
          onView={() => {
            setOpen(false);
            setViewing(true);
          }}
          onFill={() => {
            setOpen(false);
            setFilling(true);
          }}
          onRemind={() => {
            setOpen(false);
            setReminding(true);
          }}
        />
      )}
      {viewing && <SignedSheet memberId={memberId} data={data} onClose={() => setViewing(false)} />}
      {filling && <SignFlow memberId={memberId} onClose={() => setFilling(false)} />}
      {reminding && <SignRemindSheet rows={[row]} formTitle={data.form.title} onClose={() => setReminding(false)} />}
    </>
  );
}
