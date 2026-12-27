"use client";

import { useState, type FormEvent } from "react";
import { canEditPlan } from "@/lib/agency";
import { NAME_MAX } from "@/lib/names";
import { fmtTripRange } from "@/lib/dates";
import { newId } from "@/lib/ids";
import { clearShared, stopSharingOn } from "@/lib/location/leaving";
import { repo } from "@/lib/repo";
import { nextColor } from "@/lib/repo/local";
import { navigate } from "@/lib/router";
import { patchTripUI } from "@/lib/ui-state";
import type { Member } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { buttonCls } from "../ui/Button";
import { Button } from "../ui/Button";
import { InviteRow, MenuRow } from "../ui/MenuRow";
import { openUnlock } from "@/lib/paywall";
import { tripHasPro } from "@/lib/plans";
import { albumLine } from "./photos/AlbumStatus";
import { removeTraveller } from "../agency/removal";
import { JoinRequestActions } from "../screens/JoinRequestActions";
import { SwitchRow } from "../ui/Toggle";
import { blockUser, unblockUser, useBlocked } from "@/lib/safety";
import { ReportSheet, type ReportTarget } from "../safety/ReportSheet";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { cn } from "../ui/cn";
import { dangerBtn } from "../ui/form";
import { copyInvite, inviteLabel, resetInvite, shareInvite } from "./actions";
import { ShareLinkCard } from "./ShareLinkCard";
import { useTripData } from "./TripContext";

const card = "bg-warmbg rounded-2xl p-4 border border-line";
const cardTitle = "t-label font-semibold text-muted";

export function SettingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Trip settings">
      {open && <SettingsBody onClose={onClose} />}
    </Sheet>
  );
}

