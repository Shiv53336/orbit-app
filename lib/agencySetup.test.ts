import { describe, expect, it } from "vitest";
import { agencyInitials } from "./agency";
import { fitSign, LOGO_COLOURS, LOGO_KINDS, logoInitials, needsNoPicture, noteLogo, payWays, readLogo, samePick, withCountryCode } from "./agencySetup";

/** The smallest file with a JPEG's front: start, a JFIF header, then the picture's own data */
const jpeg = (rest = "\xff\xdb\x00\x04ab\xff\xd9") => `data:image/jpeg;base64,${btoa(`\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00${rest}`)}`;
const bytes = (logo: string) => atob(logo.split(",")[1]);

describe("the note inside a logo", () => {
  it("reads back every ready-made logo in every colour", () => {
    for (const kind of LOGO_KINDS) for (let colour = 0; colour < LOGO_COLOURS.length; colour++) expect(readLogo(noteLogo(jpeg(), { kind, colour }))).toEqual({ kind, colour });
  });

  it("keeps the picture: only a comment is added, after the first header", () => {
    const plain = bytes(jpeg());
    const noted = bytes(noteLogo(jpeg(), { kind: "temple", colour: 2 }));
    const at = noted.indexOf("\xff\xfe");
    expect(at).toBe(20);
    const end = at + 2 + (noted.charCodeAt(at + 2) << 8) + noted.charCodeAt(at + 3);
    expect(noted.slice(0, at) + noted.slice(end)).toBe(plain);
  });

  it("stays the kind of address the shared trip page accepts", () => {
    expect(noteLogo(jpeg(), { kind: "star", colour: 5 })).toMatch(/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/);
  });

  it("a second note takes the place of the first", () => {
    const twice = noteLogo(noteLogo(jpeg(), { kind: "star", colour: 5 }), { kind: "plane", colour: 1 });
    expect(readLogo(twice)).toEqual({ kind: "plane", colour: 1 });
    expect(bytes(twice).split("orbit-logo:")).toHaveLength(2);
  });

  it("a photo keeps its picture and the shop's colour", () => {
    const src = noteLogo(jpeg(), { kind: "photo", colour: 3 });
    expect(readLogo(src)).toEqual({ kind: "photo", colour: 3, src });
  });

  it("takes logos saved before this for what they are", () => {
    expect(readLogo(null)).toEqual({ kind: "initials", colour: 0 });
    expect(readLogo(undefined)).toEqual({ kind: "initials", colour: 0 });
    expect(readLogo(jpeg())).toEqual({ kind: "photo", colour: 0, src: jpeg() });
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(readLogo(png)).toEqual({ kind: "photo", colour: 0, src: png });
    expect(noteLogo(png, { kind: "photo", colour: 2 })).toBe(png);
    expect(readLogo("data:image/jpeg;base64,not base64!")).toMatchObject({ kind: "photo", colour: 0 });
  });

  it("shows a drawing or a colour it does not know as the picture it is", () => {
    const newer = noteLogo(jpeg(), { kind: "balloon" as "star", colour: 1 });
    expect(readLogo(newer)).toEqual({ kind: "photo", colour: 1, src: newer });
    expect(readLogo(noteLogo(jpeg(), { kind: "star", colour: 99 }))).toEqual({ kind: "star", colour: 0 });
  });

  it("tells one pick from another", () => {
    expect(samePick({ kind: "star", colour: 1 }, { kind: "star", colour: 1 })).toBe(true);
    expect(samePick({ kind: "star", colour: 1 }, { kind: "star", colour: 2 })).toBe(false);
    expect(samePick({ kind: "photo", colour: 0, src: "a" }, { kind: "photo", colour: 0, src: "b" })).toBe(false);
  });
});

describe("initials for the logo", () => {
  it("are the ones the rest of the app shows, for a name in letters", () => {
    for (const name of ["Shree Yatra Travels", "Wanderlust", "The Grand Tours", "o", "श्री यात्रा", "长城旅行社", "رحلات الشرق"]) expect(logoInitials(name)).toBe(agencyInitials(name));
  });

  it("never cut an emoji in half, and skip signs", () => {
    expect(logoInitials("🚌 Bus Tours")).toBe("🚌B");
    expect(logoInitials("👨‍👩‍👧 Family")).toBe("👨‍👩‍👧F");
    expect(logoInitials("🇮🇳 India Tours")).toBe("🇮🇳I");
    expect(logoInitials("(Blue) & Sky")).toBe("BS");
    expect(logoInitials("")).toBe("?");
    expect(logoInitials("  --  ")).toBe("?");
  });

  it("navy initials need no picture, unless other screens would write them wrong", () => {
    expect(needsNoPicture({ kind: "initials", colour: 0 }, "Shree Yatra Travels")).toBe(true);
    expect(needsNoPicture({ kind: "initials", colour: 1 }, "Shree Yatra Travels")).toBe(false);
    expect(needsNoPicture({ kind: "star", colour: 0 }, "Shree Yatra Travels")).toBe(false);
    expect(needsNoPicture({ kind: "initials", colour: 0 }, "🚌 Bus Tours")).toBe(false);
  });
});

