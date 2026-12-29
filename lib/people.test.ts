import { describe, expect, it } from "vitest";
import { withPrivate } from "./agencyPrivate";
import { deviceFrom, doToday, idsMissing, parsePeople, readPeople, sendWay, tidyPhone, tripDialCountries, whatsappUrl } from "./people";
import type { Member, Trip } from "./types";

const m = (id: string, userId: string | null = null): Member => ({ id, name: id, color: "indigo", userId, role: "member" });
const trip = (x: Partial<Trip> = {}): Trip =>
  ({ id: "t", name: "Kashi", startDate: "2027-01-05", days: [{ title: "", stops: [] }], ownerId: "agent", agency: { ownerId: "agent", name: "SH" }, members: [m("a", "agent"), m("b", "ub"), m("c")], ...x }) as unknown as Trip;

describe("parsePeople", () => {
  it("keeps the phone number with its name", () => {
    expect(parsePeople("1. Sunita Kale\n2) Vikram Nair, +91 98220 11111\n98220-22222; Meera  Joshi\nRavi 9822033333")).toEqual([
      { name: "Sunita Kale", phone: "" },
      { name: "Vikram Nair", phone: "+919822011111" },
      { name: "Meera Joshi", phone: "9822022222" },
      { name: "Ravi", phone: "9822033333" },
    ]);
  });
  it("takes several names on a line, and skips repeats, bare numbers and names already there", () => {
    expect(parsePeople("Asha, Ravi; ravi\n9822011111\n--\nMeera", ["MEERA"])).toEqual([
      { name: "Asha", phone: "" },
      { name: "Ravi", phone: "" },
    ]);
  });
});

describe("pasted lists from abroad", () => {
  // The lists the hands-on testers pasted (made-up people)
  const TREK = `1. Oliver Bennett, +44 7700 900123
2. Charlotte Hughes, 07700 900456
3. James O'Connor +44 (0)7700 900789
4) Amelia Clarke-Wright; +44-7700-900111
5. Dr. Henry Whitfield, 0044 7700 900222
6. Sophie Turner, +61 412 345 678
7. Jack Nguyen, 0412 345 679
8. Mia Papadopoulos\t+61 2 9374 4000
9. Liam McKenzie (0413) 555 010
10. Ngawang Sherpa (guide), +977 984-1234567
11. Isla Robertson, isla.r@example.com
12. Noah Wilson, 9801234568`;
  const SAFARI = `Robert Hartwell, (415) 555-0132
Susan Hartwell, 415-555-0133
Emily Hartwell-Nguyen, +1 415 555 0134
Michael Nguyen, 1-415-555-0135
Grace Hartwell, 415.555.0136
William "Bill" Hartwell Jr., +1 (650) 555-0137`;

  it("reads twelve trekkers as twelve people, each with their number", () => {
    const got = parsePeople(TREK);
    expect(got.map((p) => p.name)).toEqual(["Oliver Bennett", "Charlotte Hughes", "James O'Connor", "Amelia Clarke-Wright", "Dr. Henry Whitfield", "Sophie Turner", "Jack Nguyen", "Mia Papadopoulos", "Liam McKenzie", "Ngawang Sherpa (guide)", "Isla Robertson", "Noah Wilson"]);
    expect(got.map((p) => p.phone)).toEqual(["+447700900123", "07700900456", "+447700900789", "+447700900111", "00447700900222", "+61412345678", "0412345679", "+61293744000", "0413555010", "+9779841234567", "", "9801234568"]);
  });

  it("gives an email address to its person instead of making a new one", () => {
    expect(parsePeople(TREK).find((p) => p.name === "Isla Robertson")).toEqual({ name: "Isla Robertson", phone: "", email: "isla.r@example.com" });
    expect(parsePeople("Asha Kulkarni, 98220 11111\nasha.k@example.com\nRavi Deshmukh <ravi@example.org> 98220 22222")).toEqual([
      { name: "Asha Kulkarni", phone: "9822011111", email: "asha.k@example.com" },
      { name: "Ravi Deshmukh", phone: "9822022222", email: "ravi@example.org" },
    ]);
    expect(parsePeople("someone@example.com")).toEqual([]);
  });

  it("reads American numbers with brackets, dots and dashes", () => {
    expect(parsePeople(SAFARI).map((p) => [p.name, p.phone])).toEqual([
      ["Robert Hartwell", "4155550132"],
      ["Susan Hartwell", "4155550133"],
      ["Emily Hartwell-Nguyen", "+14155550134"],
      ["Michael Nguyen", "14155550135"],
      ["Grace Hartwell", "4155550136"],
      ['William "Bill" Hartwell Jr.', "+16505550137"],
    ]);
  });

  it("reads short numbers, numbers at the start of a line, and leaves dates alone", () => {
    expect(parsePeople("415-555-0132 Bob Hart\nMei Lin, 9123 4567\nTan Wei +65 8123 4567\nAsha Rao 1985-03-12\n1. Ravi")).toEqual([
      { name: "Bob Hart", phone: "4155550132" },
      { name: "Mei Lin", phone: "91234567" },
      { name: "Tan Wei", phone: "+6581234567" },
      { name: "Asha Rao", phone: "" },
      { name: "Ravi", phone: "" },
    ]);
  });

  it("keeps a long name whole", () => {
    const long = "Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli Al-Hafiz bin Tengku Abdul Rahman Putra";
    expect(long.length).toBeGreaterThan(80);
    expect(parsePeople(`2. ${long}, +6013-456 7890`)).toEqual([{ name: long, phone: "+60134567890" }]);
  });

  it("tidies a number typed by hand", () => {
    expect([tidyPhone("+91 98220-11111"), tidyPhone("+44 (0)7700 900789"), tidyPhone("(0413) 555 010"), tidyPhone("0044 (0) 7700 900222"), tidyPhone("  ")]).toEqual(["+919822011111", "+447700900789", "0413555010", "00447700900222", ""]);
  });
});

