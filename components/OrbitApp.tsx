"use client";

import { useEffect } from "react";
import { useAuthUser, useMounted } from "@/lib/hooks";
import { installBackButton } from "@/lib/native";
import { navigate, useRoute } from "@/lib/router";
import { AppShell } from "./AppShell";
import { HubScreen } from "./screens/HubScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { TripScreen } from "./trip/TripScreen";
import { OrbitMark } from "./ui/Icon";
import { OVERLAY_ROOT_ID } from "./ui/Sheet";

function Splash() {
  return (
    <div className="flex-1 flex items-center justify-center bg-linear-to-b from-orbit-50 to-[#F8FAFC]">
      <div className="w-16 h-16 rounded-3xl bg-linear-to-br from-orbit-600 to-violetacc-600 text-white flex items-center justify-center shadow-lg shadow-orbit-600/30 animate-pulse">
        <OrbitMark className="w-9 h-9" />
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

  useEffect(() => {
    if (!user && window.location.hash) navigate({ name: "hub" }, { replace: true });
  }, [user]);

  if (!user) return <LoginScreen />;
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
  return <AppShell>{mounted ? <Router /> : <Splash />}</AppShell>;
}
