"use client";

import "./styles";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { installErrorReporting } from "@/lib/analytics";
import { paidPlansEnabled } from "@/lib/billing";
import { useAuthUser, useMounted } from "@/lib/hooks";
import { clearShared, installBackButton, installLinkHandler, isNative } from "@/lib/native";
import { resumePurges } from "@/lib/ops";
import { resumeAll } from "@/lib/photos";
import { initPurchases } from "@/lib/purchases";
import { keepDrawings, startOfflineHelper } from "@/lib/offlineHelper";
import { followLostPictures } from "@/lib/lostPictures";
import { useOutcome } from "@/lib/onboarding";
import { codeFromLink, installSheetHistory, navigate, useRoute } from "@/lib/router";
import { followPhoneTheme } from "@/lib/storage";
import { leaveSplash } from "@/lib/splashTurn";
import { installTextSize } from "@/lib/textSize";
import { DELETED_FLAG } from "@/lib/wipe";
import { AGENCY_SAVE_FAILED, syncAgency, useAgencyState } from "@/lib/agency";
import { onStorageFull } from "@/lib/repo/blobs";
import { askAtLaunch, startPush } from "@/lib/push";
import { repo } from "@/lib/repo";
import type { AppUser } from "@/lib/types";
import { NewClientTripHost } from "./agency/newtrip/open";
import { AppShell } from "./AppShell";
import { agencyPart, fetchAhead, Late, tripPart } from "./late";
import { ShareInSheet } from "./ShareInSheet";
import { JoinInviteScreen } from "./login/JoinInviteScreen";
import { introSeen } from "./login/IntroJourney";
import { LoginFlow } from "./login/LoginFlow";
import { HubScreen } from "./screens/HubScreen";
import { TripLoading } from "./trip/TripLoading";
import { Unreachable } from "./ui/Unreachable";
import { OVERLAY_ROOT_ID } from "./ui/Sheet";
import { SAVE_FAILED, saveFailedWords, type SaveFailed } from "@/lib/repo/saved";
import { followClock, useClock24 } from "@/lib/clock";
import { installLanguages } from "./ui/languages";
import { toast, toastError } from "./ui/Toast";
import { useKeepPlace } from "./ui/useKeepPlace";

const INTRO_KEY = "orbit.v1.introSeen";

/**
 * Navy, like the Android launch screen, so opening the app is one continuous colour.
 * `intro`: the first launch plays the trip turning and the name; later launches show it only while loading.
 */
function Splash({ intro = false, leaving = false }: { intro?: boolean; leaving?: boolean }) {
  const ring = useRef<SVGGElement>(null);
  // The welcome's own mark goes on from where this one was (login/LittleWorld.tsx)
  useLayoutEffect(
    () => () => {
      const turning = ring.current?.getAnimations?.()[0]?.currentTime;
      if (typeof turning === "number") leaveSplash(turning, performance.now());
    },
    [],
  );
  return (
    <div className={`absolute inset-0 z-[60] flex flex-col items-center justify-center gap-5 bg-navy transition-opacity duration-300 ${leaving ? "opacity-0 pointer-events-none" : "opacity-100"}`} aria-label="Orbit is starting" role="status">
      <svg viewBox="0 0 200 200" className="w-[160px] h-[160px]" aria-hidden>
        {/* The Orbit mark (public/icons/icon.svg); the trip and its moon circle the world. */}
        <g transform="translate(100 100) scale(3.75) translate(-20 -20)">
          <circle cx="20" cy="20" r="10.17" fill="#e9c46a" />
          {/* One turn is TURN_MS in lib/splashTurn.ts; with less motion on, it stands still */}
          <g ref={ring} className={`[transform-origin:20px_20px] animate-spin motion-reduce:animate-none ${intro ? "[animation-duration:1.6s]" : "[animation-duration:1.2s]"}`}>
            <path d="M35.96 11.51A18.08 18.08 0 1 1 19.37 1.93" fill="none" stroke="#e9c46a" strokeWidth="3.84" strokeLinecap="round" />
            <circle cx="29.04" cy="4.34" r="3.39" fill="#fff" />
          </g>
        </g>
      </svg>
      {intro && (
        <div className="text-center animate-fade-up [animation-delay:0.35s]">
          <p className="t-hero font-extrabold tracking-tight text-white">Orbit</p>
          <p className="t-label font-semibold text-hero-muted mt-1">Every trip, its own little world</p>
        </div>
      )}
    </div>
  );
}

