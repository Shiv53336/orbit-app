"use client";

import { useEffect, useState } from "react";
import { useAuthUser, useMounted } from "@/lib/hooks";
import { installBackButton } from "@/lib/native";
import { useOutcome } from "@/lib/onboarding";
import { useRoute } from "@/lib/router";
import { applyThemeMode, getPrefs } from "@/lib/storage";
import { DELETED_FLAG } from "@/lib/wipe";
import { AppShell } from "./AppShell";
import { JoinInviteScreen } from "./login/JoinInviteScreen";
import { LoginFlow } from "./login/LoginFlow";
import { HubScreen } from "./screens/HubScreen";
import { TripScreen } from "./trip/TripScreen";
import { OVERLAY_ROOT_ID } from "./ui/Sheet";
import { toast } from "./ui/Toast";

const INTRO_KEY = "orbit.v1.introSeen";

/**
 * Navy, like the Android launch screen, so opening the app is one continuous colour.
 * `intro`: the first launch plays the moon's full orbit and the name; later launches show it only while loading.
 */
function Splash({ intro = false, leaving = false }: { intro?: boolean; leaving?: boolean }) {
  return (
    <div className={`absolute inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-[#14213d] transition-opacity duration-300 ${leaving ? "opacity-0 pointer-events-none" : "opacity-100"}`} aria-label="Orbit is starting" role="status">
      <svg viewBox="0 0 200 200" className="w-40 h-40" aria-hidden>
        <g transform="rotate(-25 100 100)">
          <path id="orbit-path" d="M22 100a78 30 0 1 0 156 0a78 30 0 1 0-156 0" fill="none" stroke="#3f5a8a" strokeWidth="3" />
          <circle r="10" fill="#e9c46a">
            <animateMotion dur={intro ? "1.6s" : "1.2s"} repeatCount="indefinite" rotate="auto">
              <mpath href="#orbit-path" />
            </animateMotion>
          </circle>
        </g>
        <path d="M100 58c-13 0-23.5 10.5-23.5 23.5 0 16.6 23.5 43.5 23.5 43.5s23.5-26.9 23.5-43.5C123.5 68.5 113 58 100 58z" fill="#fff" />
        <circle cx="100" cy="81.5" r="9.5" fill="#14213d" />
      </svg>
      {intro && (
        <div className="text-center animate-fade-up [animation-delay:0.35s]">
          <p className="text-3xl font-extrabold tracking-tight text-white">Orbit</p>
          <p className="t-label font-semibold text-[#aab4c8] mt-1">Every trip, its own little world</p>
        </div>
      )}
    </div>
  );
}

/** The full intro plays once per install: about two seconds, then fades into the app. */
function useIntro(): "show" | "leaving" | "done" {
  const [stage, setStage] = useState<"show" | "leaving" | "done">(() => {
    try {
      return typeof window !== "undefined" && !localStorage.getItem(INTRO_KEY) ? "show" : "done";
    } catch {
      return "done";
    }
  });
  // Each stage schedules only the next one, so a re-render never cancels the
  // timer that removes the overlay (a stuck, invisible overlay blocks every tap).
  useEffect(() => {
    if (stage === "done") return;
    const t = setTimeout(
      () => {
        if (stage === "show") return setStage("leaving");
        setStage("done");
        try {
          localStorage.setItem(INTRO_KEY, "1");
        } catch {
          /* private mode: the intro may play again, which is harmless */
        }
      },
      stage === "show" ? 1900 : 350,
    );
    return () => clearTimeout(t);
  }, [stage]);
  return stage;
}

function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DISABLE_SW === "1") return;
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* sandboxed frames and some webviews refuse service workers — the app still works online */
    });
  }, []);
}

function Router() {
  const user = useAuthUser();
  const route = useRoute();
  const outcome = useOutcome();

  // Login, first-time profile and the welcome / access-requested screens
  if (!user || !user.profileCompletedAt || outcome) {
    return <LoginFlow user={user} inviteCode={route.name === "join" ? route.code : null} />;
  }
  if (route.name === "join") return <JoinInviteScreen key={route.code} code={route.code} user={user} />;
  if (route.name === "trip") return <TripScreen key={route.tripId} tripId={route.tripId} tab={route.tab} user={user} />;
  return <HubScreen user={user} />;
}

function useAndroidBackButton() {
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let alive = true;
    installBackButton(OVERLAY_ROOT_ID).then((off) => (alive ? (cleanup = off) : off()));
    return () => {
      alive = false;
      cleanup?.();
    };
  }, []);
}

export function OrbitApp() {
  const mounted = useMounted();
  const intro = useIntro();
  useServiceWorker();
  useAndroidBackButton();
  useEffect(() => {
    applyThemeMode(getPrefs().theme);
  }, []);
  useEffect(() => {
    // Shown once on the sign-in screen after Profile → Delete account reloads the app.
    try {
      if (!sessionStorage.getItem(DELETED_FLAG)) return;
      sessionStorage.removeItem(DELETED_FLAG);
      toast("Your Orbit account was deleted");
    } catch {
      /* sessionStorage blocked */
    }
  }, []);
  return (
    <AppShell>
      {mounted ? <Router /> : <Splash />}
      {mounted && intro !== "done" && <Splash intro leaving={intro === "leaving"} />}
    </AppShell>
  );
}
