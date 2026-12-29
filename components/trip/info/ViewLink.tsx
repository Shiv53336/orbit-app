"use client";

import { useState } from "react";
import { shareOrCopy } from "@/lib/clipboard";
import { useOnline } from "@/lib/hooks";
import { shareLink, shareMessage } from "@/lib/shareLink";
import { setShare } from "@/lib/shareStore";
import type { Trip } from "@/lib/types";
import { paperBtn, PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { confirmAction } from "../../ui/Confirm";
import { toast, toastError } from "../../ui/Toast";
import { copyWithToast } from "../actions";
import { useShareLink } from "../ShareLinkCard";
import { InfoRow, SwitchLine } from "./rows";

/**
 * The trip's view-only link as rows of a white card: a switch, and while it is on the link itself with Share and Copy,
 * and what people who have it see. Off, the link stops at once and the next one is new. Only for the people who run
 * the trip (lib/shareLink.ts canShareLink).
 */
export function ViewLink({ trip }: { trip: Trip }) {
  const { allowed, uid, state, set } = useShareLink(trip);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  if (!allowed || !uid) return null;
  const link = state ? shareLink(state.id) : "";

  async function toggle(on: boolean) {
    if (!on) {
      const ok = await confirmAction({
        title: "Turn off the view-only link?",
        message: "It stops working at once for everyone who has it. If you turn it on again, you get a new link to send.",
        confirmLabel: "Turn off",
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      const linkId = await setShare(trip.id, uid!, on);
      set(on && linkId ? { id: linkId, byUid: uid!, at: Date.now() } : null);
      toast(on ? "View-only link is on" : "The old link stopped working");
    } catch (e) {
      toastError(`Couldn't turn the link ${on ? "on" : "off"}: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    const result = await shareOrCopy({ title: `${trip.name}: the plan`, text: shareMessage(trip.name, link) });
    if (result === "copied") toast("View-only link copied");
    if (result === "failed") toast(link);
  }

  // Not known: this phone has never heard whether the link is on, so no switch that says "off"
  if (state === undefined) return <InfoRow title="View-only link" sub={online ? "Looking whether it is on" : "Can't tell without a connection whether it is on"} />;

  return (
    <>
      <SwitchLine title="View-only link" sub={state ? "Shows the plan only, no sign-in" : "Off. Nobody can open it"} checked={!!state} disabled={busy} onChange={(on) => void toggle(on)} />
      {state && (
        <div className="in-linkbox">
          <div className="in-url">
            <p aria-label="View-only link">{link}</p>
            <button type="button" aria-label="Copy the view-only link" onClick={() => void copyWithToast(link, "the view-only link")}>
              <Icon name="copy" strokeWidth={1.9} />
            </button>
          </div>
          <div className="pp-acts">
            <PaperButton tone="navy" icon="share" onClick={() => void share()}>
              Share link
            </PaperButton>
            <a href={link} target="_blank" rel="noopener noreferrer" className={paperBtn("line")}>
              <Icon name="eye" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
              See the page
            </a>
          </div>
          <p className="pp-note mt-2.5">It shows the trip&apos;s name and dates, who shared it, and each day&apos;s stops, times, distances and night stays. It doesn&apos;t show who is going, phone numbers, notes, payments, photos or tickets.</p>
        </div>
      )}
    </>
  );
}
