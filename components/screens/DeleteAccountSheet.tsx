"use client";

import { useMemo, useState, type FormEvent } from "react";
import { DELETE_CONFIRMATION, PLAY_SUBSCRIPTIONS_URL, deletionWarnings, leavesBehind } from "@/lib/account";
import { auth } from "@/lib/auth";
import { useEntitlement } from "@/lib/billing";
import { useStuck } from "@/lib/hooks";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton, paperBtn } from "../paper";
import { SheetTitle } from "../trip/info/rows";
import { Sheet } from "../ui/Sheet";

/** Named one by one up to this many, then counted */
const NAMED = 6;

function Names({ trips, note }: { trips: Trip[]; note?: (t: Trip) => string }) {
  const rest = trips.length - NAMED;
  return (
    <ul>
      {trips.slice(0, rest === 1 ? NAMED + 1 : NAMED).map((t) => (
        <li key={t.id}>
          {t.name}
          {note && <span className="font-medium">{note(t)}</span>}
        </li>
      ))}
      {rest > 1 && <li>and {rest} more</li>}
    </ul>
  );
}

const others = (t: Trip) => `, ${t.memberUserIds.length - 1} other ${t.memberUserIds.length === 2 ? "person" : "people"}`;

/**
 * Profile → Delete account. Says what happens to each of this person's trips, by name, before a typed confirmation;
 * then the account and its data are gone for good. `trips`: theirs, null while they are being read.
 */
export function DeleteAccountSheet({ user, trips, onClose }: { user: AppUser; trips: Trip[] | null; onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cloud = auth().provider === "google";
  const bought = deletionWarnings(useEntitlement(cloud ? user.id : null));
  const after = useMemo(() => leavesBehind(trips ?? [], user.id), [trips, user.id]);
  const unknown = cloud && trips === null;
  const stuck = useStuck(unknown);
  const ready = typed.trim().toUpperCase() === DELETE_CONFIRMATION && !busy && !unknown;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await auth().deleteAccount(); // reloads the app when it's done
    } catch (err) {
      setBusy(false);
      setError((err as Error)?.message || "Couldn't delete your account. Check your connection and try again.");
    }
  }

  return (
    <Sheet open onClose={busy ? () => undefined : onClose} title={<SheetTitle sub={user.email ?? "Profile on this phone"}>{cloud ? "Delete your account?" : "Delete everything on this phone?"}</SheetTitle>}>
      <form onSubmit={submit} className="space-y-4">
        <div className="pf-gone">
          {!cloud && (
            <div className="pf-gone-red">
              <b>This can&apos;t be undone</b>
              <p>Every trip, photo, expense and file Orbit saved on this phone is deleted.</p>
            </div>
          )}
          {cloud && after.forAll.length > 0 && (
            <div className="pf-gone-red">
              <b>{after.forAll.length === 1 ? "This client trip is deleted for everyone on it" : `These ${after.forAll.length} client trips are deleted for everyone on them`}</b>
              <Names trips={after.forAll} note={others} />
              <p>The plan, photos, payments and signed forms go too, for every traveller. To keep a trip, first add a tour leader who has joined it: the trip then passes to them.</p>
            </div>
          )}
          {cloud && after.alone.length > 0 && (
            <div className={after.forAll.length ? undefined : "pf-gone-red"}>
              <b>{after.alone.length === 1 ? "This trip is deleted: nobody else has joined it" : `These ${after.alone.length} trips are deleted: nobody else has joined them`}</b>
              <Names trips={after.alone} />
            </div>
          )}
          {cloud && after.passed.length > 0 && (
            <div>
              <b>Someone else will run {after.passed.length === 1 ? "this trip" : "these trips"}</b>
              <Names trips={after.passed.map((p) => p.trip)} note={(t) => `, by ${after.passed.find((p) => p.trip.id === t.id)!.to}`} />
            </div>
          )}
          {cloud && (
            <div>
              <b>{after.passed.length + after.left.length > 0 ? "What stays and what goes" : "What goes"}</b>
              {after.passed.length + after.left.length > 0 && <p>What you added to trips with other people stays there under your name, without your UPI ID.</p>}
              <p>Your profile, private Vault files and requests to join are deleted, and it can&apos;t be undone. You can sign up again later as a new person.</p>
            </div>
          )}
          {bought.pro && (
            <div className="pf-gone-red">
              <b>Cancel Orbit Pro first</b>
              <p>Deleting your account doesn&apos;t cancel your subscription. Google Play keeps charging for it until you cancel it there.</p>
              <a href={PLAY_SUBSCRIPTIONS_URL} target="_blank" rel="noreferrer" className={paperBtn("line", "mt-2.5")}>
                Manage in Google Play
              </a>
            </div>
          )}
          {bought.passes > 0 && (
            <div>
              <b>
                {bought.passes === 1 ? "The pass" : `The ${bought.passes} passes`} you haven&apos;t used {bought.passes === 1 ? "is" : "are"} lost
              </b>
              <p>{bought.passes === 1 ? "It can't" : "They can't"} be brought back or moved to another account.</p>
            </div>
          )}
        </div>
        {unknown && (
          <p role="status" className="in-p">
            {stuck ? "Orbit can't read your trips, so it can't tell you which ones would go. Check your connection." : "Looking through your trips to see which ones would go."}
          </p>
        )}

        <div>
          <label className="block in-p mb-2" htmlFor="da-confirm">
            Type {DELETE_CONFIRMATION} to confirm
          </label>
          <input id="da-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} disabled={busy} className="in-field" />
        </div>

        {error && (
          <p role="alert" className="in-err">
            {error}
          </p>
        )}

        <div className="pp-acts">
          <PaperButton onClick={onClose} disabled={busy}>
            Keep it
          </PaperButton>
          <PaperButton type="submit" loading={busy} disabled={!ready} className="in-btn-red">
            {busy ? "Deleting" : cloud ? "Delete my account" : "Delete everything"}
          </PaperButton>
        </div>
      </form>
    </Sheet>
  );
}
