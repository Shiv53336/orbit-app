"use client";

/** Small pieces the payments screens share. */
import "./pay.css";
import { useLayoutEffect, useMemo, useRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { measured } from "@/lib/fit";
import { amountChars, currencyMeta } from "@/lib/money";
import { shareFiles } from "@/lib/native";
import type { Standing, StepNow } from "@/lib/pay/plan";
import { amountText, typedAmount, type Bottom } from "@/lib/pay/view";
import { qrPath } from "@/lib/qr";
import type { CurrencyCode, Member } from "@/lib/types";
import { initialOf } from "../../ui/Avatar";
import { Icon } from "../../ui/Icon";
import { cn } from "../../ui/cn";
import { hueOf } from "../manage/bits";

/** The amount shrinks with its length, so a trip in rupiah or riel stays on one line. */
export function amountSize(text: string): "m" | "s" | undefined {
  return text.length > 15 ? "s" : text.length > 11 ? "m" : undefined;
}

/** An amount on one line, made smaller only where it would not fit: a large sum, on a small phone with large text. */
export function FitAmount({ children }: { children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const [b, t] = [box.current, text.current];
    if (!b || !t) return;
    const fit = () =>
      measured(b, () => {
        t.style.fontSize = "";
        const part = b.clientWidth / Math.max(1, t.offsetWidth);
        if (part < 1) t.style.fontSize = `${Math.floor(part * 98)}%`;
      });
    fit();
    // The heavy weight of the font can come later, and is wider
    document.fonts?.addEventListener?.("loadingdone", fit);
    const done = () => document.fonts?.removeEventListener?.("loadingdone", fit);
    if (typeof ResizeObserver === "undefined") return done;
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    return () => {
      done();
      ro.disconnect();
    };
  }, [children]);
  return (
    <span ref={box} className="py-fit">
      <span ref={text}>{children}</span>
    </span>
  );
}

/** A person's initial on their own colour, the same as in Travellers and Roll call. Decoration: the name is always beside it. */
export function Face({ member, small }: { member: Member; small?: boolean }) {
  return (
    <span className={cn("py-av", `mg-h${hueOf(member.name)}`, small && "py-av-s")} aria-hidden>
      {initialOf(member.name)}
    </span>
  );
}

/** Said wherever a way to pay shows: the money never passes through Orbit. */
export function NeverHolds({ children }: { children?: ReactNode }) {
  return <p className="py-hint text-center">{children ?? "The money goes straight to you. Orbit never holds it."}</p>;
}

/** The one big amount about a traveller: "Left to pay", and how much. */
export function Due({ bottom, fmt }: { bottom: Bottom; fmt: (n: number) => string }) {
  const amount = fmt(bottom.amount);
  return (
    <div className="py-due">
      <div>
        <span>{bottom.label}</span>
        <b data-size={amountSize(amount)} className={bottom.tone === "left" || bottom.tone === "back" ? "py-neg" : bottom.tone === "paid" ? "py-pos" : undefined}>
          {amount}
        </b>
      </div>
      {/* Under both: with several steps to come it is a sentence, too long for a column beside the amount */}
      {bottom.note && <p>{bottom.note}</p>}
    </div>
  );
}

/** A labelled field of the payment sheets: the words above, the hint or what is wrong under it. */
function Labelled({ id, label, note, helper, error, className, children }: { id: string; label: ReactNode; /** On the right of the label */ note?: ReactNode; helper?: ReactNode; error?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="py-lab">
        <span>{label}</span>
        {note && <small>{note}</small>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="py-err" role="alert">
          {error}
        </p>
      ) : (
        helper && (
          <p id={`${id}-msg`} className="py-hint">
            {helper}
          </p>
        )
      )}
    </div>
  );
}

interface FieldWords {
  id: string;
  label: ReactNode;
  note?: ReactNode;
  helper?: ReactNode;
  error?: ReactNode;
  wrap?: string;
}

export function Field({ id, label, note, helper, error, wrap, ...rest }: FieldWords & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Labelled id={id} label={label} note={note} helper={helper} error={error} className={wrap}>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error || helper ? `${id}-msg` : undefined} className="py-wf" {...rest} />
    </Labelled>
  );
}

export function Area({ id, label, note, helper, error, wrap, ...rest }: FieldWords & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Labelled id={id} label={label} note={note} helper={helper} error={error} className={wrap}>
      <textarea id={id} aria-invalid={error ? true : undefined} aria-describedby={error || helper ? `${id}-msg` : undefined} className="py-wf" {...rest} />
    </Labelled>
  );
}

