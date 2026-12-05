"use client";

import { useEffect } from "react";
import { useAuthUser, useMounted } from "@/lib/hooks";
import { installBackButton } from "@/lib/native";
import { useOutcome } from "@/lib/onboarding";
import { useRoute } from "@/lib/router";
import { applyThemeMode, getPrefs } from "@/lib/storage";
import { AppShell } from "./AppShell";
import { JoinInviteScreen } from "./login/JoinInviteScreen";
import { LoginFlow } from "./login/LoginFlow";
import { HubScreen } from "./screens/HubScreen";
import { TripScreen } from "./trip/TripScreen";
import { OrbitLogo } from "./ui/Icon";
import { OVERLAY_ROOT_ID } from "./ui/Sheet";

function Splash() {
  return (
    <div className="flex-1 flex items-center justify-center bg-warmbg">
      <div className="animate-pulse">
        <OrbitLogo />
      </div>
    </div>
  );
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
  useServiceWorker();
  useAndroidBackButton();
  useEffect(() => {
    applyThemeMode(getPrefs().theme);
  }, []);
  return <AppShell>{mounted ? <Router /> : <Splash />}</AppShell>;
}
