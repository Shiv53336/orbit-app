/**
 * Puts a PDF page's loose pieces of text back into lines a reader can follow. No PDF library here, only places
 * on a page, so it is easy to test.
 *  - Pieces on one baseline are a line. A wide gap in it starts a new cell; cells are set apart by a tab.
 *  - A table's row whose cell runs on over the next line is one row.
 *  - Two boxes side by side ("Night stay" next to "If you leave late") are read one after the other, not line by line.
 *  - A sentence that runs on over the next line is one line.
 */
export interface Item {
  str: string;
  x: number;
  y: number;
  h: number;
  w?: number;
  eol?: boolean;
}

interface Seg {
  text: string;
  x: number;
  r: number;
  y: number;
  h: number;
  /** Baseline of its last line, once lines are joined */
  end: number;
}

interface Row {
  y: number;
  h: number;
  segs: Seg[];
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/** An item without its width (older callers): about half its height a letter */
const widthOf = (i: Item) => i.w ?? i.str.length * i.h * 0.5;

/** Lines closer than this belong to one paragraph or one cell */
const PITCH = 1.5;
/** Two cells of a column start this near each other */
const ALIGN = 4;

function rowsOf(items: Item[]): Row[] {
  const lines: { y: number; h: number; parts: Item[] }[] = [];
  const drawn = new Set<string>();
  for (const it of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    if (!it.str.trim()) continue;
    // Words with an outline are drawn twice on one spot
    const spot = `${it.str}|${Math.round(it.x)}|${Math.round(it.y)}`;
    if (drawn.has(spot)) continue;
    drawn.add(spot);
    const line = lines.find((r) => Math.abs(r.y - it.y) <= Math.max(1.2, Math.min(r.h, it.h || r.h) * 0.22));
    if (line) line.parts.push(it);
    else lines.push({ y: it.y, h: it.h || 10, parts: [it] });
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map(({ y, h, parts }) => {
      const segs: Seg[] = [];
      for (const p of parts.sort((a, b) => a.x - b.x)) {
        const last = segs[segs.length - 1];
        const size = p.h || h;
        const gap = last ? p.x - last.r : Infinity;
        if (last && gap < Math.max(size, last.h) * 1.35) {
          last.text += (gap > size * 0.12 || /\s$/.test(last.text) || /^\s/.test(p.str) || p.w === undefined ? " " : "") + p.str;
          last.r = Math.max(last.r, p.x + widthOf(p));
          last.h = Math.max(last.h, size);
        } else segs.push({ text: p.str, x: p.x, r: p.x + widthOf(p), y, h: size, end: y });
      }
      for (const s of segs) s.text = squash(s.text);
      return { y, h: Math.max(...segs.map((s) => s.h)), segs };
    });
}

const near = (a: number, b: number) => Math.abs(a - b) <= ALIGN;
const sameSize = (a: Seg, b: Seg) => Math.abs(a.h - b.h) <= 0.12 * Math.max(a.h, b.h);
const LEADS = /^(?:[•▪●◦*\-–—]\s|\d{1,2}[.)]\s|day\s*\d|\d{1,2}(?:[:.]\d{2})?\s*(?:[ap]\.?m\b|h\b|hrs?\b)|\d{1,2}:\d{2}\b)/i;

/** Does `next` go on where `prev` broke off? */
function runsOn(prev: Seg, next: Seg, right: number): boolean {
  const gap = (prev.end - next.y) / next.h;
  if (!near(prev.x, next.x) || !sameSize(prev, next) || gap > 1.9) return false;
  // "10 am Temple" is a line of its own; "… is open until / 9 PM, so you can" goes on, unless both are lines of a list
  if (LEADS.test(next.text) && (LEADS.test(prev.text) || /[.!?:;]$/.test(prev.text) || prev.r - prev.x < 14 * prev.h)) return false;
  if (/(?:→|->|[,&–—-]|\b(?:and|or|the|to|of|with|for|in|at|a|by|from))$/i.test(prev.text) || /^(?:→|->|[)\],;])/.test(next.text)) return true;
  if (gap > PITCH) return false;
  const wide = prev.r - prev.x;
  // It was full to the edge of what stands around it, and long enough to be a sentence
  if (wide < 14 * prev.h || right - prev.r > 7 * prev.h) return false;
  return /^[\p{Ll}\d(₹$€£]/u.test(next.text) || !/[.!?:;]$/.test(prev.text);
}

/** Joins the lines of one column that run on. */
function flow(segs: Seg[]): Seg[] {
  const right = Math.max(...segs.map((s) => s.r));
  const out: Seg[] = [];
  for (const s of segs) {
    const prev = out.findLast((o) => near(o.x, s.x) && o.end > s.y);
    if (prev && runsOn(prev, s, right)) {
      prev.text = `${prev.text} ${s.text}`;
      prev.end = s.y;
      prev.r = Math.max(prev.r, s.r);
    } else out.push({ ...s });
  }
  return out;
}

/** A column, as wide as the cell that opens it */
interface Col {
  x: number;
  r: number;
}