function SettingsBody({ onClose }: { onClose: () => void }) {
  const data = useTripData();
  const { trip, me, isOwner, photos, expenses, payments, docs } = data;
  const approvalOnly = (trip.joinPolicy ?? "open") === "approval";
  const requests = trip.joinRequests ?? [];
  const [newName, setNewName] = useState("");
  const [memberMenu, setMemberMenu] = useState<Member | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const blocked = useBlocked(data.user.id);

  async function removeFromTrip(m: Member) {
    if (!m.userId) return;
    // On an agency's list the name itself is counted: at roll call, in payments and rooms
    if (trip.agency) return void (await removeTraveller(data, m));
    const ok = await confirmAction({
      title: `Remove ${m.name} from this trip?`,
      message: "They lose access right away. Their name stays on old expenses and photos.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await repo().removeMember(trip.id, m.userId);
      toast(`${m.name} was removed from ${trip.name}`);
      // They still have the old link, which would let them straight back in
      if (!approvalOnly) await resetInvite(trip, { title: "Reset the invite link too?", message: `${m.name} can join again with the old one. People already on the trip stay.` });
    } catch (e) {
      toastError(`Couldn't remove ${m.name}: ${(e as Error).message}`);
    }
  }

  const referenced = (id: string) =>
    expenses.some((e) => e.paidBy === id || e.splitAmong.includes(id)) || payments.some((p) => p.from === id || p.to === id) || photos.some((p) => p.uploaderMemberId === id);

  async function addMember(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (trip.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      toast(`${name} is already in this trip`);
      return;
    }
    const m: Member = { id: newId(), name, color: nextColor(trip.members), userId: null, role: "member" };
    await repo().updateTrip(trip.id, { members: [...trip.members, m] }, trip);
    setNewName("");
    toast(`Added ${name} — they can claim this slot with the invite code`);
  }

  async function removeMember(m: Member) {
    if (trip.agency) return void (await removeTraveller(data, m));
    if (referenced(m.id)) {
      toast(`${m.name} has expenses, payments or photos here, so they can't be removed`);
      return;
    }
    const ok = await confirmAction({ title: `Remove ${m.name}?`, message: "They'll no longer appear in splits for this trip.", confirmLabel: "Remove", danger: true });
    if (!ok) return;
    await repo().updateTrip(trip.id, { members: trip.members.filter((x) => x.id !== m.id) }, trip);
  }

  const share = () => shareInvite(trip);

  async function deleteOrbit() {
    const ok = await confirmAction({
      title: `Delete ${trip.name}?`,
      message: `This deletes the plan, ${photos.length} photos, ${expenses.length} expenses and ${docs.length} documents for everyone on the trip. It can't be undone.`,
      confirmLabel: "Delete trip",
      danger: true,
    });
    if (!ok) return;
    onClose();
    navigate({ name: "hub" }, { replace: true });
    try {
      await clearShared(trip.id, data.user.id);
      await repo().deleteTrip(trip.id);
      toast(`Deleted ${trip.name}`);
    } catch (e) {
      toastError(`Couldn't delete ${trip.name}: ${(e as Error).message}`);
    }
  }

  async function leaveOrbit() {
    const ok = await confirmAction({ title: `Leave ${trip.name}?`, message: "You'll lose access until someone shares the invite code again. Your expenses stay with the group.", confirmLabel: "Leave", danger: true });
    if (!ok) return;
    onClose();
    navigate({ name: "hub" }, { replace: true });
    try {
      await stopSharingOn(trip.id, data.user.id);
      await repo().leaveTrip(trip.id, data.user);
      toast(`Left ${trip.name}`);
    } catch (e) {
      toastError(`Couldn't leave ${trip.name}: ${(e as Error).message}`);
    }
  }

  const memberBadge = (m: Member) => (m.id === me.id ? "You" : m.role === "owner" ? "Owner" : m.userId ? "Joined" : "Not joined yet");

  return (
    <div className="flex-1 flex flex-col justify-between gap-4">
      <div className="space-y-4">
        {!tripHasPro(trip) && (
          <div className={cn(card, "space-y-2")}>
            <p className={cardTitle}>Plan</p>
            <div className="-mx-1 bg-card rounded-2xl border border-line overflow-hidden">
              <MenuRow icon="sparkles" tone="gold" label={trip.plan === "pro" ? "Pro has ended" : "Free trip"} sub="Unlock it for the whole group: more photos, AI import, HD video" onClick={() => openUnlock(trip.id, "menu")} />
            </div>
          </div>
        )}
        <div className={cn(card, "space-y-2")}>
          <p className={cardTitle}>Invite</p>
          <div className="-mx-1 bg-card rounded-2xl border border-line overflow-hidden">
            <InviteRow code={trip.code} onShare={() => void share()} onCopy={() => void copyInvite(trip)} shareLabel={inviteLabel()} />
          </div>
          {isOwner && (
            <Button variant="ghost" size="md" icon="link" onClick={() => void resetInvite(trip)} className="-ml-2">
              Reset invite link
            </Button>
          )}
          {isOwner ? (
            <div className="pt-1">
              <SwitchRow
                id="set-approval"
                title="Require admin approval"
                description={approvalOnly ? "You approve each person who uses the code" : "Anyone with the code joins right away"}
                checked={approvalOnly}
                onChange={async (on) => {
                  await repo().updateTrip(trip.id, { joinPolicy: on ? "approval" : "open" }, trip);
                  toast(on ? "New members now need your approval" : "Invite code now joins directly");
                }}
              />
            </div>
          ) : (
            approvalOnly && (
              <p className="t-label text-gold-800 flex items-center gap-1.5">
                <Icon name="lock" className="w-3.5 h-3.5 shrink-0" />
                New members need {trip.members.find((m) => m.role === "owner")?.name ?? "the admin"}&apos;s approval.
              </p>
            )
          )}
          <ShareLinkCard trip={trip} id="set-share" />
        </div>

        {isOwner && requests.length > 0 && (
          <div className={cn(card, "space-y-2.5 border-gold-200")}>
            <p className={cardTitle}>Join requests ({requests.length})</p>
            {requests.map((r) => (
              <div key={r.userId} className="space-y-1.5">
                <div className="min-w-0">
                  <p className="t-label text-ink truncate">{r.name}</p>
                  <p className="t-label text-muted truncate">{r.email ?? "Profile on this device"}</p>
                </div>
                <JoinRequestActions trip={trip} userId={r.userId} name={r.name} />
              </div>
            ))}
          </div>
        )}

        <div className={cn(card, "space-y-2.5")}>
          <p className={cardTitle}>
            Members ({trip.members.length})
          </p>
          <div className="space-y-2">
            {trip.members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar member={m} className="w-7 h-7 t-label" />
                  <span className="t-label text-ink truncate">{m.name}</span>
                  {m.upiId && <span className="t-label px-1.5 py-0.5 rounded bg-orbit-50 text-orbit-700 shrink-0" title={m.upiId}>UPI</span>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={cn("t-label", m.userId ? "text-muted" : "text-gold-800")}>{m.userId && blocked.includes(m.userId) ? "Hidden by you" : memberBadge(m)}</span>
                  {m.userId && m.userId !== data.user.id && (
                    <button type="button" onClick={() => setMemberMenu(m)} aria-label={`Options for ${m.name}`} className="w-11 h-11 -my-2 -mr-2.5 rounded-full text-muted hover:text-ink flex items-center justify-center">
                      <Icon name="more" className="w-4 h-4" strokeWidth={2.6} />
                    </button>
                  )}
                  {isOwner && m.userId === null && (
                    <button type="button" onClick={() => removeMember(m)} aria-label={`Remove ${m.name}`} className="w-11 h-11 -my-2 -mr-2.5 rounded-full text-muted hover:text-danger flex items-center justify-center">
                      <Icon name="x" className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {/* An agency's list is kept by the people who run the trip; the server refuses anyone else's change to it */}
          {canEditPlan(trip, data.user.id) && (
            <>
              <p className="t-label text-muted pt-1">Splitting costs with someone who doesn&apos;t use Orbit? Add their name.</p>
              <form onSubmit={addMember} className="flex gap-2">
                <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={NAME_MAX} placeholder="Name" aria-label="Name of someone to add" className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-well border border-control text-base text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-600" />
                <button type="submit" disabled={!newName.trim()} className={buttonCls({ variant: "primary", size: "md" })}>
                  Add
                </button>
              </form>
            </>
          )}
        </div>

        {isOwner && (
          <div className={cn(card, "space-y-2")}>
            <p className={cardTitle}>Trip details</p>
            {/* One place to change these: Trip info */}
            <div className="-mx-1 bg-card rounded-2xl border border-line overflow-hidden">
              <MenuRow
                icon="calendar"
                label="Name, dates and cover"
                sub={`${trip.name} · ${fmtTripRange(trip)}`}
                onClick={() => {
                  onClose();
                  patchTripUI(trip.id, { infoOpen: true });
                }}
              />
            </div>
          </div>
        )}

        <div className={cn(card, "space-y-3.5")}>
          <p className={cardTitle}>Photos &amp; files</p>
          <div className="flex items-center justify-between gap-3 t-label">
            <span className="font-medium text-muted">Shared photos</span>
            <span className="text-orbit-700 text-right">{albumLine(trip, photos.length)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-line t-label">
            <span className="font-medium text-muted">Vault files</span>
            <span className="text-orbit-700 text-right">
              {docs.filter((d) => d.file).length} of {docs.length} have a file
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-2 pb-[var(--safe-b)]">
        <button
          type="button"
          onClick={() => {
            onClose();
            navigate({ name: "hub" });
          }}
          className="w-full min-h-12 rounded-2xl bg-warmbg border border-line hover:bg-well text-ink t-body font-semibold transition"
        >
          Back to Home
        </button>
        {isOwner ? (
          <button type="button" onClick={deleteOrbit} className={dangerBtn}>
            Delete this trip
          </button>
        ) : (
          <>
            <button type="button" onClick={leaveOrbit} className={dangerBtn}>
              Leave this trip
            </button>
            <button
              type="button"
              onClick={() => {
                const owner = trip.members.find((m) => m.role === "owner");
                setReport({ kind: "trip", tripId: trip.id, targetId: "", targetUserId: owner?.userId ?? null, targetName: owner?.name, summary: trip.name, title: "Report this trip" });
              }}
              className="w-full min-h-11 t-label font-semibold text-muted underline underline-offset-2"
            >
              Report this trip
            </button>
          </>
        )}
        {trip.badge?.kind === "photo" && trip.badge.credit && (
          <a href={trip.badge.credit.url} target="_blank" rel="noopener noreferrer" className="block t-label text-muted text-center underline-offset-2 hover:underline">
            Cover photo. {trip.badge.credit.text}
          </a>
        )}
      </div>

      {memberMenu && (
        <Sheet open onClose={() => setMemberMenu(null)} title={memberMenu.name}>
          <div className="-mx-1 pb-1">
            {[
              {
                label: `Report ${memberMenu.name}`,
                icon: "flag",
                run: () => setReport({ kind: "member", tripId: trip.id, targetId: memberMenu.userId!, targetUserId: memberMenu.userId, targetName: memberMenu.name, summary: memberMenu.name, title: `Report ${memberMenu.name}` }),
              },
              blocked.includes(memberMenu.userId!)
                ? { label: `Show ${memberMenu.name}'s photos and files again`, icon: "image", run: () => (unblockUser(data.user.id, memberMenu.userId!), toast(`${memberMenu.name}'s photos and files are back`)) }
                : { label: `Hide ${memberMenu.name}'s photos and files`, icon: "lock", run: () => (blockUser(data.user.id, memberMenu.userId!), toast(`You won't see ${memberMenu.name}'s photos and files`)) },
              ...(isOwner ? [{ label: "Remove from this trip", icon: "trash", run: () => void removeFromTrip(memberMenu) }] : []),
            ].map((it) => (
              <button
                key={it.label}
                type="button"
                onClick={() => {
                  setMemberMenu(null);
                  it.run();
                }}
                className="w-full min-h-12 px-2 rounded-2xl flex items-center gap-3 text-left text-ink t-body font-semibold hover:bg-well transition"
              >
                <span className="w-10 h-10 rounded-xl bg-well text-ink flex items-center justify-center shrink-0">
                  <Icon name={it.icon} className="w-5 h-5" strokeWidth={1.9} />
                </span>
                <span className="flex-1">{it.label}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {report && <ReportSheet target={report} onClose={() => setReport(null)} />}
    </div>
  );
}
