"use client";

import { useRef, useState } from "react";
import { useOnline } from "@/lib/hooks";
import { aiConfigured } from "@/lib/import/ai";
import { PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { Sheet } from "../../ui/Sheet";
import { ReadProblem, sourceOf, type PlanSource } from "./readPlan";

/** Two days written the way a message has them, to see how reading works */
export const SAMPLE = `Day 1:
07:15 AM - IndiGo 6E-412 flight Pune to Varanasi
02:00 PM - Check-in Assi Ghat Heritage Stay - Pre-booked airport cab
05:45 PM - Dashashwamedh Ghat Ganga Aarti

Day 2:
05:30 AM - Sunrise Private Boat Ride (Assi to Manikarnika)
08:30 AM - Kashi Vishwanath Sugam Darshan - Gate 4, no phones
Evening: Kashi Chaat Bhandar`;

export const sampleSource = (): PlanSource => ({ kind: "text", text: SAMPLE, name: "Sample itinerary", title: "Varanasi in two days" });

/** Where the itinerary is: a file, a photo, or text to paste. */
export function ImportSheet({ start, text, onText: setText, onRead, onClose }: { /** Straight to the text box, to put a pasted plan right */ start: "ways" | "paste"; /** Kept by the page, so it is still here after a failed read or a Cancel */ text: string; onText: (text: string) => void; onRead: (src: PlanSource) => void; onClose: () => void }) {
  const online = useOnline();
  const ai = aiConfigured() && online;
  const file = useRef<HTMLInputElement>(null);
  const [pasting, setPasting] = useState(start === "paste");
  const [problem, setProblem] = useState("");

  async function take(f: File | undefined) {
    if (!f) return;
    try {
      onRead(await sourceOf(f));
    } catch (e) {
      setProblem(e instanceof ReadProblem ? e.message : "Orbit couldn't open that file.");
    }
  }

  const note = !online
    ? "You're offline. Plans with days and times still work. Photos and scanned PDFs need internet."
    : !ai
      ? "Orbit reads plans with days and times here. Photos and scanned PDFs need Orbit AI, which isn't connected."
      : "Orbit AI fills in the days, times and places. You can check every stop.";

  return (
    <Sheet
      open
      onClose={onClose}
      title={pasting ? "Paste the itinerary" : "Import my itinerary"}
      footer={
        pasting ? (
          <div className="ah-dock">
            <PaperButton
              className="ah-back"
              icon="chevronLeft"
              aria-label="Other ways to import"
              onClick={() => {
                setPasting(false);
                setProblem("");
              }}
            />
            <PaperButton tone="navy" disabled={!text.trim()} onClick={() => onRead({ kind: "text", text, name: "Pasted itinerary" })}>
              Read it
            </PaperButton>
          </div>
        ) : undefined
      }
    >
      <input
        ref={file}
        type="file"
        accept="application/pdf,.pdf,image/*,text/plain,.txt"
        className="hidden"
        aria-label="Itinerary file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          void take(f);
        }}
      />
      {pasting ? (
        <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={9} aria-label="Itinerary text" placeholder={"Day 1\n07:15 AM - Flight to Varanasi\n05:45 PM - Ganga Aarti"} className="ah-names min-h-[220px]" />
      ) : (
        <div className="ah-ways -mt-2">
          <button type="button" onClick={() => file.current?.click()}>
            <Icon name="file" strokeWidth={1.9} />
            <span>
              <b>Choose a PDF or a photo</b>
              <small>A brochure, a booking or a screenshot</small>
            </span>
            <Icon name="chevronRight" strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={() => {
              setProblem("");
              setPasting(true);
            }}
          >
            <Icon name="chat" strokeWidth={1.9} />
            <span>
              <b>Paste text</b>
              <small>{text.trim() ? "The text you pasted is still here" : "From WhatsApp, an email or your notes"}</small>
            </span>
            <Icon name="chevronRight" strokeWidth={1.9} />
          </button>
          <button type="button" onClick={() => onRead(sampleSource())}>
            <Icon name="map" strokeWidth={1.9} />
            <span>
              <b>Try a sample itinerary</b>
              <small>Two days in Varanasi, to see how it works</small>
            </span>
            <Icon name="chevronRight" strokeWidth={1.9} />
          </button>
        </div>
      )}
      {problem && (
        <div role="alert" className="ah-problem">
          <p>{problem}</p>
        </div>
      )}
      <p className="ah-hint">{note}</p>
    </Sheet>
  );
}
