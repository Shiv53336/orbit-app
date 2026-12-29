import { describe, expect, it } from "vitest";
import { formatMoney } from "../money";
import type { PayRecord, Trip, TripPay } from "../types";
import { standing, withRecord } from "./plan";
import { DEFAULT_WORDING, fillWording, groupReminder, hasHow, howFor, howToPay, learnWording, payDate, receiptText, reminderFor, reminderText, tidyHow, tidyLink, upiNote, withHow, wordingFor } from "./remind";

const AGENCY = { ownerId: "agent", name: "Sample Himal Treks", phone: "+977 980-0000000" };
const TREK: TripPay = { price: 145_000, currency: "USD", due: "2027-03-01", paid: {}, parts: [{ amount: 30_000, due: "2027-01-10" }] };
const HOW = { link: "pay.samplehimal.example/james", bank: "Or bank transfer to Sample Himal Treks, account ending 4471." };
const trip = (pay: TripPay, name = "Everest Base Camp trek") => ({ name, agency: AGENCY, pay }) as Trip;
const usd = (n: number) => formatMoney(n, "USD");
const inr = (n: number) => formatMoney(n, "INR");
const TODAY = "2027-01-20";
const rec = (id: string, memberId: string, amount: number, over: Partial<PayRecord> = {}): PayRecord => ({ id, memberId, amount, date: "2027-01-05", method: "bank", at: 1, ...over });
const remind = (pay: TripPay, today = TODAY, opts: Partial<Parameters<typeof reminderFor>[3]> = {}) => reminderFor(trip(pay), "James Whitfield", standing(pay, "jw", today), { fmt: usd, today, how: HOW, ...opts });

describe("the reminder for one traveller", () => {
  it("with the booking amount recorded, asks for the balance by its date: not for the whole price, and not in a hurry", () => {
    const r = remind({ ...TREK, paid: { jw: 30_000 } });
    expect(reminderText(r)).toBe(
      ["Hi James, $1,150 is due by Mar 1 for Everest Base Camp trek.", "$300 received so far, thank you.", "", "Pay online: https://pay.samplehimal.example/james", "Or bank transfer to Sample Himal Treks, account ending 4471.", "", "Sample Himal Treks, +977 980-0000000"].join("\n"),
    );
    expect(r.situation).toBe("due");
  });

  it("before anything is paid, asks for the booking amount only and says when the rest is due", () => {
    const r = remind(TREK, "2027-01-02");
    expect(r.body).toBe("Hi James, $300 is due by Jan 10 for Everest Base Camp trek.\nAfter that, $1,150 is due by Mar 1.");
    expect(r.body).not.toContain("$1,450");
  });

  it("says what was due and when once a date has passed", () => {
    const r = remind(TREK, "2027-01-15");
    expect(r.situation).toBe("late");
    expect(r.body).toBe("Hi James, $300 was due on Jan 10 for Everest Base Camp trek. Please pay it as soon as you can.\nAfter that, $1,150 is due by Mar 1.");
  });

  it("with one price and no date, says what is still to be paid", () => {
    const r = remind({ price: 145_000, currency: "USD", due: null, paid: { jw: 50_000 } });
    expect(r.situation).toBe("open");
    expect(r.body).toBe("Hi James, $950 is still to be paid for Everest Base Camp trek.\n$500 received so far, thank you.");
  });

  it("names a date in another year with its year", () => {
    expect(payDate("2027-03-01", "2027-01-20")).toBe("Mar 1");
    expect(payDate("2027-03-01", "2026-12-20")).toBe("Mar 1, 2027");
  });

  it("with no way to pay set, is the organiser's words and their name", () => {
    expect(reminderText(remind({ ...TREK, paid: { jw: 30_000 } }, TODAY, { how: null }))).toBe("Hi James, $1,150 is due by Mar 1 for Everest Base Camp trek.\n$300 received so far, thank you.\n\nSample Himal Treks, +977 980-0000000");
  });

  it("sends the organiser's own edit of the words, with how to pay still under it", () => {
    const r = remind({ ...TREK, paid: { jw: 30_000 } });
    expect(reminderText(r, "James, the balance please. Thanks!")).toBe("James, the balance please. Thanks!\n\nPay online: https://pay.samplehimal.example/james\nOr bank transfer to Sample Himal Treks, account ending 4471.\n\nSample Himal Treks, +977 980-0000000");
  });
});

