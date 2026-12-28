"use client";

import { useState } from "react";
import { guests } from "@/lib/agency";
import { shareOrCopy } from "@/lib/clipboard";
import { forEveryone, lacking, ticketKind, type TicketSet } from "@/lib/groups/ticketSets";
import { useBlobUrl } from "@/lib/hooks";
import { formatBytes } from "@/lib/money";
import { saveFile, shareFiles } from "@/lib/native";
import { deleteDoc } from "@/lib/ops";
import { repo } from "@/lib/repo";
import { canShareText, shareLabel } from "@/lib/share";
import type { TripDoc } from "@/lib/types";
import { mayDeleteDoc } from "@/lib/whose";
import { DocViewer } from "../../trip/DocViewer";
import { useTripData } from "../../trip/TripContext";
import { Facts, PaperButton } from "../../paper";
import { Icon } from "../../ui/Icon";
import { confirmAction } from "../../ui/Confirm";
import { toast, toastError } from "../../ui/Toast";
import { firstName } from "../kit";
import { BarAction, HeldUp, HoldEscape, many } from "./parts";
import { noneLine } from "./TicketSheets";
import { kindArt, readersOf, useStopTimes } from "./tickets";

/** One ticket held up as in the Vault: what it is, its file, who it is for, and what can be done with it. */
export function HeldTicket({ set, onSend, onWho, onEdit, onClose }: { set: TicketSet; onSend: () => void; onWho: () => void; onEdit: (doc: TripDoc) => void; onClose: () => void }) {
  const { trip, user, bookings } = useTripData();
  const [viewing, setViewing] = useState<TripDoc | null>(null);
  const at = useStopTimes(trip)(set.stopId);
  const readers = readersOf(set, trip);
  const joined = readers.filter((m) => m.userId).length;
  const later = readers.length - joined;
  const none = lacking(set, trip);
  const one = set.docs.length === 1 ? set.docs[0] : null;
  const total = guests(trip).length;
  const mayDelete = set.docs.every((d) => d.visibility === "private" || mayDeleteDoc(trip, user.id, d));
  const forWho = set.who === "one" ? firstName(readers[0]?.name ?? "") || "Someone who left" : readers.length ? many(set.who === "each" ? set.for.length : readers.length, "person", "people") : "Everyone";
  const name = (id: string | null | undefined) => trip.members.find((m) => m.id === id)?.name;

  async function share(d: TripDoc) {
    const text = [d.title, d.code && `Booking: ${d.code}`, [at.text, at.place].filter(Boolean).join(", "), d.details].filter(Boolean).join("\n");
    if (!d.file) {
      if ((await shareOrCopy({ title: d.title, text })) === "copied") toast("Ticket details copied");
      return;
    }
    const blob = await repo().getBlob(d.file.blobKey);
    if (!blob) return toast("The file is not on this phone yet. Connect to the internet and try again.");
    const r = canShareText() ? await shareFiles([{ blob, name: d.file.name }], d.title, text) : await saveFile(blob, d.file.name, d.title);
    if (r === "failed") toastError("Couldn't share this file");
  }

  async function remove() {
    if (set.docs.length > 1) {
      const ok = await confirmAction({ title: `Delete ${set.title}?`, message: `${many(set.docs.length, "file")} ${set.sent ? "leave" : "are taken off this phone. Nobody else has them yet."}${set.sent ? (set.who === "all" ? " everyone's Vault." : ` the Vault of ${many(set.for.length, "traveller")}.`) : ""}`, confirmLabel: "Delete", danger: true });
      if (!ok) return;
    }
    const undo: (() => Promise<void>)[] = [];
    for (const d of set.docs) undo.push(await deleteDoc(trip, d, bookings));
    toast(`${set.title} ${set.sent ? "taken back" : "deleted"}`, { label: "Undo", run: () => undo.forEach((u) => void u()) });
    onClose();
  }

  return (
    <>
      <HeldUp
        title={set.sent ? "Ticket" : "Ticket, not sent yet"}
        onClose={onClose}
        foot={
          <>
            <p>
              {!set.sent
                ? "Only you can see it now."
                : set.who === "one"
                  ? `Only you and ${forWho} can see it${joined ? "." : ", once they join."}`
                  : !readers.length
                    ? "Everyone who joins will find it in their Vault."
                    : later
                      ? joined
                        ? `${joined} can open it now, ${later} when they join.`
                        : "They can open it when they join."
                      : set.who === "each"
                        ? "Each traveller can open their own."
                        : "Everyone can open it now."}
            </p>
            <div className="tv-bar">
              {one && (
                <BarAction icon={canShareText() ? "share" : one.file ? "download" : "copy"} onClick={() => void share(one)}>
                  {shareLabel("Share", one.file ? "Save" : "Copy")}
                </BarAction>
              )}
              {one && one.createdBy === user.id && (
                <BarAction icon="pencil" onClick={() => onEdit(one)}>
                  Edit
                </BarAction>
              )}
              {mayDelete && (
                <BarAction icon="trash" onClick={() => void remove()}>
                  Delete
                </BarAction>
              )}
            </div>
          </>
        }
      >
        <div className="tv-held-in no-scrollbar">
          <div className="tv-held-first">
            <section aria-label={set.title} className="tv-card">
              <div className="tv-card-top">
                <div className={`tv-band tx-k tx-k-${ticketKind(set.title)}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={kindArt(set.title)} alt="" />
                  <div>
                    <h2>{set.title}</h2>
                    <small>{at.text || "For the whole trip"}</small>
                  </div>
                </div>
                {set.who === "each" ? (
                  <>
                    <p className="tx-big">{forEveryone(set, trip) ? total : `${set.for.length} of ${total}`}</p>
                    <p className="tx-say">{none.length ? noneLine(none.map((id) => firstName(name(id) ?? ""))) : forEveryone(set, trip) ? "One for each person" : "travellers have one"}</p>
                  </>
                ) : one ? (
                  <OneFile doc={one} onOpen={() => setViewing(one)} />
                ) : (
                  set.docs.map((d) => <FileRow key={d.id} doc={d} label={d.title} onOpen={() => setViewing(d)} />)
                )}
              </div>
              <div className="tv-card-foot">
                <Facts items={[...(at.place ? [{ label: "Stop", value: <span className="line-clamp-2">{at.place}</span> }] : []), { label: "Files", value: set.docs.filter((d) => d.file).length || "None" }, { label: "For", value: <span className="line-clamp-2">{forWho}</span> }]} />
                <div className="pt-3">
                  {!set.sent ? (
                    <PaperButton tone="gold" icon="send" className="w-full" onClick={onSend}>
                      Send to {set.who === "one" ? forWho : readers.length ? many(set.who === "each" ? set.for.length : readers.length, "traveller") : "everyone"}
                    </PaperButton>
                  ) : (
                    <PaperButton tone={none.length ? "gold" : "line"} className="w-full" onClick={onWho}>
                      {none.length ? `Add the missing ${none.length === 1 ? "one" : none.length}` : "Who has it"}
                    </PaperButton>
                  )}
                </div>
              </div>
            </section>
          </div>
        </div>
      </HeldUp>
      {viewing && (
        <>
          <HoldEscape />
          <DocViewer doc={viewing} onClose={() => setViewing(null)} />
        </>
      )}
    </>
  );
}

/** A picture of the ticket, or its file to open; then the booking number and whatever was written with it */
function OneFile({ doc, onOpen }: { doc: TripDoc; onOpen: () => void }) {
  const image = !!doc.file?.mime.startsWith("image/");
  const url = useBlobUrl(image ? doc.file!.blobKey : null);
  return (
    <>
      {image && url ? (
        <button type="button" onClick={onOpen} className="tx-file" aria-label={`Open ${doc.title} full screen`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" />
        </button>
      ) : (
        doc.file && <FileRow doc={doc} label={doc.file.name} onOpen={onOpen} />
      )}
      {doc.code && (
        <p className="tx-code">
          Booking <b>{doc.code}</b>
        </p>
      )}
      {doc.details && <p className="tx-say">{doc.details}</p>}
    </>
  );
}

function FileRow({ doc, label, onOpen }: { doc: TripDoc; label: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="tx-doc">
      <Icon name="file" className="w-6 h-6 shrink-0" strokeWidth={1.9} />
      <span>
        <b className="tv-name">{label}</b>
        <span className="tv-sub">{doc.file ? `${doc.file.mime === "application/pdf" ? "PDF" : doc.file.mime.startsWith("image/") ? "Picture" : "File"}, ${formatBytes(doc.file.bytes)}` : doc.code || "No file"}</span>
      </span>
      <Icon name="chevronRight" className="w-5 h-5 shrink-0 text-muted" strokeWidth={1.9} />
    </button>
  );
}
