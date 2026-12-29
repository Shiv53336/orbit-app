"use client";

import { useMemo, useRef, useState } from "react";
import { DEFAULT_FORMAT, fileHtml, fileName, fileSummary, type FileInput } from "@/lib/safetyFile/file";
import type { SafetyData } from "@/lib/safetyFile/types";
import { isNative, saveFile } from "@/lib/native";
import { PaperButton } from "../../paper";
import { useTripData } from "../../trip/TripContext";
import { toast, toastError } from "../../ui/Toast";
import { cn } from "../../ui/cn";
import { AgencyPage, Slab } from "../kit";
import { CARD, Drawing, Note } from "./parts";

/** The time zone the phone writes its times in, when the browser knows it */
function zone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * One file for the whole trip, made on this phone from what this phone holds: no signal needed.
 * It is a single page with everything written into it, so it can be printed, saved as a PDF from the
 * print dialog, or sent as it is and opened in any browser.
 */
export function HandOver({ data, onClose }: { data: SafetyData; onClose: () => void }) {
  const { trip, me } = useTripData();
  const frame = useRef<HTMLIFrameElement>(null);
  const [busy, setBusy] = useState(false);
  // Fixed when the page opens: the file says when it was made
  const [now] = useState(() => Date.now());
  const input: FileInput = useMemo(() => ({ trip, form: data.form, signed: data.signed, rolls: data.rolls, incidents: data.incidents, unsent: data.unsent, madeBy: me.name, now }), [trip, data, me.name, now]);
  const summary = useMemo(() => fileSummary(input), [input]);
  const html = useMemo(() => fileHtml(input, { ...DEFAULT_FORMAT, zone: zone() }), [input]);
  const native = isNative();

  function print() {
    const w = frame.current?.contentWindow;
    if (!w) return toastError("Couldn't open the print window. Save the file and print it from there.");
    try {
      w.focus();
      w.print();
    } catch {
      toastError("Couldn't open the print window. Save the file and print it from there.");
    }
  }

  async function save() {
    setBusy(true);
    const name = fileName(trip, now);
    const r = await saveFile(new Blob([html], { type: "text/html;charset=utf-8" }), name, `Safety file: ${trip.name}`);
    setBusy(false);
    if (r === "failed") toastError("Couldn't save the file");
    else if (r === "downloaded") toast("File saved to your downloads");
  }

  return (
    <AgencyPage
      title="Hand-over file"
      onClose={onClose}
      footer={
        <div className="space-y-2">
          {!native && (
            <PaperButton tone="navy" className="w-full" icon="file" onClick={print}>
              Print or save as PDF
            </PaperButton>
          )}
          <PaperButton tone={native ? "navy" : "line"} className="w-full" icon={native ? "share" : "download"} loading={busy} onClick={() => void save()}>
            {native ? "Save or send the file" : "Download the file"}
          </PaperButton>
          <p className="t-label text-muted text-center">{native ? "The file opens in any browser. To get a PDF, open it and choose Print, then Save as PDF." : "In the print window, choose “Save as PDF” to keep it as a PDF."}</p>
        </div>
      }
    >
      <div className="space-y-3 pt-1">
        <section aria-label="What this file contains" className={cn(CARD, "p-4 space-y-2")}>
          <div className="tv-side sf-side">
            <div>
              <h2 className="sf-h">What this file contains</h2>
            </div>
            <Drawing name="form" />
          </div>
          <ul className="list-disc pl-5 space-y-1.5 t-label text-ink">
            {summary.lines.map((l, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
                {l}
              </li>
            ))}
          </ul>
        </section>
        <Note icon="info" tone="gold">
          This is a record of what was entered in Orbit for this trip. Nobody at Orbit has checked it, and it has not been checked against any law, rule or registration requirement.
        </Note>
        <Note icon="lock">It holds health answers, phone numbers and signatures. Give it only to someone who has a right to see them.</Note>
        {!data.loaded && <p className="t-label text-muted">Still reading what this phone holds…</p>}

        <Slab title="The file" note="Made on this phone, no signal needed" />
        {/* No scripts can run in the frame: it only shows the page, and lets this screen print it */}
        <iframe ref={frame} title="The hand-over file, as it will print" sandbox="allow-same-origin allow-modals" srcDoc={html} className="w-full h-[70vh] rounded-2xl border border-line bg-white" />
      </div>
    </AgencyPage>
  );
}
