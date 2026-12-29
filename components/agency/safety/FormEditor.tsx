"use client";

import { useState } from "react";
import { newId } from "@/lib/ids";
import { safetyStore, saveDefaultForm } from "@/lib/safetyFile/cloud";
import { FORM_TITLE_MAX, HEADING_MAX, PART_HELP, PART_LABEL, PART_MAX, TEXT_MAX, formEdited, formKey, formProblem, movePart, newPart, starterForm, tidyForm, type StarterKind } from "@/lib/safetyFile/form";
import { PART_KINDS, type FormPart, type PartKind, type SafetyForm } from "@/lib/safetyFile/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { IconButton } from "../../ui/Button";
import { confirmAction } from "../../ui/Confirm";
import { TextArea, TextField } from "../../ui/Field";
import { Icon, type IconName } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { SwitchRow } from "../../ui/Toggle";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { AgencyPage, EYEBROW, IconTile } from "../kit";
import { SheetTitle } from "../people/parts";
import { CARD, DrawnCard, Note } from "./parts";

const PART_ICON: Record<PartKind, IconName> = { text: "file", agree: "check", yesno: "heart", short: "pencil", contact: "phone" };
const TEXT_LABEL: Record<PartKind, string> = { text: "Your words", agree: "The statement", yesno: "The question", short: "What to ask for", contact: "What to ask for" };
const TEXT_HINT: Record<PartKind, string> = {
  text: "Your terms, cancellation rules, what the trip involves",
  agree: "e.g., I have read the terms above",
  yesno: "e.g., Do you have asthma or any breathing problem?",
  short: "e.g., Medicines you take",
  contact: "e.g., Emergency contact",
};

/** Where a new form starts: the agency's own saved form, or one of the two starters. */
export function StartForm({ own, onPick }: { own: SafetyForm | null; onPick: (form: SafetyForm) => void }) {
  const { user } = useTripData();
  const start = (kind: StarterKind) => onPick(starterForm(kind, user.id, Date.now(), newId));
  const row = (icon: IconName, title: string, text: string, run: () => void) => (
    <button type="button" onClick={run} className="sf-row press">
      <IconTile icon={icon} />
      <span className="flex-1 min-w-0">
        <span className="block t-body font-semibold text-ink">{title}</span>
        <span className="block t-caption font-medium text-muted">{text}</span>
      </span>
      <Icon name="chevronRight" className="w-4 h-4 text-muted shrink-0" strokeWidth={2.2} />
    </button>
  );
  return (
    <div className={cn(CARD, "sf-rows")}>
      {own && row("star", "Your agency's form", `“${own.title}”, as you last saved it`, () => onPick({ ...own, parts: own.parts.map((p) => ({ ...p })), updatedAt: Date.now(), updatedBy: user.id }))}
      {row("flag", "Start from a trek form", "Risks of the trek, health questions, medicines, emergency contact", () => start("trek"))}
      {row("map", "Start from a general tour form", "Shorter: a few statements, health, emergency contact", () => start("tour"))}
    </div>
  );
}

/**
 * The operator's own form, made of simple parts. Every word is theirs: the starters are only a place to
 * begin, and nothing here is translated or checked. Saved for this trip, and (the agency's owner) as the
 * form every new trip starts from.
 */
