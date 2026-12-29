/** What to say after photos were saved or shared: how many there are now, how many are missing, and why. Nothing to do with how it is done (lib/native.ts). */
export interface TakenOut {
  result: "saved" | "shared" | "downloaded" | "cancelled" | "failed" | "stopped";
  /** Asked for */
  asked: number;
  /** Really in the file, the gallery or the share */
  got: number;
  /** Of those, how many are the smaller copy because the original couldn't be had */
  small: number;
  online: boolean;
}

const photos = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;

/** The note, and whether it stays until it is closed: people delete their own copy when they read "Saved 12 photos". Null: nothing to say. */
export function savedNote(t: TakenOut, how: "save" | "share"): { text: string; stays: boolean } | null {
  if (t.result === "cancelled") return null;
  if (t.result === "stopped") return { text: t.got ? `Stopped. ${photos(t.got)} of ${t.asked} ${t.got === 1 ? "is" : "are"} in your gallery` : "Stopped. Nothing was saved", stays: false };
  const missing = t.asked - t.got;
  const why = t.online ? "aren't online yet, or were removed" : "aren't on this phone, and there's no signal";
  const whyOne = t.online ? "isn't online yet, or was removed" : "isn't on this phone, and there's no signal";
  if (!t.got) return { text: t.result === "failed" && missing ? (t.asked === 1 ? `Couldn't ${how} it. This photo ${whyOne}` : `Couldn't ${how} them. These photos ${why}`) : `Couldn't ${how} the photos`, stays: true };
  if (t.result === "failed") return { text: how === "save" ? `Couldn't save the ${t.asked === 1 ? "photo" : "photos"}. Check there's room on this phone` : "Couldn't share the photos", stays: true };
  const smaller = t.small ? `${t.got === 1 ? "It's" : t.small === t.got ? "They're" : `${t.small} ${t.small === 1 ? "is" : "are"}`} ${t.small === 1 ? "a smaller copy" : "smaller copies"}: ${t.online ? `the ${t.small === 1 ? "original hasn't" : "originals haven't"} been uploaded yet` : `there's no signal to get the ${t.small === 1 ? "original" : "originals"}`}` : "";
  const end = missing ? `. ${missing} ${missing === 1 ? "is" : "are"} missing: ${missing === 1 ? `it ${whyOne}` : `they ${why}`}` : "";
  if (how === "share") {
    if (t.result === "downloaded") return { text: `This device can't share photos, so ${t.got === 1 ? "it was" : "they were"} saved instead${end}`, stays: !!missing };
    return missing ? { text: `${t.got} of ${photos(t.asked)} went out${end}`, stays: true } : null;
  }
  // An old Android phone: the share menu did it, and what was picked there can't be known
  if (t.result === "shared") return missing || smaller ? { text: `${missing ? `${t.got} of ${photos(t.asked)} went out${end}` : ""}${missing && smaller ? ". " : ""}${smaller}`, stays: !!missing } : null;
  const where = t.result === "saved" ? " to your gallery" : t.got > 1 ? " in one .zip file" : "";
  const first = missing ? `Saved ${t.got} of ${photos(t.asked)}${where}` : t.asked === 1 ? `Photo saved${where}` : `Saved ${photos(t.got)}${where}`;
  return { text: `${first}${end}${smaller ? `. ${smaller}` : ""}`, stays: !!missing };
}
