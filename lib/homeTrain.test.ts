import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ride = readFileSync("components/screens/home/TrainRide.tsx", "utf8");
const css = readFileSync("components/screens/home/home.css", "utf8");

describe("the train on Home", () => {
  it("has its film and its still, small enough to be in the app", () => {
    const files = [...ride.matchAll(/"\/(art\/home-train\.[^"]+)"/g)].map((m) => `public/${m[1]}`);
    expect(files.sort()).toEqual(["public/art/home-train.mp4", "public/art/home-train.webp"]);
    expect(statSync(files[0]).size).toBeLessThan(1_500_000);
    expect(statSync(files[1]).size).toBeLessThan(120_000);
  });
  it("has a film that can start before all of it is there, without sound", () => {
    const film = readFileSync("public/art/home-train.mp4");
    expect(film.indexOf("moov")).toBeLessThan(film.indexOf("mdat"));
    expect(film.includes("mp4a")).toBe(false);
  });
  it("is shown in the shape it was drawn in", () => {
    const still = readFileSync("public/art/home-train.webp");
    // VP8 frame header: width and height, 14 bits each
    const at = still.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
    const size = [still.readUInt16LE(at + 3) & 0x3fff, still.readUInt16LE(at + 5) & 0x3fff];
    expect(css).toContain(`aspect-ratio: ${size[0]} / ${size[1]}`);
  });
});
