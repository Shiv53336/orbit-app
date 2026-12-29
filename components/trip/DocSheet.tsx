"use client";

import { notifyTrip } from "@/lib/push";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { forgetBlobUrl } from "@/lib/hooks";
import { STATUS_LABEL, bookingStatus, statusPatch } from "@/lib/bookings";
import { newId } from "@/lib/ids";
import { formatBytes } from "@/lib/money";
import { deleteDoc } from "@/lib/ops";
import { forVault } from "@/lib/paperFile";
import { isPlainName, nameFromFile, namesFor } from "@/lib/paperName";
import { paperNoun, seenBy, whoRuns } from "@/lib/papers";
import { mayDeleteDoc } from "@/lib/whose";
import { repo } from "@/lib/repo";
import { readTicket, type TicketRead } from "@/lib/ticketRead";
import { BOOKING_STATUSES, type BookingStatus, type DocFile, type DocVisibility, type TicketFacts, type TripDoc, type VaultCategory } from "@/lib/types";
import { paperBtn } from "../paper";
import { Icon, type IconName } from "../ui/Icon";
import { Sheet } from "../ui/Sheet";
import { toast, toastError } from "../ui/Toast";
import { VaultCategoryField } from "./CategoryPicker";
import { StopPickerField, dayPick, parsePick } from "./StopPicker";
import { Choice } from "./todo/bits";
import "./todo/todo.css";
import { useTripData } from "./TripContext";
import "./vault/vault.css";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Files added at once: each is a paper of its own, and more would make a form nobody checks */
const MAX_FILES = 10;

export interface DocPreset {
  title?: string;
  category?: VaultCategory;
  stopId?: string | null;
  /** A whole day, for a booking with no stop */
  day?: number | null;
  /** Prep booking this doc is the ticket for */
  bookingId?: string;
  /** An agency ticket for one traveller: their member id, and their name for the sheet's heading */
  forMemberId?: string;
  forName?: string;
}

/** Where a new paper comes from. `take` opens the camera; the others can bring several files at once. */
const SOURCES: { icon: IconName; label: string; accept: string; take?: boolean }[] = [
  { icon: "camera", label: "Take a photo", accept: "image/*", take: true },
  { icon: "image", label: "Choose a photo or screenshot", accept: "image/*" },
  { icon: "file", label: "Choose a PDF", accept: "application/pdf" },
];

/** The boxes for what is printed on a ticket, by the kind of paper. A hotel has a room and no seat. */
const FACTS: Partial<Record<VaultCategory, { key: keyof TicketFacts; label: string; hint: string }[]>> = {
  "Tickets & Darshan": [
    { key: "time", label: "Time", hint: "" },
    { key: "gate", label: "Gate or platform", hint: "5" },
    { key: "coach", label: "Coach", hint: "C4" },
    { key: "seats", label: "Seats", hint: "21 to 24" },
    { key: "people", label: "People", hint: "4" },
  ],
  "Hotels & Stays": [
    { key: "room", label: "Room", hint: "Double, 2nd floor" },
    { key: "people", label: "People", hint: "4" },
  ],
};
const LONGEST: Record<keyof TicketFacts, number> = { time: 5, coach: 12, seats: 40, gate: 12, room: 40, people: 24 };
/** Empty boxes are not saved; null says there are none, so clearing the last one works */
function tidyFacts(f: TicketFacts, category: VaultCategory): TicketFacts | null {
  const kept = (FACTS[category] ?? []).flatMap(({ key }) => (f[key]?.trim() ? [[key, f[key]!.trim()]] : []));
  return kept.length ? (Object.fromEntries(kept) as TicketFacts) : null;
}
const factLine = (f: TicketFacts) => [f.coach && `coach ${f.coach}`, f.seats && `${/ to |,| and /.test(f.seats) ? "seats" : "seat"} ${f.seats}`].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase());

/** A file on its way into the Vault: its own name and number, and what was read from it */
interface NewFile {
  file: File;
  name: string;
  code: string;
  facts: TicketFacts;
}

/** "Asha.pdf, Vikram.pdf and 3 more" */
const listed = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]);

/** A file just picked, as a small picture of itself. */
function FileThumb({ file, mime }: { file?: File; mime: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || !file.type.startsWith("image/")) return;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <span className="vt-im" aria-hidden>
      <Icon name={mime.startsWith("image/") ? "image" : "file"} className="w-6 h-6" strokeWidth={1.8} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" />}
    </span>
  );
}

