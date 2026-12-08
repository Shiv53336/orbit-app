// Whether the welcome journey has played on this device. Kept apart from IntroJourney.tsx
// so the app shell can ask without loading the animation.
const SEEN_KEY = "orbit.intro.v1";

export function introSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true; // no storage: don't trap the person in the intro on every open
  }
}


export function markIntroSeen() {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // nothing to remember it in
  }
}
