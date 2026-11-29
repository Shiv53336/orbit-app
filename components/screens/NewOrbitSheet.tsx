"use client";

import { useState, type FormEvent } from "react";
import { fmtTripRange, toISODate } from "@/lib/dates";
import { normalizeCode } from "@/lib/ids";
import { setOutcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { navigate } from "@/lib/router";
import { TRIP_THEME } from "@/lib/theme";
import { TRIP_THEMES, type AppUser, type Trip, type TripTheme } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";
import { gradientBtn, inputCls, labelCls } from "../ui/form";

export function NewOrbitSheet({ open, onClose, user }: { open: boolean; onClose: () => void; user: AppUser }) {
  const [code, setCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [found, setFound] = useState<Trip | null>(null);
  const [claim, setClaim] = useState<string>("new");

  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState(() => toISODate(new Date()));
  const [days, setDays] = useState("3");
  const [travelers, setTravelers] = useState("");
  const [theme, setTheme] = useState<TripTheme>("ocean");
  const [busy, setBusy] = useState(false);

  function close() {
    setFound(null);
    setJoinError(null);
    setCode("");
    onClose();
  }

  function openTrip(t: Trip) {
    close();
    navigate({ name: "trip", tripId: t.id, tab: "dashboard" });
  }

  async function lookup() {
    const c = normalizeCode(code);
    if (c === "ORB-") {
      setJoinError("Enter the invite code your group shared, e.g. ORB-GOA7K");
      return;
    }
    const t = await repo().findTripByCode(c);
    if (!t) {
      setJoinError(`No orbit with code ${c} on this device yet. Invites across phones start working once cloud sync (Firebase) is connected.`);
      return;
    }
    setJoinError(null);
    if (t.memberUserIds.includes(user.id)) {
      openTrip(t);
      toast(`Switched to ${t.name}`);
      return;
    }
    if ((t.joinRequests ?? []).some((r) => r.userId === user.id)) {
      close();
      setOutcome({ kind: "requested", tripId: t.id });
      return;
    }
    const slot = t.members.find((m) => m.userId === null && m.name.toLowerCase() === user.name.toLowerCase());
    setClaim(slot?.id ?? "new");
    setFound(t);
  }

  async function join() {
    if (!found) return;
    setBusy(true);
    try {
      if ((found.joinPolicy ?? "open") === "approval") {
        await repo().requestToJoin(found.id, user);
        close();
        setOutcome({ kind: "requested", tripId: found.id });
        return;
      }
      await repo().joinTrip(found.id, user, claim === "new" ? null : claim);
      toast(`Joined private orbit ${found.name}`);
      openTrip(found);
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    const dayCount = Math.max(1, Math.min(30, parseInt(days, 10) || 1));
    const travelerNames = travelers
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setBusy(true);
    try {
      const trip = await repo().createTrip({ name: name.trim(), startDate, dayCount, travelerNames, theme }, user);
      setName("");
      setTravelers("");
      setDays("3");
      toast(`Created private orbit “${trip.name}” • code ${trip.code}`);
      openTrip(trip);
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const openSlots = found?.members.filter((m) => m.userId === null) ?? [];
  const locked = (found?.joinPolicy ?? "open") === "approval";
  const admin = found?.members.find((m) => m.role === "owner")?.name ?? "the admin";

  return (
    <Sheet open={open} onClose={close} title={found ? `Join ${found.name}` : "New or Join Orbit"}>
      {found ? (
        <div className="space-y-4">
          <div className={cn("rounded-2xl border p-3.5", TRIP_THEME[found.theme].badge)}>
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-80">{found.code}</p>
            <p className="text-sm font-extrabold text-slate-900">{found.name}</p>
            <p className="text-xs text-slate-600">{fmtTripRange(found)}</p>
          </div>
          {locked ? (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed">
              🔒 {admin} approves each new traveler for this orbit. You&apos;ll get access once they approve your request.
            </p>
          ) : (
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-700">Which traveler are you?</p>
            {openSlots.map((m) => (
              <label
                key={m.id}
                className={cn(
                  "flex items-center gap-2.5 p-2.5 rounded-xl border transition",
                  claim === m.id ? "border-orbit-500 bg-orbit-50" : "border-slate-200 bg-white",
                )}
              >
                <input type="radio" name="claim" className="accent-orbit-600" checked={claim === m.id} onChange={() => setClaim(m.id)} />
                <Avatar member={m} />
                <span className="text-sm font-bold text-slate-800">I&apos;m {m.name}</span>
              </label>
            ))}
            <label
              className={cn(
                "flex items-center gap-2.5 p-2.5 rounded-xl border transition",
                claim === "new" ? "border-orbit-500 bg-orbit-50" : "border-slate-200 bg-white",
              )}
            >
              <input type="radio" name="claim" className="accent-orbit-600" checked={claim === "new"} onChange={() => setClaim("new")} />
              <span className="text-sm font-bold text-slate-800">Join as a new traveler ({user.name})</span>
            </label>
          </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setFound(null)} className="py-3 rounded-2xl bg-slate-100 text-slate-700 font-bold text-sm">
              Back
            </button>
            <button type="button" onClick={join} disabled={busy} className="py-3 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white font-bold text-sm disabled:opacity-50">
              {locked ? "Request Access" : "Join Orbit"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="bg-orbit-50/70 border border-orbit-100 rounded-2xl p-3.5 space-y-2.5">
            <p className="text-xs font-bold text-orbit-900">Join Existing Orbit via Invite Code</p>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                lookup();
              }}
            >
              <input
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setJoinError(null);
                }}
                placeholder="e.g., ORB-GOA7K"
                autoCapitalize="characters"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-orbit-200 text-base md:text-xs font-bold uppercase focus:outline-none focus:border-orbit-600"
              />
              <button type="submit" className="px-4 py-2 rounded-xl bg-orbit-600 hover:bg-orbit-700 text-white text-xs font-bold">
                Join
              </button>
            </form>
            {joinError && <p className="text-[11px] font-semibold text-amber-700 leading-relaxed">{joinError}</p>}
          </div>

          <div className="flex items-center gap-3">
            <div className="h-px bg-slate-200 flex-1" />
            <span className="text-[11px] font-medium text-slate-400">or create a new private orbit</span>
            <div className="h-px bg-slate-200 flex-1" />
          </div>

          <form onSubmit={create} className="space-y-3">
            <div>
              <label className={labelCls} htmlFor="new-orbit-name">
                Trip Name
              </label>
              <input id="new-orbit-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Goa Beach Weekend" className={inputCls} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls} htmlFor="new-orbit-start">
                  Start Date
                </label>
                <input id="new-orbit-start" type="date" required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls} htmlFor="new-orbit-days">
                  Days
                </label>
                <input id="new-orbit-days" type="number" inputMode="numeric" min={1} max={30} required value={days} onChange={(e) => setDays(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div>
              <label className={labelCls} htmlFor="new-orbit-members">
                Fellow travelers (comma separated)
              </label>
              <input id="new-orbit-members" value={travelers} onChange={(e) => setTravelers(e.target.value)} placeholder="e.g., Kabir, Meera" className={inputCls} />
              <p className="text-[11px] text-slate-400 mt-1">They can claim their name when they join with the invite code.</p>
            </div>
            <div>
              <span className={labelCls}>Color</span>
              <div className="flex gap-2">
                {TRIP_THEMES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-label={TRIP_THEME[t].label}
                    aria-pressed={theme === t}
                    onClick={() => setTheme(t)}
                    className={cn("w-9 h-9 rounded-xl transition", TRIP_THEME[t].swatch, theme === t ? "ring-2 ring-offset-2 ring-orbit-600" : "opacity-80")}
                  />
                ))}
              </div>
            </div>
            <button type="submit" disabled={busy || !name.trim()} className={gradientBtn}>
              Create Private Orbit
            </button>
          </form>
        </>
      )}
    </Sheet>
  );
}
