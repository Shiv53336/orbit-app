"use client";

import { copyText, shareOrCopy } from "@/lib/clipboard";
import { computeLedger, currencyMeta, formatMoney } from "@/lib/money";
import { canShareText } from "@/lib/share";
import type { CurrencyCode } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { memberName, useTripData } from "../TripContext";
import { SheetTitle } from "./parts";

/** The trip's money as a message for the group: the total and who pays whom, in each currency. */
export function SummarySheet({ currencies, onClose }: { currencies: CurrencyCode[]; onClose: () => void }) {
  const { trip, expenses, payments } = useTripData();
  const n = Math.max(1, trip.members.length);
  const lines = [`🧭 *${trip.name}: what we spent*`];
  for (const c of currencies) {
    const l = computeLedger(trip.members, expenses, payments, c);
    const fm = (minor: number) => formatMoney(minor, c);
    const tag = currencies.length > 1 ? ` (${c})` : "";
    lines.push(
      ...(currencies.length > 1 ? ["", `*${currencyMeta(c).symbol.trim()} ${c}*`] : []),
      `Trip total${tag}: *${fm(l.totalPaise)}*`,
      `Per person: *${fm(Math.round(l.totalPaise / n))}*`,
      "",
      `💸 *Who pays whom${tag}:*`,
      ...(l.transfers.length ? l.transfers.map((t) => `• ${memberName(trip, t.from)} → ${memberName(trip, t.to)}: *${fm(t.amountPaise)}*`) : ["✅ Everyone is all settled!"]),
    );
  }
  lines.push("", "_Tracked with Orbit_");
  const text = lines.join("\n");

  async function copy() {
    toast((await copyText(text)) ? "Summary copied" : "Couldn't copy. Select the text instead");
    onClose();
  }

  async function share() {
    const r = await shareOrCopy({ title: `${trip.name} expenses`, text });
    if (r === "copied") toast("Summary copied. Paste it in your group chat");
    onClose();
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={<SheetTitle>Share with your group</SheetTitle>}
      footer={
        canShareText() ? (
          <div className="pp-acts mn-dock">
            <PaperButton icon="copy" onClick={() => void copy()}>
              Copy
            </PaperButton>
            <PaperButton tone="navy" icon="share" onClick={() => void share()}>
              Share
            </PaperButton>
          </div>
        ) : (
          // No share sheet here (a laptop browser): "Share" could only copy, so one honest button
          <PaperButton tone="navy" icon="copy" onClick={() => void copy()} className="w-full mn-dock">
            Copy summary
          </PaperButton>
        )
      }
    >
      <p className="mn-small -mt-1">The total and who pays whom, ready for WhatsApp or any chat.</p>
      <pre className="pp-card whitespace-pre-wrap break-words font-sans t-body p-4 max-h-[46dvh] overflow-y-auto no-scrollbar select-text">{text}</pre>
    </Sheet>
  );
}