/** The columns that a row of two or more cells opens, and the rows under it that keep to them. */
function blockAt(rows: Row[], at: number): { cols: Col[]; rows: Row[] } | null {
  const cols = rows[at].segs.map((s) => ({ x: s.x, r: s.r }));
  if (cols.length < 2) return null;
  const taken: Row[] = [rows[at]];
  for (let i = at + 1; i < rows.length; i++) {
    const r = rows[i];
    const before = taken[taken.length - 1];
    if (before.y - r.y > 3.2 * Math.max(r.h, before.h)) break;
    // A number may be set to the right or the middle of its column
    const fits = r.segs.every((s) => cols.some((c, k) => near(c.x, s.x) || (cols.length > 2 && s.x < c.r && s.r > c.x && s.x > (cols[k - 1]?.r ?? c.x - ALIGN))));
    // A heading: larger, and with room above it
    const heading = r.segs.length === 1 && near(r.segs[0].x, cols[0].x) && r.h > before.h * 1.15 && before.y - r.y > 1.9 * r.h;
    if (!fits || heading) break;
    taken.push(r);
  }
  return { cols, rows: taken };
}

const colOf = (cols: Col[], s: Seg): number => {
  const starts = cols.findIndex((c) => near(c.x, s.x));
  if (starts >= 0) return starts;
  const under = cols.findIndex((c) => s.x < c.r && s.r > c.x);
  return under >= 0 ? under : Math.max(0, cols.findLastIndex((c) => s.x >= c.x));
};

/** Side by side, and not a table: the two texts keep their own line spacing, or both are paragraphs. */
function areBoxes(cols: Col[], rows: Row[]): boolean {
  if (cols.length !== 2 || rows.length < 3) return false;
  const byCol = [0, 1].map((k) => rows.slice(1).flatMap((r) => r.segs.filter((s) => colOf(cols, s) === k)));
  if (byCol.some((c) => c.length < 1)) return false;
  const shared = byCol[1].filter((s) => byCol[0].some((o) => Math.abs(o.y - s.y) < 0.8)).length;
  if (byCol[1].length >= 2 && shared <= byCol[1].length * 0.2) {
    // One cell each side of an empty one is a table with gaps; two texts overlap line for line
    const [a, b] = byCol.map((c) => [c[0].y, c[c.length - 1].y]);
    return Math.min(a[0], b[0]) >= Math.max(a[1], b[1]) - 14 && byCol.some((c) => c.length >= 2 && c.every((s, i) => i === 0 || c[i - 1].y - s.y <= 2 * s.h));
  }
  // Two columns of prose set on the same lines, as in a brochure
  return byCol.every((c) => {
    if (c.length < 4) return false;
    const tight = c.filter((s, i) => i > 0 && c[i - 1].y - s.y <= PITCH * s.h).length;
    const long = c.filter((s) => s.r - s.x > 18 * s.h).length;
    return tight >= (c.length - 1) * 0.6 && long >= c.length * 0.5;
  });
}

function tableLines(cols: Col[], rows: Row[]): { y: number; text: string }[] {
  const gaps = rows.slice(1).map((r, i) => (rows[i].y - r.y) / r.h);
  const loose = gaps.filter((g) => g > PITCH * 1.1).length >= gaps.length * 0.34;
  const out: { y: number; end: number; cells: string[] }[] = [];
  rows.forEach((r, i) => {
    const last = out[out.length - 1];
    const cells = cols.map((_, k) => squash(r.segs.filter((s) => colOf(cols, s) === k).map((s) => s.text).join(" ")));
    // Under a row with room between its rows, a line this close is the rest of the row above
    const close = !!last && (last.end - r.y) / r.h <= PITCH;
    if (last && close && i > 0 && (!cells[0] || (loose && !LEADS.test(cells[0])))) {
      cells.forEach((c, k) => (last.cells[k] = squash(`${last.cells[k]} ${c}`)));
      last.end = r.y;
    } else out.push({ y: r.y, end: r.y, cells });
  });
  return out.map((r) => ({ y: r.y, text: r.cells.join("\t").replace(/\t+$/, "") }));
}

/** A page's lines, in reading order. Cells of a row are set apart by a tab. */
export function pageLines(items: Item[]): string[] {
  const rows = rowsOf(items);
  const out: { y: number; text: string }[] = [];
  let single: Seg[] = [];
  const flush = () => {
    if (single.length) out.push(...flow(single).map((s) => ({ y: s.y, text: s.text })));
    single = [];
  };
  // "Day 1" set large beside a date and a title of its own: it comes before both
  rows.forEach((r, i) => {
    const s = r.segs[0];
    if (r.segs.length !== 1) return;
    let up = i;
    while (up > 0 && rows[up - 1].segs.length === 1 && rows[up - 1].segs[0].x > s.r && rows[up - 1].y - s.y <= 2 * s.h) up--;
    const down = rows[i + 1]?.segs;
    if (up < i && down?.length === 1 && down[0].x > s.r && s.y - rows[i + 1].y <= 2 * s.h) {
      rows.splice(i, 1);
      rows.splice(up, 0, r);
    }
  });
  for (let i = 0; i < rows.length; ) {
    const block = blockAt(rows, i);
    if (!block) {
      single.push(rows[i].segs[0]);
      i++;
      continue;
    }
    flush();
    if (areBoxes(block.cols, block.rows)) {
      block.cols.forEach((_, k) => {
        const own = block.rows.flatMap((r) => r.segs.filter((s) => colOf(block.cols, s) === k));
        out.push(...flow(own).map((s) => ({ y: s.y, text: s.text })));
      });
    } else out.push(...tableLines(block.cols, block.rows));
    i += block.rows.length;
  }
  flush();
  return out.map((l) => l.text).filter((t) => t.trim());
}
