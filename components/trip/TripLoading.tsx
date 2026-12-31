"use client";

import { navigate, tappedPicture } from "@/lib/router";
import { Img, RoundButton, Ticket } from "../paper";
import { cn } from "../ui/cn";
import { Unreachable } from "../ui/Unreachable";

/**
 * Wide windows (768 px and up; a phone gets none of these classes). The trip keeps a comfortable column in the
 * middle of the window, or fills the pane beside an agency's departures table (components/desk), and the tabs
 * move from the bottom edge to a bar across the top, sized for a mouse.
 */
export const WIDE_COLUMN = "md:w-full md:max-w-[40rem] md:mx-auto";

/** Shown while the trip loads (first open after install, or a slow network), so the screen never looks frozen. The picture that was tapped on Home stays over it. */
export function TripLoading({ tripId, stuck, onRetry }: { tripId: string; stuck: boolean; onRetry: () => void }) {
  const tapped = tappedPicture(tripId);
  return (
    <div className={cn("flex-1 flex flex-col bg-warmbg", WIDE_COLUMN)} role="status" aria-label="Loading the trip" data-loading={!stuck || undefined}>
      {/* The page as it will be: the picture, the ticket over it, the days */}
      <div className="pp-hero pp-hero-sm">
        {tapped && <Img sources={[tapped]} eager atOnce className={cn("pp-hero-img", tapped.startsWith("blob:") && "pp-hero-photo")} />}
        <div className="px-3 pt-2">
          <RoundButton label="Back to Home" icon="chevronLeft" onClick={() => navigate({ name: "hub" }, { replace: true })} />
        </div>
        <div className="pp-hero-text space-y-2.5 !pt-0">
          <div className="h-7 w-52 rounded-lg bg-white/15 animate-pulse" />
          <div className="h-4 w-32 rounded-lg bg-white/15 animate-pulse" />
        </div>
      </div>
      {stuck ? (
        <div className="relative z-[2] -mt-10 mx-4">
          <Unreachable title="Can't reach this trip" onRetry={onRetry} />
        </div>
      ) : (
        <Ticket>
          <div className="h-[76px] flex items-center gap-3.5">
            <span className="w-[76px] h-[76px] rounded-2xl bg-well animate-pulse" />
            <p className="t-body text-muted">Loading your trip…</p>
          </div>
        </Ticket>
      )}
      {!stuck && (
        <div className="px-4 pt-6 space-y-2.5" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="pp-card h-[94px] animate-pulse" />
          ))}
        </div>
      )}
    </div>
  );
}
