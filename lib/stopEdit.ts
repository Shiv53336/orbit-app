import { keptEnglish } from "./planText";
import { chipToneFor } from "./theme";
import type { LatLng, Stop, StopChip } from "./types";

/**
 * What the Edit stop page saves: only what was changed on it. The page shows a stop in simpler words than it is
 * stored in (tags as text, km without decimals), so writing every box back lost the rest: a tag its colour, 12.4 km
 * its .4, and the link an old trip keeps to its ticket.
 */

export const chipsToText = (chips: StopChip[] | undefined): string => (chips ?? []).map((c) => c.text).join(", ");

/** How many tags a stop keeps, and how long one can be. The page says so before anything is left out (tagsProblem). */
export const TAGS_MAX = 12;
export const TAG_MAX = 60;

const split = (text: string): string[] =>
  text
    .split(/[,،，、]/)
    .map((t) => t.trim())
    .filter(Boolean);

/** Why these tags can't be saved as they are, for the line under the box; null when they can. */
export function tagsProblem(text: string): string | null {
  const tags = split(text);
  const long = tags.find((t) => t.length > TAG_MAX);
  if (long) return `“${long.slice(0, 24).trim()}…” has ${long.length} letters. Keep each one to ${TAG_MAX}, or put it in the note.`;
  return tags.length > TAGS_MAX ? `A stop keeps ${TAGS_MAX} of these, and here are ${tags.length}. Take out ${tags.length - TAGS_MAX}.` : null;
}

/** Tags as typed, with a comma between. One the stop already has keeps its own colour. */
export function textToChips(text: string, before: StopChip[] = []): StopChip[] {
  return split(text)
    .slice(0, TAGS_MAX)
    .map((t) => before.find((c) => c.text === t) ?? { text: t.slice(0, TAG_MAX), tone: chipToneFor(t) });
}

export interface StopForm {
  name: string;
  note: string;
  time: string;
  coords: LatLng | null;
  /** Tags as text */
  tags: string;
  closesAt: string | null;
  stayMin: number | null;
  /** The switch, and how it stood when the page opened (a train is fixed without anyone saying so) */
  fixed: boolean;
  fixedAlready: boolean;
  /** The way to the next stop, when one of its boxes was changed */
  leg: Pick<Stop, "legOverride" | "legTime"> | null;
  /** Another stop follows now, or the stop is on another day */
  newNext: boolean;
}

const samePin = (a: LatLng | null | undefined, b: LatLng | null | undefined): boolean => (a?.lat ?? null) === (b?.lat ?? null) && (a?.lng ?? null) === (b?.lng ?? null);

/** The fields to change on `stop`; empty when nothing was. `undefined` takes a field off the stop. */
export function stopPatch(stop: Stop, form: StopForm): Partial<Stop> {
  const out: Partial<Stop> = {};
  const name = form.name.trim();
  const note = form.note.trim();
  if (form.time !== stop.time) {
    out.time = form.time;
    // Now it is somebody's own time, not a guess for the plan's "Morning"
    if (stop.said) out.said = undefined;
  }
  if (name !== stop.place.trim()) out.place = name;
  if (note !== (stop.note ?? "").trim()) out.note = note;
  if (!samePin(form.coords, stop.coords)) out.coords = form.coords;
  // English copies stay only while they say what the stop says
  const kept = keptEnglish(stop, out.place ?? stop.place, out.note ?? stop.note);
  if (stop.placeEn && !kept.placeEn) out.placeEn = undefined;
  if (stop.noteEn && !kept.noteEn && ("note" in out || "place" in out)) out.noteEn = undefined;
  // Renamed or pinned: the search for its pin is over (lib/import/latePins.ts)
  if (stop.pinQuery && ("place" in out || out.coords)) out.pinQuery = undefined;
  // ...and the pin is this person's, no longer the search's
  if (stop.pin && ("place" in out || "coords" in out)) out.pin = undefined;
  if (form.tags.trim() !== chipsToText(stop.chips)) out.chips = textToChips(form.tags, stop.chips);
  if ((form.closesAt || null) !== (stop.closesAt ?? null)) out.closesAt = form.closesAt || null;
  if ((form.stayMin ?? null) !== (stop.stayMin ?? null)) out.stayMin = form.stayMin;
  if (form.fixed !== form.fixedAlready) out.fixedTime = form.fixed;
  if (form.leg) Object.assign(out, form.leg);
  else if (form.newNext) {
    // A typed way on that names its next stop waits for that stop to follow again (lib/reorder.ts keptLeg); one from
    // before that can't tell
    if (stop.legOverride && !stop.legOverride.toStopId) out.legOverride = null;
    if (stop.legTime && !stop.legTime.toStopId) out.legTime = null;
  }
  return out;
}