/**
 * The amount, as big as it is on the ticket. It is never changed while someone types in it: a figure typed after a
 * change would land in the wrong place. Left alone, it reads with its thousands marked, as everywhere else.
 */
export function AmountInput({ id, label, value, onChange, currency, placeholder = "0", describedBy, invalid }: { id: string; /** Spoken: the field has no words over it */ label: string; value: string; onChange: (v: string) => void; currency: CurrencyCode; placeholder?: string; describedBy?: string; invalid?: boolean }) {
  const fresh = useRef(false);
  const { symbol, name } = currencyMeta(currency);
  const text = value || placeholder;
  // Digits are one ch wide, the marks between them about half
  const width = [...text].reduce((n, c) => n + (/[.,\s]/.test(c) ? 0.5 : 1), 0.35);
  return (
    <label className="py-amt" data-size={amountSize(symbol + text)}>
      <span aria-hidden>{symbol.trim()}</span>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        aria-label={`${label}, in ${name}`}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        value={value}
        style={{ width: `${Math.max(2, width).toFixed(2)}ch` }}
        // What was filled in is picked, so the first figure typed replaces it. The tap that gave the box its focus
        // would put the cursor in the middle of it again: only that one tap picks it once more.
        onFocus={(e) => {
          fresh.current = true;
          e.currentTarget.select();
        }}
        onClick={(e) => {
          if (fresh.current) e.currentTarget.select();
          fresh.current = false;
        }}
        onChange={(e) => {
          fresh.current = false;
          onChange(amountChars(e.target.value));
        }}
        onBlur={() => {
          fresh.current = false;
          const minor = typedAmount(value, currency);
          const tidy = minor == null ? value : amountText(minor, currency);
          if (tidy !== value) onChange(tidy);
        }}
      />
    </label>
  );
}

/** A search box over a long list of travellers. Also finds a person by their number. */
export function FindBox({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <label className={cn("py-find", className)}>
      <Icon name="search" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
      <input type="search" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} aria-label="Find a traveller" placeholder="Find a traveller" value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Clear the search">
          <Icon name="x" className="w-[18px] h-[18px]" strokeWidth={2} />
        </button>
      )}
    </label>
  );
}

/** Keeps the sheet's main button in view while its fields scroll. */
export function Foot({ children }: { children: ReactNode }) {
  return <div className="py-stk">{children}</div>;
}

/** Where someone stands, in a word: "Paid", "Overdue", "To pay". */
export function StateChip({ standing: s }: { standing: Standing }) {
  const [tone, text] =
    s.over > 0 ? ["bad", "To give back"] : /^cancel/i.test(s.why) && s.owes === 0 ? ["due", "Cancelled"] : s.price === 0 ? ["ok", "Free place"] : s.owes === 0 ? ["ok", "Paid"] : s.late > 0 ? ["bad", "Overdue"] : ["due", "To pay"];
  return (
    <span className="py-state" data-tone={tone}>
      {text}
    </span>
  );
}

const STEP_TEXT: Record<StepNow["state"], string> = { paid: "Paid", late: "Overdue", due: "Next", later: "Later" };

/** The plan for one traveller, a line per step: what, by when, how much, and where it stands. */
export function StepList({ steps, fmt, date }: { steps: StepNow[]; fmt: (n: number) => string; date: (iso: string) => string }) {
  return (
    <ul className="py-lt">
      {steps.map((s, i) => {
        const more = [s.due ? `By ${date(s.due)}` : "", s.paid > 0 && s.left > 0 ? `${fmt(s.left)} left` : ""].filter(Boolean).join(", ");
        return (
          <li key={i}>
            <span className="py-what">
              {s.label}
              {more && <small>{more}</small>}
            </span>
            <em className={s.state === "paid" ? "py-pos" : s.state === "late" ? "py-neg" : undefined}>{STEP_TEXT[s.state]}</em>
            <b>{fmt(s.amount)}</b>
          </li>
        );
      })}
    </ul>
  );
}

const QR_QUIET = 3;

/** A scannable code for a UPI pay link. */
export function PayQr({ url, label, className }: { url: string; label: string; className?: string }) {
  const { size, d } = useMemo(() => qrPath(url), [url]);
  const box = size + QR_QUIET * 2;
  return (
    <svg viewBox={`${-QR_QUIET} ${-QR_QUIET} ${box} ${box}`} className={cn("py-qr", className)} shapeRendering="crispEdges" role="img" aria-label={label}>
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
