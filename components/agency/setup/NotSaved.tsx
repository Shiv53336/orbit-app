"use client";

import { useEffect, useState } from "react";
import { resendAgency, tripsToRefresh, useAgencyState, type Agency } from "@/lib/agency";
import { showOnTrips } from "@/lib/agencyDetails";
import { useOnline } from "@/lib/hooks";
import { repo } from "@/lib/repo";
import type { AppUser, Trip } from "@/lib/types";
import { PaperButton } from "../../paper";
import { toast, toastError } from "../../ui/Toast";

/**
 * What did not get where it should: details the account did not take, and trips that still show older ones. It goes
 * by what is really there, so it is right after a refusal, a restart or a second phone, and goes away by itself.
 */
export function NotSaved({ user, agency, trips, sending, watch }: { user: AppUser; agency: Agency; trips: Trip[] | null; sending: boolean; watch: <T>(saved: Promise<T>) => Promise<T> }) {
  const { failed } = useAgencyState(user.id);
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const behind = tripsToRefresh(trips ?? [], user.id, agency, new Date()).length;
  // With no signal nothing is wrong yet: it goes when there is some
  const wrong = !sending && online && (!!failed || behind > 0);
  // A moment's patience: a change and the trips that show it don't reach the screen in the same instant
  const [stays, setStays] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setStays(wrong), wrong ? 400 : 0);
    return () => clearTimeout(t);
  }, [wrong]);
  if (!busy && !(wrong && stays)) return null;
  const old = `${behind} trip${behind === 1 ? " still shows" : "s still show"} your old details`;

  async function again() {
    setBusy(true);
    const onTrips = showOnTrips(repo(), trips ?? [], user.id, agency).saved;
    const [account, t] = await watch(Promise.all([resendAgency(user.id), onTrips]));
    setBusy(false);
    // The account's own refusal is said by OrbitApp
    if (account === "failed") return;
    if (t.failed) toastError(`${t.failed} trip${t.failed === 1 ? "" : "s"} could not be changed. Try again later.`);
    else toast(t.changed ? `Changed on ${t.changed} trip${t.changed === 1 ? "" : "s"}` : "Saved to your account");
  }
  return (
    <section className="su-unsaved" aria-label="Not saved everywhere">
      <p>{failed ? `Your details are kept on this phone, but they are not on your account yet${behind ? `, and ${old}` : ""}.` : `${old}.`}</p>
      <PaperButton loading={busy} onClick={() => void again()}>
        Try again
      </PaperButton>
    </section>
  );
}
