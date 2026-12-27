"use client";

import { useState, type FormEvent } from "react";
import { fmtDateRange, fmtTripRange, tripEndISO } from "@/lib/dates";
import { fitDays, spanLabel, toDestinations, type PlaceStay } from "@/lib/destinations";
import { useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { setTripDates } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { useTripPlace } from "@/lib/usePlacePhotos";
import { OrbitEditorSheet } from "../screens/NewOrbitSheet";
import { JoinRequestActions } from "../screens/JoinRequestActions";
import { Avatar } from "../ui/Avatar";
import { Button, IconButton } from "../ui/Button";
import { DateRangeSheet } from "../ui/DateRangeSheet";
import { TextField } from "../ui/Field";
import { Icon } from "../ui/Icon";
import { InviteRow, MenuCard, MenuRow } from "../ui/MenuRow";
import { Sheet } from "../ui/Sheet";
import { SwitchRow } from "../ui/Toggle";
import { toast } from "../ui/Toast";
import { TripBadgeTile } from "../ui/TripBadge";
import { copyInvite, inviteLabel, resetInvite, shareInvite } from "./actions";
import { ShareLinkCard } from "./ShareLinkCard";
import { PlacesEditor, staysFit } from "./PlacesEditor";
import { useTripData } from "./TripContext";

const section = "t-label font-semibold text-muted mb-1.5";

/** The trip's places as editable stays, fitted to its current length */
function staysOf(destinations: { id: string; name: string; coords?: PlaceStay["coords"]; fromDay: number; toDay: number }[], days: number): PlaceStay[] {
  const list = destinations.map((d) => ({ id: d.id, name: d.name, coords: d.coords ?? null, days: Math.max(1, d.toDay - d.fromDay + 1) }));
  const fit = fitDays(
    list.map((x) => x.days),
    days,
  );
  return list.map((x, i) => ({ ...x, days: fit[i] }));
}

/**
 * Trip info, opened from the trip's name in the header: cover, name, dates, places,
 * members and invite in one place. The admin edits them here; everyone else sees them.
 */
export function TripInfoSheet({ onClose }: { onClose: () => void }) {
  const { trip, user, isOwner, photos, expenses, docs, openSettings } = useTripData();
  const online = useOnline();
  const days = trip.days.length;
  const approvalOnly = (trip.joinPolicy ?? "open") === "approval";
  const requests = trip.joinRequests ?? [];

  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(trip.name);
  const [cover, setCover] = useState(false);
  const [dates, setDates] = useState(false);

  // Places: a draft the admin saves, so half-made changes don't reach everyone's plan
  const saved = trip.destinations ?? [];
  const [stays, setStays] = useState<PlaceStay[] | null>(null);
  const namePlace = useTripPlace(trip.name, online && isOwner && saved.length < 2);
  const editingPlaces = stays !== null;
  const placesOk = !stays || staysFit(stays, days);

  async function rename(e: FormEvent) {
    e.preventDefault();
    const next = name.trim();
    if (next && next !== trip.name) {
      await repo().updateTrip(trip.id, { name: next }, trip);
      toast(`Renamed to “${next}”`);
    }
    setRenaming(false);
  }

  async function saveDates(start: string, end: string): Promise<boolean> {
    const refused = await setTripDates(trip, start, end, { photos, expenses, docs });
    if (refused) {
      toast(refused);
      return false;
    }
    toast(`Dates updated: ${fmtDateRange(start, end)}`);
    return true;
  }

  function startPlaces() {
    if (saved.length > 1) setStays(staysOf(saved, days));
    else setStays(namePlace ? [{ id: newId(), name: namePlace.title, coords: namePlace.at, days }] : []);
  }

  async function savePlaces() {
    if (!stays || !placesOk) return;
    // One place, or none, is a single-place trip again; the stops stay where they are
    await repo().updateTrip(trip.id, { destinations: stays.length > 1 ? toDestinations(stays) : [] }, trip);
    toast(stays.length > 1 ? `Saved ${stays.length} places` : "This trip is back to one place");
    setStays(null);
  }

  return (
    <>
      <Sheet open onClose={onClose} title="Trip info">
        <div className="flex items-center gap-3.5">
          <TripBadgeTile trip={trip} className="w-16 h-16 rounded-2xl" />
          <div className="min-w-0 flex-1">
            {renaming ? (
              <form onSubmit={rename} className="space-y-2">
                <TextField autoFocus label="Trip name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => (setRenaming(false), setName(trip.name))}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={!name.trim()}>
                    Save name
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex items-start gap-1">
                <p className="t-title text-ink min-w-0 flex-1 break-words pt-2.5">{trip.name}</p>
                {isOwner && <IconButton icon="pencil" label="Rename the trip" tone="plain" iconClassName="w-4 h-4" onClick={() => setRenaming(true)} />}
              </div>
            )}
            {isOwner && !renaming && (
              <button type="button" onClick={() => setCover(true)} className="min-h-11 -my-1.5 t-label font-semibold text-orbit-700 inline-flex items-center gap-1.5">
                <Icon name="image" className="w-4 h-4" strokeWidth={2.2} />
                Change cover
              </button>
            )}
          </div>
        </div>

        <MenuCard>
          {isOwner ? (
            <MenuRow icon="calendar" label="Dates" sub={fmtTripRange(trip)} onClick={() => setDates(true)} />
          ) : (
            <div className="min-h-16 px-3.5 py-3 flex items-center gap-3">
              <Icon name="calendar" className="w-5 h-5 text-orbit-600 shrink-0" strokeWidth={2} />
              <span className="t-body font-semibold text-ink">{fmtTripRange(trip)}</span>
            </div>
          )}
        </MenuCard>

        <section aria-labelledby="info-places">
          <h3 id="info-places" className={section}>
            Places
          </h3>
          {editingPlaces ? (
            <div className="space-y-3">
              <PlacesEditor stays={stays} onChange={setStays} days={days} online={online} idPrefix="info-places" />
              <p className="t-label text-muted">Removing a place keeps its stops on the plan.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => setStays(null)}>
                  Cancel
                </Button>
                <Button onClick={() => void savePlaces()} disabled={!placesOk}>
                  Save places
                </Button>
              </div>
            </div>
          ) : saved.length > 1 ? (
            <div className="space-y-2">
              <ol className="rounded-2xl border border-line bg-warmbg divide-y divide-line overflow-hidden">
                {saved.map((d, i) => (
                  <li key={d.id} className="min-h-12 px-3.5 py-2 flex items-center gap-3">
                    <span className="w-7 h-7 rounded-full bg-orbit-50 text-orbit-700 t-label font-semibold flex items-center justify-center shrink-0" aria-hidden>
                      {i + 1}
                    </span>
                    <span className="t-label font-semibold text-ink min-w-0 flex-1 truncate">{d.name}</span>
                    <span className="t-label text-muted shrink-0">{spanLabel(d.fromDay, Math.min(d.toDay, days))}</span>
                  </li>
                ))}
              </ol>
              {isOwner && (
                <Button variant="secondary" full icon="pencil" onClick={startPlaces}>
                  Edit places
                </Button>
              )}
            </div>
          ) : isOwner ? (
            <Button variant="secondary" full icon="pin" onClick={startPlaces}>
              Going to more than one place?
            </Button>
          ) : (
            <p className="t-body text-muted">One place: {trip.name}</p>
          )}
        </section>

        <section aria-labelledby="info-members">
          <h3 id="info-members" className={section}>
            Members ({trip.members.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {trip.members.map((m) => (
              <span key={m.id} className="inline-flex items-center gap-1.5 min-h-9 pl-1 pr-3 rounded-full bg-well t-label font-semibold text-ink">
                <Avatar member={m} className="w-7 h-7 t-label" />
                {m.userId === user.id ? "You" : m.name}
              </span>
            ))}
          </div>
          {isOwner && requests.length > 0 && (
            <div className="mt-3 space-y-2.5 rounded-2xl border border-gold-200 bg-gold-50 p-3">
              <p className="t-label font-semibold text-gold-800">
                {requests.length} {requests.length === 1 ? "person wants" : "people want"} to join
              </p>
              {requests.map((r) => (
                <div key={r.userId} className="space-y-1.5">
                  <p className="t-label text-ink truncate">{r.name}</p>
                  <JoinRequestActions trip={trip} userId={r.userId} name={r.name} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="info-invite" className="space-y-2">
          <h3 id="info-invite" className={section}>
            Invite
          </h3>
          <MenuCard>
            <InviteRow code={trip.code} onShare={() => void shareInvite(trip)} onCopy={() => void copyInvite(trip)} shareLabel={inviteLabel()} />
          </MenuCard>
          {isOwner && (
            <div className="rounded-2xl border border-line bg-warmbg p-3.5">
              <SwitchRow
                id="info-approval"
                title="Require admin approval"
                description={approvalOnly ? "You approve each person who uses the code" : "Anyone with the code joins right away"}
                checked={approvalOnly}
                onChange={async (on) => {
                  await repo().updateTrip(trip.id, { joinPolicy: on ? "approval" : "open" }, trip);
                  toast(on ? "New members now need your approval" : "Invite code now joins directly");
                }}
              />
            </div>
          )}
          {isOwner && (
            <Button variant="ghost" size="md" icon="link" onClick={() => void resetInvite(trip)} className="-ml-2">
              Reset invite link
            </Button>
          )}
          <ShareLinkCard trip={trip} id="info-share" />
        </section>

        <MenuCard>
          <MenuRow
            icon="settings"
            label="More settings"
            sub="Members, files, leave or delete"
            onClick={() => {
              onClose();
              openSettings();
            }}
          />
        </MenuCard>
      </Sheet>

      {cover && <OrbitEditorSheet user={user} trip={trip} photos={photos.filter((p) => p.day !== null)} onClose={() => setCover(false)} />}
      {dates && <DateRangeSheet start={trip.startDate} end={tripEndISO(trip)} title="Trip dates" onConfirm={saveDates} onClose={() => setDates(false)} />}
    </>
  );
}
