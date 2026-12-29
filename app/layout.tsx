import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/caveat";
import "./globals.css";
// The shared paper look, before any screen's own stylesheet, so a screen's rules win over it
import "@/components/paper/paper.css";
import { THEME_SCRIPT } from "@/lib/themeScript";

export const metadata: Metadata = {
  title: "Orbit — Every trip, its own private world",
  description: "Private, isolated trip circles: live itinerary, auto-sorted photos, split expenses and an offline ticket vault.",
  applicationName: "Orbit",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Orbit", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Pinch-zoom stays on (WCAG 1.4.4). Inputs are 16px, so iOS doesn't zoom into a focused field.
  viewportFit: "cover",
  themeColor: "#14213D",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The script adds "dark" to the page before React looks at it
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="font-sans text-ink bg-warmbg antialiased">{children}</body>
    </html>
  );
}
