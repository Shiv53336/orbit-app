import { PMTiles, Protocol, type RangeResponse, type Source } from "pmtiles";
import type { Box } from "./types";
import { PIECE, readRange, type PackFiles } from "./store";
import { packStyle } from "./style";

/** The pack's map file for a trip, as the pack store names it. */
export const mapFileName = (tripId: string) => `${tripId}/map.pmtiles`;

/** Lets the pmtiles reader take byte ranges from the saved pieces instead of the network. */
export class SavedFileSource implements Source {
  constructor(
    private store: PackFiles,
    private name: string,
    private key: string,
  ) {}
  getKey() {
    return this.key;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    return { data: await readRange(this.store, this.name, offset, length) };
  }
}

/** What the header of a saved map file says. Reading it is also the proof that the file is a map at all. */
export interface MapFileInfo {
  minZoom: number;
  maxZoom: number;
  bounds: Box;
  /** "mvt" for the vector tiles the pack style draws */
  vector: boolean;
}

export async function readMapInfo(store: PackFiles, name: string): Promise<MapFileInfo> {
  const h = await new PMTiles(new SavedFileSource(store, name, name)).getHeader();
  return { minZoom: h.minZoom, maxZoom: h.maxZoom, bounds: [h.minLon, h.minLat, h.maxLon, h.maxLat], vector: h.tileType === 1 };
}

/** The part of maplibre-gl the saved map needs: enough to register a reader for "pmtiles://" addresses. */
export interface MapLibreLike {
  addProtocol(name: string, load: (...args: never[]) => unknown): void;
}

/** A saved map, ready for MapLibre. */
export interface SavedMap {
  tripId: string;
  bounds: Box;
  minZoom: number;
  maxZoom: number;
  /**
   * Registers the reader with MapLibre (once) and returns the style to give `new Map({ style })`.
   * Nothing in it points at the network.
   */
  style(ml: MapLibreLike, opts?: { dark?: boolean }): Record<string, unknown>;
}

let protocol: Protocol | null = null;
const attached = new WeakSet<object>();
const opened = new Map<string, PMTiles>();

export function openSavedMap(store: PackFiles, tripId: string, info: MapFileInfo): SavedMap {
  const key = `orbit-pack-${tripId}`;
  return {
    tripId,
    bounds: info.bounds,
    minZoom: info.minZoom,
    maxZoom: info.maxZoom,
    style(ml, opts) {
      protocol ??= new Protocol({ metadata: false });
      if (!attached.has(ml)) {
        ml.addProtocol("pmtiles", protocol.tile as never);
        attached.add(ml);
      }
      if (!opened.has(key)) {
        const p = new PMTiles(new SavedFileSource(store, mapFileName(tripId), key));
        opened.set(key, p);
        protocol.add(p);
      }
      return packStyle({ url: `pmtiles://${key}`, dark: opts?.dark, maxZoom: info.maxZoom });
    },
  };
}

/** After a pack is removed or replaced: the reader must not answer from the old file's cached directory. */
export function forgetSavedMap(tripId: string) {
  const key = `orbit-pack-${tripId}`;
  opened.delete(key);
  protocol?.tiles.delete(key);
}

export { PIECE };
