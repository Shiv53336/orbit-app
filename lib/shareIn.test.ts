import { describe, expect, it } from "vitest";
import { base64ToBlob, holdShared, labelOfText, takeHeldShared } from "./shareIn";

describe("share to Orbit", () => {
  it("names shared text by its subject or first words", () => {
    expect(labelOfText("Day 1 Srisailam darshan at 6am then drive to Mahanandi for lunch")).toBe("Day 1 Srisailam darshan at 6am then drive…");
    expect(labelOfText("Goa plan", "  Trip plan from Ravi ")).toBe("Trip plan from Ravi");
  });

  it("turns the file the app saved back into its bytes", async () => {
    const blob = base64ToBlob(btoa("%PDF-1.4 hello"), "application/pdf");
    expect(blob.type).toBe("application/pdf");
    expect(await blob.text()).toBe("%PDF-1.4 hello");
  });

  it("hands the item over once, between picking the trip and its import opening", () => {
    holdShared({ text: "plan", label: "plan" });
    expect(takeHeldShared()?.text).toBe("plan");
    expect(takeHeldShared()).toBeNull();
  });
});