describe("how to pay", () => {
  const pay: TripPay = { price: 1_850_000, currency: "INR", due: "2027-03-01", paid: { m2: 500_000 } };
  const kashi = { ...trip(pay, "Kashi yatra"), agency: { ownerId: "agent", name: "Shree Yatra Travels" } } as Trip;

  it("in rupees: a UPI link to the organiser's own UPI ID with the exact amount and a note naming the traveller and the trip", () => {
    const s = standing(pay, "m2", TODAY);
    const r = reminderFor(kashi, "Meera Joshi", s, { fmt: inr, today: TODAY, how: { upi: " Shree@OkHDFC " } });
    expect(r.how.upiId).toBe("shree@okhdfc");
    expect(r.how.upiUrl).toBe("upi://pay?pa=shree%40okhdfc&pn=Shree%20Yatra%20Travels&am=13500.00&cu=INR&tn=Meera%20Joshi%2C%20Kashi%20yatra");
    expect(r.how.text).toBe(`Pay by UPI to shree@okhdfc (Shree Yatra Travels)\nOr open this in your UPI app: ${r.how.upiUrl}`);
    expect(r.body).toContain("₹13,500 is due by Mar 1");
  });

  it("the amount in the link is what is due now, not the whole balance", () => {
    const plan: TripPay = { ...pay, paid: {}, parts: [{ amount: 500_000, due: "2027-02-01" }] };
    const r = reminderFor(kashi, "Meera Joshi", standing(plan, "m2", TODAY), { fmt: inr, today: TODAY, how: { upi: "shree@upi" } });
    expect(r.how.upiUrl).toContain("am=5000.00");
  });

  it("outside rupees a UPI ID is not offered: the pay page and bank details are", () => {
    const got = howToPay({ upi: "shree@upi", ...HOW }, { currency: "USD", amount: 115_000, payee: "Sample Himal Treks", traveller: "James Whitfield", trip: "Everest" });
    expect(got).toEqual({ text: "Pay online: https://pay.samplehimal.example/james\nOr bank transfer to Sample Himal Treks, account ending 4471.", upiUrl: null, upiId: null });
  });

  it("a UPI ID that is not one is left out rather than sent", () => {
    expect(howToPay({ upi: "not a upi id" }, { currency: "INR", amount: 100, payee: "X", traveller: "Y", trip: "Z" })).toEqual({ text: "", upiUrl: null, upiId: null });
  });

  it("keeps the note short enough for UPI apps, name first", () => {
    const note = upiNote("Nik Muhammad Faiz Hakimi bin Nik Abdul Rahman", "Umrah Disember 2026 – Kumpulan Ar-Rahman");
    expect(note.length).toBeLessThanOrEqual(50);
    expect(note).toBe("Nik Muhammad Faiz Hakimi bin N, Umrah Disember 202");
    expect(upiNote("Asha & Ravi", "Kashi/Prayag #2")).toBe("Asha Ravi, Kashi Prayag 2");
    // Vowel signs are part of a Hindi name (AGP-8)
    expect(upiNote("सुनीता काळे", "काशी यात्रा")).toBe("सुनीता काळे, काशी यात्रा");
  });

  it("accepts a web address typed without https and nothing that is not a web page", () => {
    expect(tidyLink("pay.samplehimal.example/james")).toBe("https://pay.samplehimal.example/james");
    expect(tidyLink("https://bank.example/pay?id=7")).toBe("https://bank.example/pay?id=7");
    expect(tidyLink("pay.example.com:8443/x")).toBe("https://pay.example.com:8443/x");
    for (const bad of ["", "   ", "javascript:alert(1)", "upi://pay?pa=x@y", "mailto:a@b.example", "shree@upi", "not a link", "localhost", "ftp://files.example/x"]) expect(tidyLink(bad)).toBeNull();
  });

  it("is saved whole, so clearing a field clears it everywhere", () => {
    expect(tidyHow({ upi: "bad", link: "bank.example/pay", bank: "  IBAN GB00 0000  " })).toEqual({ upi: "", link: "https://bank.example/pay", bank: "IBAN GB00 0000" });
    expect(tidyHow(null)).toEqual({ upi: "", link: "", bank: "" });
    expect(hasHow({ upi: "", link: "", bank: "" })).toBe(false);
    expect(hasHow({ bank: "Cash at the office" })).toBe(true);
  });

  it("a trip uses its own way to pay, and the agency's usual one until it has one", () => {
    expect(howFor({ how: { bank: "Trip" } }, { bank: "Agency" })).toEqual({ bank: "Trip" });
    expect(howFor({ how: null }, { bank: "Agency" })).toEqual({ bank: "Agency" });
    expect(howFor(null, null)).toBeNull();
  });
});

