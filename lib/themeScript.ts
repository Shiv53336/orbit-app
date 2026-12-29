/**
 * Light or dark before the page paints, for every page (app/layout.tsx): what was picked in Orbit on this phone, and
 * with Auto, or nothing picked yet, whatever the phone is set to, also when that changes while the page is open.
 * The app does the same once it has loaded (lib/storage.ts); the policy, invite and shared-plan pages don't load the app.
 */
export const THEME_SCRIPT = `(function(){try{var m=matchMedia("(prefers-color-scheme: dark)");var f=function(){var t;try{t=JSON.parse(localStorage.getItem("orbit.v1.prefs")||"{}").theme}catch(e){}document.documentElement.classList.toggle("dark",t==="dark"||(t!=="light"&&m.matches))};f();m.addEventListener("change",f)}catch(e){}})()`;
