import type { LatLng } from "./types";

/**
 * A place out of a pasted map link (Google Maps, Apple Maps, OpenStreetMap, geo:). Everything is read from the
 * address itself: nothing is opened or sent. A short link ("maps.app.goo.gl/…") holds no place, only a code, and
 * a phone may not follow it for a web page, so it is reported as short and the person is asked for the name.
 */
export interface MapLink {
  name: string;
  coords: LatLng | null;
  /** A short link: the place is not in it */
  short: boolean;
}

const spot = (lat: string | undefined, lng: string | undefined): LatLng | null => {
  const [a, b] = [Number(lat), Number(lng)];
  return lat && lng && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 ? { lat: a, lng: b } : null;
};
const PAIR = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
const pair = (v: string | null | undefined): LatLng | null => {
  const m = PAIR.exec(v ?? "");
  return m ? spot(m[1], m[2]) : null;
};

export function readMapLink(text: string): MapLink | null {
  // A shared place often comes as "Assi Ghat https://maps.app.goo.gl/…": the link is found inside the text
  const raw = /(?:https?:\/\/|geo:)\S+/i.exec(text.trim())?.[0];
  if (!raw) return null;
  const said = text.trim().replace(raw, "").replace(/\s+/g, " ").trim().slice(0, 90);
  if (/^geo:/i.test(raw)) {
    const m = /^geo:(-?[\d.]+),(-?[\d.]+)/i.exec(raw);
    const q = /[?&]q=([^&]+)/.exec(raw)?.[1];
    const inside = q ? /\(([^)]+)\)/.exec(decode(q))?.[1] : "";
    const at = (q && pair(decode(q).replace(/\(.*$/, ""))) || spot(m?.[1], m?.[2]);
    return { name: said || inside || "", coords: at && (at.lat || at.lng) ? at : null, short: false };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (/(^|\.)goo\.gl$|^maps\.app\.goo\.gl$|^g\.co$/.test(host)) return { name: said, coords: null, short: true };
  const known = /(^|\.)google\.[a-z.]+$/.test(host) || host === "maps.apple.com" || /(^|\.)openstreetmap\.org$/.test(host);
  if (!known) return null;
  const whole = decode(url.pathname + url.hash + url.search);
  // The pin itself (!3d…!4d…) before the middle of the map on screen (@…), which can be some way off
  const pin = /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(whole);
  const eye = /@(-?[\d.]+),(-?[\d.]+)/.exec(whole);
  const osm = /map=\d+\/(-?[\d.]+)\/(-?[\d.]+)/.exec(whole);
  const q = url.searchParams.get("q") ?? url.searchParams.get("query") ?? url.searchParams.get("destination") ?? url.searchParams.get("daddr");
  const coords =
    spot(pin?.[1], pin?.[2]) ?? pair(q) ?? pair(url.searchParams.get("ll")) ?? spot(url.searchParams.get("mlat") ?? undefined, url.searchParams.get("mlon") ?? undefined) ?? spot(eye?.[1], eye?.[2]) ?? spot(osm?.[1], osm?.[2]);
  const inPath = /\/place\/([^/@?]+)/.exec(url.pathname)?.[1];
  const named = inPath ? decode(inPath.replace(/\+/g, " ")) : q && !pair(q) ? q : "";
  const name = (said || (pair(named) ? "" : named)).split(",")[0].trim().slice(0, 90);
  return name || coords ? { name, coords, short: false } : null;
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