/** The full intro plays once per install: about two seconds, then fades into the app. */
function useIntro(): "show" | "leaving" | "done" {
  const [stage, setStage] = useState<"show" | "leaving" | "done">(() => {
    try {
      if (typeof window === "undefined" || localStorage.getItem(INTRO_KEY)) return "done";
      // A first launch that hasn't seen the welcome journey yet gets that as its opening instead (login/IntroJourney.tsx)
      if (!introSeen()) {
        localStorage.setItem(INTRO_KEY, "1");
        return "done";
      }
      return "show";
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
      // Long enough to read the name once, short enough not to feel like waiting
      stage === "show" ? 800 : 250,
    );
    return () => clearTimeout(t);
  }, [stage]);
  return stage;
}

/** Stands before the screens, so the phone's text size is known when the first of them measures its words */
function TextSize() {
  useLayoutEffect(installTextSize, []);
  return null;
}

function Router() {
  const user = useAuthUser();
  const route = useRoute();
  const outcome = useOutcome();
  const signedIn = user?.id ?? null;
  // The screens below are drawn again with it, so every time on them follows the phone's clock
  useClock24();
  // A full phone is said once, when a file could not be saved, on whatever screen: files are added inside trips.
  // It stays until it is closed, since what is at stake are the photos themselves
  useEffect(() => {
    let told = 0;
    return onStorageFull(() => {
      if (Date.now() - told < 5 * 60_000) return;
      told = Date.now();
      toastError("This phone is out of storage. New photos and files are kept only until Orbit closes: free some space, and keep Orbit open until they are uploaded.");
    });
  }, []);
  // Google Play hands over any purchase that wasn't counted yet (app closed mid-purchase) once billing starts
  useEffect(() => {
    if (signedIn && paidPlansEnabled()) void initPurchases();
  }, [signedIn]);
  // Photos that were still being added when Orbit was closed. Not in the first moment, which belongs to the screen
  useEffect(() => {
    if (!signedIn) return;
    const t = setTimeout(() => {
      void resumeAll().then((left) => {
        const first = left[0];
        if (first) toast(`${first.lost} ${first.lost === 1 ? "photo wasn't" : "photos weren't"} added to ${first.trip.name} before Orbit closed`, { label: "See which", run: () => navigate({ name: "trip", tripId: first.trip.id, tab: "photos" }) });
      });
      void clearShared();
      resumePurges();
    }, 1500);
    return () => clearTimeout(t);
  }, [signedIn]);

  // The website keeps the small drawings of stops for a trip with no signal, once there is a trip
  const inTrip = !!signedIn && route.name === "trip";
  useEffect(() => (inTrip ? keepDrawings() : undefined), [inTrip]);

  // Phone alerts, on whichever screen Orbit opens: a tapped alert or an invite doesn't pass Home
  const ready = user?.profileCompletedAt ? user.id : null;
  useEffect(() => {
    if (ready) void startPush(ready, (title, body) => toast(body ? `${title}: ${body}` : title));
  }, [ready]);

  // The trip's screen, and an agency's for whoever has one, once the first screen is up
  const runsAgency = !!useAgencyState(signedIn ?? "").agency;
  useEffect(() => (ready ? fetchAhead(runsAgency) : undefined), [ready, runsAgency]);

  // A new screen starts at its heading for a screen reader. LoginFlow and Home look after their own changes
  useKeepPlace(!user || !user.profileCompletedAt || outcome ? "login" : route.name === "trip" ? `trip/${route.tripId}/${route.tab}` : route.name === "join" ? `join/${route.code}` : "home");

  // Login, first-time profile and the welcome / access-requested screens
  if (!user || !user.profileCompletedAt || outcome) {
    return <LoginFlow user={user} inviteCode={route.name === "join" ? route.code : null} />;
  }
  return (
    <>
      {route.name === "join" ? (
        <JoinInviteScreen key={route.code} code={route.code} user={user} />
      ) : route.name === "trip" ? (
        <Late part={tripPart} wait={(stuck, retry) => <TripLoading tripId={route.tripId} stuck={stuck} onRetry={retry} />}>
          {({ TripScreen }) => <TripScreen key={route.tripId} tripId={route.tripId} tab={route.tab} user={user} />}
        </Late>
      ) : (
        <Home user={user} />
      )}
      {/* A PDF, screenshot or text shared to Orbit from another app (Android) */}
      <ShareInSheet user={user} />
      {/* New client trip, whichever screen opened it: it stays when a tablet is turned and Home becomes the desk */}
      <NewClientTripHost user={user} />
    </>
  );
}

