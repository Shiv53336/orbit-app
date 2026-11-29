"use client";

import { useState, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { fmtTripRange } from "@/lib/dates";
import { shareOrCopy } from "@/lib/clipboard";
import { newId } from "@/lib/ids";
import { repo } from "@/lib/repo";
import { nextColor } from "@/lib/repo/local";
import { inviteLink, navigate } from "@/lib/router";
import { getPrefs, setPrefs } from "@/lib/storage";
import { TRIP_THEME } from "@/lib/theme";
import { TRIP_THEMES, type Member, type TripTheme } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { confirmAction } from "../ui/Confirm";
import { Icon } from "../ui/Icon";
import { CloseButton, Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { dangerBtn, inputCls, labelCls } from "../ui/form";
import { copyInvite } from "./actions";
import { useTripData } from "./TripContext";

const card = "bg-white rounded-2xl p-4 border border-slate-100 shadow-sm";
const cardTitle = "text-[10px] font-bold uppercase tracking-wider text-slate-400";

export function SettingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} variant="drawer">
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

  const referenced = (id: string) =>
    expenses.some((e) => e.paidBy === id || e.splitAmong.includes(id)) || payments.some((p) => p.from === id || p.to === id) || photos.some((p) => p.uploaderMemberId === id);

  async function addMember(e: FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    if (trip.members.some((m) => m.name.toLowerCase() === name.toLowerCase())) {
      toast(`${name} is already in this orbit`);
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
    const ok = await confirmAction({ title: `Remove ${m.name}?`, message: "They'll no longer appear in splits for this orbit.", confirmLabel: "Remove", danger: true });
    if (!ok) return;
    await repo().updateTrip(trip.id, { members: trip.members.filter((x) => x.id !== m.id) });
  }

  async function share() {
    const link = inviteLink(trip.code);
    const result = await shareOrCopy({
      title: `Join ${trip.name} on Orbit`,
      text: `Join our private trip circle “${trip.name}” on Orbit — invite code ${trip.code}${link ? `\n${link}` : ""}`,
    });
    if (result === "copied") toast("Invite message copied");
    if (result === "failed") toast(`Invite code: ${trip.code}`);
  }

  async function deleteOrbit() {
    const ok = await confirmAction({
      title: `Delete ${trip.name}?`,
      message: `This permanently removes its itinerary, ${photos.length} photos, ${expenses.length} expenses and ${docs.length} documents from this device. It can't be undone.`,
      confirmLabel: "Delete Orbit",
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

  const memberBadge = (m: Member) => (m.id === me.id ? "You" : m.role === "owner" ? "Owner" : m.userId ? "Joined" : "Invited");

  return (
    <div className="flex-1 flex flex-col justify-between gap-4">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900">Orbit Settings</h3>
          <CloseButton onClick={onClose} />
        </div>

        <div className={cn(card, "space-y-2")}>
          <p className={cardTitle}>Active Orbit Invite Code</p>
          <div className="flex items-center justify-between bg-orbit-50 px-3 py-2.5 rounded-xl border border-orbit-100 gap-2">
            <span className="text-sm font-extrabold tracking-widest text-orbit-800">{trip.code}</span>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => copyInvite(trip.code)} className="px-2.5 py-1 rounded-lg bg-orbit-600 text-white text-xs font-bold">
                Copy
              </button>
              <button type="button" onClick={share} aria-label="Share invite" className="px-2 py-1 rounded-lg bg-white border border-orbit-200 text-orbit-700">
                <Icon name="share" className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {isOwner ? (
            <label className="flex items-center justify-between gap-3 pt-1">
              <span>
                <span className="block text-xs font-bold text-slate-800">Require admin approval</span>
                <span className="block text-[11px] text-slate-500">{approvalOnly ? "You approve each person who uses the code" : "Anyone with the code joins right away"}</span>
              </span>
              <input
                type="checkbox"
                checked={approvalOnly}
                onChange={async (e) => {
                  await repo().updateTrip(trip.id, { joinPolicy: e.target.checked ? "approval" : "open" });
                  toast(e.target.checked ? "New travelers now need your approval" : "Invite code now joins directly");
                }}
                className="w-4 h-4 accent-orbit-600 shrink-0"
              />
            </label>
          ) : (
            approvalOnly && <p className="text-[11px] text-amber-700">🔒 New travelers need {trip.members.find((m) => m.role === "owner")?.name ?? "the admin"}&apos;s approval.</p>
          )}
          <p className="text-[11px] text-slate-400 leading-relaxed">v0: other profiles on this device can join with it. Cross-phone invites switch on with Firebase sync.</p>
        </div>

        {isOwner && requests.length > 0 && (
          <div className={cn(card, "space-y-2.5 border-amber-200")}>
            <p className={cardTitle}>Join requests ({requests.length})</p>
            {requests.map((r) => (
              <div key={r.userId} className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">{r.name}</p>
                  <p className="text-[11px] text-slate-400 truncate">{r.email ?? "Profile on this device"}</p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await repo().removeJoinRequest(trip.id, r.userId);
                      toast(`Declined ${r.name}`);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-[11px] font-bold"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await repo().approveJoinRequest(trip.id, r.userId);
                      toast(`${r.name} can now see ${trip.name}`);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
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
            Members in {trip.name} only ({trip.members.length})
          </p>
          <div className="space-y-2">
            {trip.members.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar member={m} className="w-7 h-7 text-[11px]" />
                  <span className="text-xs font-bold text-slate-800 truncate">{m.name}</span>
                  {m.upiId && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 shrink-0" title={m.upiId}>UPI</span>}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={cn("text-[10px] font-semibold", m.userId ? "text-slate-400" : "text-amber-600")}>{memberBadge(m)}</span>
                  {isOwner && m.userId === null && (
                    <button type="button" onClick={() => removeMember(m)} aria-label={`Remove ${m.name}`} className="p-1 rounded-md text-slate-300 hover:text-rose-600">
                      <Icon name="x" className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <form onSubmit={addMember} className="flex gap-2 pt-1">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={30} placeholder="Add a traveler" className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-base md:text-xs focus:outline-none focus:border-orbit-600" />
            <button type="submit" disabled={!newName.trim()} className="px-3 py-2 rounded-xl bg-orbit-600 disabled:opacity-40 text-white text-xs font-bold">
              Add
            </button>
          </form>
        </div>

        {isOwner && (
          <div className={cn(card, "space-y-3")}>
            <div className="flex items-center justify-between">
              <p className={cardTitle}>Trip Details</p>
              {!editing && (
                <button type="button" onClick={() => setEditing(true)} className="text-[11px] font-bold text-orbit-600">
                  Edit
                </button>
              )}
            </div>
            {editing ? <DetailsForm onDone={() => setEditing(false)} /> : <p className="text-xs text-slate-600">{trip.name} • {fmtTripRange(trip)}</p>}
          </div>
        )}

        <div className={cn(card, "space-y-3.5")}>
          <p className={cardTitle}>Cost-Saver & Storage</p>
          <label className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-slate-800">On-Device Compression</p>
              <p className="text-[11px] text-slate-500">2048px JPEG (~300–600 KB/photo)</p>
            </div>
            <input
              type="checkbox"
              checked={compression}
              onChange={(e) => {
                setCompression(e.target.checked);
                setPrefs({ compression: e.target.checked });
                toast(e.target.checked ? "2048px JPEG compression ON" : "Original quality uploads ON");
              }}
              className="w-4 h-4 accent-orbit-600"
            />
          </label>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1" htmlFor="backend">
              Media Storage Backend
            </label>
            <select id="backend" defaultValue="device" className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-base md:text-xs font-semibold text-slate-700">
              <option value="device">This device (IndexedDB) — ₹0</option>
              <option disabled>Cloudflare R2 — 10 GB free (with sync)</option>
              <option disabled>Firebase Storage — 5 GB free (with sync)</option>
              <option disabled>Google Drive — 15 GB free (with sync)</option>
            </select>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
            <span className="font-semibold text-slate-600">Offline Vault Cache</span>
            <span className="font-bold text-emerald-600">
              Active • {docs.filter((d) => d.file).length}/{docs.length} with files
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
          className="w-full py-3 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white font-bold text-xs transition"
        >
          Switch Trip (My Orbits)
        </button>
        {isOwner ? (
          <button type="button" onClick={deleteOrbit} className={dangerBtn}>
            Delete this Orbit
          </button>
        ) : (
          <button type="button" onClick={leaveOrbit} className={dangerBtn}>
            Leave this Orbit
          </button>
        )}
        <button
          type="button"
          onClick={async () => {
            onClose();
            await auth().signOut();
            toast("Signed out");
          }}
          className="w-full py-3 rounded-2xl bg-white border border-slate-200 text-slate-500 hover:text-rose-600 font-bold text-xs transition"
        >
          Sign Out
        </button>
      </div>
    </div>
  );
}

function DetailsForm({ onDone }: { onDone: () => void }) {
  const { trip, photos, expenses, docs } = useTripData();
  const [name, setName] = useState(trip.name);
  const [startDate, setStartDate] = useState(trip.startDate);
  const [days, setDays] = useState(String(trip.days.length));
  const [theme, setTheme] = useState<TripTheme>(trip.theme);

  async function save(e: FormEvent) {
    e.preventDefault();
    const n = Math.max(1, Math.min(30, parseInt(days, 10) || trip.days.length));
    if (n < trip.days.length) {
      const used =
        trip.days.slice(n).some((d) => d.stops.length > 0) ||
        photos.some((p) => (p.day ?? 0) > n) ||
        expenses.some((x) => (x.day ?? 0) > n) ||
        docs.some((d) => (d.day ?? 0) > n);
      if (used) {
        toast(`Days ${n + 1}–${trip.days.length} still have stops, photos, expenses or docs — move them first`);
        return;
      }
    }
    const nextDays =
      n <= trip.days.length
        ? trip.days.slice(0, n)
        : [...trip.days, ...Array.from({ length: n - trip.days.length }, (_, i) => ({ title: `Day ${trip.days.length + i + 1} Highlights`, stops: [] }))];
    await repo().updateTrip(trip.id, { name: name.trim() || trip.name, startDate, days: nextDays, theme });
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
      <div className="grid grid-cols-[1fr_72px] gap-2">
        <div>
          <label className={labelCls} htmlFor="set-start">
            Start Date
          </label>
          <input id="set-start" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="set-days">
            Days
          </label>
          <input id="set-days" type="number" min={1} max={30} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} className={inputCls} />
        </div>
      </div>
      <div className="flex gap-2">
        {TRIP_THEMES.map((t) => (
          <button
            key={t}
            type="button"
            aria-label={TRIP_THEME[t].label}
            aria-pressed={theme === t}
            onClick={() => setTheme(t)}
            className={cn("w-8 h-8 rounded-lg", TRIP_THEME[t].swatch, theme === t ? "ring-2 ring-offset-2 ring-orbit-600" : "opacity-75")}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button type="button" onClick={onDone} className="py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
          Cancel
        </button>
        <button type="submit" className="py-2.5 rounded-xl bg-orbit-600 text-white text-xs font-bold">
          Save
        </button>
      </div>
    </form>
  );
}