describe("WhatsApp links", () => {
  const where = (x: Partial<Trip>, region: string | null) => tripDialCountries(trip(x), region);

  it("goes to the number's own country, never to India by default", () => {
    // What the testers saved: a British, a Malaysian and an American number, written the way people write them at home
    expect(whatsappUrl("07700900456", "", where({ agency: { ownerId: "agent", name: "Himal Yeti Treks", phone: "+977 980-1234567" }, pay: { price: 1, currency: "GBP", paid: {} } }, "NP"))).toBe("https://wa.me/447700900456");
    expect(whatsappUrl("01112345678", "", where({ agency: { ownerId: "agent", name: "Al-Hidayah", phone: "03-2345 6789" }, pay: { price: 1, currency: "MYR", paid: {} } }, "MY"))).toBe("https://wa.me/601112345678");
    expect(whatsappUrl("0123456789", "", where({ pay: { price: 1, currency: "MYR", paid: {} } }, null))).toBe("https://wa.me/60123456789");
    expect(whatsappUrl("415-555-0133", "", where({ agency: { ownerId: "agent", name: "Tembo Trails", phone: "+255 754 123 456" }, pay: { price: 1, currency: "USD", paid: {} } }, "TZ"))).toBe("https://wa.me/14155550133");
    // Nothing says where the number is from: no link, rather than a stranger's number
    expect(whatsappUrl("07700900456")).toBeNull();
    expect(whatsappUrl("07700900456", "", where({ agency: { ownerId: "agent", name: "Himal Yeti Treks", phone: "+977 980-1234567" } }, "NP"))).toBeNull();
  });

  it("is unchanged for an Indian agency", () => {
    const india = where({ agency: { ownerId: "agent", name: "SH", phone: "98220 00000" }, pay: { price: 1, currency: "INR", paid: {} } }, "IN");
    expect([whatsappUrl("98220 11111", "", india), whatsappUrl("+44 7700 900123", "", india), whatsappUrl("123", "", india)]).toEqual(["https://wa.me/919822011111", "https://wa.me/447700900123", null]);
    expect(whatsappUrl("98220 11111", "", where({}, "IN"))).toBe("https://wa.me/919822011111");
  });

  it("carries the message, and opens in the browser on a computer", () => {
    expect(whatsappUrl("+44 7700 900123", "Hi Asha, see you at 5")).toBe("https://wa.me/447700900123?text=Hi%20Asha%2C%20see%20you%20at%205");
    expect(whatsappUrl("+44 7700 900123", "Hi", [], true)).toBe("https://web.whatsapp.com/send?phone=447700900123&text=Hi");
  });
});

