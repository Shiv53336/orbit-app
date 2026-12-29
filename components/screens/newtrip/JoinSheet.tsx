"use client";

import { useState, type ReactNode } from "react";
import { track } from "@/lib/analytics";
import { tripSpan } from "@/lib/dates";
import { slotFor } from "@/lib/members";
import { isNative } from "@/lib/native";
import { setOutcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { codeFromInput, navigate } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { CodeInput, NO_CODE } from "../../join/CodeInput";
import { freeNames, organiserOf, PICK_NAME, WhichTraveller } from "../../join/WhichTraveller";
import { TripThumb, PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import "./newtrip.css";

/** The button is only there where it can paste: the Android app is never let near what was copied, and Firefox isn't either */
const mayPaste = () => !isNative() && typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function";

/** Join by invite code or a pasted WhatsApp invite link. */
export function JoinOrbitSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<ReactNode>(null);
  const [found, setFound] = useState<Trip | null>(null);
  /** The name on the list they are, or "new"; empty until they say so */
  const [claim, setClaim] = useState("");
  const [busy, setBusy] = useState(false);
  const [canPaste] = useState(mayPaste);

  function openTrip(t: Trip) {
    onClose();
    navigate({ name: "trip", tripId: t.id, tab: "itinerary" });
  }

  async function lookup(input = code) {
    if (input.trim().length < 3) {
      setError("Type the code from your invite, or paste the whole message.");
      return;
    }
    const c = codeFromInput(input);
    if (!c) return setError(NO_CODE);
    let t: Trip | null;
    setBusy(true);
    try {
      t = await repo().findTripByCode(c);
    } catch (err) {
      setError((err as Error).message);
      return;
    } finally {
      setBusy(false);
    }
    if (!t) {
      setError(repo().kind === "local" ? `No trip with code ${c} on this phone yet.` : `No trip found with code ${c}. Check your invite.`);
      return;
    }
    setError(null);
    if (t.memberUserIds.includes(user.id)) {
      openTrip(t);
      toast(`You are already in ${t.name}`);
      return;
    }
    if ((t.joinRequests ?? []).some((r) => r.userId === user.id)) {
      onClose();
      setOutcome({ kind: "requested", tripId: t.id });
      return;
    }
    if (!freeNames(t).length) {
      // No name to take: the full "Join the trip" screen takes it from here
      onClose();
      navigate({ name: "join", code: t.code });
      return;
    }
    setClaim(slotFor(t.members, user.name)?.id ?? "");
    setFound(t);
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) return setError("Nothing copied yet. Copy your invite first.");
      setCode(codeFromInput(text) || text.trim());
      await lookup(text);
    } catch {
      // Said under the box, not in a note that would lie over it
      setError("Your browser didn't let Orbit read what you copied. Hold the box and tap Paste.");
    }
  }

  async function join() {
    if (!found) return;
    if (!locked && !claim) return toast(PICK_NAME);
    setBusy(true);
    try {
      if ((found.joinPolicy ?? "open") === "approval") {
        await repo().requestToJoin(found.id, user);
        onClose();
        setOutcome({ kind: "requested", tripId: found.id });
        return;
      }
      await repo().joinTrip(found.id, user, claim === "new" ? null : claim);
      track("trip_joined", { via: "code" });
      toast(`Joined ${found.name}`);
      openTrip(found);
    } catch (err) {
      toastError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const locked = (found?.joinPolicy ?? "open") === "approval";

  if (found) {
    const organiser = organiserOf(found);
    return (
      <Sheet open onClose={onClose} title={<span className="t-headline">Join {found.name}</span>}>
        <div className="space-y-4">
          <div className="nt-box flex items-center gap-3 p-3 !pr-4">
            <TripThumb trip={found} />
            <span className="min-w-0 flex-1 border-0">
              <span className="block t-title [overflow-wrap:anywhere]">{found.name}</span>
              <span className="block t-label text-muted">
                {tripSpan(found)}
              </span>
              <span className="block t-label text-muted">Organiser: {organiser}</span>
              <span className="block t-label text-muted">{found.code}</span>
            </span>
          </div>
          {locked ? (
            <p className="t-body text-muted px-1">{organiser} says yes to each new person on this trip. You get in as soon as they do.</p>
          ) : (
            <WhichTraveller trip={found} userName={user.name} value={claim} onChange={setClaim} />
          )}
          <div className="pp-acts">
            <PaperButton className="!flex-none px-6" onClick={() => setFound(null)}>
              Back
            </PaperButton>
            <PaperButton tone="navy" loading={busy} onClick={() => void join()}>
              {locked ? "Ask to join" : "Join trip"}
            </PaperButton>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={onClose} title={<span className="t-headline">Join a trip</span>}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void lookup();
        }}
      >
        <label htmlFor="nt-code" className="block t-body">
          Enter the code from your invite.
        </label>
        <CodeInput
          id="nt-code"
          value={code}
          onChange={(v) => {
            setCode(v);
            setError(null);
          }}
          errorId={error ? "nt-code-error" : undefined}
        />
        {error && (
          <p id="nt-code-error" role="alert" className="nt-err mt-2">
            {error}
          </p>
        )}
        <PaperButton tone="navy" type="submit" loading={busy} className="w-full mt-3">
          Join trip
        </PaperButton>
        {canPaste && (
          <PaperButton tone="text" icon="copy" className="w-full mt-1" onClick={() => void paste()}>
            Paste from my invite
          </PaperButton>
        )}
      </form>
    </Sheet>
  );
}