describe("the way to pay reaches the traveller's own card", () => {
  const usual = { bank: "Agency bank" };
  it("goes onto a trip that has none, so travellers see it and not only the reminder", () => {
    expect(withHow<Pick<TripPay, "paid" | "how">>({ paid: {} }, usual)).toEqual({ paid: {}, how: tidyHow(usual) });
    expect(withHow({ how: null }, usual)).toEqual({ how: tidyHow(usual) });
  });
  it("never replaces the trip's own way, or one the agency emptied on purpose", () => {
    const own = { how: { bank: "Trip bank" } };
    const emptied = { how: { upi: "", link: "", bank: "" } };
    expect(withHow(own, usual)).toBe(own);
    expect(withHow(emptied, usual)).toBe(emptied);
  });
  it("adds nothing when the agency has no usual way", () => {
    const pay: Pick<TripPay, "paid" | "how"> = { paid: {} };
    expect(withHow(pay, null)).toBe(pay);
    expect(withHow(pay, { bank: " " })).toBe(pay);
  });
});

describe("the organiser's own wording", () => {
  const paidDeposit = { ...TREK, paid: { jw: 30_000 } };

  it("an edited message becomes wording for the next traveller, with their name, amount and date in it", () => {
    const r = remind(paidDeposit);
    const edited = "Namaste James! Kindly send $1,150 before Mar 1 for Everest Base Camp trek.\nWe already have your $300. Dhanyabad!";
    const learnt = learnWording(edited, r.values, r.wording);
    expect(learnt).toBe("Namaste {name}! Kindly send {amount} before {date} for {trip}.\nWe already have your {paid}. Dhanyabad!\nAfter that, {later} is due by {laterDate}.");
    // Olivia has paid nothing and owes the booking amount: the line about what came in is left out for her
    const olivia = reminderFor(trip(TREK), "Dr. Olivia Bennett", standing(TREK, "ob", "2027-01-02"), { fmt: usd, today: "2027-01-02", how: null, wording: { due: learnt } });
    expect(olivia.body).toBe("Namaste Olivia! Kindly send $300 before Jan 10 for Everest Base Camp trek.\nAfter that, $1,150 is due by Mar 1.");
  });

  it("is kept for the kind of reminder it was written for; the others stay Orbit's until edited", () => {
    const wording = { due: "Dear {name}, {amount} by {date} please." };
    expect(wordingFor(wording, "due")).toBe("Dear {name}, {amount} by {date} please.");
    expect(wordingFor(wording, "late")).toBe(DEFAULT_WORDING.late);
    expect(wordingFor({ due: "  " }, "due")).toBe(DEFAULT_WORDING.due);
    expect(remind(TREK, "2027-01-15", { wording }).body).toContain("was due on Jan 10");
  });

  it("unchanged text learns back to the wording it came from", () => {
    for (const today of ["2027-01-02", "2027-01-15", "2027-01-20"]) {
      const r = remind(paidDeposit, today);
      expect(learnWording(r.body, r.values, r.wording)).toBe(r.wording);
    }
  });

  it("two amounts that read the same are told apart by their order", () => {
    // Two equal instalments: $500 due now and $500 later
    const pay: TripPay = { price: 100_000, currency: "USD", due: "2027-03-01", paid: {}, parts: [{ amount: 50_000, due: "2027-02-01" }] };
    const r = remind(pay);
    expect(r.body).toBe("Hi James, $500 is due by Feb 1 for Everest Base Camp trek.\nAfter that, $500 is due by Mar 1.");
    expect(learnWording(r.body, r.values, r.wording)).toBe(DEFAULT_WORDING.due);
  });

  it("half paid: what came in and what is left read the same, and the words around them say which is which", () => {
    // $725 of $1,450 has come in, and $725 is due by Mar 1
    const half: TripPay = { price: 145_000, currency: "USD", due: "2027-03-01", paid: { jw: 72_500 } };
    const r = remind(half);
    const learn = (text: string) => learnWording(text, r.values, r.wording).split("\n")[0];
    expect(learnWording(r.body, r.values, r.wording)).toBe(DEFAULT_WORDING.due);
    expect(learn("Hi James, we have received your $725, thank you. The other $725 is due by Mar 1.")).toBe("Hi {name}, we have received your {paid}, thank you. The other {amount} is due by {date}.");
    expect(learn("Thank you for $725, now $725 is due by Mar 1")).toBe("Thank you for {paid}, now {amount} is due by {date}");
    expect(learn("$725 received so far, thank you. Please send the rest.")).toBe("{paid} received so far, thank you. Please send the rest.");
    expect(learn("James, please send $725 by Mar 1")).toBe("{name}, please send {amount} by {date}");
    // In a language the wording before did not have, the date still goes with its own amount
    expect(learn("Salam James, $725 telah diterima. Baki $725 sebelum Mar 1.")).toBe("Salam {name}, {paid} telah diterima. Baki {amount} sebelum {date}.");
  });

  it("does not mistake part of a word or a longer number for a detail", () => {
    const v = { name: "Li", amount: "$1,150", date: "Mar 1", trip: "Lisbon", paid: "", later: "", laterDate: "" };
    expect(learnWording("Hi Li, $1,150 by Mar 1 for Lisbon. Not $1,1500, and not Mar 10. Lily says hi.", v, "")).toBe("Hi {name}, {amount} by {date} for {trip}. Not $1,1500, and not Mar 10. Lily says hi.");
  });

  it("a trip name that holds the traveller's name stays whole", () => {
    const v = { name: "Asha", amount: "₹500", date: "", trip: "Asha's Kashi yatra", paid: "", later: "", laterDate: "" };
    expect(learnWording("Asha, ₹500 for Asha's Kashi yatra", v, "")).toBe("{name}, {amount} for {trip}");
  });

  it("works in any language and keeps the organiser's own lines", () => {
    const r = remind(paidDeposit);
    const malay = "Salam James, baki $1,150 perlu dijelaskan sebelum Mar 1.\n\nTerima kasih.";
    const learnt = learnWording(malay, r.values, r.wording);
    expect(fillWording(learnt, { ...r.values, name: "Nik", amount: "$950", paid: "", later: "", laterDate: "" })).toBe("Salam Nik, baki $950 perlu dijelaskan sebelum Mar 1.\n\nTerima kasih.");
  });
});

