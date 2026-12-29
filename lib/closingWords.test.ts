import { describe, expect, it } from "vitest";
import { closingSaid, saysClosingTime } from "./closingWords";

describe("closing time words", () => {
  it("tells a closing time from a closing day", () => {
    expect(saysClosingTime("⏰ Closes 5:00 PM")).toBe(true);
    expect(saysClosingTime("Closes at 17:00 sharp")).toBe(true);
    expect(saysClosingTime("Closes Mondays")).toBe(false);
    expect(saysClosingTime("Closes on public holidays")).toBe(false);
  });
  it("hides the closing time only when the note gives it", () => {
    expect(closingSaid("Gate opens 11:00 AM", "13:00")).toBe(false);
    expect(closingSaid("Opens 1:00 PM", "13:00")).toBe(false);
    expect(closingSaid("Closes at 1:00 PM for lunch", "13:00")).toBe(true);
    expect(closingSaid("Open until 11:00 PM", "13:00")).toBe(false);
    expect(closingSaid("", "13:00")).toBe(false);
  });
});
