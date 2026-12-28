"use client";

import { TripInfoSheet } from "./TripInfoSheet";

/**
 * "Trip settings" and Trip info were two places for the same things (people, invite, dates). They are one page now:
 * whatever opens the settings opens Trip info.
 */
export function SettingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <TripInfoSheet onClose={onClose} /> : null;
}
