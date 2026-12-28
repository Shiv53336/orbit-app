import { describe, expect, it } from "vitest";
import { newerAgency, type Agency } from "./agency";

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
