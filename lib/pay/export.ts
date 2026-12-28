/**
 * The trip's payments as a spreadsheet file (CSV): one line per traveller with where they stand, then every
 * payment and refund. The organiser's books had no way out of the app: an accountant, or a dispute with a
 * client, needs them on paper. Pure text; the screen saves it as a file.
 */
import { guests } from "../agency";
import { currencyMeta } from "../money";
import type { Trip } from "../types";
import { METHOD_LABEL } from "./remind";
import { isRefund, paidIndex, recordsOf, standing } from "./plan";
import { roleNow } from "./view";

/** A cell: quoted when it needs to be, and never read as a formula by a spreadsheet. */
export function csvCell(value: string | number): string {
  let s = String(value ?? "");
  // A plain number (a refund is "-4000.00") is left alone; anything else that would start a formula is not
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const row = (cells: (string | number)[]) => cells.map(csvCell).join(",");

/** 125050 → "1250.50": a plain number a spreadsheet can add up, in the currency's own decimals. */
function plain(minor: number, currency: string): string {
  const d = currencyMeta(currency as Parameters<typeof currencyMeta>[0]).decimals;
  return (minor / 100).toFixed(d === 0 ? 0 : 2);
}

export function payCsv(trip: Pick<Trip, "name" | "members" | "agency" | "ownerId" | "pay">, today: string): string {
  const pay = trip.pay;
  if (!pay) return "";
  const cur = pay.currency ?? "INR";
  const paid = paidIndex(pay);
  const people: { id: string; name: string; now?: string }[] = guests(trip).map((m) => ({ id: m.id, name: m.name }));
  // Someone who paid and leads the trip now owes nothing, but what they paid is still in the books
  for (const m of trip.members) if (!people.some((p) => p.id === m.id) && (paid(m.id) > 0 || recordsOf(pay, m.id).length)) people.push({ id: m.id, name: m.name, now: roleNow(trip, m) });
  // Someone removed after paying is still in the books
  const here = new Set(trip.members.flatMap((m) => [m.id, ...(m.was ?? [])]));
  const recorded = Object.values(pay.records ?? {}).map((r) => r?.memberId);
  // Also money an older app wrote down with no record of its own, as on the page
  const leftIds = [...new Set([...recorded, ...Object.keys(pay.paid ?? {}).filter((id) => paid(id) > 0)])].filter((id): id is string => !!id && !here.has(id));
  leftIds.forEach((id, i) => people.push({ id, name: `No longer on the trip${leftIds.length > 1 ? ` (${i + 1})` : ""}` }));

  const lines: string[] = [row([`${trip.name}: payments`, `as of ${today}`, `amounts in ${cur}`]), "", row(["Traveller", "Price", "Paid", "Still to pay", "To give back", "Note"])];
  for (const p of people) {
    const s = standing(pay, p.id, today, paid(p.id));
    const gone = !here.has(p.id);
    if (p.now) {
      lines.push(row([p.name, "", plain(s.paid, cur), "", "", p.now[0].toUpperCase() + p.now.slice(1)]));
      continue;
    }
    lines.push(row([p.name, gone ? "" : plain(s.price, cur), plain(s.paid, cur), gone ? "" : plain(s.owes, cur), gone ? plain(s.paid, cur) : plain(s.over, cur), s.why]));
  }
  lines.push("", row(["Traveller", "Date", "What", "Amount", "How", "Reference", "Note"]));
  for (const p of people) {
    for (const r of recordsOf(pay, p.id)) {
      const back = isRefund(r);
      lines.push(row([p.name, r.date ?? "", back ? "Refund" : "Payment", back ? `-${plain(r.refund ?? 0, cur)}` : plain(r.amount, cur), METHOD_LABEL[r.method] ?? "", r.ref ?? "", r.note ?? ""]));
    }
  }
  // The mark at the front makes a spreadsheet read names in any script correctly
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
