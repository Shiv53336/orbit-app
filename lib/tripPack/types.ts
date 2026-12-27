import type { LatLng } from "../types";

/** [west, south, east, north] in degrees */
export type Box = [number, number, number, number];

/** The parts of a trip pack, in the order they are saved: small things first, the map last. */
export const PART_IDS = ["plan", "contacts", "tickets", "map"] as const;
export type PartId = (typeof PART_IDS)[number];

/**
 * What the pack server answers when asked for a trip's map (scripts/pack-server/server.mjs, docs/TRIP_PACK.md).
 * Everything the phone needs to download the file in pieces and to prove that all of it arrived.
 */
export interface MapManifest {
  /** The server's name for this cut: the same boxes and zoom give the same id */
  id: string;
  /** Where the file is: absolute, or relative to the pack server's address */
  url: string;
  bytes: number;
  /** SHA-256 of the whole file, in hex */
  sha256: string;
  /** SHA-256 of each `pieceBytes` piece, in order: a broken piece is found and fetched again on its own */
  pieces?: string[];
  pieceBytes?: number;
  minZoom: number;
  maxZoom: number;
  boxes: Box[];
  /** The planet build it was cut from, e.g. "20261220", and when */
  planet?: string;
  madeAt?: number;
}

/**
 * A place worth finding with no signal: the last cash machine, the clinic on the route, tonight's tea house.
 * RESERVED for the places work ("Marked on your map" in the mock-up). Nothing fills or shows this list yet:
 * the pack keeps the slot so that work can save its places with the pack without changing the format.
 */
export interface MarkedPlace {
  id: string;
  kind: "cash" | "clinic" | "stay" | "water" | "toilet" | "fuel" | "other";
  title: string;
  /** "Namche Bazaar, Day 2" */
  sub: string;
  coords: LatLng;
  /** 1-based day it matters on, when it belongs to one */
  day?: number;
}
