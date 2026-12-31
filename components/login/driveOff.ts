/** The van is well on its way when the picture starts to fade, in ms */
const FADE_AFTER = 360;
/** The next screen is waited for, but not for long: then it is seen while it loads */
const WAIT_AT_MOST = 1500;
const FADE = 600;

/**
 * Signed in: the van (or the agency's coach) drives off as the next screen arrives. React has already moved on by then, so
 * this is a copy of the sign-in picture, laid over whatever comes next and gone within two seconds. It can't be tapped,
 * and nothing waits for it. A screen that is still loading says so with [data-loading], and the picture stays until it has.
 *
 * `stage` is the sign-in screen (.lg-stage) on its way out; its styles are in app/globals.css (.lg-bye).
 */
export function driveOff(stage: HTMLElement, car: "van" | "coach") {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const copy = stage.cloneNode(true) as HTMLElement;
  copy.classList.add("lg-bye");
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  for (const el of copy.querySelectorAll("[id]")) el.removeAttribute("id");
  for (const el of copy.querySelectorAll<HTMLElement>(".lg-car")) {
    if (!el.classList.contains(`lg-${car}`)) el.remove();
    else {
      el.classList.add("lg-here");
      el.style.transform = "none";
    }
  }
  // The clouds go on from where they had drifted to
  const drift = stage.querySelector(".lg-clouds")?.getAnimations?.()[0]?.currentTime;
  const clouds = copy.querySelector<HTMLElement>(".lg-clouds");
  if (clouds && typeof drift === "number") clouds.style.animationDelay = `${-Math.round(drift)}ms`;
  document.body.append(copy);

  const began = Date.now();
  const look = () => {
    if (document.querySelector("[data-loading]") && Date.now() - began < WAIT_AT_MOST) return void setTimeout(look, 80);
    copy.classList.add("lg-bye-now");
    setTimeout(() => copy.remove(), FADE + 60);
  };
  setTimeout(look, FADE_AFTER);
}
