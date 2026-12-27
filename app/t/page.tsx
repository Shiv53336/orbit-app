import type { Metadata } from "next";
import { SharedTripPage } from "@/components/share/SharedTripPage";
import { SITE_URL } from "@/lib/legal";
import { EARLY_FETCH } from "@/lib/shareLink";

const title = "A trip plan on Orbit";
const description = "A trip's plan, day by day, shared with a private link. No sign-in or app needed.";

/**
 * View-only links: /t#<link id> (lib/shareLink.ts). One static page for every link; the id sits after
 * the # so it never reaches a server. Kept out of search engines, and it sends no referrer, so the
 * address isn't passed on to other sites.
 */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title,
  description,
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false, noimageindex: true } },
  referrer: "no-referrer",
  openGraph: { title, description, siteName: "Orbit", type: "website", images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: "Orbit" }] },
};

/**
 * Runs before the page paints: dark when this browser's Orbit is set to dark, or when it has no
 * setting and the phone is in dark mode. (The app itself sets this once it has loaded; this page
 * doesn't load the app.)
 */
const THEME = `try{var t=JSON.parse(localStorage.getItem("orbit.v1.prefs")||"{}").theme;if(t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.classList.add("dark")}catch(e){}`;

/** With a server, the request for the plan starts here too, while the rest of the page is still downloading. */
const FIRST = process.env.NEXT_PUBLIC_REPO_PROVIDER === "local" ? THEME : `${THEME};${EARLY_FETCH}`;

export default function SharedPlanPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: FIRST }} />
      <SharedTripPage />
    </>
  );
}
