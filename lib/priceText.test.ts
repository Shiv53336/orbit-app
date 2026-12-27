import { describe, expect, it } from "vitest";
import { formatLike, priceCurrency, readPrice, yearlySaving } from "../components/screens/priceText";

const read = (s: string) => readPrice(s)!;

describe("reading a store price", () => {
  it("reads the number, its marks and the sign around it", () => {
    expect(read("₹799")).toMatchObject({ value: 799, prefix: "₹", decimals: 0 });
    expect(read("$24.99")).toMatchObject({ value: 24.99, decimals: 2, decimalSep: "." });
    expect(read("24,99 €")).toMatchObject({ value: 24.99, decimalSep: ",", suffix: " €" });
    expect(read("₹1,499.00")).toMatchObject({ value: 1499, groupSep: "," });
    expect(readPrice("Free")).toBeNull();
    expect(readPrice(null)).toBeNull();
  });

  it("takes ₹ and INR as Indian rupees, and nothing else", () => {
    expect(read("₹799").currency).toBe("INR");
    expect(read("INR 799.00").currency).toBe("INR");
    // "Rs" is also written in Nepal, Sri Lanka, Pakistan and Mauritius, and inside other codes
    for (const s of ["Rs 1,400.00", "Rs. 450", "LKRs 1,500.00", "NPRs 1,200", "MURs 450.00", "PKR 1,400.00", "SLRs. 1,500"]) expect(read(s).currency, s).not.toBe("INR");
    expect(read("NPRs 1,200").currency).toBe("NPR");
    expect(read("LKR 1,500.00").currency).toBe("LKR");
    expect(read("MURs 450.00").currency).toBeNull();
    expect(read("RM 9.90").currency).toBe("MYR");
    expect(read("24,99 €").currency).toBe("EUR");
    expect(read("A$7.99").currency).toBe("AUD");
    expect(read("$4.99").currency).toBeNull();
  });

  it("books a shared sign only where the phone's region fits it", () => {
    expect(priceCurrency(read("Rs 1,400.00"), "en-IN")).toBe("INR");
    expect(priceCurrency(read("Rs 1,400.00"), "ne-NP")).toBe("NPR");
    expect(priceCurrency(read("Rs 1,400.00"), "si-LK")).toBe("LKR");
    // Pakistan and Mauritius: Orbit has no such currency, so nothing is booked (it used to be booked as INR)
    expect(priceCurrency(read("Rs 1,400.00"), "ur-PK")).toBeNull();
    expect(priceCurrency(read("Rs 450.00"), "en-MU")).toBeNull();
    expect(priceCurrency(read("MURs 450.00"), "en-IN")).toBeNull();
    expect(priceCurrency(read("$4.99"), "en-US")).toBe("USD");
    expect(priceCurrency(read("$4.99"), "en-AU")).toBe("AUD");
    expect(priceCurrency(read("$4.99"), "en-CA")).toBeNull();
    expect(priceCurrency(read("$4.99"), "en-IN")).toBeNull();
    expect(priceCurrency(read("₹799"), "en-US")).toBe("INR");
    expect(priceCurrency(read("24,99 €"), "en-US")).toBe("EUR");
  });

  it("groups digits the lakh way only for Indian rupees, or when the price shows it", () => {
    expect(formatLike(read("₹9,999.00"), 119988)).toBe("₹1,19,988.00");
    expect(formatLike(read("₹799"), 1234567)).toBe("₹12,34,567");
    // Not Indian: thousands, the way the store wrote it
    expect(formatLike(read("Rs 9,999.00"), 119988)).toBe("Rs 119,988.00");
    expect(formatLike(read("LKRs 9,999.00"), 119988)).toBe("LKRs 119,988.00");
    expect(formatLike(read("NPRs 9,999"), 119988)).toBe("NPRs 119,988");
    expect(formatLike(read("$9,999.00"), 119988)).toBe("$119,988.00");
    // The price's own grouping wins when it is long enough to show one
    expect(formatLike(read("Rs 1,49,900.00"), 1798800)).toBe("Rs 17,98,800.00");
    expect(formatLike(read("₹149,900.00"), 1798800)).toBe("₹1,798,800.00");
    expect(formatLike(read("1.499,00 €"), 17988)).toBe("17.988,00 €");
  });

  it("works out the yearly saving", () => {
    expect(yearlySaving(read("₹199"), read("₹1,499"))).toBe(37);
    expect(yearlySaving(read("₹199"), null)).toBeNull();
  });
});
