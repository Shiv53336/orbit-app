/**
 * For the pages that open without the app (an invite, a shared plan, the terms, the privacy policy), as an inline
 * script that runs before the page paints: dark when this browser's Orbit is set to dark, or when it follows the
 * phone (or has no setting yet) and the phone is in dark mode. The app itself sets this once it has loaded.
 */
export const THEME_SCRIPT = `try{var t=JSON.parse(localStorage.getItem("orbit.v1.prefs")||"{}").theme;if(t&&t!=="auto"?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.classList.add("dark")}catch(e){}`;
