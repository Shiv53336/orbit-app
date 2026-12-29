import { describe, expect, it } from "vitest";
import { countryOfNumber, deviceRegion, dialCountries, intlNumber } from "./phone";

describe("which country a number is from", () => {
  it("keeps a number's own country code", () => {
    expect(intlNumber("+44 7700 900123")).toBe("447700900123");
    expect(intlNumber("0044 7700 900222")).toBe("447700900222");
    expect(intlNumber("+44 (0)7700 900789")).toBe("447700900789");
    expect(intlNumber("+44 07700 900456")).toBe("447700900456");
    expect(intlNumber("+977 984-1234567", ["IN"])).toBe("9779841234567");
    expect(intlNumber("+1 (650) 555-0137", ["IN"])).toBe("16505550137");
  });

  it("never guesses a country for a number without one", () => {
    expect(intlNumber("07700900456")).toBeNull();
    expect(intlNumber("01112345678")).toBeNull();
    expect(intlNumber("415-555-0133")).toBeNull();
    expect(intlNumber("123")).toBeNull();
    expect(intlNumber("")).toBeNull();
  });

  it("uses the trip's country when the number has the shape of a mobile there", () => {
    expect(intlNumber("07700900456", ["GB"])).toBe("447700900456");
    expect(intlNumber("01112345678", ["MY"])).toBe("601112345678");
    expect(intlNumber("0123456789", ["MY"])).toBe("60123456789");
    expect(intlNumber("415-555-0133", ["US"])).toBe("14155550133");
    expect(intlNumber("(415) 555-0132", ["TZ", "US"])).toBe("14155550132");
    expect(intlNumber("0412 345 679", ["NP", "AU"])).toBe("61412345679");
    expect(intlNumber("9123 4567", ["SG"])).toBe("6591234567");
    // A British number on a Nepali agency's trip is not a Nepali number
    expect(intlNumber("07700900456", ["NP"])).toBeNull();
    expect(intlNumber("9801234568", ["NP", "GB"])).toBe("9779801234568");
  });

  it("a Russian number typed with its 8 at home: a mobile gets 7, a landline is nobody's in Vietnam", () => {
    expect(intlNumber("8 912 345-67-89", ["RU"])).toBe("79123456789");
    expect(intlNumber("8 495 123-45-67", ["RU"])).toBeNull();
    expect(deviceRegion("Europe/Moscow", "ru-RU")).toBe("RU");
  });

  it("reads a full number that lost its plus", () => {
    expect(intlNumber("60192007992", ["MY"])).toBe("60192007992");
    expect(intlNumber("1-415-555-0135", ["US"])).toBe("14155550135");
    expect(intlNumber("91 98220 11111", ["IN"])).toBe("919822011111");
    expect(intlNumber("447700900456", ["NP"])).toBe("447700900456");
  });

  it("changes nothing for an Indian organiser", () => {
    for (const hints of [{ agencyPhone: "+91 98220 00000" }, { currency: "INR" }, { region: "IN" }, { agencyPhone: "020 2567 1234", currency: "USD", region: "IN" }, { agencyPhone: "98220 00000", currency: "INR", region: "NP" }]) {
      const where = dialCountries(hints);
      expect(where[0]).toBe("IN");
      expect(intlNumber("98220 11111", where)).toBe("919822011111");
      expect(intlNumber("098220-11111", where)).toBe("919822011111");
      expect(intlNumber("7700900456", where)).toBe("917700900456");
      expect(intlNumber("2025671234", where)).toBe("912025671234");
      expect(intlNumber("919822011111", where)).toBe("919822011111");
      expect(intlNumber("+44 7700 900123", where)).toBe("447700900123");
      expect(intlNumber("123", where)).toBeNull();
    }
  });

  it("orders the likely countries: the agency's number, the trip's own currency, this phone, then a currency quoted abroad", () => {
    expect(dialCountries({ agencyPhone: "+977 980-1234567", currency: "GBP", region: "NP" })).toEqual(["NP", "GB"]);
    expect(dialCountries({ agencyPhone: "03-2345 6789", currency: "MYR", region: "SA" })).toEqual(["MY", "SA"]);
    expect(dialCountries({ agencyPhone: "+255 754 123 456", currency: "USD", region: "TZ" })).toEqual(["TZ", "US"]);
    expect(dialCountries({ currency: "EUR" })).toEqual([]);
    expect(dialCountries({ region: "CA" })).toEqual(["US"]);
    expect(dialCountries({})).toEqual([]);
  });

  it("tells the country of a number and of a phone", () => {
    expect(countryOfNumber("+255 754 123 456")).toBe("TZ");
    expect(countryOfNumber("0044 20 7946 0000")).toBe("GB");
    expect(countryOfNumber("98220 11111")).toBeNull();
    expect(deviceRegion("Asia/Kolkata", "en-US")).toBe("IN");
    expect(deviceRegion("Asia/Kuala_Lumpur", "ms-MY")).toBe("MY");
    expect(deviceRegion("Etc/UTC", "en-GB")).toBe("GB");
    expect(deviceRegion("Etc/UTC", "en")).toBeNull();
  });
});

describe("countries with numbers as long as American ones (AGT-1)", () => {
  it("a Colombian or Mexican number is never taken for an American one", () => {
    const co = dialCountries({ agencyPhone: "+57 1 234 5678", currency: "USD", region: "CO" });
    expect(co).toEqual(["CO", "US"]);
    // It may be from either country: the screen asks for the code, and nobody is guessed at
    expect(intlNumber("310 234 5678", co)).toBeNull();
    expect(intlNumber("310 234 5678", dialCountries({ agencyPhone: "+57 1 234 5678", region: "CO" }))).toBe("573102345678");
    expect(intlNumber("+57 310 234 5678", co)).toBe("573102345678");
    const mx = dialCountries({ agencyPhone: "+52 55 1234 5678", currency: "USD", region: "MX" });
    expect(intlNumber("55 1234 5678", mx)).toBeNull();
    expect(intlNumber("55 1234 5678", ["MX"])).toBe("525512345678");
    expect(intlNumber("310 234 5678", ["US"])).toBe("13102345678");
  });

  it("an agency from a country Orbit has no rules for: the number is asked for with its code", () => {
    expect(intlNumber("310 234 5678", dialCountries({ agencyPhone: "+502 2345 6789", currency: "USD" }))).toBeNull();
  });

  it("a Brazilian number is not a Vietnamese one", () => {
    expect(intlNumber("(84) 98765-4321")).toBeNull();
    expect(intlNumber("(84) 98765-4321", ["BR"])).toBe("5584987654321");
    expect(intlNumber("+84 912 345 678", ["BR"])).toBe("84912345678");
    expect(intlNumber("010-1234-5678", ["KR"])).toBe("821012345678");
  });

  it("knows a phone that is set to one of them", () => {
    expect(deviceRegion("America/Bogota", "es-CO")).toBe("CO");
    expect(deviceRegion("America/Mexico_City", "en-US")).toBe("MX");
    expect(deviceRegion("America/Sao_Paulo", "pt-BR")).toBe("BR");
    expect(deviceRegion("Asia/Seoul", "ko-KR")).toBe("KR");
    // English of the US on a phone in Ghana says nothing about where it is
    expect(deviceRegion("Africa/Accra", "en-US")).toBeNull();
  });
});
