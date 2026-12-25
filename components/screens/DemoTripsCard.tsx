"use client";

import { useState } from "react";
import { removableDemoTrips } from "@/lib/demoTrips";
import { repo } from "@/lib/repo";
import { setPrefs } from "@/lib/storage";
import type { Trip, UserId } from "@/lib/types";
import { Button } from "../ui/Button";
import { confirmAction } from "../ui/Confirm";
import { toast, toastError } from "../ui/Toast";

/** Older versions could add made-up trips to an account. This offers to take them out again. */
export function DemoTripsCard({ trips, uid }: { trips: Trip[]; uid: UserId }) {
  const [busy, setBusy] = useState(false);
  const demos = removableDemoTrips(trips, uid);
  if (!demos.length) return null;
  const one = demos.length === 1;
  const names = demos.map((t) => t.name).join(" and ");

  async function remove() {
    const ok = await confirmAction({
      title: one ? "Delete the demo trip?" : `Delete ${demos.length} demo trips?`,
      message: `This deletes ${names} for everyone in ${one ? "it" : "them"}, with anything you added, such as photos and expenses. It can't be undone.`,
      confirmLabel: one ? "Delete demo trip" : "Delete demo trips",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      for (const t of demos) await repo().deleteTrip(t.id);
      toast(one ? "Demo trip deleted" : "Demo trips deleted");
    } catch (e) {
      toastError(`Couldn't delete the demo trips: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Demo trips" className="bg-card rounded-2xl p-4 border border-line space-y-3">
      <div>
        <h3 className="t-title text-ink">{one ? "Remove the demo trip?" : "Remove the demo trips?"}</h3>
        <p className="t-label text-muted mt-0.5">
          {names} {one ? "is a sample" : "are samples"} from an older version of Orbit.
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" full disabled={busy} onClick={() => setPrefs({ keepDemoTrips: true })}>
          Keep
        </Button>
        <Button full loading={busy} onClick={() => void remove()}>
          Remove
        </Button>
      </div>
    </section>
  );
}
