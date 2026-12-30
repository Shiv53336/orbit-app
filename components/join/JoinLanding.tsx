"use client";

import { useEffect, useState } from "react";
import { emailLinkEnabled } from "@/lib/authEmail";
import { normalizeCode } from "@/lib/ids";
import type { InvitePeek } from "@/lib/invites";
import { peekInvite } from "@/lib/peek";
import { playStoreInvite } from "@/lib/installInvite";
import { APP_ID, PLAY_STORE_URL } from "@/lib/legal";
import { codeFromLink } from "@/lib/router";
import { paperBtn } from "../paper";
import { OrbitLogo } from "../ui/Icon";
import { InvitePreview } from "./InvitePreview";

const primary = paperBtn("navy", "w-full no-underline");
const secondary = paperBtn("line", "w-full no-underline");
/** How to sign in on the web: a link by email as well, once that is switched on (docs/EMAIL_SIGN_IN.md) */
const SIGN_IN_WITH = emailLinkEnabled() ? "Sign in with Google, or with a link we send to your email." : "You only need a Google account.";
const IN_THE_BROWSER = emailLinkEnabled() ? "In the browser, sign in with Google or with a link we send to your email." : "In the browser you only need a Google account.";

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
 * over to the app or Google Play; everyone can join on the web instead
 * (the same app, served at the site's root). The trip shows before any sign-in.
 * "Open in Orbit" is an intent:// link to the app; Chrome sends people to the
 * Play Store instead when Orbit isn't installed, with the invite kept for when it is (lib/installInvite.ts).
 */
export function JoinLanding() {
  const [state, setState] = useState<{ code: string | null; android: boolean } | null>(null);

  /** undefined: still looking, or couldn't be reached. null: no such trip */
  const [peek, setPeek] = useState<InvitePeek | null | undefined>(undefined);

  useEffect(() => {
    const found = readCode();
    setState({ code: found, android: /Android/i.test(navigator.userAgent) });
    if (found) peekInvite(found).then(setPeek, () => undefined);
  }, []);

  const code = state?.code ?? null;
  const webJoin = code ? `/#join-${code}` : "/";
  const store = code ? playStoreInvite(code) : PLAY_STORE_URL;
  const openInApp = code ? `intent://join/${code}#Intent;scheme=${APP_ID};package=${APP_ID};S.browser_fallback_url=${encodeURIComponent(store)};end` : store;

  return (
    <main className="min-h-dvh bg-warmbg text-ink">
      <div className="max-w-md mx-auto px-5 pt-12 pb-10 flex flex-col">
        <OrbitLogo />
        {peek ? (
          <div className="mt-7">
            <InvitePreview peek={peek} />
          </div>
        ) : peek === null ? (
          <>
            <h1 className="mt-7 t-hero leading-tight font-extrabold tracking-tight">We can&apos;t find this trip</h1>
            <p className="mt-3 t-body text-ink/80">The link may have been reset or the trip deleted. Ask the person who invited you to share it again.</p>
          </>
        ) : (
          <>
            <p className="mt-7 t-label font-semibold text-muted">Trip invite</p>
            <h1 className="mt-1 t-hero leading-tight font-extrabold tracking-tight">You&apos;re invited to a trip on Orbit</h1>
            <p className="mt-3 t-body text-ink/80">
              Orbit keeps a trip&apos;s plan, photos, expenses and tickets in one private circle, shared only with the people on the trip.
            </p>
          </>
        )}

        {state && !code && (
          <div className="mt-8 pp-card p-5 space-y-3">
            <p className="t-body font-semibold">This invite link is incomplete.</p>
            <p className="t-label text-muted">Ask the person who invited you to share it again, or open Orbit and enter their invite code under Join.</p>
            <a href={PLAY_STORE_URL} className={secondary}>
              Get Orbit on Google Play
            </a>
          </div>
        )}

        {code && state && peek !== null && (
          <>
            <div className="mt-6 space-y-2.5">
              {state.android ? (
                <>
                  <a href={openInApp} className={primary}>
                    Open in the Orbit app
                  </a>
                  <a href={webJoin} className={secondary}>
                    Join in this browser
                  </a>
                </>
              ) : (
                <>
                  <a href={webJoin} className={primary}>
                    Join on the web
                  </a>
                  <a href={store} className={secondary}>
                    Get Orbit for Android
                  </a>
                </>
              )}
            </div>

            <p className="mt-5 t-label text-muted">
              {state.android
                ? `No app yet? The first button takes you to Google Play. Install Orbit and open it: this trip is waiting there. If you don't see it, tap the invite link again. ${IN_THE_BROWSER}`
                : `Joining is free. ${SIGN_IN_WITH}`}
            </p>
            <p className="mt-2 t-label text-muted">
              Invite code: <span className="font-semibold text-ink">{code}</span>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
