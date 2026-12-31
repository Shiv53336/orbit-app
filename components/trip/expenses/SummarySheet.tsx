"use client";

import { splitByDefault } from "@/lib/agency";
import { copyText, shareOrCopy } from "@/lib/clipboard";
import { summaryText } from "@/lib/moneyView";
import { canShareText } from "@/lib/share";
import type { CurrencyCode } from "@/lib/types";
import { PaperButton } from "../../paper";
import { Sheet } from "../../ui/Sheet";
import { toast } from "../../ui/Toast";
import { useTripData } from "../TripContext";
import { SheetTitle } from "./parts";

/** The trip's money as a message for the group: the total and who pays whom, in each currency. */
export function SummarySheet({ currencies, onClose }: { currencies: CurrencyCode[]; onClose: () => void }) {
  const { trip, expenses, payments } = useTripData();
  const text = summaryText(trip.name, trip.members, expenses, payments, currencies, trip.agency ? splitByDefault(trip).size : undefined, !!trip.agency);
  const alone = trip.members.length < 2;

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
      title={<SheetTitle>{alone ? "Share what you spent" : "Share with your group"}</SheetTitle>}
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
      <p className="mn-small -mt-1">{alone ? "What the trip cost, ready for any chat." : "The total and who pays whom, ready for WhatsApp or any chat."}</p>
      <pre className="pp-card whitespace-pre-wrap break-words font-sans t-body p-4 max-h-[46dvh] overflow-y-auto no-scrollbar select-text">{text}</pre>
    </Sheet>
  );
}
