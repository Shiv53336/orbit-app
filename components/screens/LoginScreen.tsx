"use client";

import { useMemo, useState, type FormEvent } from "react";
import { auth, displayNameFrom } from "@/lib/auth";
import { useMyTrips } from "@/lib/hooks";
import { slugUserId } from "@/lib/ids";
import { navigate } from "@/lib/router";
import { TRIP_THEME } from "@/lib/theme";
import { Icon, OrbitMark } from "../ui/Icon";
import { toast } from "../ui/Toast";
import { cn } from "../ui/cn";

export function LoginScreen() {
  const known = useMemo(() => auth().knownUsers(), []);
  const [value, setValue] = useState(known[0]?.email ?? known[0]?.name ?? "");
  const [busy, setBusy] = useState(false);

  const trimmed = value.trim();
  const previewTrips = useMyTrips(trimmed ? slugUserId(trimmed) : "u__nobody") ?? [];
  const name = trimmed ? displayNameFrom(trimmed) : "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const user = await auth().signIn(trimmed);
      navigate({ name: "hub" }, { replace: true });
      toast(`Welcome to Orbit, ${user.name}!`);
    } catch (err) {
      toast((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <section className="flex-1 flex flex-col justify-between p-6 safe-top overflow-y-auto bg-linear-to-b from-orbit-50 via-[#F8FAFC] to-[#F8FAFC]">
      <div className="space-y-6 pt-6">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-linear-to-br from-orbit-600 to-violetacc-600 text-white flex items-center justify-center shadow-lg shadow-orbit-600/30">
            <OrbitMark className="w-9 h-9" />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">Orbit</h1>
            <p className="text-xs font-medium text-slate-500 mt-1">Every trip, its own private world.</p>
          </div>
        </div>

        <form onSubmit={submit} className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/70 space-y-4">
          <div className="space-y-3">
            <div>
              <label htmlFor="login-name" className="block text-xs font-semibold text-slate-600 mb-1.5">
                Your Name or Email
              </label>
              <input
                id="login-name"
                type="text"
                autoComplete="username"
                autoCapitalize="words"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="Enter your name or email"
                className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-base md:text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-orbit-500/20 focus:border-orbit-600 transition"
              />
            </div>
            <button
              type="submit"
              disabled={!trimmed || busy}
              className="w-full py-3.5 rounded-2xl bg-linear-to-r from-orbit-600 to-violetacc-600 hover:from-orbit-700 hover:to-violetacc-700 active:scale-[0.98] disabled:opacity-50 text-white font-semibold text-sm shadow-md shadow-orbit-600/25 transition flex items-center justify-center gap-2"
            >
              <span className="truncate">{name ? `Continue as ${name}` : "Continue"}</span>
              <Icon name="arrowRight" className="w-4 h-4 shrink-0" strokeWidth={2.4} />
            </button>
          </div>

          {known.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-medium text-slate-400 shrink-0">On this device:</span>
              {known.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setValue(u.email ?? u.name)}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-slate-100 hover:bg-orbit-50 hover:text-orbit-700 text-[11px] font-bold text-slate-600 transition"
                >
                  {u.name}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-3">
            <div className="h-px bg-slate-200 flex-1" />
            <span className="text-[11px] font-medium text-slate-400">
              {previewTrips.length
                ? `${previewTrips.length} active orbit${previewTrips.length === 1 ? "" : "s"} ready`
                : trimmed
                  ? "New here? Create or join an orbit next"
                  : "Sign in to see your orbits"}
            </span>
            <div className="h-px bg-slate-200 flex-1" />
          </div>

          {previewTrips.length > 0 && (
            <div className="grid grid-cols-2 gap-2 text-left">
              {previewTrips.slice(0, 2).map((t) => (
                <div key={t.id} className={cn("p-2.5 rounded-2xl border", TRIP_THEME[t.theme].badge)}>
                  <p className="text-[10px] font-bold uppercase opacity-90">
                    {t.days.length} Days • {t.members.length} People
                  </p>
                  <p className="text-xs font-bold text-slate-800 truncate mt-0.5">{t.name}</p>
                </div>
              ))}
            </div>
          )}

          <p className="text-[11px] text-slate-400 leading-relaxed">No password in v0 — your data stays on this device. Firebase sign-in comes with cloud sync.</p>
        </form>
      </div>

      <p className="text-center text-[11px] text-slate-400 pt-4 pb-[env(safe-area-inset-bottom)]">Strictly isolated circles • Offline document vault</p>
    </section>
  );
}
