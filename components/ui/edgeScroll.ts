/**
 * Scrolls a list along while something is dragged at its top or bottom edge, faster the nearer the finger is to the
 * edge. `moved` runs after each step, as what lies under a still finger has changed. `drag` takes the finger's height on
 * the screen each time it moves; `stop` ends it.
 */
const ZONE = 80;
const FASTEST = 13;

export function edgeScroll(box: HTMLElement, moved: () => void, covered: { top?: number; bottom?: number } = {}): { drag: (y: number) => void; stop: () => void } {
  let speed = 0;
  let id = 0;
  const step = () => {
    id = 0;
    if (!speed) return;
    const before = box.scrollTop;
    box.scrollTop += speed;
    if (box.scrollTop === before) return void (speed = 0);
    moved();
    id = requestAnimationFrame(step);
  };
  return {
    drag(y) {
      const r = box.getBoundingClientRect();
      const top = r.top + (covered.top ?? 0) + ZONE;
      const bottom = r.bottom - (covered.bottom ?? 0) - ZONE;
      const over = y > bottom ? y - bottom : y < top ? y - top : 0;
      speed = over ? Math.sign(over) * Math.max(1, Math.min(FASTEST, (Math.abs(over) / ZONE) * FASTEST)) : 0;
      if (speed && !id) id = requestAnimationFrame(step);
    },
    stop() {
      speed = 0;
      cancelAnimationFrame(id);
    },
  };
}