/** Home is the person's own trips, or their agency's trips when they run one and have switched to it. */
function Home({ user }: { user: AppUser }) {
  const { agency, mode, setup } = useAgencyState(user.id);
  useEffect(() => {
    if (repo().kind !== "firebase") return;
    // A new phone brings the agency back from the account; and details changed on another device reach
    // this one at start and when the app comes back to the front (at most once a minute)
    let last = Date.now();
    void syncAgency(user.id);
    const onFront = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 60_000) return;
      last = Date.now();
      void syncAgency(user.id);
    };
    document.addEventListener("visibilitychange", onFront);
    return () => document.removeEventListener("visibilitychange", onFront);
  }, [user.id]);
  useKeepPlace(setup ? "setup" : agency && mode === "agency" ? "agency" : "own");
  // Orbit opened on the agency: the splash simply stays until its screen is here
  const [opensHere] = useState(setup || (!!agency && mode === "agency"));
  const wait = (stuck: boolean, retry: () => void) =>
    stuck ? (
      <div className="flex-1 flex flex-col justify-center bg-warmbg p-4">
        <Unreachable title="Can't open your agency" onRetry={retry} />
      </div>
    ) : opensHere ? (
      <Splash />
    ) : (
      <div role="status" aria-label="Opening your agency" data-loading className="flex-1 bg-warmbg" />
    );
  if (setup) return <Late part={agencyPart} wait={wait}>{({ AgencySetup }) => <AgencySetup user={user} agency={agency} />}</Late>;
  if (agency && mode === "agency") return <Late part={agencyPart} wait={wait}>{({ AgencyHome }) => <AgencyHome user={user} agency={agency} />}</Late>;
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

/** In a browser, Back closes an open sheet before it leaves the screen (the Android app does this in useAndroidBackButton). */
function useSheetHistory() {
  useEffect(() => (isNative() ? undefined : installSheetHistory(OVERLAY_ROOT_ID)), []);
}

/** Invite links that open the Android app go to the join screen (through sign-in if needed). */
function useInviteLinks() {
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let alive = true;
    installLinkHandler((url) => {
      const code = codeFromLink(url);
      if (code) navigate({ name: "join", code });
    }).then((off) => (alive ? (cleanup = off) : off()));
    return () => {
      alive = false;
      cleanup?.();
    };
  }, []);
}

export function OrbitApp() {
  const mounted = useMounted();
  const intro = useIntro();
  useEffect(() => startOfflineHelper(), []);
  useEffect(() => followLostPictures(), []);
  useAndroidBackButton();
  useSheetHistory();
  useInviteLinks();
  useEffect(() => installErrorReporting(), []);
  useEffect(() => installLanguages(document.getElementById("app-shell")), []);
  useEffect(() => followClock(), []);
  useEffect(() => {
    // A change that was saved on the phone, and that the server then refused
    const failed = (e: Event) => {
      const { tripId, name } = (e as CustomEvent<SaveFailed>).detail ?? {};
      if (!tripId) return toastError(saveFailedWords(name, null));
      // Refused mostly because the trip was deleted, or this person was taken off it: then there is nothing to open
      void repo()
        .lookUp(tripId)
        .catch(() => ({ name: undefined, gone: null }))
        .then((now) => toastError(saveFailedWords(now.name ?? name, now.gone)));
    };
    // The agency's own details (or their removal), which are on the person's account and on no trip
    const agency = (e: Event) =>
      toastError(
        (e as CustomEvent<{ removed: boolean }>).detail?.removed
          ? "Your agency is gone on this phone, but not from your account yet. Orbit will try again."
          : "Your agency's details couldn't be saved to your account. They are kept on this phone, and Orbit will try again.",
      );
    window.addEventListener(SAVE_FAILED, failed);
    window.addEventListener(AGENCY_SAVE_FAILED, agency);
    return () => {
      window.removeEventListener(SAVE_FAILED, failed);
      window.removeEventListener(AGENCY_SAVE_FAILED, agency);
    };
  }, []);
  useEffect(() => followPhoneTheme(), []);
  // "Allow Orbit to send you notifications?", when Orbit opens. Once its first screen is drawn, so the question isn't over an empty one
  const opened = mounted && intro === "done";
  useEffect(() => {
    if (!opened) return;
    const t = setTimeout(() => void askAtLaunch(), 700);
    return () => clearTimeout(t);
  }, [opened]);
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
      <TextSize />
      {mounted ? <Router /> : <Splash />}
      {mounted && intro !== "done" && <Splash intro leaving={intro === "leaving"} />}
    </AppShell>
  );
}