describe("how a message goes out", () => {
  const chrome = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
  it("tells a computer from a phone", () => {
    expect(deviceFrom({ native: false, userAgent: chrome, finePointer: true })).toBe("computer");
    expect(deviceFrom({ native: false, userAgent: android, finePointer: false })).toBe("phone");
    expect(deviceFrom({ native: true, userAgent: chrome, finePointer: true })).toBe("phone");
    // A tablet that calls itself a desktop still has a share sheet
    expect(deviceFrom({ native: false, userAgent: chrome, finePointer: false })).toBe("phone");
  });
  it("copies on a computer, shares on a phone, and opens the chat when the number is known", () => {
    expect([sendWay("computer", false), sendWay("phone", false), sendWay("computer", true), sendWay("phone", true)]).toEqual(["copy", "share", "whatsapp", "whatsapp"]);
  });
});

describe("traveller records", () => {
  const people = { b: { phone: "9822011111", food: "", emergency: "", idReceived: true } };
  it("are seen by the agency and not by the travellers", () => {
    const priv = { pay: null, feedback: {}, people };
    expect(withPrivate(trip(), priv, "agent").people).toEqual(people);
    expect(withPrivate(trip(), priv, "ub").people).toBeUndefined();
  });
  it("count the IDs still to come, and put the live trip's missing people first", () => {
    expect(idsMissing(trip({ people })).map((x) => x.id)).toEqual(["c"]);
    const now = new Date(2026, 11, 25, 12);
    const live = trip({ id: "l", startDate: "2026-12-25", rollCall: { label: "Bus", here: ["b"], at: now.getTime() - 60_000, by: "agent" } });
    expect(doToday([trip({ people }), live], now, String).map((d) => [d.kind, d.title])).toEqual([
      ["roll", "1 not here yet"],
      ["ids", "1 photo ID missing"],
      // The trip that is on now still waits for its two (AGH-8)
      ["ids", "2 photo IDs missing"],
    ]);
  });
});

describe("money that is still to come in", () => {
  const now = new Date(2026, 11, 28, 9);
  const lines = (over: Partial<Trip>) => doToday([trip({ startDate: "2027-03-01", ...over })], now, String).map((d) => [d.kind, d.title, d.text.replace(/^.*?, /, "")]);
  const pay = { price: 500, currency: "INR" as const, due: "2027-01-08", paid: { b: 200 } };

  it("is said two weeks before its date, with how many people it is from", () => {
    expect(lines({ pay })).toEqual([["due", "800 still to come in", "from 2 people"]]);
    expect(lines({ pay: { ...pay, paid: { b: 500, c: 100 } } })).toEqual([["due", "400 still to come in", "from 1 person"]]);
    // Two weeks away counts, a day more does not, and neither does a price with no date
    expect(lines({ pay: { ...pay, due: "2027-01-11" } })).toHaveLength(1);
    expect(lines({ pay: { ...pay, due: "2027-01-12" } })).toEqual([]);
    expect(lines({ pay: { ...pay, due: null } })).toEqual([]);
    expect(lines({ pay: { ...pay, paid: { b: 500, c: 500 } } })).toEqual([]);
  });

  it("adds up to what Payments calls still due, or says it is a part of it", () => {
    const texts = (over: Partial<Trip>) => doToday([trip({ startDate: "2027-03-01", ...over })], now, String).map((d) => `${d.title}. ${d.text}`);
    const steps = (first: string, last: string) => ({ ...pay, paid: {}, parts: [{ amount: 100, due: first }], due: last });
    // Two people, 500 each: 100 of it late, the balance in the next two weeks. 200 and 800 are the whole 1,000
    expect(texts({ pay: steps("2026-12-20", "2027-01-08") })).toEqual(["200 overdue. Kashi, 2 travellers", "800 still to come in. Kashi, from 2 people"]);
    // The balance is far off: what is late, and what is near, are said to be a part
    expect(texts({ pay: steps("2026-12-20", "2027-02-20") })).toEqual(["200 overdue. Kashi, 2 travellers, of 1000 still to come in"]);
    expect(texts({ pay: steps("2027-01-02", "2027-02-20") })).toEqual(["200 due soon. Kashi, from 2 people, of 1000 still to come in"]);
    // Both steps within two weeks: all of it
    expect(texts({ pay: steps("2027-01-02", "2027-01-09") })).toEqual(["1000 still to come in. Kashi, from 2 people"]);
    // One late with the first step, one who paid it; the balance is near for both
    expect(texts({ pay: { ...steps("2026-12-20", "2027-01-08"), paid: { b: 100 } } })).toEqual(["100 overdue. Kashi, 1 traveller", "800 still to come in. Kashi, from 2 people"]);
  });

  it("asks only for the step whose date is near, and overdue money keeps its own line", () => {
    expect(lines({ pay: { ...pay, due: "2027-02-20", parts: [{ amount: 100, due: "2027-01-02" }], paid: {} } })).toEqual([["due", "200 due soon", "from 2 people, of 1000 still to come in"]]);
    expect(lines({ pay: { ...pay, due: "2026-12-20" } })).toEqual([["pay", "800 overdue", "2 travellers"]]);
  });
});