export function DocSheet({ doc, preset, onClose, onSaved }: { doc: TripDoc | null; preset?: DocPreset; onClose: () => void; onSaved?: (doc: TripDoc) => void }) {
  const { trip, user, bookings } = useTripData();
  const [title, setTitle] = useState(doc?.title ?? preset?.title ?? "");
  const [category, setCategory] = useState<VaultCategory>(doc?.category ?? preset?.category ?? "Tickets & Darshan");
  const [code, setCode] = useState(doc?.code ?? "");
  // A stop, or "d:4" for a day with no stop
  const first = doc ? (doc.stopId ?? (doc.day ? dayPick(doc.day) : "")) : (preset?.stopId ?? (preset?.day ? dayPick(preset.day) : ""));
  const [pick, setPick] = useState(first);
  const [visibility, setVisibility] = useState<DocVisibility>(doc?.visibility ?? (preset?.category === "Personal IDs" ? "private" : "shared"));
  const [details, setDetails] = useState(doc?.details ?? "");
  const [facts, setFacts] = useState<TicketFacts>(doc?.facts ?? {});
  // A new document can take several files at once (four train tickets): each becomes its own Vault document
  const [newFiles, setNewFiles] = useState<NewFile[]>([]);
  const newFile = newFiles[0]?.file ?? null;
  const several = newFiles.length > 1;
  /** Files that were not taken, and why: it stays on the form, where a passing message would be missed */
  const [left, setLeft] = useState<string[]>([]);
  /** How the reading went: "found" filled something in, "nothing" is a PDF or a message with nothing to fill in */
  const [read, setRead] = useState<"reading" | "found" | "nothing" | null>(null);
  const [pasting, setPasting] = useState(false);
  const [message, setMessage] = useState("");
  /** Boxes the person has filled or changed: what is read never goes over them */
  const own = useRef(new Set<string>([...(doc ? ["title", "category"] : []), ...(preset?.title ? ["title"] : []), ...(preset?.category ? ["category"] : [])]));
  const [dropFile, setDropFile] = useState(false);
  // A new paper starts with where it comes from; "Type it in" (or a file) moves on to the details
  const [typing, setTyping] = useState(false);
  const picking = !doc && !typing && !newFiles.length && !left.length;
  const [busy, setBusy] = useState(false);
  /** Set at once: a second tap can come before the button is drawn as off */
  const saving = useRef(false);
  const currentFile = dropFile ? null : doc?.file ?? null;
  // Attaching a ticket never decides by itself that the booking is done: the person says where it stands
  const forBooking = preset?.bookingId ? bookings.find((b) => b.id === preset.bookingId) : undefined;
  const [mark, setMark] = useState<BookingStatus>(() => (forBooking && bookingStatus(forBooking) !== "open" ? bookingStatus(forBooking) : "booked"));
  const mine = !doc || doc.createdBy === user.id;
  // Deleting a shared document is for the person who added it and whoever runs the trip (lib/whose.ts)
  const mayDelete = !!doc && (doc.visibility === "private" || mayDeleteDoc(trip, user.id, doc));

  async function discardBlob(f: DocFile | null | undefined) {
    if (!f) return;
    await repo().deleteBlob(f.blobKey);
    forgetBlobUrl(f.blobKey);
  }

  function pickCategory(c: VaultCategory) {
    own.current.add("category");
    setCategory(c);
    // Only its owner can take a document private: for anyone else that would remove it from the group
    if (c === "Personal IDs" && visibility !== "private" && mine) {
      setVisibility("private");
      toast("Set to Only you, as it is an ID");
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const { stopId, day } = parsePick(trip, pick);
      const base = {
        category,
        // Kept as it was typed: a reference like "aB3-xK9" is not the same booking in capitals
        code: code.trim(),
        stopId,
        day,
        details: details.trim(),
        visibility,
      };
      async function upload(id: string, f: File): Promise<DocFile> {
        const blobKey = `doc-${trip.id}-${id}-${Date.now().toString(36)}`;
        // Tickets keep their original bytes: gate scanners need the QR sharp.
        await repo().putBlob(blobKey, f, { private: visibility === "private", ticket: !!(doc?.forMemberId ?? preset?.forMemberId) });
        return { blobKey, name: f.name, mime: f.type || "application/octet-stream", bytes: f.size };
      }
      let saved: TripDoc;
      let count = 1;
      if (doc) {
        let file: DocFile | null = currentFile;
        if (dropFile || newFile) await discardBlob(doc.file);
        if (newFile) file = await upload(doc.id, newFile);
        const data = { ...base, title: title.trim(), file, facts: tidyFacts(facts, category) };
        await repo().update(trip.id, "docs", doc.id, data);
        saved = { ...doc, ...data };
      } else {
        // One Vault document per file, so each ticket opens on its own and more can be added later
        count = Math.max(1, newFiles.length);
        const added: TripDoc[] = [];
        for (let i = 0; i < count; i++) {
          const id = newId();
          const f = newFiles[i];
          const file = f ? await upload(id, f.file) : null;
          const printed = tidyFacts(several ? { ...facts, ...f.facts } : facts, category);
          const one: TripDoc = { ...base, title: several ? f.name.trim() : title.trim(), ...(several ? { code: f.code.trim() } : {}), file, ...(printed ? { facts: printed } : {}), ...(preset?.bookingId ? { bookingId: preset.bookingId } : {}), ...(preset?.forMemberId ? { forMemberId: preset.forMemberId } : {}), id, tripId: trip.id, createdAt: Date.now() + i, createdBy: user.id };
          await repo().add(trip.id, "docs", one);
          added.push(one);
        }
        saved = added[0];
        if (visibility !== "private") notifyTrip(trip.id, "doc", { id: saved.id, count });
      }
      const id = saved.id;
      if (preset?.bookingId) await repo().update(trip.id, "bookings", preset.bookingId, { ...(forBooking?.docId ? {} : { docId: id }), ...statusPatch(mark) });
      else if (!doc && stopId) {
        // A doc for a stop that has a booking still waiting for its ticket is linked to it. Its status stays as the person left it.
        const open = bookings.find((b) => b.stopId === stopId && !b.docId && b.category === category);
        if (open) await repo().update(trip.id, "bookings", open.id, { docId: id });
      }
      toast(doc ? "Paper saved" : count > 1 ? `${count} papers saved in the Vault` : `${saved.title} saved in the Vault`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      toastError(`Couldn't save: ${(err as Error).message}`);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function remove() {
    if (!doc || !mayDelete) return;
    const undo = await deleteDoc(trip, doc, bookings);
    toast(`Removed “${doc.title}”`, { label: "Undo", run: () => void undo() });
    onClose();
  }

  // What is shown as attached: files just picked, or the one already saved on this document
  const shown: { name: string; bytes: number; mime: string; fresh: boolean; at: number }[] = newFiles.length
    ? newFiles.map(({ file: f }, at) => ({ name: f.name, bytes: f.size, mime: f.type || "application/octet-stream", fresh: true, at }))
    : currentFile
      ? [{ name: currentFile.name, bytes: currentFile.bytes, mime: currentFile.mime, fresh: false, at: 0 }]
      : [];

  /** Puts what a ticket says into the boxes nobody has filled in. With several files, only what they share. */
  function fillIn(r: TicketRead, alone: boolean) {
    if (r.category && !own.current.has("category")) setCategory(r.category);
    if (!pick && !own.current.has("stop") && (r.stopId || r.day)) setPick(r.stopId ?? dayPick(r.day!));
    if (!alone) return setFacts((f) => ({ ...(r.facts.time ? { time: r.facts.time } : {}), ...f }));
    if (!code && !own.current.has("code")) setCode(r.code);
    setFacts((f) => ({ ...r.facts, ...f }));
  }

  async function pickFiles(list: FileList | null) {
    const picked = Array.from(list ?? []);
    if (!picked.length) return;
    const room = doc ? 1 : MAX_FILES - newFiles.length;
    const out: string[] = [];
    const big = picked.filter((f) => f.size > MAX_FILE_BYTES);
    if (big.length) out.push(picked.length === 1 ? `${big[0].name} is ${formatBytes(big[0].size)}. A file can be up to 25 MB.` : `Left out, over 25 MB: ${listed(big.map((f) => f.name))}.`);
    const fit = picked.filter((f) => f.size <= MAX_FILE_BYTES);
    if (fit.length > room) out.push(`Left out, as ${MAX_FILES} at a time is the most: ${listed(fit.slice(room).map((f) => f.name))}. Save these first, then add the rest.`);
    setRead("reading");
    const ready = await Promise.all(fit.slice(0, room).map(async (f) => ({ f, file: await forVault(f).catch(() => f) })));
    const unread = ready.filter((x) => !x.file).map((x) => x.f.name);
    if (unread.length) out.push(`${listed(unread)}: this phone can't open iPhone photos (HEIC). Ask for ${unread.length === 1 ? "it as a JPG" : "them as JPGs"}, or add a screenshot.`);
    setLeft(out);
    const ok = ready.flatMap((x) => (x.file ? [x.file] : []));
    if (!ok.length) return setRead(null);
    const names = namesFor(ok.map((f) => f.name), title || preset?.title || "");
    const fresh: NewFile[] = ok.map((file, i) => ({ file, name: names[i], code: "", facts: {} }));
    // An existing document holds one file; a new one can take several
    // A second file: what was filled in for the first one alone stays with it
    const before = newFiles.length === 1 ? [{ ...newFiles[0], name: title.trim() || newFiles[0].name, code, facts }] : newFiles;
    const all = doc ? fresh : [...before, ...fresh];
    setNewFiles(all);
    setDropFile(false);
    if (all.length === 1 && !title.trim()) setTitle(nameFromFile(ok[0].name));
    // A PDF has its words in it, and they are read here on the phone. A photo has not.
    const pdfs = fresh.filter((n) => n.file.type === "application/pdf" || /\.pdf$/i.test(n.file.name));
    if (!pdfs.length) return setRead(null);
    const { readPdfText } = await import("@/lib/import/pdf");
    const found = (
      await Promise.all(
        pdfs.map(async (n) => {
          const { text } = await readPdfText(n.file, 3).catch(() => ({ text: "" }));
          return { file: n.file, r: readTicket(text, trip) };
        }),
      )
    ).flatMap((x) => (x.r ? [{ file: x.file, r: x.r }] : []));
    if (found.length) {
      const { r } = found[0];
      const alone = all.length === 1;
      if (alone && r.title && !own.current.has("title") && isPlainName(nameFromFile(ok[0].name))) setTitle(r.title);
      if (!alone)
        setNewFiles((cur) =>
          cur.map((x) => {
            const hit = found.find((y) => y.file === x.file)?.r;
            return hit ? { ...x, code: x.code || hit.code, facts: { ...hit.facts, ...x.facts } } : x;
          }),
        );
      fillIn(r, alone);
    }
    setRead(found.length ? "found" : "nothing");
  }

  function readMessage() {
    const r = readTicket(message, trip);
    if (r) {
      if (r.title && !own.current.has("title")) setTitle(r.title);
      fillIn(r, true);
    } else if (!details) setDetails(message.trim().slice(0, 400));
    setRead(r ? "found" : "nothing");
    setPasting(false);
    setTyping(true);
  }

  const change = (at: number, to: Partial<NewFile>) => setNewFiles((cur) => cur.map((x, i) => (i === at ? { ...x, ...to } : x)));
  // Several files have a coach and seats of their own, read from each
  const boxes = (FACTS[category] ?? []).filter((x) => !several || !["seats", "people", "coach"].includes(x.key));
  const nameless = several ? newFiles.some((f) => !f.name.trim()) : !title.trim();
  const changed = !!newFiles.length || dropFile || pick !== first || (!!doc && (category !== doc.category || visibility !== doc.visibility));

  // An agency's ticket for one traveller: that traveller and the agency see it, or for now the agency alone
  const who = preset?.forName ?? trip.members.find((m) => m.id === doc?.forMemberId)?.name;
  const source = (x: (typeof SOURCES)[number]) => (
    <label key={x.label} className="td-o">
      <input
        type="file"
        accept={x.accept}
        capture={x.take ? "environment" : undefined}
        multiple={!doc && !x.take}
        className="sr-only"
        onChange={(e) => {
          void pickFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <Icon name={x.icon} className="w-5 h-5 text-orbit-600" strokeWidth={1.9} />
      <span>{x.label}</span>
      <Icon name="chevronRight" className="w-5 h-5 text-muted" strokeWidth={1.9} />
    </label>
  );

  if (pasting)
    return (
      <Sheet
        open
        guard
        onClose={onClose}
        title="Paste a message"
        footer={
          <button type="button" disabled={!message.trim()} onClick={readMessage} className={paperBtn("navy", "w-full")}>
            Read it
          </button>
        }
      >
        <div>
          <label className="td-lab" htmlFor="doc-message">
            The text message or mail about the booking
          </label>
          <textarea id="doc-message" rows={7} autoFocus value={message} onChange={(e) => setMessage(e.target.value)} placeholder="PNR 8412556203, 30 Dec, dep 15:00, coach C4, seats 21 to 24" className="td-wf" />
        </div>
        <p className="td-hint">Orbit picks out the number, the date, the time and the seats. The message is read on this phone and sent nowhere.</p>
      </Sheet>
    );

  if (picking)
    return (
      <Sheet open onClose={onClose} title={who ? `Tickets for ${who}` : preset?.bookingId && preset.title ? `${{ ticket: "Ticket", confirmation: "Confirmation", paper: "Paper" }[paperNoun(category)]} for ${preset.title}` : "Add to the Vault"}>
        <div>
          {SOURCES.map(source)}
          <button type="button" onClick={() => setPasting(true)} className="td-o">
            <Icon name="copy" className="w-5 h-5 text-orbit-600" strokeWidth={1.9} />
            <span>Paste a message</span>
            <Icon name="chevronRight" className="w-5 h-5 text-muted" strokeWidth={1.9} />
          </button>
          <button type="button" onClick={() => setTyping(true)} className="td-o">
            <Icon name="pencil" className="w-5 h-5 text-orbit-600" strokeWidth={1.9} />
            <span>Type in the number</span>
            <Icon name="chevronRight" className="w-5 h-5 text-muted" strokeWidth={1.9} />
          </button>
        </div>
        <p className="td-hint">Orbit reads the date, time and booking number from a PDF or a pasted message. With a photo, you type them in.</p>
        <p className="td-hint">{who ? `Only ${seenBy(trip, "they")} see these in the app.` : `Opens with no signal. Up to ${MAX_FILES} files at a time, 25 MB each.`}</p>
      </Sheet>
    );

  return (
    <Sheet
      open
      guard
      dirty={changed}
      onClose={onClose}
      title={doc ? "Edit this paper" : who ? `Tickets for ${who}` : newFiles.length || read ? "Check the details" : "Add a paper"}
      footer={
        <button type="submit" form="doc-form" disabled={busy || read === "reading" || nameless} aria-busy={busy || undefined} className={paperBtn("navy", "w-full")}>
          {busy ? "Saving" : doc ? "Save" : several ? `Put ${newFiles.length} in the Vault` : "Put in the Vault"}
        </button>
      }
    >
      <form id="doc-form" onSubmit={save} className="space-y-3">
        {left.map((l) => (
          <p key={l} role="alert" className="vt-left">
            <Icon name="alert" className="w-5 h-5 shrink-0" strokeWidth={1.9} />
            <span>{l}</span>
          </p>
        ))}
        {shown.length > 0 && (
          <div className="vt-files">
            {shown.map((f) => (
              <div key={`${f.name}-${f.at}`} className="vt-file">
                <FileThumb file={f.fresh ? newFiles[f.at].file : undefined} mime={f.mime} />
                <span>
                  <b>{f.name}</b>
                  <small>{formatBytes(f.bytes)}</small>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (f.fresh) {
                      // The last one taken off a new paper: stay on its details, where another can be added
                      setTyping(true);
                      const rest = newFiles.filter((_, i) => i !== f.at);
                      setNewFiles(rest);
                      // One left: it is this paper, with its own name and number
                      if (several && rest.length === 1) {
                        setTitle(rest[0].name);
                        setCode(rest[0].code);
                        setFacts((x) => ({ ...x, ...rest[0].facts }));
                      }
                    } else setDropFile(true);
                  }}
                  aria-label={`Remove ${f.name}`}
                >
                  <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
                </button>
                {several && (
                  <div className="vt-two">
                    <label>
                      <span className="td-lab">Name</span>
                      <input required maxLength={80} value={newFiles[f.at].name} onChange={(e) => change(f.at, { name: e.target.value })} placeholder="Whose, or what for" className="td-wf" />
                    </label>
                    <label>
                      <span className="td-lab">Number</span>
                      <input maxLength={40} value={newFiles[f.at].code} onChange={(e) => change(f.at, { code: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} className="td-wf" />
                    </label>
                    {factLine(newFiles[f.at].facts) && <small>{factLine(newFiles[f.at].facts)}</small>}
                  </div>
                )}
              </div>
            ))}
            {several && <p className="td-hint">Each file is a paper of its own. What you fill in below goes on all of them.</p>}
          </div>
        )}
        {(shown.length === 0 || (!doc && newFiles.length < MAX_FILES)) && (
          <label className="td-o">
            <input
              type="file"
              accept="application/pdf,image/*"
              multiple={!doc}
              className="sr-only"
              onChange={(e) => {
                void pickFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <Icon name="plus" className="w-5 h-5 text-orbit-600" strokeWidth={1.9} />
            <span>{shown.length ? "Add another file" : "Add a photo or PDF"}</span>
          </label>
        )}

        {read && (
          <p role="status" className="vt-read">
            <Icon name={read === "nothing" ? "info" : "sparkles"} className="w-5 h-5 shrink-0" strokeWidth={1.9} />
            <span>{read === "reading" ? "Reading it" : read === "found" ? "Filled in from the ticket. Check it before you save." : `No number or date was found in this ${newFiles.length ? "PDF" : "message"}. Type in what you know.`}</span>
          </p>
        )}

        {forBooking && (
          <div>
            <p className="td-lab">Is “{forBooking.title}” fully booked now?</p>
            <Choice label="Where this booking stands" options={BOOKING_STATUSES.map((k) => ({ key: k, label: STATUS_LABEL[k] }))} value={mark} onChange={setMark} />
            <p className="td-hint mt-2">Pick In progress if more is still to come.</p>
          </div>
        )}

        {!several && (
          <>
            <div>
              <label className="td-lab" htmlFor="doc-title">
                Name
              </label>
              <input
                id="doc-title"
                required
                maxLength={80}
                value={title}
                onChange={(e) => {
                  own.current.add("title");
                  setTitle(e.target.value);
                }}
                placeholder="Train home"
                className="td-wf"
              />
            </div>
            <div>
              <label className="td-lab" htmlFor="doc-ref">
                Booking number or PNR
              </label>
              <input
                id="doc-ref"
                maxLength={40}
                value={code}
                onChange={(e) => {
                  own.current.add("code");
                  setCode(e.target.value);
                }}
                placeholder="8412 556 203"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="td-wf"
              />
            </div>
          </>
        )}
        <div>
          <label className="td-lab" htmlFor="doc-stop">
            For which day or stop
          </label>
          <div className="td-pick">
            <StopPickerField
              id="doc-stop"
              value={pick}
              onChange={(v) => {
                own.current.add("stop");
                setPick(v);
              }}
              allowDays
              title="When is it for?"
            />
          </div>
        </div>
        <div>
          <label className="td-lab" htmlFor="doc-cat">
            Kind of paper
          </label>
          <div className="td-pick">
            <VaultCategoryField id="doc-cat" value={category} onChange={pickCategory} />
          </div>
        </div>
        {boxes.length > 0 && (
          <div className="vt-two" role="group" aria-label="Printed on it">
            {boxes.map((x) => (
              <label key={x.key}>
                <span className="td-lab">{x.label}</span>
                <input type={x.key === "time" ? "time" : "text"} maxLength={x.key === "time" ? undefined : LONGEST[x.key]} value={facts[x.key] ?? ""} onChange={(e) => setFacts((f) => ({ ...f, [x.key]: e.target.value }))} placeholder={x.hint} className="td-wf" />
              </label>
            ))}
          </div>
        )}
        <div>
          <label className="td-lab" htmlFor="doc-notes">
            Anything else
          </label>
          <textarea id="doc-notes" rows={2} maxLength={400} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Bring a photo ID" className="td-wf" />
        </div>

        {mine && (
          <div>
            <p className="td-lab">Who can see it</p>
            <div className="pp-tabs" role="group" aria-label="Who can see it">
              <button type="button" aria-pressed={visibility === "shared"} onClick={() => setVisibility("shared")}>
                {who ? who.trim().split(/\s+/)[0] : "Everyone"}
              </button>
              <button type="button" aria-pressed={visibility === "private"} onClick={() => setVisibility("private")}>
                Only you
              </button>
            </div>
            {who && visibility === "shared" && <p className="td-hint mt-2">{whoRuns(trip).replace(/^t/, "T")} can see it too.</p>}
          </div>
        )}

        {doc && mayDelete && (
          <button type="button" onClick={remove} className="td-o td-o-red">
            <Icon name="trash" className="w-5 h-5" strokeWidth={1.9} />
            <span>Delete this paper</span>
          </button>
        )}
      </form>
    </Sheet>
  );
}