describe("the name on the shop's sign", () => {
  // Every character half as wide as it is tall
  const width = (t: string) => [...t].length * 0.5;
  it("is as large as it may be, then smaller, then cut", () => {
    expect(fitSign("Blue", width, 200, 18, 10)).toEqual({ text: "Blue", size: 18 });
    expect(fitSign("a".repeat(30), width, 200, 18, 10)).toEqual({ text: "a".repeat(30), size: 200 / 15 });
    expect(fitSign("a".repeat(50), width, 200, 18, 10)).toEqual({ text: `${"a".repeat(39)}…`, size: 10 });
  });

  it("is not cut through an emoji", () => {
    const { text } = fitSign("👨‍👩‍👧".repeat(12), () => 30, 100, 18, 10);
    expect(text).toBe("👨‍👩‍👧…");
  });
});

describe("a number without its country code", () => {
  it("gets the code of the country the phone is in", () => {
    expect(withCountryCode("90000 20001", "IN")).toBe("+91 90000 20001");
    expect(withCountryCode("090000 20001", "IN")).toBe("+91 90000 20001");
    expect(withCountryCode("07700 900456", "GB")).toBe("+44 7700 900456");
    expect(withCountryCode("(415) 555-0135", "US")).toBe("+1 415 555-0135");
    expect(withCountryCode("(0) 7700 900456", "GB")).toBe("+44 7700 900456");
    expect(withCountryCode("91 90000 20001", "IN")).toBe("+91 90000 20001");
  });

  it("a landline is written as it is called from abroad", () => {
    expect(withCountryCode("020 7946 0958", "GB")).toBe("+44 20 7946 0958");
    expect(withCountryCode("(0)20 7946 0958", "GB")).toBe("+44 20 7946 0958");
    // Italy keeps its 0
    expect(withCountryCode("06 6982 1234", "IT")).toBe("+39 06 6982 1234");
    expect(withCountryCode("391 234 5678", "IT")).toBe("+39 391 234 5678");
    expect(withCountryCode("39 06 6982 1234", "IT")).toBe("+39 06 6982 1234");
    // Russia dials 8 in front at home; 84 is Vietnam
    expect(withCountryCode("8 495 123-45-67", "RU")).toBe("+7 495 123-45-67");
    expect(withCountryCode("8 (912) 345-67-89", "RU")).toBe("+7 912 345-67-89");
    expect(withCountryCode("7 912 345-67-89", "RU")).toBe("+7 912 345-67-89");
    expect(withCountryCode("8 495 123-45-67", null)).toBeNull();
    expect(withCountryCode("8 495 123-45-67", "IN")).toBeNull();
    expect(withCountryCode("020 2612 3456", "IN")).toBe("+91 20 2612 3456");
    expect(withCountryCode("03-1234-5678", "JP")).toBe("+81 3-1234-5678");
    expect(withCountryCode("1 415 555 0135", "US")).toBe("+1 415 555 0135");
    expect(withCountryCode("020 7946 0958", "US")).toBeNull();
  });

  it("half a number is not taken for a whole one", () => {
    expect(withCountryCode("90000 2000", "IN")).toBeNull();
    expect(withCountryCode("020 7946", "GB")).toBeNull();
    expect(withCountryCode("8 495 123", "RU")).toBeNull();
  });

  it("is left alone when the code is there, or can't be told", () => {
    expect(withCountryCode("+91 90000 20001", "IN")).toBeNull();
    expect(withCountryCode("0091 90000 20001", "IN")).toBeNull();
    expect(withCountryCode("12345", "IN")).toBeNull();
    expect(withCountryCode("90000 20001", null)).toBeNull();
    expect(withCountryCode("447700900456", null)).toBe("+447700900456");
    expect(withCountryCode("", "IN")).toBeNull();
  });
});

describe("how travellers pay, in short lines", () => {
  it("one line for each way", () => {
    expect(payWays({ upi: "shreeyatra@upi" })).toEqual(["UPI, shreeyatra@upi"]);
    expect(payWays({ link: "https://www.pay.bank.com/shree/", bank: "Account 1" })).toEqual(["pay.bank.com/shree", "Bank details"]);
    expect(payWays(undefined)).toEqual([]);
  });
});
