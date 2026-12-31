"use client";

/**
 * Someone who joined with the invite under a name that is not quite the one on the organiser's list stands
 * beside the list as an extra traveller. Here the organiser makes one person of the two, in one tap from a
 * suggestion, or by picking the name.
 */
import { useMemo, useState } from "react";
import { linkHints, linkMember, type LinkHint } from "@/lib/members";
import { recordOf } from "@/lib/people";
import { repo } from "@/lib/repo";
import { readJSON, writeJSON } from "@/lib/storage";
import { notYetClients } from "@/lib/toLead";
import type { Member, Trip, TripDoc } from "@/lib/types";
import { useTripData } from "../trip/TripContext";
import { PaperButton } from "../paper";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { Face, SheetEnd, SheetTitle } from "./manage/bits";
import { PersonPicker } from "./People";

/** Joins the two: the trip's own parts in one save, then the tickets that were waiting for the name on the list. */
export async function linkPeople(trip: Trip, docs: TripDoc[], listed: Member, joined: Member): Promise<boolean> {
  try {
    const patch = linkMember(trip, listed.id, joined.id);
    if (!patch.members) return false;
    await repo().updateTrip(trip.id, patch, trip);
    await Promise.all(docs.filter((d) => d.forMemberId === listed.id).map((d) => repo().update(trip.id, "docs", d.id, { forMemberId: joined.id, forUid: joined.userId })));
    toast(`${listed.name} is in the app now`);
    return true;
  } catch (e) {
    toastError((e as Error).message || "Couldn't link them");
    return false;
  }
}

/** The list without the names kept for tour leaders, and without the account that may be one of them */
function clientsOf(trip: Trip): Member[] {
  const not = notYetClients(trip);
  return trip.members.filter((m) => !not.has(m.id));
}

const SKIP_KEY = (tripId: string) => `orbit.v1.linkSkip.${tripId}`;

/** "Aisyah joined. Same person as Wan Nur Aisyah Humaira on your list?" One card per likely pair. */
export function LinkHints() {
  const { trip, docs } = useTripData();
  const [skipped, setSkipped] = useState<string[]>(() => readJSON<string[]>(SKIP_KEY(trip.id), []));
  const [busy, setBusy] = useState<string | null>(null);
  const staff = useMemo(() => [trip.agency?.ownerId ?? trip.ownerId, ...(trip.agency?.leaders ?? [])], [trip.agency, trip.ownerId]);
  // Someone picked to lead this trip is asked about on Manage and on Tour leaders, where the answer also gives them their rights
  const hints = useMemo(() => linkHints(clientsOf(trip), staff), [trip, staff]);
  const key = (h: LinkHint) => `${h.joined.id}:${h.listed.id}`;
  const shown = hints.filter((h) => !skipped.includes(key(h)));
  if (!shown.length) return null;

  function skip(h: LinkHint) {
    const next = [...skipped, key(h)];
    setSkipped(next);
    writeJSON(SKIP_KEY(trip.id), next);
  }

  return (
    <section aria-label="Joined beside your list" className="space-y-2 mb-3">
      {shown.map((h) => (
        <div key={key(h)} className="mg-ask mx-0">
          <div>
            <Face name={h.joined.name} />
            <p>
              <b>{h.joined.name} joined</b>
              <small>Is this {h.listed.name} from your list?</small>
            </p>
          </div>
          <div className="pp-acts">
            <PaperButton
              tone="gold"
              loading={busy === key(h)}
              onClick={async () => {
                setBusy(key(h));
                await linkPeople(trip, docs, h.listed, h.joined);
                setBusy(null);
              }}
            >
              Yes, same person
            </PaperButton>
            <PaperButton disabled={busy === key(h)} onClick={() => skip(h)}>
              Someone else
            </PaperButton>
          </div>
        </div>
      ))}
    </section>
  );
}

/** The names on the list nobody has joined as yet: pick the one this person is. */
export function LinkSheet({ joined, onClose }: { joined: Member; onClose: () => void }) {
  const { trip, docs } = useTripData();
  // Not the names kept for tour leaders: linking one of those does not make anyone a leader
  const free = trip.members.filter((m) => m.userId === null && !trip.agency?.toLead?.some((x) => x.member === m.id));
  const likely = linkHints(trip.members.filter((m) => m.userId || free.includes(m))).find((h) => h.joined.id === joined.id)?.listed.id;
  const [pick, setPick] = useState(likely ?? "");
  const [busy, setBusy] = useState(false);
  const listed = free.find((m) => m.id === pick);

  return (
    <Sheet open onClose={onClose} title={<SheetTitle>Link to your list</SheetTitle>}>
      <div className="space-y-3">
        <p className="mg-say break-words">{joined.name} joined with the invite. Pick the name on your list that is the same person. Their payments, room and details move over, and the spare name goes.</p>
        <PersonPicker people={free} value={pick} onChange={setPick} label="Name on your list" phoneOf={(m) => recordOf(trip, m.id).phone} />
        <SheetEnd>
          <PaperButton
            tone="navy"
            className="w-full"
            disabled={!listed}
            loading={busy}
            onClick={async () => {
              if (!listed) return;
              setBusy(true);
              const ok = await linkPeople(trip, docs, listed, joined);
              setBusy(false);
              if (ok) onClose();
            }}
          >
            <span className="min-w-0 truncate">{listed ? `Link to ${listed.name}` : "Pick a name"}</span>
          </PaperButton>
        </SheetEnd>
      </div>
    </Sheet>
  );
}