export function FormEditor({ initial, isNew, signedCount, onClose }: { initial: SafetyForm; isNew: boolean; /** How many travellers have signed the wording being replaced */ signedCount: number; onClose: () => void }) {
  const { trip, user } = useTripData();
  const owner = trip.agency?.ownerId === user.id;
  const [title, setTitle] = useState(initial.title);
  const [parts, setParts] = useState<FormPart[]>(initial.parts);
  const [asDefault, setAsDefault] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  const draft: SafetyForm = { v: 1, title, parts, updatedAt: Date.now(), updatedBy: user.id };
  const problem = formProblem(draft);
  const changed = formKey(tidyForm(draft)) !== formKey(initial);
  const edit = (id: string, patch: Partial<FormPart>) => setParts((all) => all.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  /** After a move the buttons stay under the finger's part: keep the focus on the one that moved */
  const move = (id: string, by: -1 | 1) => {
    setParts((all) => movePart(all, id, by));
    requestAnimationFrame(() => document.getElementById(`fe-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  /** Back, Escape and Android's Back all come through here: a form is long, so what was written is never dropped without asking */
  async function leave() {
    if (busy) return;
    const lost = asDefault || formEdited(initial, draft);
    if (lost && !(await confirmAction({ title: "Discard your changes?", message: isNew ? "This form has not been saved yet. If you leave now, what you wrote is lost." : "If you leave now, the form stays as it was before you opened it.", confirmLabel: "Discard", danger: true }))) return;
    onClose();
  }

  async function save() {
    setTried(true);
    if (problem) {
      toastError(problem);
      return;
    }
    const form = tidyForm(draft);
    setBusy(true);
    try {
      await safetyStore().saveForm(trip.id, form);
      if (asDefault && owner) await saveDefaultForm(user.id, form);
      toast(asDefault && owner ? "Form saved for this trip and as your agency's form" : "Form saved for this trip");
      onClose();
    } catch (e) {
      toastError((e as Error)?.message || "Couldn't save the form");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AgencyPage
        title={isNew ? "Set up the form" : "Edit the form"}
        onClose={() => void leave()}
        footer={
          <PaperButton tone="navy" className="w-full" loading={busy} onClick={() => void save()}>
            Save for this trip
          </PaperButton>
        }
      >
        <div className="space-y-3 pt-1">
          <DrawnCard pic="form" title="Your own words" text="Write them in the language your travellers read: Orbit does not translate or check them. Change, move or remove anything." />

          <TextField label="Name of the form" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={FORM_TITLE_MAX} placeholder="Risk form" className="min-h-[52px] bg-card" />

          <ol className="space-y-3">
            {parts.map((p, i) => (
              <li key={p.id} id={`fe-${p.id}`} className={cn(CARD, "p-3.5 space-y-3")}>
                <div className="flex items-center gap-1">
                  <IconTile icon={PART_ICON[p.kind]} />
                  <p className="flex-1 min-w-0 pl-1.5">
                    <span className={cn(EYEBROW, "block")}>
                      Part {i + 1} of {parts.length}
                    </span>
                    <span className="block t-body font-bold text-ink">{PART_LABEL[p.kind]}</span>
                  </p>
                  <IconButton icon="chevronDown" iconClassName="rotate-180" label={`Move part ${i + 1} up`} tone="plain" disabled={i === 0} onClick={() => move(p.id, -1)} className="w-12 h-12" />
                  <IconButton icon="chevronDown" label={`Move part ${i + 1} down`} tone="plain" disabled={i === parts.length - 1} onClick={() => move(p.id, 1)} className="w-12 h-12" />
                  <IconButton icon="trash" label={`Remove part ${i + 1}`} tone="plain" onClick={() => setParts((all) => all.filter((x) => x.id !== p.id))} className="w-12 h-12" />
                </div>
                {p.kind === "text" && <TextField label="Heading" value={p.title ?? ""} onChange={(e) => edit(p.id, { title: e.target.value })} maxLength={HEADING_MAX} placeholder="e.g., Terms and cancellation" />}
                <TextArea
                  label={TEXT_LABEL[p.kind]}
                  rows={p.kind === "text" ? 6 : 2}
                  value={p.text}
                  onChange={(e) => edit(p.id, { text: e.target.value })}
                  maxLength={TEXT_MAX[p.kind]}
                  placeholder={TEXT_HINT[p.kind]}
                  helper={p.text.trim() ? PART_HELP[p.kind] : `${PART_HELP[p.kind]} Left empty, this part stays out of the form.`}
                />
                {(p.kind === "short" || p.kind === "contact") && <SwitchRow id={`fe-opt-${p.id}`} title="May be left empty" checked={!!p.optional} onChange={(optional) => edit(p.id, { optional })} />}
              </li>
            ))}
          </ol>

          {parts.length < PART_MAX ? (
            <PaperButton className="w-full" icon="plus" onClick={() => setAdding(true)}>
              Add a part
            </PaperButton>
          ) : (
            <p className="t-label text-muted">A form holds up to {PART_MAX} parts.</p>
          )}

          {tried && problem && (
            <p role="alert" className="t-label font-bold text-danger">
              {problem}
            </p>
          )}

          {owner && (
            <div className={cn(CARD, "p-3.5")}>
              <SwitchRow id="fe-default" title="Also save as your agency's form" description="Your next trips can start from it. It replaces the one you saved before." checked={asDefault} onChange={setAsDefault} />
            </div>
          )}

          {!isNew && changed && signedCount > 0 && (
            <Note icon="alert" tone="gold">
              {signedCount === 1 ? "1 traveller has" : `${signedCount} travellers have`} signed the wording as it was. Their signed {signedCount === 1 ? "copy stays" : "copies stay"} in the file as signed, and the list will show them as “signed an earlier wording” until they sign again.
            </Note>
          )}
        </div>
      </AgencyPage>

      {adding && (
        <Sheet open onClose={() => setAdding(false)} title={<SheetTitle>Add a part</SheetTitle>}>
          <div className={cn(CARD, "sf-rows")}>
            {PART_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  const part = newPart(kind, newId());
                  setParts((all) => [...all, part]);
                  setAdding(false);
                  setTimeout(() => document.getElementById(`fe-${part.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
                }}
                className="sf-row press"
              >
                <IconTile icon={PART_ICON[kind]} />
                <span className="flex-1 min-w-0">
                  <span className="block t-body font-semibold text-ink">{PART_LABEL[kind]}</span>
                  <span className="block t-caption font-medium text-muted">{PART_HELP[kind]}</span>
                </span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
