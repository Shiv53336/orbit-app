import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
const ROOT = process.env.ORBIT || new URL("..", import.meta.url).pathname;
const tryf = (p) => { for (const c of [p, p + ".ts", p + ".tsx", p + "/index.ts"]) if (existsSync(c) && statSync(c).isFile()) return c; };
export async function resolve(s, ctx, next) {
  let p; if (s.startsWith("@/")) p = path.join(ROOT, s.slice(2)); else if (s.startsWith(".") && ctx.parentURL?.startsWith("file:")) p = path.resolve(path.dirname(fileURLToPath(ctx.parentURL)), s);
  const f = p && tryf(p); if (f) return { url: pathToFileURL(f).href, shortCircuit: true, format: f.endsWith(".ts") ? "module-typescript" : undefined };
  return next(s, ctx);
}
