"use client";

import { useState, type ReactNode } from "react";
import { useMounted } from "@/lib/hooks";
import type { ShellLayout } from "@/lib/desk";
import { Desk } from "./desk/Desk";
import "./desk/desk.css";
import "./paper/paper.css";
import { ConfirmHost } from "./ui/Confirm";
import { OVERLAY_ROOT_ID } from "./ui/Sheet";
import { ToastHost } from "./ui/Toast";
import { cn } from "./ui/cn";

/**
 * Where the screen itself sits in a wide window (every class here starts at 768 px; a phone gets none of it).
 * "column": sign-in, Home, an invite. "trip": the trip screen takes the window and lays itself out.
 * "desk": the agency's rail and table fill the window. "desk-trip": the picked trip, open beside the table.
 */
const SCREEN: Record<ShellLayout, string> = {
  column: "md:flex-none md:w-[40rem] md:max-w-full md:mx-auto md:bg-warmbg md:border-x md:border-line md:shadow-lift",
  trip: "",
  desk: "md:hidden",
  "desk-trip": "md:flex-none md:w-[25rem] xl:w-[26.25rem] 2xl:w-[30rem] md:bg-warmbg md:border-l md:border-line",
};

/**
 * Full screen on a phone. From 768 px the app uses the window: a centred column for ordinary screens,
 * and from 1024 px an agency's rail, departures table and open trip side by side (components/desk).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const mounted = useMounted();
  const [layout, setLayout] = useState<ShellLayout>("column");
  return (
    <div className="min-h-[100dvh] bg-well flex items-center justify-center overflow-hidden">
      <div id="app-shell" data-layout={layout} className="relative w-full h-[100dvh] bg-warmbg md:bg-well overflow-hidden flex flex-col">
        <div className="relative flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Decides the layout and, for an agency on a wide window, draws the rail and the table. Nothing on a phone. */}
          {mounted && <Desk onLayout={setLayout} />}
          <div className={cn("flex-1 min-h-0 min-w-0 flex flex-col", SCREEN[layout])}>{children}</div>
          {/* Sheets and dialogs: over the whole window, so the rail and the table dim with the screen */}
          <div id={OVERLAY_ROOT_ID} className="absolute inset-0 z-50 pointer-events-none *:pointer-events-auto" />
          <ToastHost />
          <ConfirmHost />
        </div>
      </div>
    </div>
  );
}