describe("a reminder with more than one step still to come", () => {
  const STEPS: TripPay = { price: 145_000, currency: "USD", due: "2027-04-01", paid: {}, parts: [{ amount: 30_000, due: "2027-01-10" }, { amount: 50_000, due: "2027-02-01" }] };

  it("says each amount with its own date, as the step list does", () => {
    const r = remind(STEPS, "2027-01-15");
    expect(r.body).toBe("Hi James, $300 was due on Jan 10 for Everest Base Camp trek. Please pay it as soon as you can.\nAfter that, $500 is due by Feb 1.\nAfter that, $650 is due by Apr 1.");
    expect(standing(STEPS, "jw", "2027-01-15").steps.map((s) => [usd(s.amount), s.due])).toEqual([["$300", "2027-01-10"], ["$500", "2027-02-01"], ["$650", "2027-04-01"]]);
  });

  it("a step without a date is not given another one's", () => {
    const r = remind({ ...STEPS, parts: [STEPS.parts![0], { amount: 50_000, due: null }] }, "2027-01-05");
    expect(learnWording(r.body, r.values, r.wording)).toBe(r.wording);
    expect(r.body).toBe("Hi James, $300 is due by Jan 10 for Everest Base Camp trek.\nAfter that, $650 is due by Apr 1.");
  });

  it("an amount made up of two overdue steps names both dates", () => {
    const r = remind(STEPS, "2027-02-10");
    expect(r.body).toBe("Hi James, $800 was due on Jan 10 and Feb 1 for Everest Base Camp trek. Please pay it as soon as you can.\nAfter that, $650 is due by Apr 1.");
    expect(learnWording(r.body, r.values, r.wording)).toBe(r.wording);
    expect(learnWording("James, $800 is late since Jan 10.", r.values, "")).toBe("{name}, {amount} is late since {date}.");
    const paid = rec("r1", "jw", 10_000);
    const pay = withRecord(STEPS, paid);
    expect(receiptText(trip(pay), "James Whitfield", paid, standing(pay, "jw", "2027-02-10"), usd, "2027-02-10")).toContain("Still to pay: $1,350. $700 was due on Jan 10 and Feb 1.");
  });

  it("the wording learnt from it is still one line, for travellers with one step or with none", () => {
    const r = remind(STEPS, "2027-01-15");
    expect(learnWording(r.body, r.values, r.wording)).toBe(r.wording);
    const learnt = learnWording("Dear James, $300 was due on Jan 10.\nThen $500 by Feb 1.\nThe last $650 by Apr 1.\nThank you!", r.values, r.wording);
    expect(learnt).toBe("Dear {name}, {amount} was due on {date}.\n{paid} received so far, thank you.\nThen {later} by {laterDate}.\nThank you!");
    expect(remind(TREK, "2027-01-15", { wording: { late: learnt } }).body).toBe("Dear James, $300 was due on Jan 10.\nThen $1,150 by Mar 1.\nThank you!");
    expect(remind(STEPS, "2027-01-15", { wording: { late: learnt } }).body).toBe("Dear James, $300 was due on Jan 10.\nThen $500 by Feb 1.\nThen $650 by Apr 1.\nThank you!");
    // Both steps on one line
    expect(learnWording("James: $300. After that $500 by Feb 1 and $650 by Apr 1, thanks.", r.values, "")).toBe("{name}: {amount}. After that {later} by {laterDate}, thanks.");
  });

  it("three equal instalments learn back to the same wording", () => {
    const equal: TripPay = { price: 120_000, currency: "USD", due: "2027-04-01", paid: { jw: 30_000 }, parts: [{ amount: 30_000, due: "2027-01-10" }, { amount: 30_000, due: "2027-02-01" }, { amount: 30_000, due: "2027-03-01" }] };
    const r = remind(equal);
    expect(r.body).toBe("Hi James, $300 is due by Feb 1 for Everest Base Camp trek.\n$300 received so far, thank you.\nAfter that, $300 is due by Mar 1.\nAfter that, $300 is due by Apr 1.");
    expect(learnWording(r.body, r.values, r.wording)).toBe(DEFAULT_WORDING.due);
  });
});

