"use client";

/**
 * The agency's tools on a client trip, under the names the rest of the app knows them by, and "Good to know": the
 * notes every traveller reads. The traveller's side of the others (their room, the rating form) is in AgencyBanner.
 *
 * Payments and other travellers' feedback are kept apart from the trip itself, where the database rules let only the
 * agency and its tour leaders read them (lib/agencyPrivate.ts).
 */
import { useState } from "react";
import { INFO_STARTERS } from "@/lib/agency";
import { newId } from "@/lib/ids";
import { headless, infoChanged, tidyInfo } from "@/lib/infoSections";
import { repo } from "@/lib/repo";
import type { InfoSection } from "@/lib/types";
import { PaperButton } from "../paper";
import { useTripData } from "../trip/TripContext";
import { Icon } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { SheetEnd, SheetTitle } from "./manage/bits";

// One list, or bus by bus on a trip split into buses
export { RollCallSheet } from "./groups/RollCallSheet";
// Pick several people then a room, room sizes, the next hotel from the last
export { RoomingSheet } from "./groups/RoomingSheet";
// Who runs the trip, contacts and who to ring in an emergency
export { PackSheet } from "./PackSheet";
/** The payments screens live in ./pay: the plan, each traveller's payments, reminders, receipts and how to pay. */
export { PaymentsSheet } from "./pay/PaymentsPage";
export { FeedbackForm, FeedbackSheet } from "./FeedbackPage";

/** What travellers read. Lines starting a new line become separate points. */
export function InfoCards({ sections }: { sections: InfoSection[] }) {
  return (
    <>
      {sections
        .filter((s) => s.text.trim())
        .map((s) => (
          <section key={s.id} className="pp-card px-4 py-3.5 space-y-1.5">
            <h3 className="t-title text-ink">{s.title}</h3>
            <ul className="list-disc pl-[18px] space-y-1 t-body text-ink">
              {s.text
                .split("\n")
                .map((l) => l.trim())
                .filter(Boolean)
                .map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
            </ul>
          </section>
        ))}
    </>
  );
}

export function InfoSheet({ edit, onClose }: { edit: boolean; onClose: () => void }) {
  const { trip } = useTripData();
  const [sections, setSections] = useState<InfoSection[]>(() => (trip.info?.length ? trip.info : edit ? INFO_STARTERS.map((title) => ({ id: newId(), title, text: "" })) : []));
  // What the sheet was opened on: saved against that, a part another leader added meanwhile stays
  const [opened] = useState(trip.info);
  const [first] = useState(sections);
  const [busy, setBusy] = useState(false);
  /** The part that was to be saved without a heading */
  const [asked, setAsked] = useState<string | null>(null);
  const patch = (id: string, p: Partial<InfoSection>) => setSections((list) => list.map((s) => (s.id === id ? { ...s, ...p } : s)));

  async function save() {
    const bare = headless(sections);
    if (bare) {
      setAsked(bare.id);
      const field = document.getElementById(`in-t-${bare.id}`);
      field?.scrollIntoView({ block: "center" });
      field?.focus({ preventScroll: true });
      return;
    }
    setBusy(true);
    try {
      await repo().updateTrip(trip.id, { info: tidyInfo(sections) }, { ...trip, info: opened });
      toast("Saved. Travellers see it on their Plan");
      onClose();
    } catch (e) {
      toastError((e as Error).message || "Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  if (!edit) {
    return (
      <Sheet open onClose={onClose} title={<SheetTitle>Good to know</SheetTitle>}>
        <div className="space-y-3">
          <p className="mg-say">From {trip.agency?.name ?? "your agency"}</p>
          <InfoCards sections={trip.info ?? []} />
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open guard dirty={infoChanged(first, sections)} onClose={onClose} title={<SheetTitle>Good to know</SheetTitle>}>
      <div className="space-y-3">
        <p className="mg-say">What every group asks, answered once. Put each point on its own line. Empty parts are left out.</p>
        {sections.map((s) => {
          const bare = asked === s.id && !s.title.trim() && !!s.text.trim();
          return (
            <div key={s.id} className="pp-card p-4 space-y-3">
              <div className="flex items-end gap-2">
                <div className="flex-1 min-w-0">
                  <label htmlFor={`in-t-${s.id}`} className="mg-lab">
                    Heading
                  </label>
                  <input id={`in-t-${s.id}`} className="mg-field" maxLength={40} value={s.title} onChange={(e) => patch(s.id, { title: e.target.value })} aria-invalid={bare || undefined} aria-describedby={bare ? `in-e-${s.id}` : undefined} />
                </div>
                <button
                  type="button"
                  onClick={() => setSections((list) => list.filter((x) => x.id !== s.id))}
                  aria-label={`Remove ${s.title || "this part"}`}
                  className="press w-11 h-[54px] rounded-full text-muted flex items-center justify-center shrink-0"
                >
                  <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
                </button>
              </div>
              {bare && (
                <p id={`in-e-${s.id}`} role="alert" className="t-label font-semibold text-danger">
                  Give this part a heading, so travellers know what it is about.
                </p>
              )}
              <div>
                <label htmlFor={`in-x-${s.id}`} className="mg-lab">
                  Points
                </label>
                <textarea
                  id={`in-x-${s.id}`}
                  className="mg-field mg-field-area"
                  rows={3}
                  maxLength={600}
                  value={s.text}
                  onChange={(e) => patch(s.id, { text: e.target.value })}
                  placeholder={s.title === "Meeting point" ? "Main station, platform 1\nFriday at 4:30 AM" : "One point on each line"}
                />
              </div>
            </div>
          );
        })}
        <PaperButton className="w-full" icon="plus" onClick={() => setSections((list) => [...list, { id: newId(), title: "", text: "" }])}>
          Add a part
        </PaperButton>
      </div>
      <SheetEnd>
        <PaperButton tone="navy" className="w-full" loading={busy} onClick={() => void save()}>
          Save
        </PaperButton>
      </SheetEnd>
    </Sheet>
  );
}
