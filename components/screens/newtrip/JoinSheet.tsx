"use client";

import { useState } from "react";
import { track } from "@/lib/analytics";
import { fmtSpan, tripEndISO } from "@/lib/dates";
import { slotFor } from "@/lib/members";
import { setOutcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { codeFromInput, navigate } from "@/lib/router";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Avatar } from "../../ui/Avatar";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { CreditedThumb, CreditsButton, useCredits } from "./TripCredits";
import "./newtrip.css";

/** Join by invite code or a pasted WhatsApp invite link. */
export function JoinOrbitSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Trip | null>(null);
  const [claim, setClaim] = useState("new");
  const [busy, setBusy] = useState(false);
  const [credits, onCredit] = useCredits();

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
    if (!t.members.some((m) => m.userId === null)) {
      // Nobody to claim: the full "Join the trip" screen takes it from here
      onClose();
      navigate({ name: "join", code: t.code });
      return;
    }
    const slot = slotFor(t.members, user.name);
    setClaim(slot?.id ?? "new");
    setFound(t);
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast("Nothing copied yet. Copy your invite first");
        return;
      }
      setCode(text.trim());
      await lookup(text);
    } catch {
      toast("Hold the box above and tap Paste");
    }
  }

  async function join() {
    if (!found) return;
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

  const openSlots = found?.members.filter((m) => m.userId === null) ?? [];
  const locked = (found?.joinPolicy ?? "open") === "approval";
  const admin = found?.members.find((m) => m.role === "owner")?.name ?? "The organiser";

  if (found) {
    const who = [...openSlots.map((m) => ({ id: m.id, title: `I'm ${m.name}`, face: m as (typeof openSlots)[number] | null })), { id: "new", title: "I'm someone new", face: null }];
    return (
      <Sheet open onClose={onClose} title={<span className="t-headline">Join {found.name}</span>}>
        <div className="space-y-4">
          <div className="nt-box flex items-center gap-3 p-3 !pr-4">
            <CreditedThumb trip={found} onCredit={onCredit} />
            <span className="min-w-0 flex-1 border-0">
              <span className="block t-title [overflow-wrap:anywhere]">{found.name}</span>
              <span className="block t-label text-muted">
                {fmtSpan(found.startDate, tripEndISO(found))}, run by {admin}
              </span>
              <span className="block t-label text-muted">{found.code}</span>
            </span>
          </div>
          {locked ? (
            <p className="t-body text-muted px-1">{admin} says yes to each new person on this trip. You get in as soon as they do.</p>
          ) : (
            <div>
              <h3 id="nt-who" className="nt-h !mt-0">
                Which traveller are you?
              </h3>
              <div className="nt-box" role="radiogroup" aria-labelledby="nt-who">
                {who.map((w) => (
                  <label key={w.id} className="nt-opt !min-h-[60px] cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-orbit-600">
                    <input type="radio" name="claim" className="sr-only" checked={claim === w.id} onChange={() => setClaim(w.id)} />
                    {w.face ? (
                      <Avatar member={w.face} className="nt-face w-9 h-9 t-label" />
                    ) : (
                      <span className="nt-face w-9 h-9 rounded-full bg-orbit-50 text-orbit-600 grid place-items-center" aria-hidden>
                        <Icon name="plus" className="w-4 h-4" strokeWidth={2.2} />
                      </span>
                    )}
                    <span>
                      <b>{w.title}</b>
                      {w.id === "new" && <small>Join as {user.name}</small>}
                    </span>
                    <i aria-hidden className={cn(claim === w.id && "nt-opt-on")} />
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="pp-acts">
            <PaperButton className="!flex-none px-6" onClick={() => setFound(null)}>
              Back
            </PaperButton>
            <PaperButton tone="navy" loading={busy} onClick={() => void join()}>
              {locked ? "Ask to join" : "Join trip"}
            </PaperButton>
          </div>
          <CreditsButton credits={credits} className="!mt-0" />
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
        <input
          id="nt-code"
          autoFocus
          value={code}
          onChange={(e) => {
            const v = e.target.value;
            // A pasted message or link: only its code is worth showing
            const long = v.length > code.length + 3 && v.length > 16 ? codeFromInput(v) : v;
            setCode(long.length <= 16 ? long : v);
            setError(null);
          }}
          placeholder="ORB-ABC123"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          aria-invalid={!!error}
          aria-describedby={error ? "nt-code-error" : undefined}
          className={cn("nt-code", code.length > 16 ? "nt-code-text" : code.length > 10 && "nt-code-long")}
        />
        {error && (
          <p id="nt-code-error" role="alert" className="nt-err mt-2">
            {error}
          </p>
        )}
        <PaperButton tone="navy" type="submit" loading={busy} className="w-full mt-3">
          Join trip
        </PaperButton>
        <PaperButton tone="text" icon="copy" className="w-full mt-1" onClick={() => void paste()}>
          Paste from my invite
        </PaperButton>
      </form>
    </Sheet>
  );
}
