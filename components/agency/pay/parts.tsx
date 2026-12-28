"use client";

/** Small pieces the payments screens share. */
import { useMemo, type ReactNode } from "react";
import { shareFiles } from "@/lib/native";
import type { Standing, StepNow } from "@/lib/pay/plan";
import { qrPath } from "@/lib/qr";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { Chip, initials, type ChipTone } from "../kit";

export const SMALL = "press min-h-12 px-3 rounded-xl bg-orbit-50 text-orbit-700 t-label font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0";
export const TEXT_BTN = "press min-h-12 px-2 t-label font-bold text-orbit-600 dark:text-orbit-300";

export function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="w-9 h-9 rounded-full flex items-center justify-center t-caption font-bold shrink-0 bg-orbit-100 text-orbit-600 dark:text-orbit-700">
      {initials(name)}
    </span>
  );
}

/** A coloured dot and a few words (the Payments legend) */
export function Legend({ dot, children }: { dot: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 t-caption font-semibold text-muted">
      <span aria-hidden className={cn("w-2 h-2 rounded-full shrink-0", dot)} />
      {children}
    </span>
  );
}

/** Said wherever a way to pay shows: the money never passes through Orbit. */
export function NeverHolds({ children }: { children?: ReactNode }) {
  return (
    <p className="flex items-start gap-2 t-label font-semibold text-muted">
      <Icon name="shield" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />
      <span>{children ?? "The money goes straight to you. Orbit never holds it."}</span>
    </p>
  );
}

export function standingChip(s: Standing): { tone: ChipTone; text: string } {
  return s.owes === 0 ? { tone: "ok", text: "Paid" } : s.late > 0 ? { tone: "bad", text: "Overdue" } : { tone: "warn", text: "To pay" };
}

const STEP_TONE: Record<StepNow["state"], ChipTone> = { paid: "ok", late: "bad", due: "warn", later: "navy" };
const STEP_TEXT: Record<StepNow["state"], string> = { paid: "Paid", late: "Overdue", due: "Next", later: "Later" };

/** The plan for one traveller, a row per step: what, how much, by when, and where it stands. */
export function StepList({ steps, fmt, date }: { steps: StepNow[]; fmt: (n: number) => string; date: (iso: string) => string }) {
  return (
    <ul className="divide-y divide-line">
      {steps.map((s, i) => (
        <li key={i} className="py-2.5 flex items-center gap-3">
          <span className="flex-1 min-w-0">
            <span className="block t-body font-semibold text-ink">{s.label}</span>
            <span className="block t-label text-muted tabular-nums">
              {fmt(s.amount)}
              {s.due ? ` by ${date(s.due)}` : ""}
              {s.paid > 0 && s.left > 0 ? `, ${fmt(s.left)} left` : ""}
            </span>
          </span>
          <Chip tone={STEP_TONE[s.state]} icon={s.state === "paid" ? "check" : undefined}>
            {STEP_TEXT[s.state]}
          </Chip>
        </li>
      ))}
    </ul>
  );
}

const QR_QUIET = 3;

/** A scannable code for a UPI pay link. */
export function PayQr({ url, label, className }: { url: string; label: string; className?: string }) {
  const { size, d } = useMemo(() => qrPath(url), [url]);
  const box = size + QR_QUIET * 2;
  return (
    <svg viewBox={`${-QR_QUIET} ${-QR_QUIET} ${box} ${box}`} className={cn("w-[168px] h-[168px] block rounded-lg", className)} shapeRendering="crispEdges" role="img" aria-label={label}>
      <rect x={-QR_QUIET} y={-QR_QUIET} width={box} height={box} fill="#fff" />
      <path d={d} fill="#0f172a" />
    </svg>
  );
}

/** The same code as a picture, to send in a chat: scanned from the gallery by any UPI app. null when the browser can't draw it. */
export async function qrPicture(url: string): Promise<Blob | null> {
  try {
    const { size, d } = qrPath(url);
    const scale = 12;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = (size + QR_QUIET * 2) * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);
    ctx.translate(QR_QUIET, QR_QUIET);
    ctx.fillStyle = "#0f172a";
    ctx.fill(new Path2D(d));
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  } catch {
    return null;
  }
}

/** Sends the code as a picture through the share sheet, or saves it on a computer. */
export async function shareQr(url: string, fileName: string, title: string): Promise<"shared" | "downloaded" | "cancelled" | "failed"> {
  const blob = await qrPicture(url);
  return blob ? shareFiles([{ blob, name: fileName }], title) : "failed";
}
