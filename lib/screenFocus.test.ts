import { describe, expect, it } from "vitest";
import { PLACE_WAIT, placeStep } from "./screenFocus";

const now = { waited: 100, covered: false, held: false, ready: true };

describe("where a screen reader is put when the screen changes", () => {
  it("goes to the new screen's heading", () => {
    expect(placeStep(now)).toBe("go");
  });

  it("waits for a trip that is still opening, but not for ever", () => {
    expect(placeStep({ ...now, ready: false })).toBe("wait");
    expect(placeStep({ ...now, ready: false, waited: PLACE_WAIT + 1 })).toBe("stop");
    expect(placeStep({ ...now, waited: PLACE_WAIT + 1 })).toBe("stop");
  });

  it("waits as long as it takes while the screen says that it is loading", () => {
    expect(placeStep({ ...now, ready: false, loading: true, waited: PLACE_WAIT + 1 })).toBe("wait");
    // Back on the loading screen goes with it
    expect(placeStep({ ...now, held: true, loading: true })).toBe("wait");
  });

  it("leaves the focus where a field, a tab or the desk's table has it", () => {
    expect(placeStep({ ...now, held: true })).toBe("stop");
  });

  it("lets a sheet finish first: it gives the focus back itself", () => {
    expect(placeStep({ ...now, covered: true })).toBe("wait");
    expect(placeStep({ ...now, covered: true, held: true })).toBe("wait");
  });
});