it("reads a number in Arabic, Persian or Hindi figures (STP-3)", () => {
  expect(parsePeople("أحمد السيد, ٠٥٠١٢٣٤٥٦٧\nسارة علي، +٩٧١ ٥٠ ١٢٣ ٤٥٦٧\nरवि, ९८२२०१११११")).toEqual([
    { name: "أحمد السيد", phone: "0501234567" },
    { name: "سارة علي", phone: "+971501234567" },
    { name: "रवि", phone: "9822011111" },
  ]);
});

describe("a pasted list never loses a person unseen", () => {
  it("two travellers with the same name and different numbers are both added", () => {
    const { people, skipped } = readPeople("Rahul Sharma, 98220 11111\nPriya Nair\nRahul Sharma, 98220 22222");
    expect(people).toEqual([
      { name: "Rahul Sharma", phone: "9822011111" },
      { name: "Priya Nair", phone: "" },
      { name: "Rahul Sharma 2", phone: "9822022222" },
    ]);
    expect(skipped).toEqual([]);
  });

  it("the same name with the same number, or with none, is listed as written twice; a name on the trip as already there", () => {
    const { people, skipped } = readPeople("Asha Rao, 98220 11111\nAsha Rao, 98220 11111\nRavi\nravi\nMeera Joshi, 98220 33333", ["MEERA JOSHI"]);
    expect(people.map((p) => p.name)).toEqual(["Asha Rao", "Ravi"]);
    expect(skipped).toEqual([
      { name: "Asha Rao", why: "twice" },
      { name: "ravi", why: "twice" },
      { name: "Meera Joshi", why: "on_trip" },
    ]);
  });

  it("'Smith, John, +44 7700 900123' is one person, not two", () => {
    expect(readPeople("Smith, John, +44 7700 900123\nO'Brien, Mary; 07700 900456").people).toEqual([
      { name: "John Smith", phone: "+447700900123" },
      { name: "Mary O'Brien", phone: "07700900456" },
    ]);
    // Two names and no number are still two people; so are two people each with a number
    expect(readPeople("Asha, Ravi").people.map((p) => p.name)).toEqual(["Asha", "Ravi"]);
    expect(readPeople("Asha 98220 11111, Ravi 98220 22222").people).toEqual([
      { name: "Asha", phone: "9822011111" },
      { name: "Ravi", phone: "9822022222" },
    ]);
    // A full name with its number is not turned round, and where they live is nobody
    expect(readPeople("Vikram Nair, Pune, 98220 11111").people).toEqual([{ name: "Vikram Nair", phone: "9822011111" }]);
  });
});


