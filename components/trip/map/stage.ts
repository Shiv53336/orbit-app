import type { Map as MLMap } from "maplibre-gl";
import { between, project, unproject, world, worldPx, type Camera, type Size, type XY } from "@/lib/mapCamera";
import { nearLng } from "@/lib/travel";
import type { LatLng } from "@/lib/types";
import { reducedMotion } from "../../ui/motion";

/** One thing that stands on the map: its place, and how far from it its corner or middle is drawn */
export interface Standing {
  el: HTMLElement;
  at: XY;
  dx: number;
  dy: number;
  /** A round area of this many metres: it grows with the map */
  metres?: number;
  lat?: number;
}

/**
 * Where the map looks, and everything that stands on it. The real map moves itself and tells the stage; while it isn't
 * there the stage moves the drawn route. Marks follow every frame without React; what is shown where is worked out
 * again when the map comes to rest (`rest`), or has been zoomed a good part of a step.
 */
export class Stage {
  cam: Camera;
  size: Size = { w: 0, h: 0 };
  /** The real map, while it is the one on show */
  map: MLMap | null = null;
  standing: Standing[] = [];
  /** The world is drawn once: longitudes are taken on the side of it where the trip is */
  side = 0;
  rest: () => void = () => undefined;
  /** For the drawn route's lines */
  drawn: ((cam: Camera) => void) | null = null;
  private raf = 0;
  private laidAt = NaN;

  constructor(cam: Camera) {
    this.cam = cam;
  }

  /** The camera with its centre on the trip's side of the world */
  private near(cam: Camera): Camera {
    const lng = nearLng(cam.center.lng, this.side);
    return lng === cam.center.lng ? cam : { ...cam, center: { ...cam.center, lng } };
  }

  /** The real map has moved */
  follow(cam: Camera): void {
    this.cam = this.near(cam);
    this.frame();
  }

  at(c: LatLng): XY {
    return project(c, this.cam, this.size);
  }

  where(p: XY): LatLng {
    return unproject(p, this.cam, this.size);
  }

  frame(): void {
    this.put();
    this.drawn?.(this.cam);
    if (Math.abs(this.cam.zoom - this.laidAt) > 0.4) this.settle();
  }

  /** Everything to its place on the screen */
  put(): void {
    const { cam, size } = this;
    const px = worldPx(cam.zoom);
    const o = world(cam.center);
    for (const s of this.standing) {
      const x = (s.at.x - o.x) * px + size.w / 2;
      const y = (s.at.y - o.y) * px + size.h / 2;
      if (s.metres) {
        const d = Math.max(12, (2 * s.metres * px) / (40_075_017 * Math.cos(((s.lat ?? 0) * Math.PI) / 180)));
        s.el.style.width = s.el.style.height = `${d}px`;
        s.el.style.transform = `translate(${x - d / 2}px,${y - d / 2}px)`;
      } else s.el.style.transform = `translate(${x + s.dx}px,${y + s.dy}px)`;
    }
  }

  settle(): void {
    this.laidAt = this.cam.zoom;
    this.rest();
  }

  /** Moves there: in a glide, or at once with animations off, the first time, or for a hop too far to follow */
  go(to: Camera, ms = 500): void {
    cancelAnimationFrame(this.raf);
    const target = this.near(to);
    const quick = ms <= 0 || reducedMotion();
    if (this.map) {
      const center: [number, number] = [target.center.lng, target.center.lat];
      if (quick) this.map.jumpTo({ center, zoom: target.zoom });
      else this.map.easeTo({ center, zoom: target.zoom, duration: ms });
      return;
    }
    if (quick) {
      this.cam = target;
      this.frame();
      return this.settle();
    }
    const from = this.cam;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      this.cam = between(from, target, 1 - (1 - t) ** 3);
      this.frame();
      if (t < 1) this.raf = requestAnimationFrame(step);
      else this.settle();
    };
    this.raf = requestAnimationFrame(step);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
  }
}
