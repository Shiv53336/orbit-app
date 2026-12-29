"use client";

import { track } from "@/lib/analytics";
import { saveFilesOneByOne, shareFiles, type NamedBlob } from "@/lib/native";
import { deletePhotos, photoName } from "@/lib/photos";
import { savedNote, type TakenOut } from "@/lib/photoSave";
import { repo } from "@/lib/repo";
import type { Photo } from "@/lib/types";
import { toast, toastError, toastProgress } from "../../ui/Toast";

const many = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;

/** One at a time: a second tap while 200 originals are being saved used to start all of it again */
let busy = false;

function say(t: TakenOut, how: "save" | "share") {
  const note = savedNote(t, how);
  if (note) (note.stays ? toastError : toast)(note.text);
}

/**
 * Saves photos to the phone: the untouched originals, one at a time (all at once ran a phone out of memory), with a
 * count and a Stop. True when they were saved, so what was picked can be let go.
 */
export async function savePhotos(list: Photo[], fileName: string, title: string): Promise<boolean> {
  if (!list.length || busy) return false;
  busy = true;
  let stop = false;
  const note = toastProgress(`Saving ${many(list.length)}`, list.length > 1 ? { label: "Stop", run: () => (stop = true) } : undefined);
  const count = (done: number) => note.step(list.length > 1 ? `Saving ${Math.min(done + 1, list.length)} of ${many(list.length)}` : "Saving the photo");
  count(0);
  let small = 0;
  let bytes = 0;
  try {
    const { result, saved } = await saveFilesOneByOne(
      list.map((p) => ({
        load: async () => {
          const full = p.originalKey ? await repo().getBlob(p.originalKey, { once: true }) : undefined;
          const blob = full ?? (await repo().getBlob(p.blobKey));
          if (!blob) return undefined;
          if (full) bytes += full.size;
          else if (p.originalKey) small++;
          return { blob, name: photoName(p, !!full) };
        },
      })),
      fileName,
      title,
      { onStep: (done) => done < list.length && count(done), stopped: () => stop },
    );
    note.done();
    const ok = result === "saved" || result === "downloaded" || result === "shared";
    if (ok) {
      void repo().countDownload(list[0].tripId, saved, bytes);
      track("photos_downloaded", { photos: saved, mb: Math.round(bytes / 1048576) });
    }
    say({ result, asked: list.length, got: saved, small, online: navigator.onLine !== false }, "save");
    return ok && saved === list.length;
  } finally {
    note.done();
    busy = false;
  }
}

/** Sends the copies that everyone browses to another app: small, and mostly on the phone already. True when all of them went. */
export async function sharePhotos(list: Photo[], title: string): Promise<boolean> {
  if (!list.length || busy) return false;
  busy = true;
  let stop = false;
  const note = toastProgress(`Getting ${many(list.length)} ready`, { label: "Stop", run: () => (stop = true) });
  // Most are here and take no time: a note that flashes by says nothing
  const slow = setTimeout(() => note.step(`Getting ${many(list.length)} ready`), 700);
  try {
    const files: NamedBlob[] = [];
    for (const p of list) {
      if (stop) return false;
      const blob = await repo().getBlob(p.blobKey);
      if (blob) files.push({ blob, name: photoName(p) });
    }
    clearTimeout(slow);
    note.done();
    if (stop) return false;
    const result = files.length ? await shareFiles(files, title) : "failed";
    say({ result, asked: list.length, got: files.length, small: 0, online: navigator.onLine !== false }, "share");
    return (result === "shared" || result === "downloaded") && files.length === list.length;
  } finally {
    clearTimeout(slow);
    note.done();
    busy = false;
  }
}

/** Removes photos for everyone, with a way back for a few seconds. */
export async function removePhotos(list: Photo[]): Promise<void> {
  const note = toastProgress(`Deleting ${many(list.length)}`);
  const undo = await deletePhotos(list, (done) => list.length > 5 && note.step(`Deleting ${done} of ${many(list.length)}`));
  note.done();
  const one = list.length === 1;
  toast(one ? "Photo deleted" : `${many(list.length)} deleted`, {
    label: "Undo",
    run: () =>
      void undo().then(
        ({ full }) => {
          if (full) toastError(one ? "The album is full, so this photo is only on your phone now" : `The album is full, so ${many(full)} ${full === 1 ? "is" : "are"} only on your phone now`);
        },
        () => toastError(one ? "Couldn't put the photo back. Add it again from your gallery" : "Couldn't put all of them back. Add the missing ones again from your gallery"),
      ),
  });
}
