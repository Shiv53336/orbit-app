"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useNow } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { NAME_MAX } from "@/lib/names";
import { safetyStore, safetySyncs } from "@/lib/safetyFile/cloud";
import { ANSWER_MAX, PHONE_MAX, formKey, problemsIn, stepsOf, takes } from "@/lib/safetyFile/form";
import { clearDraft, readDraft, saveDraft } from "@/lib/safetyFile/phone";
import { latestOf, mayFillFor, signForm } from "@/lib/safetyFile/signed";
import { signatureOk } from "@/lib/safetyFile/signature";
import type { Answer, Answers, FormPart, SafetyData, SafetyForm, Signature, SignedForm } from "@/lib/safetyFile/types";
import type { Member } from "@/lib/types";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { TextArea, TextField } from "../../ui/Field";
import { Icon } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import { toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { AgencyPage, Progress, firstName } from "../kit";
import { BigTick, CARD, DrawnCard, Note, YesNo, fmtWhen } from "./parts";
import { SignaturePad } from "./SignaturePad";
import { useSafety } from "./useSafety";

/**
 * Fill in the trip's form and sign it, one step at a time: read and agree, about you, sign.
 * For the traveller on their own phone, or for someone who has none on the phone of whoever helps them;
 * the signed copy says whose phone it was. Every answer is kept on the phone as it is typed, and the
 * signed form is saved there at once and sent when there is signal.
 */
export function SignFlow({ memberId, onClose }: { memberId: string; onClose: () => void }) {
  const { trip } = useTripData();
  const data = useSafety();
  const member = trip.members.find((m) => m.id === memberId);
  /** The words being signed are fixed when the form opens: a change by the operator half way does not move them under the finger */
  const [form, setForm] = useState<SafetyForm | null>(null);
  useEffect(() => {
    if (!form && data.form) setForm(data.form);
  }, [form, data.form]);

  if (!member) return null;
  // Wait for what this phone holds, so a form signed before is found and its answers carried over
  if (!form || !data.loaded)
    return (
      <AgencyPage title="Form" onClose={onClose}>
        <p className="t-body text-muted pt-2">{data.loaded ? `There is no form on this phone yet. ${trip.agency?.name ?? "The agency"} may not have set one up, or this phone has not had signal since they did.` : "Opening the form…"}</p>
      </AgencyPage>
    );
  return <Filling form={form} member={member} previous={latestOf(data.signed, member.id)} data={data} onClose={onClose} />;
}

function Filling({ form, member, previous, data, onClose }: { form: SafetyForm; member: Member; previous: SignedForm | null; data: SafetyData; onClose: () => void }) {
  const { trip, user, me } = useTripData();
  const as = mayFillFor(trip, user.id, member);
  const self = as === "self";
  const agencyName = trip.agency?.name ?? "the agency";
  const steps = useMemo(() => stepsOf(form), [form]);
  const key = useMemo(() => formKey(form), [form]);

  const start = useMemo(() => {
    const draft = readDraft(trip.id, member.id);
    if (draft && draft.key === key) return { answers: draft.answers, signerName: draft.signerName, fromDraft: true };
    // Changing answers: start from what was signed. The statements are ticked again, by hand.
    const before: Answers = {};
    if (previous) for (const p of form.parts) if (p.kind !== "agree" && p.kind !== "text" && previous.answers[p.id] && previous.form.parts.some((q) => q.id === p.id && q.kind === p.kind)) before[p.id] = previous.answers[p.id];
    return { answers: before, signerName: member.name, fromDraft: false };
    // Read once, when the form opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [answers, setAnswers] = useState<Answers>(start.answers);
  const [signerName, setSignerName] = useState(start.signerName);
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"draw" | "type">("draw");
  const [drawn, setDrawn] = useState("");
  const [typed, setTyped] = useState("");
  /** Problems show only after "Next" was pressed on a step that has some */
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<SignedForm | null>(null);
  const now = useNow(30_000);
  const top = useRef<HTMLDivElement>(null);

  // Kept on the phone as it is typed: closing the form, or the phone, loses nothing
  useEffect(() => {
    if (done) return;
    const t = setTimeout(() => saveDraft(trip.id, member.id, { key, answers, signerName, at: Date.now() }), 300);
    return () => clearTimeout(t);
  }, [answers, signerName, key, trip.id, member.id, done]);

  const current = steps[step];
  const problems = problemsIn(current.parts, answers);
  const set = (id: string, a: Answer) => setAnswers((all) => ({ ...all, [id]: { ...all[id], ...a } }));
  const signature: Signature | null = mode === "draw" ? (drawn ? { kind: "drawn", path: drawn } : null) : typed.trim() ? { kind: "typed", name: typed } : null;
  /** A typed name is the signature and the signer's name in one */
  const signer = mode === "type" ? typed : signerName;

  function go(to: number) {
    setChecked(false);
    setStep(to);
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  }
  function next() {
    if (Object.keys(problems).length) {
      setChecked(true);
      const first = current.parts.find((p) => problems[p.id]);
      if (first) document.getElementById(`sf-${first.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    go(step + 1);
  }

  async function sign() {
    const made = signForm({ id: newId(), trip, form, member, by: { uid: user.id, name: me.name }, answers, signature, signerName: signer, now: Date.now(), replaces: previous?.id });
    if (!made.ok) {
      setChecked(true);
      toastError(made.why);
      return;
    }
    setBusy(true);
    try {
      await safetyStore().addSigned(made.signed);
      clearDraft(trip.id, member.id);
      setDone(made.signed);
    } catch (e) {
      toastError((e as Error)?.message || "Couldn't save the signed form. Your answers are still here: try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    // "Sent" only once the server's own time is on it: until then it is on this phone, which is all that is known
    const sent = !data.unsent.includes(done.id) && data.signed.some((x) => x.id === done.id && typeof x.receivedAt === "number");
    return (
      <AgencyPage
        title={form.title}
        onClose={onClose}
        backLabel="Close"
        footer={
          <PaperButton tone="navy" className="w-full" onClick={onClose}>
            Done
          </PaperButton>
        }
      >
        <div className="pt-8 flex flex-col items-center text-center gap-3">
          <span aria-hidden className="w-16 h-16 rounded-full bg-success-tint text-success flex items-center justify-center">
            <Icon name="check" className="w-8 h-8" strokeWidth={2.8} />
          </span>
          <h2 className="t-headline font-bold text-ink">Signed</h2>
          <p className="t-body text-muted [overflow-wrap:anywhere]" aria-live="polite">
            {done.signerName}, <span className="tabular-nums">{fmtWhen(done.signedAt)}</span>
          </p>
          <div className="w-full pt-2 text-left space-y-2.5">
            {!safetySyncs() ? (
              <Note icon="info">Saved on this phone.</Note>
            ) : !sent ? (
              <Note icon="wifiOff" tone="gold">
                Saved on this phone. It sends to {agencyName} when you have signal. You don&apos;t need to do anything.
              </Note>
            ) : (
              <Note icon="cloudCheck" tone="ok">
                Sent to {agencyName}.
              </Note>
            )}
            <Note icon="lock">
              Only {agencyName} and this trip&apos;s tour leaders can read {self ? "your" : "these"} answers. Other travellers can&apos;t. To change an answer, sign the form again: the earlier copy is kept too.
            </Note>
          </div>
        </div>
      </AgencyPage>
    );
  }

  const last = step === steps.length - 1;
  const signProblem = last && checked && !signatureOk(signature) ? (mode === "draw" ? "Sign in the box with your finger." : "Type the full name.") : null;

  return (
    <AgencyPage
      title={form.title}
      onClose={onClose}
      backLabel="Close the form"
      footer={
        <div className="space-y-2">
          {last ? (
            <>
              <PaperButton tone="navy" className="py-2 w-full" loading={busy} onClick={() => void sign()}>
                <span className="min-w-0 [overflow-wrap:anywhere]">{safetySyncs() ? `Sign and send to ${agencyName}` : "Sign"}</span>
              </PaperButton>
              {step > 0 && (
                <PaperButton className="w-full" onClick={() => go(step - 1)}>
                  Back
                </PaperButton>
              )}
            </>
          ) : (
            <div className="flex gap-2.5">
              {step > 0 && (
                <PaperButton onClick={() => go(step - 1)}>
                  Back
                </PaperButton>
              )}
              <PaperButton tone="navy" className="w-full" onClick={next}>
                Next
              </PaperButton>
            </div>
          )}
          <p className="t-label text-muted text-center">{safetySyncs() ? "Saved on this phone. Sends when you have signal." : "Saved on this phone."}</p>
        </div>
      }
    >
      <div ref={top} className="space-y-3.5 pt-1">
        <div className="space-y-1.5">
          <p className="t-label font-bold text-muted" aria-live="polite">
            Step {step + 1} of {steps.length} · {current.title}
          </p>
          <Progress value={step + 1} total={steps.length} height="h-1.5" label={`Step ${step + 1} of ${steps.length}`} />
        </div>

        {step === 0 && <DrawnCard pic="form" title={form.title} text={`For ${agencyName}. ${takes(form)}.`} />}

        {!self && (
          <Note icon="info" tone="gold">
            You are filling this in for {member.name}. The signed form will say it was filled in on your phone.
          </Note>
        )}
        {step === 0 && (previous || start.fromDraft) && <p className="t-label text-muted">{start.fromDraft ? "Your answers so far were kept on this phone." : `${self ? "You" : firstName(member.name)} signed this before. Signing again makes a new copy, and the earlier one is kept.`}</p>}

        {current.parts.map((p) => (
          <Part key={p.id} part={p} answer={answers[p.id]} problem={checked ? problems[p.id] : undefined} set={(a) => set(p.id, a)} self={self} />
        ))}

        {last && (
          <div className="space-y-3">
            <p className="t-body text-ink [overflow-wrap:anywhere]">
              {self ? "By signing, you say that you read the form and that your answers are true." : `${firstName(member.name)} signs here, or you sign for them if they asked you to. Signing says the form was read and the answers are true.`}
            </p>
            <Segmented
              label="How to sign"
              options={[
                { key: "draw", label: "Sign with your finger" },
                { key: "type", label: "Type my name" },
              ]}
              value={mode}
              onChange={setMode}
            />
            {mode === "draw" ? (
              <div className="space-y-1.5">
                <SignaturePad value={drawn} onChange={setDrawn} label="Signature" />
                <div className="flex items-center justify-between gap-2">
                  <p className={cn("t-label font-semibold", signProblem ? "text-danger" : "text-muted")} role={signProblem ? "alert" : undefined}>
                    {signProblem ?? "Can't draw? Choose “Type my name”."}
                  </p>
                  <button type="button" onClick={() => setDrawn("")} disabled={!drawn} className="press min-h-12 px-3 -mr-2 t-label font-bold text-orbit-600 dark:text-orbit-300 disabled:opacity-45">
                    Clear
                  </button>
                </div>
              </div>
            ) : (
              <TextField
                label={self ? "Type your full name to sign" : "Type the full name of the person signing"}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                maxLength={NAME_MAX}
                autoComplete="off"
                autoCapitalize="words"
                error={signProblem ?? undefined}
                className="min-h-[52px] italic font-semibold"
              />
            )}
            {mode === "draw" && (
              <TextField
                label="Full name of the person signing"
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                maxLength={NAME_MAX}
                autoComplete="off"
                autoCapitalize="words"
                className="min-h-[52px]"
                error={checked && signerName.trim().length < 2 ? "Type the name of the person signing." : undefined}
              />
            )}
            <p className="t-body font-semibold text-ink [overflow-wrap:anywhere]">
              {signer.trim() || member.name}, <span className="tabular-nums">{fmtWhen(now.getTime())}</span>
            </p>
          </div>
        )}

        {checked && Object.keys(problems).length > 0 && (
          <p role="alert" className="t-label font-bold text-danger">
            {Object.keys(problems).length === 1 ? "One thing above still needs an answer." : `${Object.keys(problems).length} things above still need an answer.`}
          </p>
        )}
      </div>
    </AgencyPage>
  );
}

function Part({ part, answer, problem, set, self }: { part: FormPart; answer: Answer | undefined; problem?: string; set: (a: Answer) => void; self: boolean }) {
  const id = `sf-${part.id}`;
  const why = problem && (
    <p role="alert" className="t-label font-semibold text-danger mt-1.5">
      {problem}
    </p>
  );
  if (part.kind === "text")
    return (
      <section id={id} className={cn(CARD, "p-4")}>
        {part.title && <h2 className="t-title font-bold text-ink mb-1.5 [overflow-wrap:anywhere]">{part.title}</h2>}
        <p className="t-body text-ink whitespace-pre-line [overflow-wrap:anywhere]">{part.text}</p>
      </section>
    );
  if (part.kind === "agree")
    return (
      <div>
        <BigTick id={id} checked={!!answer?.ticked} onChange={(ticked) => set({ ticked })} invalid={!!problem}>
          {part.text}
        </BigTick>
        {why}
      </div>
    );
  if (part.kind === "yesno")
    return (
      <section id={id} className={cn(CARD, "p-4 space-y-3")}>
        <h2 className="t-body font-semibold text-ink whitespace-pre-line [overflow-wrap:anywhere]">{part.text}</h2>
        <YesNo value={answer?.yes} onChange={(yes) => set({ yes })} label={part.text} invalid={!!problem && answer?.yes === undefined} />
        {answer?.yes && <TextArea label="Tell us more" rows={3} maxLength={ANSWER_MAX} value={answer.text ?? ""} onChange={(e) => set({ text: e.target.value })} helper={`What it is, and anything the leader should know. Only the agency and the tour leaders read this.`} />}
        {why}
      </section>
    );
  if (part.kind === "short")
    return (
      <section id={id} className={cn(CARD, "p-4")}>
        <TextField label={part.text} value={answer?.text ?? ""} onChange={(e) => set({ text: e.target.value })} maxLength={ANSWER_MAX} autoComplete="off" className="min-h-[52px]" helper={part.optional ? "You can leave this empty." : undefined} error={problem} />
      </section>
    );
  return (
    <fieldset id={id} className={cn(CARD, "p-4 space-y-3")}>
      <legend className="float-left w-full t-body font-semibold text-ink mb-3 [overflow-wrap:anywhere]">
        {part.text}
        {part.optional && <span className="block t-label font-medium text-muted">You can leave this empty.</span>}
      </legend>
      <TextField label="Their name" value={answer?.text ?? ""} onChange={(e) => set({ text: e.target.value })} maxLength={ANSWER_MAX} autoComplete="off" autoCapitalize="words" className="min-h-[52px]" wrapperClassName="clear-both" />
      <TextField label="Their phone number" type="tel" inputMode="tel" value={answer?.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} maxLength={PHONE_MAX} autoComplete="off" className="min-h-[52px]" helper={self ? "Someone who is not on this trip with you." : undefined} />
      {why}
    </fieldset>
  );
}
