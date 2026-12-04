"use client";

import { useEffect, useState, type FormEvent } from "react";
import { addDays, diffDays, fmtTripRange, parseISODate, toISODate } from "@/lib/dates";
import { forgetBlobUrl } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { COVER_PRESETS, renderCoverPreset, type CoverPreset } from "@/lib/cover-presets";
import { squareCover } from "@/lib/image";
import { defaultBadge } from "@/lib/migrate";
import { formatBytes } from "@/lib/money";
import { setOutcome } from "@/lib/onboarding";
import { repo } from "@/lib/repo";
import { codeFromInput, navigate } from "@/lib/router";
import { BADGE_COLOR_CLASS } from "@/lib/theme";
import { BADGE_COLORS, BADGE_ICONS, type AppUser, type BadgeColor, type BadgeIcon, type Photo, type Trip, type TripBadge, type TripTheme } from "@/lib/types";
import { Avatar } from "../ui/Avatar";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { BADGE_ICON_META, BadgeGlyph, BadgeTile } from "../ui/TripBadge";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";

const COLOR_THEME: Record<BadgeColor, TripTheme> = { indigo: "orbit", amber: "sunset", emerald: "forest", sky: "ocean", rose: "blossom", violet: "orbit" };

function Thumb({ photo, onPick, active }: { photo: Photo; onPick: (blob: Blob) => void; active: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let u: string | null = null;
    repo()
      .getBlob(photo.thumbKey)
      .then((b) => {
        if (!alive || !b) return;
        u = URL.createObjectURL(b);
        setUrl(u);
      });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [photo.thumbKey]);
  return (
    <button
      type="button"
      onClick={async () => {
        const b = await repo().getBlob(photo.blobKey);
        if (b) onPick(b);
      }}
      aria-label={`Use ${photo.caption || photo.fileName} as the badge`}
      className={cn("relative h-16 rounded-xl overflow-hidden border-2 transition bg-slate-100", active ? "border-indigo-600 ring-2 ring-indigo-500/30" : "border-transparent")}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" className="w-full h-full object-cover" />}
    </button>
  );
}

/**
 * Screen 2 "Create New Orbit" / "Edit Badge": name + dates, and a badge that's
 * either a vector icon on a colour or a 256×256 photo compressed on the device.
 */
