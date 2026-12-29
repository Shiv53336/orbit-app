import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { base64ToBlob, holdShared, labelOfText, shareKind, takeHeldShared } from "./shareIn";

describe("share to Orbit", () => {
  it("names shared text by its subject or first words", () => {
    expect(labelOfText("Day 1 Chandrapur darshan at 6am then drive to Asifabad for lunch")).toBe("Day 1 Chandrapur darshan at 6am then drive…");
    expect(labelOfText("Goa plan", "  Trip plan from Ravi ")).toBe("Trip plan from Ravi");
  });

  it("turns the file the app saved back into its bytes", async () => {
    const blob = base64ToBlob(btoa("%PDF-1.4 hello"), "application/pdf");
    expect(blob.type).toBe("application/pdf");
    expect(await blob.text()).toBe("%PDF-1.4 hello");
  });

  it("sends a track file to the track screen whatever type the phone gives it, and says no to files Orbit can't read", () => {
    const file = (name: string, type: string) => ({ file: new File(["x"], name, { type }), label: name });
    expect(shareKind(file("Morning walk.gpx", "application/gpx+xml"))).toBe("track");
    expect(shareKind(file("day2.GPX", "application/octet-stream"))).toBe("track");
    expect(shareKind(file("route.kml", "text/xml"))).toBe("track");
    expect(shareKind(file("route", "application/vnd.google-earth.kmz"))).toBe("track");
    expect(shareKind(file("ticket.pdf", "application/octet-stream"))).toBe("plan");
    expect(shareKind(file("shot", "image/jpeg"))).toBe("plan");
    expect(shareKind({ text: "Day 1 Jaipur", label: "Day 1 Jaipur" })).toBe("plan");
    expect(shareKind(file("feed.xml", "text/xml"))).toBe("other");
    expect(shareKind(file("app.bin", "application/octet-stream"))).toBe("other");
  });

  it("asks Android for every type a GPX or KML file is shared as", () => {
    const manifest = readFileSync("android/app/src/main/AndroidManifest.xml", "utf8");
    for (const type of ["application/gpx+xml", "application/vnd.google-earth.kml+xml", "application/vnd.google-earth.kmz", "application/xml", "text/xml", "application/octet-stream"]) expect(manifest).toContain(`android:mimeType="${type}"`);
  });

  it("hands the item over once, between picking the trip and its import opening", () => {
    holdShared("t1", { text: "plan", label: "plan" });
    expect(takeHeldShared("t1")?.text).toBe("plan");
    expect(takeHeldShared("t1")).toBeNull();
  });

  it("never opens one trip's file in another", () => {
    holdShared("t1", { text: "north", label: "north" });
    holdShared("t2", { text: "south", label: "south" });
    expect(takeHeldShared("t3")).toBeNull();
    expect(takeHeldShared("t1")?.text).toBe("north");
    expect(takeHeldShared("t2")?.text).toBe("south");
  });
});
