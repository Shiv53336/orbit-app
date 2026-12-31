import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { followLostPictures } from "./lostPictures";

/** A stand-in for an img, and for the page around some */
function picture(src: string, nodeName = "IMG") {
  const has = new Map([["src", src]]);
  const asked: string[] = [];
  return {
    nodeName,
    asked,
    getAttribute: (k: string) => has.get(k) ?? null,
    setAttribute: (k: string, v: string) => {
      has.set(k, v);
      if (k === "src") asked.push(v);
    },
    removeAttribute: (k: string) => void has.delete(k),
    lost: () => has.has("data-lost"),
  };
}
function page(all: ReturnType<typeof picture>[]) {
  const on = new Map<string, (e: unknown) => void>();
  const add = (k: string, f: (e: unknown) => void) => void on.set(k, f);
  const off = (k: string) => void on.delete(k);
  const doc = { addEventListener: add, removeEventListener: off, querySelectorAll: () => all.filter((p) => p.lost()) };
  const stop = followLostPictures(doc as unknown as Document, { addEventListener: add, removeEventListener: off } as unknown as Window);
  return { on, stop, say: (kind: string, target: unknown = null) => on.get(kind)?.({ target }) };
}

describe("a picture that can't be had", () => {
  it("is hidden, comes back when it loads after all, and is asked for again with the signal", () => {
    const cover = picture("/art/lake.jpg");
    const stop = picture("/art/p-temple.jpg");
    const p = page([cover, stop]);
    p.say("error", cover);
    expect([cover.lost(), stop.lost()]).toEqual([true, false]);
    p.say("online");
    expect(cover.asked).toEqual(["/art/lake.jpg"]);
    expect(stop.asked).toEqual([]);
    p.say("load", cover);
    expect(cover.lost()).toBe(false);
  });
  it("is the only thing it touches: not a script or the page itself, and nothing once it is stopped", () => {
    const script = picture("/x.js", "SCRIPT");
    const p = page([script]);
    p.say("error", script);
    p.say("error", null);
    expect(script.lost()).toBe(false);
    p.stop();
    expect(p.on.size).toBe(0);
  });
  it("has its rule in the styles, and is followed in the app and on a shared plan", () => {
    expect(readFileSync("app/globals.css", "utf8")).toMatch(/img\[data-lost\] \{\s*opacity: 0 !important;/);
    for (const f of ["components/OrbitApp.tsx", "components/share/SharedTripPage.tsx"]) expect(readFileSync(f, "utf8"), f).toContain("followLostPictures()");
  });
});
