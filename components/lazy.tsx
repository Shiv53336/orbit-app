"use client";

/**
 * Screens and sheets that load when first opened, not with Home (UX-26). Each shows a
 * skeleton of its own shape at once, so a tap never looks ignored. In the Android app the
 * code is local, so this mostly saves parse time on cold start.
 */
import dynamic from "next/dynamic";
import { TripLoading } from "./trip/TripLoading";
import { Overlay } from "./ui/Sheet";

/** A bottom sheet's outline while its code loads */
function SheetSkeleton() {
  return (
    <Overlay>
      <div className="absolute inset-0 bg-stone-950/60 flex items-end" role="status" aria-label="Loading">
        <div className="w-full bg-card border-t border-line rounded-t-[28px] px-5 pt-3 pb-8 space-y-4 animate-sheet">
          <div className="mx-auto h-1 w-10 rounded-full bg-control/60" />
          <div className="h-5 w-44 rounded-full bg-well animate-pulse" />
          <div className="h-12 rounded-2xl bg-well animate-pulse" />
          <div className="h-12 rounded-2xl bg-well animate-pulse" />
          <div className="h-[52px] rounded-2xl bg-orbit-50 animate-pulse" />
        </div>
      </div>
    </Overlay>
  );
}

/** The dark full-screen viewer's outline */
function ViewerSkeleton() {
  return (
    <Overlay>
      <div className="absolute inset-0 bg-obsidian/95 flex flex-col items-center justify-center gap-4" role="status" aria-label="Loading">
        <div className="w-[78%] h-[48%] rounded-2xl bg-white/10 animate-pulse" />
        <div className="h-4 w-40 rounded-full bg-white/10 animate-pulse" />
      </div>
    </Overlay>
  );
}

function ScreenSkeleton() {
  return (
    <div className="flex-1 flex items-center justify-center bg-warmbg" role="status" aria-label="Loading">
      <span className="w-6 h-6 rounded-full border-2 border-orbit-400 border-t-transparent animate-spin" aria-hidden />
    </div>
  );
}


// Whole screens
export const TripScreen = dynamic(() => import("./trip/TripScreen").then((m) => m.TripScreen), { ssr: false, loading: TripLoading });
export const LoginFlow = dynamic(() => import("./login/LoginFlow").then((m) => m.LoginFlow), { ssr: false, loading: ScreenSkeleton });
export const JoinInviteScreen = dynamic(() => import("./login/JoinInviteScreen").then((m) => m.JoinInviteScreen), { ssr: false, loading: ScreenSkeleton });

// Sheets and viewers
export const OrbitEditorSheet = dynamic(() => import("./screens/NewOrbitSheet").then((m) => m.OrbitEditorSheet), { ssr: false, loading: SheetSkeleton });
export const JoinOrbitSheet = dynamic(() => import("./screens/NewOrbitSheet").then((m) => m.JoinOrbitSheet), { ssr: false, loading: SheetSkeleton });
export const DateRangeSheet = dynamic(() => import("./ui/DateRangeSheet").then((m) => m.DateRangeSheet), { ssr: false, loading: SheetSkeleton });
export const VideoSheet = dynamic(() => import("./trip/VideoSheet").then((m) => m.VideoSheet), { ssr: false, loading: SheetSkeleton });
export const ImportFlow = dynamic(() => import("./trip/ImportFlow").then((m) => m.ImportFlow), { ssr: false, loading: SheetSkeleton });
export const PlacePicker = dynamic(() => import("./trip/PlacePicker").then((m) => m.PlacePicker), { ssr: false, loading: SheetSkeleton });
export const DocViewer = dynamic(() => import("./trip/DocViewer").then((m) => m.DocViewer), { ssr: false, loading: ViewerSkeleton });
export const RouteMap = dynamic(() => import("./trip/RouteMap").then((m) => m.RouteMap), {
  ssr: false,
  loading: () => <div className="w-full h-[300px] bg-well animate-pulse" role="status" aria-label="Loading the map" />,
});