describe("the message for the whole group", () => {
  it("names nobody and no amount, and carries how to pay without one", () => {
    const pay: TripPay = { price: 1_850_000, currency: "INR", due: "2027-03-01", paid: {} };
    const text = groupReminder(trip(pay, "Kashi yatra"), "Mar 1", { upi: "shree@upi", bank: "Cash at our office" });
    expect(text).toBe("Hi all, a reminder for Kashi yatra: the next payment is due by Mar 1. If you have already paid, thank you, and please ignore this. If you are not sure what is left to pay, message us and we will tell you.\n\nPay by UPI to shree@upi (Sample Himal Treks)\nCash at our office\n\nSample Himal Treks, +977 980-0000000");
    expect(text).not.toContain("upi://");
    expect(text).not.toContain("₹");
    expect(groupReminder(trip(pay, "Kashi yatra"), null, null)).toContain("the trip payment is still open for some of you");
  });
});

describe("the receipt after a payment", () => {
  it("says what came in, how, what that makes and what is next", () => {
    const r = rec("r1", "jw", 30_000, { ref: "TX-88" });
    const pay = withRecord(TREK, r);
    expect(receiptText(trip(pay), "James Whitfield", r, standing(pay, "jw", TODAY), usd, TODAY)).toBe(
      ["Hi James, we have received $300 by bank transfer on Jan 5 for Everest Base Camp trek. Thank you!", "Reference: TX-88", "Paid so far: $300 of $1,450.", "Still to pay: $1,150, by Mar 1.", "", "Sample Himal Treks, +977 980-0000000"].join("\n"),
    );
  });

  it("says paid in full when it is", () => {
    const r = rec("r1", "jw", 145_000, { method: "cash" });
    const pay = withRecord(TREK, r);
    const text = receiptText(trip(pay), "James Whitfield", r, standing(pay, "jw", TODAY), usd, TODAY);
    expect(text).toContain("we have received $1,450 in cash on Jan 5");
    expect(text).toContain("Paid so far: $1,450 of $1,450.\nPaid in full.");
  });

  it("names the next step when more than one is left, and what is late when something is", () => {
    const r = rec("r1", "jw", 10_000, { method: "other", date: null });
    const pay = withRecord(TREK, r);
    expect(receiptText(trip(pay), "James Whitfield", r, standing(pay, "jw", "2027-01-05"), usd, "2027-01-05")).toContain("we have received $100 for Everest Base Camp trek. Thank you!\nPaid so far: $100 of $1,450.\nStill to pay: $1,350. Next: $200 by Jan 10.");
    expect(receiptText(trip(pay), "James Whitfield", r, standing(pay, "jw", TODAY), usd, TODAY)).toContain("Still to pay: $1,350. $200 was due on Jan 10.");
  });
});
