"use client";

import { useLayoutEffect, useMemo, useState, type FormEvent } from "react";
import { auth } from "@/lib/auth";
import { copyText } from "@/lib/clipboard";
import { formatMoney, type Transfer } from "@/lib/money";
import { isNative } from "@/lib/native";
import { qrPath } from "@/lib/qr";
import { repo } from "@/lib/repo";
import { NO_UPI_APP, UPI_MOST, isValidUpi, normalizeUpi, openUpi, upiParts, upiPayUrl } from "@/lib/upi";
import { PaperButton, paperBtn } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { toast, toastError } from "../../ui/Toast";
import { useTripData } from "../TripContext";
import { waitForQuiet } from "./holdTaps";
import { len } from "./look";
import { SheetTitle, radioKeys, useNames } from "./parts";
import { useSettle } from "./useSettle";

export type UpiTarget = { transfer: Transfer; mode: "pay" | "collect" };

function QrCode({ text }: { text: string }) {
  const { size, d } = useMemo(() => qrPath(text), [text]);
  return (
    <svg viewBox={`-2 -2 ${size + 4} ${size + 4}`} className="w-[168px] h-[168px] block" shapeRendering="crispEdges" role="img" aria-label="UPI payment QR code">
      <rect x="-2" y="-2" width={size + 4} height={size + 4} fill="#fff" />
      <path d={d} fill="#0f172a" />
    </svg>
  );
}

/** Settle up asks for your UPI ID here, the first time someone pays you in rupees (not at sign-up). */
function AddUpiId({ onSaved }: { onSaved: (vpa: string) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const error = value.trim() && !isValidUpi(value) ? "Use the format name@bank, like yourname@upi" : null;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!value.trim() || error) return;
    setBusy(true);
    try {
      const u = await auth().updateProfile({ upiId: normalizeUpi(value) });
      await repo().syncMemberProfile(u);
      onSaved(u.upiId ?? normalizeUpi(value));
      toast("UPI ID saved to your profile");
    } catch (err) {
      toastError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <label htmlFor="settle-upi" className="mn-h4">
        Add your UPI ID to show a QR
      </label>
      <input
        id="settle-upi"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="yourname@upi"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        inputMode="email"
        aria-invalid={!!error}
        aria-describedby="settle-upi-hint"
        className="mn-wf !mt-2"
      />
      <p id="settle-upi-hint" className={error ? "mn-err !mt-1.5" : "mn-small mt-1.5"}>
        {error ?? "Saved to your profile. You can change it there later."}
      </p>
      <PaperButton type="submit" tone="navy" loading={busy} disabled={!value.trim() || !!error} className="w-full mt-3">
        {busy ? "Saving" : "Save my UPI ID"}
      </PaperButton>
    </form>
  );
}

/** Pay a person by UPI, or show them your code to scan. For rupees only. */
export function UpiSheet({ target, quiet, onClose }: { target: UpiTarget; /** Opened from the bill, which shows itself that it is paid and has the Undo */ quiet?: boolean; onClose: () => void }) {
  const { trip, user, me } = useTripData();
  const names = useNames();
  const markPaid = useSettle();
  const { transfer: t, mode } = target;
  const payee = names.member(t.to);
  const payeeName = names.plain(t.to);
  const payer = names.plain(t.from);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const vpa = mode === "collect" ? (justAdded ?? me.upiId ?? user.upiId ?? null) : (payee?.upiId ?? null);
  // More than UPI carries at once: in parts, one after the other
  const parts = useMemo(() => upiParts(t.amountPaise), [t.amountPaise]);
  const [part, setPart] = useState(0);
  const url = vpa && payee ? upiPayUrl({ upiId: vpa, name: payee.name, amountPaise: parts[Math.min(part, parts.length - 1)], note: `Orbit: ${trip.name}` }) : null;
  const onPhone = isNative() || (typeof navigator !== "undefined" && /Android|iPhone|iPad/i.test(navigator.userAgent));
  const opens = mode === "pay" && onPhone && !!url;
  // "I have paid" comes up where "Pay with UPI" was tapped
  useLayoutEffect(() => {
    waitForQuiet();
    return () => waitForQuiet({ spotOnly: true });
  }, []);

  async function settle() {
    setBusy(true);
    await markPaid(t, "INR", quiet);
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>{mode === "collect" ? `${payer} pays you` : `Pay ${payeeName}`}</SheetTitle>}
      footer={
        <PaperButton data-money tone={opens ? "line" : "navy"} icon="check" loading={busy} onClick={() => void settle()} className="w-full mn-dock">
          {mode === "collect" ? `${payer} has paid me` : "I have paid"}
        </PaperButton>
      }
    >
      <p className="mn-small -mt-1">{!url ? (mode === "collect" ? `Orbit needs your UPI ID once. Then ${payer} can scan a code here.` : `${payeeName} hasn't added a UPI ID, so Orbit can't fill in the payment. Pay any way you like, then tap "I have paid".`) : mode === "collect" ? `Let ${payer} scan this with any UPI app. The amount is filled in.` : opens ? "Opens your UPI app with the amount filled in. You confirm the payment there." : "Scan this with the UPI app on your phone. The amount is filled in."}</p>
      <div className="mn-due">
        <span>Amount</span>
        <b style={len(formatMoney(t.amountPaise, "INR"))}>{formatMoney(t.amountPaise, "INR")}</b>
      </div>
      {url && vpa ? (
        <>
          {parts.length > 1 && (
            <div>
              <p className="mn-small">{`UPI carries ${formatMoney(UPI_MOST, "INR")} at a time between two people, and many banks stop there for the day. So this goes in ${parts.length} payments.`}</p>
              <div role="radiogroup" aria-label="Which payment" onKeyDown={radioKeys} className="mn-curs !justify-start">
                {parts.map((p, i) => (
                  <button key={i} type="button" role="radio" aria-checked={part === i} tabIndex={part === i ? 0 : -1} onClick={() => setPart(i)}>
                    {i + 1} of {parts.length}: {formatMoney(p, "INR")}
                  </button>
                ))}
              </div>
            </div>
          )}
          {(mode === "collect" || !onPhone) && (
            <div className="flex flex-col items-center gap-2">
              <div className="p-3 bg-paper rounded-card shadow-lift">
                <QrCode text={url} />
              </div>
                          </div>
          )}
          <div className="flex items-center justify-between gap-3 pp-card pl-4 pr-2 min-h-[54px]">
            <span className="min-w-0">
              <span className="block t-label text-muted">{mode === "collect" ? "Your UPI ID" : `${payeeName}'s UPI ID`}</span>
              <span className="block t-body font-semibold text-ink break-all">{vpa}</span>
            </span>
            <button type="button" onClick={async () => toast((await copyText(vpa)) ? "UPI ID copied" : vpa)} className="mn-text shrink-0 px-2.5">
              Copy
            </button>
          </div>
          {opens && (
            <a
              href={url}
              onClick={(e) => {
                e.preventDefault();
                // Says so when no UPI app took the link (lib/upi.ts)
                openUpi(url, () => toast(NO_UPI_APP));
              }}
              className={paperBtn("gold", "w-full !flex")}
            >
              Open my UPI app
              <Icon name="external" className="w-4 h-4" strokeWidth={2} />
            </a>
          )}
        </>
      ) : mode === "collect" ? (
        <AddUpiId onSaved={setJustAdded} />
      ) : null}
    </Sheet>
  );
}
