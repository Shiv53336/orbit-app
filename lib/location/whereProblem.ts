import type { LocationAccess, LocationProblem } from "./types";

/** Why my own position can't be shown, as something the person can act on; null when nothing is wrong. For my dot and "How far am I?", where nothing is shared. */
export function whereProblem(state: LocationAccess | LocationProblem | null, native: boolean): string | null {
  switch (state) {
    case "denied":
      return native ? "Location is turned off for Orbit. Allow it in your phone's Settings, under Apps, Orbit, Permissions, Location." : "Location is blocked for this site. Allow it in your browser's site settings.";
    case "off":
      return "Location is switched off on this device. Turn it on, then try again.";
    case "none":
      return "This device can't tell Orbit where it is.";
    case "timeout":
    case "unavailable":
      return "Couldn't find where you are. Try again outdoors or near a window.";
    default:
      return null;
  }
}
