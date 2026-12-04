import { handleImport, handleOptions, type ImportEnv } from "@/lib/import/server";

/**
 * Itinerary import with Gemini (see lib/import/server.ts).
 * Named route.server.ts so only the server build picks it up: the static export
 * (Android APK) has no server and calls the deployed URL instead
 * (NEXT_PUBLIC_IMPORT_API) — see next.config.ts pageExtensions.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const env = (): ImportEnv => ({
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  IMPORT_APP_KEY: process.env.IMPORT_APP_KEY,
  IMPORT_ALLOWED_ORIGINS: process.env.IMPORT_ALLOWED_ORIGINS,
});

export function OPTIONS(req: Request) {
  return handleOptions(req, env());
}

export function POST(req: Request) {
  return handleImport(req, env());
}
