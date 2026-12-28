"use client";

import { useMemo, useState } from "react";
import { canManage } from "@/lib/agency";
import { latestOf, overviewLine, signOverview } from "@/lib/safetyFile/signed";
import { formKey } from "@/lib/safetyFile/form";
import { useTripData } from "../../trip/TripContext";
import { Button, buttonCls } from "../../ui/Button";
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
 * read what they signed, and change an answer by signing again. Someone with no phone signs on the leader's.
 * Nothing shows until the agency has set up a form.
 */
export function SafetyCard() {
  const { trip, user, me } = useTripData();
  const data = useSafety();
  const [filling, setFilling] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const form = data.form;
  // The people who run the trip have the whole file on their Manage tab
  if (!trip.agency || canManage(trip, user.id) || !form) return null;
  const mine = latestOf(data.signed, me.id);
  const old = !!mine && formKey(mine.form) !== formKey(form);
  const waiting = !!mine && data.unsent.includes(mine.id);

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
      </section>

      {filling && <SignFlow memberId={filling} onClose={() => setFilling(null)} />}
      {viewing && <SignedSheet memberId={viewing} data={data} onClose={() => setViewing(null)} />}
    </>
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
