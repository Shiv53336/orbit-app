/**
 * The trip's payments as a spreadsheet file (CSV): one line per traveller with where they stand, then every
 * payment and refund. The organiser's books had no way out of the app: an accountant, or a dispute with a
 * client, needs them on paper. Pure text; the screen saves it as a file.
 */
import { guests } from "../agency";
import { currencyMeta } from "../money";
import type { Trip } from "../types";
import { clipText } from "../upi";
import { METHOD_LABEL } from "./remind";
import { isRefund, paidIndex, recordsOf, standing } from "./plan";
import { roleNow } from "./view";

/** What stands between two values, and in front of the decimals */
export interface CsvStyle {
  sep: "," | ";";
  dec: "." | ",";
}

/**
 * The marks Excel expects where this phone is set to: where decimals follow a comma (Germany, France, Spain, Brazil),
 * values are split by a semicolon, and "1250.50" would be read as a text or a date. Google Sheets and Numbers find
 * either mark by themselves. A "sep=" line in front would do it for Excel alone: Sheets shows it as a row, and Excel
 * then stops reading the names as UTF-8.
 */
export function csvStyle(locale?: string): CsvStyle {
  try {
    const f = new Intl.NumberFormat(locale);
    if (f.formatToParts(1.5).find((p) => p.type === "decimal")?.value === ",") return { sep: ";", dec: "," };
    // Swiss amounts have a point, and Swiss lists still a semicolon
    if (/-(CH|LI)\b/.test(f.resolvedOptions().locale)) return { sep: ";", dec: "." };
  } catch {
    /* an unknown language: the plain style */
  }
  return { sep: ",", dec: "." };
}

/** A cell: quoted when it needs to be, and never read as a formula by a spreadsheet. */
export function csvCell(value: string | number): string {
  let s = String(value ?? "");
  // A plain number (a refund is "-4000.00") is left alone; anything else that would start a formula is not
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The rows as one file, with the marks that open in columns on a computer set like this phone. */
export function csvFile(rows: (string | number)[][], style: CsvStyle = csvStyle()): string {
  // The mark at the front makes a spreadsheet read names in any script correctly
  return `\uFEFF${rows.map((cells) => cells.map(csvCell).join(style.sep)).join("\r\n")}\r\n`;
}

/** A trip's name as the start of a file's name, whatever letters it is written in: "काशी-यात्रा", "São-Paulo". */
export function fileStem(name: string): string {
  const stem = clipText(name.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+/, ""), 40).replace(/-+$/, "");
  return stem || "trip";
}

/** 125050 → "1250.50": a plain number a spreadsheet can add up, in the currency's own decimals. */
function plain(minor: number, currency: string, dec: CsvStyle["dec"]): string {
  const d = currencyMeta(currency as Parameters<typeof currencyMeta>[0]).decimals;
  return (minor / 100).toFixed(d === 0 ? 0 : 2).replace(".", dec);
}

export function payCsv(trip: Pick<Trip, "name" | "members" | "agency" | "ownerId" | "pay">, today: string, style: CsvStyle = csvStyle()): string {
  const pay = trip.pay;
  if (!pay) return "";
  const cur = pay.currency ?? "INR";
  const num = (minor: number) => plain(minor, cur, style.dec);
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

  const lines: (string | number)[][] = [[`${trip.name}: payments`, `as of ${today}`, `amounts in ${cur}`], [], ["Traveller", "Price", "Paid", "Still to pay", "To give back", "Note"]];
  for (const p of people) {
    const s = standing(pay, p.id, today, paid(p.id));
    const gone = !here.has(p.id);
    if (p.now) {
      lines.push([p.name, "", num(s.paid), "", "", p.now[0].toUpperCase() + p.now.slice(1)]);
      continue;
    }
    lines.push([p.name, gone ? "" : num(s.price), num(s.paid), gone ? "" : num(s.owes), gone ? num(s.paid) : num(s.over), s.why]);
  }
  lines.push([], ["Traveller", "Date", "What", "Amount", "How", "Reference", "Note"]);
  for (const p of people) {
    for (const r of recordsOf(pay, p.id)) {
      const back = isRefund(r);
      lines.push([p.name, r.date ?? "", back ? "Refund" : "Payment", back ? `-${num(r.refund ?? 0)}` : num(r.amount), METHOD_LABEL[r.method] ?? "", r.ref ?? "", r.note ?? ""]);
    }
  }
  return csvFile(lines, style);
}