describe("the number travellers call", () => {
  it("needs its country code, or it rings nothing from abroad", async () => {
    const { callableProblem } = await import("./phone");
    expect(callableProblem("98220 11111")).toMatch(/country code/);
    expect(callableProblem("+91 98220 11111")).toBeNull();
    expect(callableProblem("0044 7700 900123")).toBeNull();
    expect(callableProblem("+91 12")).toMatch(/too short/);
    // Left empty is allowed: an agency may give none
    expect(callableProblem("  ")).toBeNull();
  });
});

describe("a pasted list is read as a person would (AGT-3 to 11)", () => {
  const names = (text: string, on: Parameters<typeof readPeople>[1] = []) => readPeople(text, on).people.map((p) => p.name);

  it("double surnames, and surnames first in any script", () => {
    expect(readPeople("Martinez Garcia, Ana Maria, +34 600 111 222").people).toEqual([{ name: "Ana Maria Martinez Garcia", phone: "+34600111222" }]);
    expect(names("शर्मा, मीना, +91 98220 11111")).toEqual(["मीना शर्मा"]);
    expect(names("van Dijk, Jan Willem, +31 6 1234 5678")).toEqual(["Jan Willem van Dijk"]);
    // Two whole names stay two people
    expect(names("Asha Kulkarni, Ravi Patil, 98220 11111")).toEqual(["Asha Kulkarni", "Ravi Patil"]);
    expect(names("Asha, Ravi")).toEqual(["Asha", "Ravi"]);
  });

  it("someone with a name that is on the trip is added when the number is another one", () => {
    const on = [{ name: "Rahul Patil", phone: "+91 98200 10001" }];
    expect(readPeople("Rahul Patil, 98220 99999", on).people).toEqual([{ name: "Rahul Patil 2", phone: "9822099999" }]);
    // The same number, with or without its code: the same person
    expect(readPeople("Rahul Patil, 98200 10001", on)).toEqual({ people: [], skipped: [{ name: "Rahul Patil", why: "on_trip" }] });
    expect(readPeople("Rahul Patil", on).skipped).toEqual([{ name: "Rahul Patil", why: "on_trip" }]);
    expect(readPeople("Rahul Patil, 98220 99999", [{ name: "Rahul Patil", phone: "" }]).skipped).toEqual([{ name: "Rahul Patil", why: "no_number" }]);
  });

  it("a heading row and details are no people", () => {
    expect(names("Name, Phone, Email\nAsha Kulkarni, 98220 11111, asha@example.com")).toEqual(["Asha Kulkarni"]);
    expect(names("Name, City\n1. Asha Kulkarni, Pune\n2 Ravi Patil, Satara")).toEqual(["Asha Kulkarni", "Ravi Patil"]);
    expect(names("First name\tLast name\tCity\nAsha\tKulkarni\tPune")).toEqual(["Asha Kulkarni"]);
    expect(names("Asha Kulkarni, 98220 11111, 34, Female, Veg")).toEqual(["Asha Kulkarni"]);
    expect(readPeople("Asha, 98220 11111, Baramati").skipped).toEqual([{ name: "Baramati", why: "detail" }]);
  });

  it("a one letter name counts where one letter is a name, and is named when it is left out", () => {
    expect(names("Ana Silva\n李")).toEqual(["Ana Silva", "李"]);
    expect(readPeople("Ana Silva\nX").skipped).toEqual([{ name: "X", why: "short" }]);
  });

  it("chat times, list numbers and stray signs are taken off", () => {
    expect(names("[12/01/2027, 10:22] Asha: hi\n12/01/2027, 10:23 - Ravi Patil: ok\n[12/01/2027, 10:24] Asha: see you")).toEqual(["Asha", "Ravi Patil"]);
    expect(readPeople("1 Asha Kulkarni\nMeera Joshi - 98220 11111 / 98220 22222").people).toEqual([
      { name: "Asha Kulkarni", phone: "" },
      { name: "Meera Joshi", phone: "9822011111" },
    ]);
  });
});
