import { describe, expect, it } from "vitest";
import { INTENT_FOR_MS, intentStands, newerAgency, type Agency } from "./agency";

const a = (over: Partial<Agency> = {}): Agency => ({ name: "Sahyadri Tours", city: "Pune", phone: "+919822011111", createdAt: 1, ...over }) as Agency;
const oldUpi = a({ how: { upiId: "old@upi" } } as Partial<Agency>);
const newUpi = a({ how: { upiId: "new@upi" } } as Partial<Agency>);

describe("agency details on two devices", () => {
  it("details changed on the laptop replace the phone's older copy", () => {
    expect(newerAgency({ agency: oldUpi, at: 100 }, { agency: newUpi, at: 200 })).toBe("remote");
  });

  it("the phone's old copy never goes back over the account's newer one", () => {
    // It was the phone's next save that put the old bank details back
    expect(newerAgency({ agency: oldUpi, at: 100, unsent: true }, { agency: newUpi, at: 200 })).toBe("remote");
    // A copy from before times were kept counts as the oldest
    expect(newerAgency({ agency: oldUpi }, { agency: newUpi, at: 200 })).toBe("remote");
    expect(newerAgency({ agency: oldUpi }, { agency: newUpi })).toBe("remote");
  });

  it("an edit made offline on this phone, later than the account's copy, is sent", () => {
    expect(newerAgency({ agency: newUpi, at: 300, unsent: true }, { agency: oldUpi, at: 200 })).toBe("send");
    expect(newerAgency({ agency: newUpi, at: 300 }, { agency: oldUpi, at: 200 })).toBe("send");
  });

  it("a new phone takes the account's copy; an agency never sent is sent; the same details change nothing", () => {
    expect(newerAgency({ agency: null }, { agency: newUpi, at: 200 })).toBe("remote");
    expect(newerAgency({ agency: null }, null)).toBe("keep");
    expect(newerAgency({ agency: null }, { agency: null })).toBe("keep");
    expect(newerAgency({ agency: newUpi, at: 5 }, null)).toBe("send");
    expect(newerAgency({ agency: newUpi, at: 5 }, { agency: newUpi, at: 5 })).toBe("keep");
    expect(newerAgency({ agency: newUpi, at: 5, unsent: true }, { agency: newUpi, at: 5 })).toBe("send");
  });
});

describe("leaving the agency side", () => {
  it("an agency removed on one device goes on the others, and is not sent back from them", () => {
    expect(newerAgency({ agency: newUpi, at: 100 }, { agency: null, at: 200, removed: true })).toBe("gone");
    // Set up again here after the removal: this copy is newer, and it is sent
    expect(newerAgency({ agency: newUpi, at: 300, unsent: true }, { agency: null, at: 200, removed: true })).toBe("send");
    expect(newerAgency({ agency: null, at: 200 }, { agency: null, at: 200, removed: true })).toBe("keep");
  });

  it("'I'm a travel agency', tapped before a sign-in that never happened, does not wait for the next person", () => {
    const now = 1_800_000_000_000;
    expect(intentStands(String(now - 60_000), now)).toBe(true);
    expect(intentStands(String(now - INTENT_FOR_MS - 1), now)).toBe(false);
    // As older versions stored it, with no time: let go
    expect(intentStands("1", now)).toBe(false);
    expect(intentStands(null, now)).toBe(false);
  });
});

