import type { NextConfig } from "next";

/**
 * v0 is fully client-side (local-first, hash-routed single page), so it can
 * ship either as a normal Vercel deployment or as a static export
 * (`npm run build:static` -> ./out) for any static host or a Capacitor wrap.
 */
const isStaticExport = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Server-only routes are named route.server.ts: the server build serves them,
  // the static export (no server) leaves them out.
  pageExtensions: isStaticExport ? ["tsx", "ts", "jsx", "js"] : ["tsx", "ts", "jsx", "js", "server.ts"],
  env: { NEXT_PUBLIC_STATIC_EXPORT: isStaticExport ? "1" : "0" },
  ...(isStaticExport
    ? { output: "export", images: { unoptimized: true } }
    : {
        // Invite links (/join/ORB-X) share one page; firebase.json does the same on Hosting.
        async rewrites() {
          return [{ source: "/join/:code", destination: "/join" }];
        },
        async headers() {
          return [
            {
              source: "/sw.js",
              headers: [
                { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
                { key: "Service-Worker-Allowed", value: "/" },
              ],
            },
          ];
        },
      }),
};

export default nextConfig;
