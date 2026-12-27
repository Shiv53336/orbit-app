/**
 * The pack server: the owners' machine that cuts a trip's map out of the planet file (docs/TRIP_PACK.md).
 * Set NEXT_PUBLIC_PACK_URL to its address, e.g. https://maps.example.com/packs. While it is not set the
 * app says plainly that the map part is not available yet, and still saves the rest of the pack.
 */
export function packServerFrom(setting: string | undefined | null): string | null {
  const raw = (setting ?? "").trim().replace(/\/+$/, "");
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? raw : null;
  } catch {
    return null;
  }
}

export const PACK_SERVER: string | null = packServerFrom(process.env.NEXT_PUBLIC_PACK_URL);

/** A manifest's file address may be relative to the server. */
export function packFileUrl(server: string, url: string): string {
  return /^https?:\/\//.test(url) ? url : `${server}/${url.replace(/^\/+/, "")}`;
}
