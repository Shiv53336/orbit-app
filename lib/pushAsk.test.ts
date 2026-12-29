import { describe, expect, it } from "vitest";
import { ASK_AGAIN_MS, pushCardHidden, pushCardNotNow } from "./pushAsk";

describe("the card that offers notifications", () => {
  const now = 1_800_000_000_000;
  it("comes back a week after 'Not now', and stops after the third", () => {
    let prefs = {};
    expect(pushCardHidden(prefs, now)).toBe(false);
    prefs = pushCardNotNow(prefs, now);
    expect(pushCardHidden(prefs, now + 1000)).toBe(true);
    expect(pushCardHidden(prefs, now + ASK_AGAIN_MS + 1)).toBe(false);
    prefs = pushCardNotNow(prefs, now + ASK_AGAIN_MS + 1);
    expect(pushCardHidden(prefs, now + 3 * ASK_AGAIN_MS)).toBe(false);
    prefs = pushCardNotNow(prefs, now + 3 * ASK_AGAIN_MS);
    // Three times is an answer
    expect(pushCardHidden(prefs, now + 100 * ASK_AGAIN_MS)).toBe(true);
  });
  it("someone who dismissed it for good in an older version is offered it again, with that counted as their first", () => {
    const old = { pushCardDismissed: true };
    expect(pushCardHidden(old, now)).toBe(false);
    expect(pushCardNotNow(old, now).pushCardLater).toEqual({ until: now + ASK_AGAIN_MS, times: 2 });
  });
});
