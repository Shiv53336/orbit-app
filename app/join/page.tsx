import type { Metadata } from "next";
import { JoinLanding } from "@/components/join/JoinLanding";
import { SITE_URL } from "@/lib/legal";
import { THEME_SCRIPT } from "@/lib/themeScript";

const title = "You're invited to a trip on Orbit";
const description = "Join a private trip circle on Orbit: the plan, photos, expenses and tickets in one place.";

/** Invite links: /join/ORB-X is served by this page (firebase.json rewrite) when the app doesn't open it. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title,
  description,
  robots: { index: false },
  openGraph: {
    title,
    description,
    siteName: "Orbit",
    type: "website",
    images: [{ url: "/icons/icon-512.png", width: 512, height: 512, alt: "Orbit" }],
  },
};

export default function JoinPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      <JoinLanding />
    </>
  );
}
