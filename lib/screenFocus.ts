/** What a screen reader needs when the thing it was on has gone: to be put on what took its place (components/ui/useKeepPlace.ts). */

/** A trip can take a moment to open; after this the person has long moved on by themselves */
export const PLACE_WAIT = 2500;

export interface Place {
  /** Milliseconds since the screen changed */
  waited: number;
  /** A sheet or a dialog is open over it, or still closing: it looks after the focus itself, and gives it back */
  covered: boolean;
  /** Something has the focus: a field that took it, the tab that was tapped */
  held: boolean;
  /** Where to go is on the page already */
  ready: boolean;
  /** Only "Loading the trip" is there: what comes after it is the new screen, however long it takes */
  loading?: boolean;
}

export function placeStep({ waited, covered, held, ready, loading }: Place): "wait" | "go" | "stop" {
  if (loading) return "wait";
  if (waited > PLACE_WAIT) return "stop";
  if (covered) return "wait";
  if (held) return "stop";
  return ready ? "go" : "wait";
}
