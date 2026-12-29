import { describe, expect, it } from "vitest";
import { findCode, makeInviteCode, normalizeCode } from "./ids";
import { codeFromInput } from "./router";

describe("invite codes", () => {
  it("a code that itself begins with ORB can be typed without its ORB-", () => {
    expect(normalizeCode("ORBUC77C59X")).toBe("ORB-ORBUC77C59X");
    expect(normalizeCode("orb-orbuc77c59x")).toBe("ORB-ORBUC77C59X");
    expect(normalizeCode("ORBORBUC77C59X")).toBe("ORB-ORBUC77C59X");
    expect(normalizeCode("ORBGOA7K2MX9QP")).toBe("ORB-GOA7K2MX9QP");
    expect(normalizeCode("orb goa7k2mx9qp")).toBe("ORB-GOA7K2MX9QP");
    expect(normalizeCode("ORB-HIM42")).toBe("ORB-HIM42");
  });
  it("whatever way a real code is typed, the same one comes out", () => {
    for (const name of ["東京", "Goa", "Orbit reunion", "काशी यात्रा", "Orbs"])
      for (let i = 0; i < 40; i++) {
        const code = makeInviteCode(name);
        for (const typed of [code, code.toLowerCase(), code.slice(4), code.slice(4).toLowerCase(), code.replace("-", ""), code.replace("-", " "), `Join me on Orbit. Code: ${code}`]) expect(codeFromInput(typed), typed).toBe(code);
      }
  });
  it("the word Orbit in a message is not the code", () => {
    expect(codeFromInput("Join me on Orbit. Code: ORB-GOA7K2MX9QP")).toBe("ORB-GOA7K2MX9QP");
    expect(codeFromInput("Orbit code GOA7K2MX9QP, see you there")).toBe("ORB-GOA7K2MX9QP");
    expect(codeFromInput("My code for orbit is ORB–GOA7K2MX9QP")).toBe("ORB-GOA7K2MX9QP");
    expect(findCode("Orbit")).toBeNull();
    expect(findCode("Get Orbit on Google Play")).toBeNull();
  });
  it("a message without a code has none", () => {
    for (const t of ["hello please join my trip", "join my trip", "see you at 10 on the 23rd", "", "   ", "https://example.com/not/an/invite"]) expect(findCode(t), t).toBeNull();
    expect(codeFromInput("GOA7 K2MX 9QP")).toBe("ORB-GOA7K2MX9QP");
  });
});
