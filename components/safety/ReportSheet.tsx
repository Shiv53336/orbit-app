"use client";

import { useState } from "react";
import { auth } from "@/lib/auth";
import { CONTACT_EMAIL } from "@/lib/legal";
import { blockUser, buildReport, REPORT_REASONS, sendReport, useBlocked, type ReportKind } from "@/lib/safety";
import type { UserId } from "@/lib/types";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";
import { Sheet } from "../ui/Sheet";
import { Checkbox } from "../ui/Toggle";
import { toast } from "../ui/Toast";

export interface ReportTarget {
  kind: ReportKind;
  tripId: string;
  /** Photo id, document id or the member's user id; empty for a trip or an AI result */
  targetId: string;
  /** Who added it, when that person can be blocked */
  targetUserId: UserId | null;
  /** Their name, for the "also hide" option */
  targetName?: string;
  /** What the reviewer sees: caption, document title, member name… */
  summary: string;
  /** Sheet title, e.g. "Report this photo" */
  title: string;
}

/** Pick a reason, add a note, send. Offers to hide everything from that person at the same time. */
export function ReportSheet({ target, onClose, onSent }: { target: ReportTarget; onClose: () => void; onSent?: () => void }) {
  const me = auth().current();
  const reasons = REPORT_REASONS[target.kind === "ai-import" ? "ai" : "content"];
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const blocked = useBlocked(me?.id ?? "");
  const canBlock = !!me && !!target.targetUserId && target.targetUserId !== me.id && !blocked.includes(target.targetUserId);

  async function send() {
    if (!me || !reason) return;
    setBusy(true);
    try {
      await sendReport(buildReport(me.id, { kind: target.kind, tripId: target.tripId, targetId: target.targetId, targetUserId: target.targetUserId, summary: target.summary, reason, note }));
      if (alsoBlock && canBlock) blockUser(me.id, target.targetUserId!);
      toast(alsoBlock && canBlock ? `Report sent. ${target.targetName ? `${target.targetName}'s` : "Their"} photos and files are hidden for you.` : "Report sent. Thank you, we'll review it.");
      onSent?.();
      onClose();
    } catch {
      toast(`Couldn't send the report. Check your connection${CONTACT_EMAIL ? `, or email ${CONTACT_EMAIL}` : ""}.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      guard
      dirty={!!reason || alsoBlock}
      title={target.title}
      footer={
        <button type="button" onClick={send} disabled={!reason || busy} className={primaryBtn}>
          {busy ? "Sending…" : "Send report"}
        </button>
      }
    >
      <p className="t-label text-muted">{target.kind === "ai-import" ? "Tell us what the AI got wrong. It helps us fix it." : "Only Orbit's team sees this report. The other person isn't told who sent it."}</p>
      <div role="radiogroup" aria-label="Reason" className="space-y-2">
        {reasons.map((r) => (
          <button
            key={r.key}
            type="button"
            role="radio"
            aria-checked={reason === r.key}
            onClick={() => setReason(r.key)}
            className={cn("w-full min-h-12 px-4 rounded-2xl border text-left t-body font-semibold flex items-center gap-3 transition", reason === r.key ? "border-orbit-600 bg-orbit-50 text-ink" : "border-line bg-warmbg text-ink")}
          >
            <span className={cn("w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center", reason === r.key ? "border-orbit-600" : "border-muted/50")}>{reason === r.key && <span className="w-2.5 h-2.5 rounded-full bg-orbit-600" />}</span>
            {r.label}
          </button>
        ))}
      </div>
      <div>
        <label className={labelCls} htmlFor="report-note">
          Anything to add? (optional)
        </label>
        <textarea id="report-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={cn(inputCls, "resize-none")} />
      </div>
      {canBlock && (
        <label className="flex items-center gap-3 min-h-11">
          <Checkbox checked={alsoBlock} onChange={setAlsoBlock} />
          <span className="t-label font-semibold text-ink">Also hide {target.targetName ?? "this person"}&apos;s photos and files from me</span>
        </label>
      )}
    </Sheet>
  );
}