export function OrbitEditorSheet({ user, trip, photos = [], onClose }: { user: AppUser; trip?: Trip; photos?: Photo[]; onClose: () => void }) {
  const editing = !!trip;
  const current = trip ? trip.badge ?? defaultBadge(trip.theme) : null;
  const currentPhoto = current?.kind === "photo" ? current : null;
  const [name, setName] = useState("");
  const [start, setStart] = useState(() => toISODate(addDays(new Date(), 7)));
  const [end, setEnd] = useState(() => toISODate(addDays(new Date(), 10)));
  const [travelers, setTravelers] = useState("");
  const [tab, setTab] = useState<"icon" | "photo">(currentPhoto ? "photo" : "icon");
  const [icon, setIcon] = useState<BadgeIcon>(current?.kind === "icon" ? current.icon : "compass");
  const [color, setColor] = useState<BadgeColor>(current?.kind === "icon" ? current.color : "indigo");
  const [cover, setCover] = useState<{ blob: Blob; url: string; source: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(
    () => () => {
      if (cover) URL.revokeObjectURL(cover.url);
    },
    [cover],
  );

  const span = diffDays(parseISODate(end), parseISODate(start)) + 1;
  const datesOk = span >= 1;
  const days = Math.max(1, Math.min(30, span));
  const keepPhoto = tab === "photo" && !cover && !!currentPhoto;
  const previewBadge: TripBadge =
    tab === "photo" && cover ? { kind: "photo", blobKey: "", bytes: cover.blob.size } : keepPhoto && currentPhoto ? currentPhoto : { kind: "icon", icon, color };

  async function pickPhoto(file: Blob, source: string) {
    try {
      const blob = await squareCover(file);
      setCover({ blob, url: URL.createObjectURL(blob), source });
      setTab("photo");
    } catch {
      toast("Couldn't read that image");
    }
  }

  async function pickPreset(p: CoverPreset) {
    try {
      const blob = await renderCoverPreset(p);
      setCover({ blob, url: URL.createObjectURL(blob), source: p.id });
    } catch {
      toast("Couldn't draw that cover");
    }
  }

  async function storeCover(): Promise<TripBadge | null> {
    if (!cover) return null;
    const blobKey = `badge-${newId()}`;
    await repo().putBlob(blobKey, cover.blob);
    return { kind: "photo", blobKey, bytes: cover.blob.size };
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (trip) {
        let badge: TripBadge = { kind: "icon", icon, color };
        if (tab === "photo") badge = (await storeCover()) ?? currentPhoto ?? badge;
        if (currentPhoto && (badge.kind !== "photo" || badge.blobKey !== currentPhoto.blobKey)) {
          await repo().deleteBlob(currentPhoto.blobKey);
          forgetBlobUrl(currentPhoto.blobKey);
        }
        await repo().updateTrip(trip.id, { badge, ...(badge.kind === "icon" ? { theme: COLOR_THEME[badge.color] } : {}) });
        toast("Trip badge updated ✓");
        onClose();
        return;
      }
      if (!datesOk) {
        toast("End date is before the start date");
        return;
      }
      const travelerNames = travelers
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const photoBadge = tab === "photo" ? await storeCover() : null;
      const created = await repo().createTrip(
        { name: name.trim(), startDate: start, dayCount: days, travelerNames, theme: COLOR_THEME[color], badge: photoBadge ?? { kind: "icon", icon, color } },
        user,
      );
      toast(`Created “${created.name}” • invite code ${created.code}`);
      onClose();
      navigate({ name: "trip", tripId: created.id, tab: "itinerary" });
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = !busy && (editing || (!!name.trim() && datesOk)) && !(tab === "photo" && !cover && !keepPhoto);
  const coverBytes = cover ? cover.blob.size : keepPhoto ? currentPhoto?.bytes ?? 0 : 0;

  return (
    <Sheet
      open
      onClose={onClose}
      title={trip ? `Edit Badge • ${trip.name}` : "Create New Orbit"}
      footer={
        <button type="submit" form="orbit-form" disabled={!canSubmit} className={primaryBtn}>
          {busy ? "Saving…" : editing ? "Save Badge" : "Create Orbit"}
        </button>
      }
    >
      <form id="orbit-form" onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-3">
          <BadgeTile badge={previewBadge} previewUrl={tab === "photo" ? cover?.url : null} />
          {trip ? (
            <p className="text-xs text-slate-500 leading-relaxed">Shown on the My Orbits card for everyone in {trip.name}.</p>
          ) : (
            <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Coorg Roadtrip" aria-label="Trip name" className={cn(inputCls, "flex-1 min-w-0 font-semibold")} />
          )}
        </div>

        {!editing && (
          <>
            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className={cn(labelCls, "font-bold")} htmlFor="orb-start">
                    Start Date
                  </label>
                  <input
                    id="orb-start"
                    type="date"
                    required
                    value={start}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v && diffDays(parseISODate(end), parseISODate(v)) < 0) setEnd(v);
                      setStart(v);
                    }}
                    className={cn(inputCls, "px-3 font-semibold")}
                  />
                </div>
                <div>
                  <label className={cn(labelCls, "font-bold")} htmlFor="orb-end">
                    End Date
                  </label>
                  <input id="orb-end" type="date" required min={start} value={end} onChange={(e) => setEnd(e.target.value)} className={cn(inputCls, "px-3 font-semibold")} />
                </div>
              </div>
              <p className={cn("text-[11px] font-semibold pl-0.5", datesOk ? "text-indigo-600" : "text-rose-600")}>
                {datesOk ? `${fmtTripRange({ startDate: start, days: Array.from({ length: days }, () => ({ title: "", stops: [] })) })}${span > 30 ? " (30 days max)" : ""}` : "End date is before the start date"}
              </p>
            </div>
            <div>
              <label className={cn(labelCls, "font-bold")} htmlFor="orb-travelers">
                Fellow travelers (optional, comma separated)
              </label>
              <input id="orb-travelers" value={travelers} onChange={(e) => setTravelers(e.target.value)} placeholder="e.g., Aarav, Rohan, Priya" className={inputCls} />
              <p className="text-[11px] text-slate-400 mt-1 leading-snug">They can be in expense splits now and claim their name when they join.</p>
            </div>
          </>
        )}

        <div className="bg-slate-50/90 rounded-2xl p-3 border border-slate-200/80 space-y-3">
          <div className="grid grid-cols-2 bg-slate-200/70 p-0.5 rounded-xl text-xs font-bold">
            {(["icon", "photo"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} aria-pressed={tab === t} className={cn("py-1.5 rounded-lg transition", tab === t ? "bg-white text-indigo-600 shadow-xs" : "text-slate-500")}>
                {t === "icon" ? "Vector Icon" : "Upload Photo"}
              </button>
            ))}
          </div>
          {tab === "icon" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-2">
                {BADGE_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    aria-pressed={icon === ic}
                    className={cn("py-2 px-1 rounded-xl border flex flex-col items-center gap-1 transition", icon === ic ? BADGE_COLOR_CLASS[color].pick : "bg-white border-slate-200/80 text-slate-500 hover:border-slate-300")}
                  >
                    <BadgeGlyph icon={ic} className="w-5 h-5" />
                    <span className="text-[10px] font-bold leading-none">{BADGE_ICON_META[ic].label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/70">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Accent Color</span>
                <div className="flex items-center gap-3">
                  {BADGE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-label={c}
                      aria-pressed={color === c}
                      className={cn("w-7 h-7 rounded-full transition", BADGE_COLOR_CLASS[c].dot, color === c ? cn("ring-2 ring-offset-2 scale-105", BADGE_COLOR_CLASS[c].ring) : "opacity-90 hover:opacity-100")}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block w-full py-3 px-3 rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/60 text-center hover:bg-indigo-50 cursor-pointer transition">
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void pickPhoto(f, "device");
                  }}
                />
                <span className="block text-xs font-bold text-indigo-600">+ Choose Cover Photo</span>
                <span className="block text-[10px] text-slate-500 mt-0.5">Auto-cropped square • Offline cached</span>
              </label>

              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Quick Presets</span>
                <span className={cn("px-2 py-0.5 rounded-md text-[10px] font-bold", coverBytes ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500")}>
                  256×256{coverBytes ? ` • ${formatBytes(coverBytes)}` : ""}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {COVER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pickPreset(p)}
                    aria-pressed={cover?.source === p.id}
                    aria-label={`${p.label} cover`}
                    className={cn("h-14 rounded-xl flex flex-col items-center justify-center gap-0.5 border-2 transition", p.css, cover?.source === p.id ? "border-indigo-600 ring-2 ring-indigo-500/30" : "border-transparent")}
                  >
                    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      {p.paths.map((d) => (
                        <path key={d} d={d} />
                      ))}
                    </svg>
                    <span className="text-[9px] font-bold text-white/95">{p.label}</span>
                  </button>
                ))}
              </div>

              {photos.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">From this trip&apos;s photos</p>
                  <div className="grid grid-cols-3 gap-2">
                    {photos.slice(0, 6).map((p) => (
                      <Thumb key={p.id} photo={p} active={cover?.source === p.id} onPick={(b) => pickPhoto(b, p.id)} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </form>
    </Sheet>
  );
}

/** Join by invite code or a pasted WhatsApp invite link. */
export function JoinOrbitSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Trip | null>(null);
  const [claim, setClaim] = useState("new");
  const [busy, setBusy] = useState(false);

  function openTrip(t: Trip) {
    onClose();
    navigate({ name: "trip", tripId: t.id, tab: "itinerary" });
  }

  async function lookup(input = code) {
    if (input.trim().length < 3) {
      setError("Enter the invite code your group shared, or paste the WhatsApp invite link");
      return;
    }
    const c = codeFromInput(input);
    const t = await repo().findTripByCode(c);
    if (!t) {
      setError(`No orbit with code ${c} on this device yet. Invites across phones start working once cloud sync (Firebase) is connected.`);
      return;
    }
    setError(null);
    if (t.memberUserIds.includes(user.id)) {
      openTrip(t);
      toast(`Switched to ${t.name}`);
      return;
    }
    if ((t.joinRequests ?? []).some((r) => r.userId === user.id)) {
      onClose();
      setOutcome({ kind: "requested", tripId: t.id });
      return;
    }
    const slot = t.members.find((m) => m.userId === null && m.name.toLowerCase() === user.name.toLowerCase());
    setClaim(slot?.id ?? "new");
    setFound(t);
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast("Clipboard is empty");
        return;
      }
      setCode(text.trim());
      await lookup(text);
    } catch {
      toast("Paste into the box (long-press → Paste)");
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
      toast(`Joined ${found.name} ✓`);
      openTrip(found);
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
    <Sheet open onClose={onClose} title={found ? `Join ${found.name}` : "Join an Orbit"}>
      {found ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700/80">{found.code}</p>
            <p className="text-sm font-extrabold text-slate-900">{found.name}</p>
            <p className="text-xs text-slate-600">
              {fmtTripRange(found)} • Admin: {admin}
            </p>
          </div>
          {locked ? (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed">🔒 {admin} approves each new traveler for this orbit. You&apos;ll get access once they approve your request.</p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">Which traveler are you?</p>
              {openSlots.map((m) => (
                <label key={m.id} className={cn("flex items-center gap-2.5 p-2.5 rounded-xl border transition", claim === m.id ? "border-indigo-500 bg-indigo-50" : "border-slate-200 bg-white")}>
                  <input type="radio" name="claim" className="accent-indigo-600" checked={claim === m.id} onChange={() => setClaim(m.id)} />
                  <Avatar member={m} />
                  <span className="text-sm font-bold text-slate-800">I&apos;m {m.name}</span>
                </label>
              ))}
              <label className={cn("flex items-center gap-2.5 p-2.5 rounded-xl border transition", claim === "new" ? "border-indigo-500 bg-indigo-50" : "border-slate-200 bg-white")}>
                <input type="radio" name="claim" className="accent-indigo-600" checked={claim === "new"} onChange={() => setClaim("new")} />
                <span className="text-sm font-bold text-slate-800">Join as a new traveler ({user.name})</span>
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setFound(null)} className="py-3 rounded-2xl bg-slate-100 text-slate-700 font-bold text-sm">
              Back
            </button>
            <button type="button" onClick={join} disabled={busy} className="py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm disabled:opacity-50">
              {locked ? "Request Access" : "Join Orbit"}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void lookup();
          }}
        >
          <input
            autoFocus
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
            placeholder="Enter invite code or paste WhatsApp link"
            aria-label="Invite code or link"
            autoCapitalize="characters"
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-base md:text-xs font-bold text-slate-900 focus:outline-none focus:border-indigo-500"
          />
          {error && <p className="text-[11px] font-semibold text-amber-700 leading-relaxed">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="submit" className="py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition">
              Join Orbit
            </button>
            <button type="button" onClick={paste} className="py-3 rounded-2xl bg-slate-100 text-slate-800 text-xs font-bold transition">
              Paste Link
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
