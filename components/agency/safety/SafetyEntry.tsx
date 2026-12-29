"use client";

import { useMemo, useState } from "react";
import { canManage } from "@/lib/agency";
import { latestOf, overviewLine, signOverview } from "@/lib/safetyFile/signed";
import { formKey, takes } from "@/lib/safetyFile/form";
import type { SafetyForm, SignedForm } from "@/lib/safetyFile/types";
import { notYetClients } from "@/lib/toLead";
import { signWords } from "@/lib/travellerView";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { buttonCls } from "../../ui/Button";
import { Sheet } from "../../ui/Sheet";
import { cn } from "../../ui/cn";
import { CARD, IconTile, LinkRow } from "../kit";
import { RowPic, SeeTap } from "../see/parts";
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

/** Where one traveller stands with the trip's form: not signed, signed, or signed before the agency changed its words. */
export function formStand(form: Pick<SafetyForm, "title" | "parts">, signed: SignedForm[], unsent: string[], memberId: string) {
  const mine = latestOf(signed, memberId);
  const old = !!mine && formKey(mine.form) !== formKey(form);
  return { mine, old, ok: !!mine && !old, waiting: !!mine && unsent.includes(mine.id) };
}

/** The form as one row among the traveller's own: what to do and a button, or that it is signed, with a tick. */
export function SafetyRow({ form, agency, stand, onTap }: { form: Pick<SafetyForm, "title" | "parts">; agency: string; stand: ReturnType<typeof formStand>; onTap: () => void }) {
  const { mine, old, waiting } = stand;
  const signed = mine && !old;
  return (
    <SeeTap
      pic={<RowPic name="form" />}
      title={signed ? `${form.title} signed` : old ? `${signWords(form.title)} again` : signWords(form.title)}
      text={signed ? (waiting ? "Saved on this phone. Sends when you have signal" : fmtWhen(mine.signedAt)) : old ? `${agency} changed it after you signed` : takes(form)}
      go="Sign"
      done={!!signed}
      onTap={onTap}
    />
  );
}

/**
 * The traveller's own row, on their Plan on a trip an agency runs: fill in and sign the form; once signed, a tap
 * opens what they signed or lets them change an answer by signing again. Someone with no phone signs on the
 * leader's. Nothing shows until the agency has set up a form.
 */
export function SafetyCard() {
  const { trip, user, me } = useTripData();
  const data = useSafety();
  const [open, setOpen] = useState<null | "choose" | "read" | "fill">(null);
  const form = data.form;
  // The people who run the trip have the whole file on their Manage tab; one who is picked to and not confirmed is no client
  if (!trip.agency || canManage(trip, user.id) || notYetClients(trip).has(me.id) || !form) return null;
  const stand = formStand(form, data.signed, data.unsent, me.id);

  return (
    <>
      <section aria-label={form.title}>
        <SafetyRow form={form} agency={trip.agency.name} stand={stand} onTap={() => setOpen(stand.ok ? "choose" : "fill")} />
      </section>

      {open === "choose" && stand.mine && (
        <Sheet
          open
          onClose={() => setOpen(null)}
          title={form.title}
          footer={
            <div className="pp-acts">
              <PaperButton onClick={() => setOpen("fill")}>Change an answer</PaperButton>
              <PaperButton tone="navy" onClick={() => setOpen("read")}>
                Read it
              </PaperButton>
            </div>
          }
        >
          <p className="t-body text-muted">
            You signed <span className="tabular-nums">{fmtWhen(stand.mine.signedAt)}</span>. {stand.waiting ? "Saved on this phone. Sends when you have signal. " : ""}To change an answer you sign again. {trip.agency.name} keeps both.
          </p>
        </Sheet>
      )}
      {open === "fill" && <SignFlow memberId={me.id} onClose={() => setOpen(null)} />}
      {open === "read" && <SignedSheet memberId={me.id} data={data} onClose={() => setOpen(null)} />}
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
