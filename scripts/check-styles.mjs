#!/usr/bin/env node
/**
 * Style guard (UX-24): fails when components use colours or text sizes the design system
 * retired. Old uses that are still being migrated live in scripts/style-allowlist.json;
 * that list may only shrink. No dependencies: plain Node.
 *
 *   node scripts/check-styles.mjs            check (exit 1 on new uses)
 *   node scripts/check-styles.mjs --update   rewrite the allow-list to today's counts
 */
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ALLOW = join(ROOT, "scripts", "style-allowlist.json");

/** Each rule: a pattern for a class token, and what to use instead. */
const RULES = [
  { id: "text-size", re: /(?<![\w-])(?:[a-z-]+:)*text-(?:xs|sm|lg|xl|[2-9]xl)(?![\w-])/g, use: "t-caption / t-body / t-headline / t-hero" },
  { id: "text-px", re: /(?<![\w-])(?:[a-z-]+:)*text-\[\d[\d.]*(?:px|rem)\]/g, use: "a t-* type style" },
  { id: "old-palette", re: /(?<![\w-])(?:[a-z-]+:)*(?:bg|text|border|ring|from|via|to|fill|stroke|accent|divide|outline|shadow)-(?:slate|teal|violetacc|terracotta)-\d+/g, use: "surface and text tokens (card, well, ink, muted, orbit-*)" },
  { id: "status-palette", re: /(?<![\w-])(?:[a-z-]+:)*(?:bg|text|border|ring|from|via|to|fill|stroke|accent|divide|outline)-(?:emerald|rose|green|red)-\d+/g, use: "success / danger tokens" },
  { id: "hex-class", re: /(?<![\w-])(?:[a-z-]+:)*[a-z-]+-\[#[0-9a-fA-F]{3,8}\]/g, use: "a colour token in app/globals.css" },
  { id: "radius-px", re: /(?<![\w-])(?:[a-z-]+:)*rounded(?:-[trbl]{1,2})?-\[[^\]]+\]/g, use: "rounded-md, lg, xl, 2xl, card, 3xl or full" },
  { id: "disabled-look", re: /disabled:opacity-(?!45\b)\d+/g, use: "disabled:opacity-45 (or the kit's Button)" },
];

async function* files(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* files(p);
    else if (/\.(tsx?|mjs)$/.test(e.name)) yield p;
  }
}

export async function scan() {
  /** { "components/x.tsx": { "text-size": 3 } } */
  const counts = {};
  const hits = [];
  for await (const f of files(join(ROOT, "components"))) {
    const rel = relative(ROOT, f).split("\\").join("/");
    const lines = (await readFile(f, "utf8")).split("\n");
    lines.forEach((line, i) => {
      for (const r of RULES) {
        for (const m of line.matchAll(r.re)) {
          (counts[rel] ??= {})[r.id] = (counts[rel]?.[r.id] ?? 0) + 1;
          hits.push({ file: rel, line: i + 1, rule: r, token: m[0] });
        }
      }
    });
  }
  return { counts, hits };
}

async function main() {
  const { counts, hits } = await scan();
  if (process.argv.includes("--update")) {
    await writeFile(ALLOW, JSON.stringify(counts, null, 2) + "\n");
    console.log(`Allow-list updated: ${hits.length} known uses.`);
    return;
  }
  let allow = {};
  try {
    allow = JSON.parse(await readFile(ALLOW, "utf8"));
  } catch {
    allow = {};
  }
  const over = [];
  let shrunk = false;
  for (const [file, byRule] of Object.entries(counts))
    for (const [rule, n] of Object.entries(byRule)) {
      const ok = allow[file]?.[rule] ?? 0;
      if (n > ok) over.push({ file, rule, n, ok });
    }
  for (const [file, byRule] of Object.entries(allow))
    for (const [rule, ok] of Object.entries(byRule)) if ((counts[file]?.[rule] ?? 0) < ok) shrunk = true;
  if (over.length) {
    console.error("Style guard: new uses of retired styles\n");
    for (const o of over) {
      const r = RULES.find((x) => x.id === o.rule);
      console.error(`  ${o.file}: ${o.rule} ${o.n} (allowed ${o.ok}). Use ${r.use}.`);
      for (const h of hits.filter((x) => x.file === o.file && x.rule.id === o.rule)) console.error(`    line ${h.line}: ${h.token}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log(`Style guard: OK (${hits.length} known uses left to migrate).`);
  if (shrunk) console.log("Some allowed uses are gone: run `node scripts/check-styles.mjs --update` so they can't come back.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
