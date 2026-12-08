"use client";

import { useEffect, useState } from "react";
import { normalizeCode } from "@/lib/ids";
import { APP_ID, PLAY_STORE_URL } from "@/lib/legal";
import { codeFromLink } from "@/lib/router";
import { OrbitLogo } from "../ui/Icon";

const primary =
  "flex items-center justify-center w-full min-h-12 py-3.5 px-4 rounded-2xl bg-orbit-600 hover:bg-primary-hover active:scale-[0.98] text-white text-sm font-extrabold shadow-lg shadow-orbit-600/25 transition no-underline";
const secondary =
  "flex items-center justify-center w-full min-h-12 py-3 px-4 rounded-2xl bg-card hover:bg-well border border-line text-ink text-sm font-bold transition no-underline";

/** The code from /join/ORB-X (Hosting), /join?code=ORB-X or /join#ORB-X. */
function readCode(): string | null {
  const { pathname, search, hash } = window.location;
  const fromPath = codeFromLink(pathname);
  if (fromPath) return fromPath;
  const raw = new URLSearchParams(search).get("code") ?? decodeURIComponent(hash.replace(/^#/, ""));
  return /^ORB-?[A-Z0-9]{2,12}$/i.test(raw.trim()) ? normalizeCode(raw) : null;
}

/**
 * Where an invite link lands when the Android app doesn't open it directly
 * (not installed, link not verified yet, iPhone or computer). Android hands
 * over to the app or Google Play; iPhones and computers can join on the web
 * (the same app, served at the site's root).
 * "Open in Orbit" is an intent:// link to the app; Chrome sends people to the
 * Play Store instead when Orbit isn't installed.
 */
export function JoinLanding() {
  const [state, setState] = useState<{ code: string | null; android: boolean } | null>(null);

  useEffect(() => {
    setState({ code: readCode(), android: /Android/i.test(navigator.userAgent) });
  }, []);

  const code = state?.code ?? null;
  const webJoin = code ? `/#join-${code}` : "/";
  const openInApp = code ? `intent://join/${code}#Intent;scheme=${APP_ID};package=${APP_ID};S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end` : PLAY_STORE_URL;

  return (
    <main className="min-h-dvh bg-warmbg text-ink">
      <div className="max-w-md mx-auto px-5 pt-12 pb-10 flex flex-col">
        <OrbitLogo />
        <p className="mt-7 t-label font-bold text-muted">Trip invite</p>
        <h1 className="mt-1 text-[28px] leading-tight font-extrabold tracking-tight">You&apos;re invited to a trip on Orbit</h1>
        <p className="mt-3 t-body text-ink/80 leading-relaxed">
          Orbit keeps a trip&apos;s plan, photos, expenses and tickets in one private circle, shared only with the people on the trip.
        </p>

        {state && !code && (
          <div className="mt-8 rounded-3xl bg-card border border-line p-5 space-y-3">
            <p className="t-body font-semibold">This invite link is incomplete.</p>
            <p className="t-caption text-muted leading-relaxed">Ask the person who invited you to share it again, or open Orbit and enter their invite code under Join.</p>
            <a href={PLAY_STORE_URL} className={secondary}>
              Get Orbit on Google Play
            </a>
          </div>
        )}

        {code && state && (
          <>
            <div className="mt-8 rounded-3xl bg-card border border-line p-5">
              <p className="t-caption font-semibold text-muted">Invite code</p>
              <p className="mt-1 text-2xl font-extrabold tracking-wider">{code}</p>
            </div>

            <div className="mt-6 space-y-2.5">
              {state.android ? (
                <a href={openInApp} className={primary}>
                  Open in Orbit
                </a>
              ) : (
                <>
                  <a href={webJoin} className={primary}>
                    Join on the web
                  </a>
                  <a href={PLAY_STORE_URL} className={secondary}>
                    Get Orbit for Android
                  </a>
                </>
              )}
            </div>

            <p className="mt-5 t-caption text-muted leading-relaxed">
              {state.android
                ? "No Orbit yet? “Open in Orbit” takes you to Google Play. After installing, tap the invite link again, or enter the code under Join."
                : "On an iPhone or computer, join on the web with your Google account. On Android, open this link on your phone to use the app."}
            </p>
          </>
        )}
      </div>
    </main>
  );
}
