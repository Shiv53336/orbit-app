"use client";

import { useState, type FormEvent } from "react";
import { MAX_TRIP_DAYS, fmtDateRange, fmtTripRange, spanDays, tripEndISO } from "@/lib/dates";
import { newId } from "@/lib/ids";
import { resizeDays, shrinkBlocker } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { nextColor } from "@/lib/repo/local";
import { navigate } from "@/lib/router";
import { getPrefs, setPrefs } from "@/lib/storage";
import type { Member } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { DateRangeSheet } from "../ui/DateRangeSheet";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { blockUser, unblockUser, useBlocked } from "@/lib/safety";
import { ReportSheet, type ReportTarget } from "../safety/ReportSheet";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { dangerBtn, inputCls, labelCls } from "../ui/form";
import { copyInvite, shareInvite } from "./actions";
import { useTripData } from "./TripContext";

const card = "bg-warmbg rounded-2xl p-4 border border-line";
const cardTitle = "t-eyebrow text-muted";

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
  const [compression, setCompression] = useState(() => getPrefs().compression);
  const [editing, setEditing] = useState(false);
  const [memberMenu, setMemberMenu] = useState<Member | null>(null);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const blocked = useBlocked(data.user.id);

  async function removeFromTrip(m: Member) {
    if (!m.userId) return;
    const ok = await confirmAction({
      title: `Remove ${m.name} from this trip?`,
      message: `They lose access right away. Their name stays on old expenses and photos.${approvalOnly ? "" : " They can join again with the invite code unless you turn on admin approval."}`,
      confirmLabel: "Remove",
      danger: true,
    });
    if (!ok) return;
    try {
      await repo().removeMember(trip.id, m.userId);
      toast(`${m.name} was removed from ${trip.name}`);
    } catch (e) {
      toast(`Couldn't remove ${m.name}: ${(e as Error).message}`);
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
    await repo().updateTrip(trip.id, { members: [...trip.members, m] });
    setNewName("");
    toast(`Added ${name} — they can claim this slot with the invite code`);
  }

  async function removeMember(m: Member) {
    if (referenced(m.id)) {
      toast(`${m.name} has expenses, payments or photos here, so they can't be removed`);
      return;
    }
    const ok = await confirmAction({ title: `Remove ${m.name}?`, message: "They'll no longer appear in splits for this trip.", confirmLabel: "Remove", danger: true });
    if (!ok) return;
    await repo().updateTrip(trip.id, { members: trip.members.filter((x) => x.id !== m.id) });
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
    await repo().deleteTrip(trip.id);
    toast(`Deleted ${trip.name}`);
  }

  async function leaveOrbit() {
    const ok = await confirmAction({ title: `Leave ${trip.name}?`, message: "You'll lose access until someone shares the invite code again. Your expenses stay in the group's ledger.", confirmLabel: "Leave", danger: true });
    if (!ok) return;
    onClose();
    navigate({ name: "hub" }, { replace: true });
    await repo().leaveTrip(trip.id, data.user);
    toast(`Left ${trip.name}`);
  }

  const memberBadge = (m: Member) => (m.id === me.id ? "You" : m.role === "owner" ? "Owner" : m.userId ? "Joined" : "Not joined yet");

  return (
    <div className="flex-1 flex flex-col justify-between gap-4">
      <div className="space-y-4">
        <div className={cn(card, "space-y-2")}>
          <p className={cardTitle}>Invite code</p>
          <div className="flex flex-wrap items-center justify-between bg-orbit-50 px-3 py-2.5 rounded-xl border border-orbit-200 gap-2">
            <span className="t-body font-bold tracking-wider text-orbit-700 whitespace-nowrap">{trip.code}</span>
            <div className="flex gap-1.5 ml-auto">
              <button type="button" onClick={() => copyInvite(trip)} className="min-h-10 px-3.5 rounded-xl bg-orbit-600 text-white t-label font-bold">
                Copy
              </button>
              <button type="button" onClick={share} aria-label="Share invite" className="w-10 h-10 rounded-xl bg-card border border-orbit-200 text-orbit-700 flex items-center justify-center">
                <Icon name="share" className="w-4 h-4" />
              </button>
            </div>
          </div>
          {isOwner ? (
            <label className="flex items-center justify-between gap-3 pt-1">
              <span>
                <span className="block t-label text-ink">Require admin approval</span>
                <span className="block t-caption font-medium text-muted">{approvalOnly ? "You approve each person who uses the code" : "Anyone with the code joins right away"}</span>
              </span>
              <input
                type="checkbox"
                checked={approvalOnly}
                onChange={async (e) => {
                  await repo().updateTrip(trip.id, { joinPolicy: e.target.checked ? "approval" : "open" });
                  toast(e.target.checked ? "New members now need your approval" : "Invite code now joins directly");
                }}
                className="w-4 h-4 accent-orbit-600 shrink-0"
              />
            </label>
          ) : (
            approvalOnly && (
              <p className="t-caption text-terracotta-700 flex items-center gap-1.5">
                <Icon name="lock" className="w-3.5 h-3.5 shrink-0" />
                New members need {trip.members.find((m) => m.role === "owner")?.name ?? "the admin"}&apos;s approval.
              </p>
            )
          )}
        </div>

        {isOwner && requests.length > 0 && (
          <div className={cn(card, "space-y-2.5 border-gold-200 dark:border-amber-500/30")}>
            <p className={cardTitle}>Join requests ({requests.length})</p>
            {requests.map((r) => (
              <div key={r.userId} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="t-label text-ink truncate">{r.name}</p>
                  <p className="t-caption font-medium text-muted truncate">{r.email ?? "Profile on this device"}</p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await repo().removeJoinRequest(trip.id, r.userId);
                      toast(`Declined ${r.name}`);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-well hover:bg-rose-500/15 hover:text-rose-500 text-muted t-caption"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await repo().approveJoinRequest(trip.id, r.userId);
                      toast(`${r.name} can now see ${trip.name}`);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-orbit-600 hover:bg-orbit-700 text-white t-caption"
                  >
                    Approve
                  </button>
                </div>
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
                  <Avatar member={m} className="w-7 h-7 text-xs" />
                  <span className="t-label text-ink truncate">{m.name}</span>
                  {m.upiId && <span className="t-caption px-1.5 py-0.5 rounded bg-orbit-50 text-orbit-700 shrink-0" title={m.upiId}>UPI</span>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={cn("t-caption font-medium", m.userId ? "text-muted" : "text-terracotta-700")}>{m.userId && blocked.includes(m.userId) ? "Hidden by you" : memberBadge(m)}</span>
                  {m.userId && m.userId !== data.user.id && (
                    <button type="button" onClick={() => setMemberMenu(m)} aria-label={`Options for ${m.name}`} className="w-10 h-10 -my-1.5 -mr-2 rounded-full text-muted hover:text-ink flex items-center justify-center">
                      <Icon name="more" className="w-4 h-4" strokeWidth={2.6} />
                    </button>
                  )}
                  {isOwner && m.userId === null && (
                    <button type="button" onClick={() => removeMember(m)} aria-label={`Remove ${m.name}`} className="w-10 h-10 -my-1.5 -mr-2 rounded-full text-muted hover:text-rose-500 flex items-center justify-center">
                      <Icon name="x" className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <p className="t-caption font-medium text-muted pt-1">Splitting costs with someone who doesn&apos;t use Orbit? Add their name.</p>
          <form onSubmit={addMember} className="flex gap-2">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={30} placeholder="Name" aria-label="Name of someone to add" className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-well border border-control text-base md:text-xs text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-600" />
            <button type="submit" disabled={!newName.trim()} className="min-h-11 px-4 rounded-xl bg-orbit-600 disabled:opacity-40 text-white t-label">
              Add
            </button>
          </form>
        </div>

        {isOwner && (
          <div className={cn(card, "space-y-3")}>
            <div className="flex items-center justify-between">
              <p className={cardTitle}>Trip details</p>
              {!editing && (
                <button type="button" onClick={() => setEditing(true)} className="t-caption text-orbit-700">
                  Edit
                </button>
              )}
            </div>
            {editing ? <DetailsForm onDone={() => setEditing(false)} /> : <p className="t-label font-medium text-muted">{trip.name} · {fmtTripRange(trip)}</p>}
          </div>
        )}

        <div className={cn(card, "space-y-3.5")}>
          <p className={cardTitle}>Photos &amp; files</p>
          <label className="flex items-center justify-between gap-3">
            <div>
              <p className="t-label text-ink">Smaller photo uploads</p>
              <p className="t-caption font-medium text-muted">Uses less data and space. Turn off to keep original quality.</p>
            </div>
            <input
              type="checkbox"
              checked={compression}
              onChange={(e) => {
                setCompression(e.target.checked);
                setPrefs({ compression: e.target.checked });
                toast(e.target.checked ? "Photos will upload smaller" : "Photos will upload in original quality");
              }}
              className="w-5 h-5 accent-orbit-600 shrink-0"
            />
          </label>
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-line t-label">
            <span className="font-medium text-muted">Vault files</span>
            <span className="text-orbit-700 text-right">
              {docs.filter((d) => d.file).length} of {docs.length} have a file
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-2 pb-[env(safe-area-inset-bottom)]">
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
              className="w-full min-h-11 t-label font-bold text-muted underline underline-offset-2"
            >
              Report this trip
            </button>
          </>
        )}
        {trip.badge?.kind === "photo" && trip.badge.credit && (
          <a href={trip.badge.credit.url} target="_blank" rel="noopener noreferrer" className="block t-caption font-medium text-muted text-center underline-offset-2 hover:underline">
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

function DetailsForm({ onDone }: { onDone: () => void }) {
  const { trip, photos, expenses, docs } = useTripData();
  const [name, setName] = useState(trip.name);
  const [startDate, setStartDate] = useState(trip.startDate);
  const [endDate, setEndDate] = useState(() => tripEndISO(trip));
  const [picking, setPicking] = useState(false);
  const n = Math.min(MAX_TRIP_DAYS, spanDays(startDate, endDate));

  async function save(e: FormEvent) {
    e.preventDefault();
    const blocker = shrinkBlocker(trip, n, { photos, expenses, docs });
    if (blocker) {
      toast(blocker);
      return;
    }
    await repo().updateTrip(trip.id, { name: name.trim() || trip.name, startDate, days: resizeDays(trip.days, n) });
    toast("Trip details saved");
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-2.5">
      <div>
        <label className={labelCls} htmlFor="set-name">
          Trip Name
        </label>
        <input id="set-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
      </div>
      <div>
        <span className={labelCls} id="set-dates-label">
          Dates
        </span>
        <button
          type="button"
          onClick={() => setPicking(true)}
          aria-labelledby="set-dates-label set-dates-value"
          className={cn(inputCls, "min-h-11 flex items-center justify-between gap-2 text-left font-semibold")}
        >
          <span id="set-dates-value" className="flex items-center gap-2 min-w-0">
            <Icon name="calendar" className="w-4 h-4 text-orbit-600 shrink-0" strokeWidth={2} />
            <span className="truncate">{fmtDateRange(startDate, endDate, true)}</span>
          </span>
          <span className="px-2 py-0.5 rounded-full bg-gold-50 text-gold-800 t-caption font-bold shrink-0">
            {n} {n === 1 ? "day" : "days"}
          </span>
        </button>
      </div>
      <p className="t-caption font-medium text-muted">Change the trip badge from Home — tap the pencil on the trip card.</p>
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button type="button" onClick={onDone} className="py-2.5 rounded-xl bg-well text-ink t-label">
          Cancel
        </button>
        <button type="submit" className="py-2.5 rounded-xl bg-orbit-600 text-white t-label">
          Save
        </button>
      </div>
      {picking && (
        <DateRangeSheet
          start={startDate}
          end={endDate}
          title="Trip dates"
          onConfirm={(a, b) => {
            setStartDate(a);
            setEndDate(b);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </form>
  );
}
