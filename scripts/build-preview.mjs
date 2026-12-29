// Builds .preview/index.html: the whole app (same components as the Next.js build) as ONE
// self-contained page — inline JS, compiled Tailwind and the Plus Jakarta Sans font as a data URI.
// Used to try v0 on a phone without deploying. Run: npm run preview:bundle
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("..", import.meta.url).pathname;

// `npm run preview:local`: the app on this device's own storage, with no account and no cloud, so a screen can
// be opened with made-up trips (what the design checks use). Written to its own file.
const local = process.argv.includes("--local");
const outFile = `${root}.preview/${local ? "local" : "index"}.html`;

const js = await build({
  entryPoints: [`${root}scripts/preview-entry.tsx`],
  bundle: true,
  write: false,
  // Nothing is written there: esbuild asks for a folder so it can hand back the stylesheets that components
  // import (components/desk/desk.css) beside the script.
  outdir: `${root}.preview`,
  format: "iife",
  minify: true,
  target: "es2020",
  jsx: "automatic",
  tsconfig: `${root}tsconfig.json`,
  logLevel: "error",
  // the video encoder is loaded on demand in the app; the one-file preview leaves it out
  external: ["mediabunny"],
  define: {
    // Any setting not named below reads as not set, as it does in a build without it
    "process.env": "{}",
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_DISABLE_SW": '"1"',
    "process.env.NEXT_PUBLIC_STATIC_EXPORT": '"1"',
    "process.env.NEXT_PUBLIC_ROUTER_URL": '""',
    ...(local ? { "process.env.NEXT_PUBLIC_AUTH_PROVIDER": '"device"', "process.env.NEXT_PUBLIC_REPO_PROVIDER": '"local"' } : {}),
  },
});

const cssIn = await readFile(`${root}app/globals.css`, "utf8");
const css = (await postcss([tailwind({ base: root })]).process(cssIn, { from: `${root}app/globals.css` })).css;

// Stylesheets imported by components, after the app's own so they win as they do in the Next.js build
const output = (ext) => js.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? "";
const componentCss = output(".css");

const font = await readFile(`${root}node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2`);
const fontFace = `@font-face{font-family:"Plus Jakarta Sans Variable";font-style:normal;font-display:swap;font-weight:100 900;src:url(data:font/woff2;base64,${font.toString("base64")}) format("woff2")}`;

const hand = await readFile(`${root}node_modules/@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2`);
const handFace = `@font-face{font-family:"Caveat Variable";font-style:normal;font-display:swap;font-weight:400 700;src:url(data:font/woff2;base64,${hand.toString("base64")}) format("woff2")}`;

const script = output(".js").replace(/<\/script/gi, "<\\/script");
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#14213D">
<title>Orbit v0 preview</title>
<style>${fontFace}${handFace}${css}${componentCss}</style>
</head>
<body class="font-sans text-slate-800 antialiased">
<div id="root"></div>
<script>${script}</script>
</body>
</html>
`;

await mkdir(`${root}.preview`, { recursive: true });
await writeFile(outFile, html);
console.log(`${outFile.slice(root.length)}  ${(html.length / 1024).toFixed(0)} KB`);
