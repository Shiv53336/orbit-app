import { canManage, withUpdate } from "../agency";
import { currentTrip, purgeLater } from "../ops";
import { notifyTrip } from "../push";
import { repo } from "../repo";
import type { DocFile, MeetingPoint, Trip, UserId } from "../types";
import { fmtTime } from "../dates";
import { withMeetingPoint, withoutMeetingPoint } from "./meetingPoint";

/** Saving and removing a meeting point: always onto the trip as it is now, so two organisers' edits both stay (lib/merge.ts). */

/** A photo of the spot, kept like a trip document's file: everyone on the trip can open it, nobody else. */
export async function putMeetingPhoto(tripId: string, pointId: string, blob: Blob): Promise<DocFile> {
  const blobKey = `doc-${tripId}-${pointId}-${Date.now().toString(36)}`;
  await repo().putBlob(blobKey, blob);
  return { blobKey, name: "meeting-point.jpg", mime: blob.type || "image/jpeg", bytes: blob.size };
}

/** What the group reads as an update: "Meet at Gate 2 parking. The group leaves at 5:30 PM." and the note. The card on their plan has the map. */
export function meetingMessage(p: Pick<MeetingPoint, "name" | "leavesAt" | "note">): string {
  return [`Meet at ${p.name.trim()}.${p.leavesAt ? ` The group leaves at ${fmtTime(p.leavesAt)}.` : ""}`, p.note?.trim()].filter(Boolean).join("\n");
}

export async function saveMeetingPoint(tripId: string, point: MeetingPoint, tell: { by: UserId } | null): Promise<void> {
  const trip = await currentTrip(tripId);
  if (!trip) throw new Error("This trip isn't available");
  const before = trip.meetingPoints?.find((p) => p.id === point.id);
  const told = !!tell && canManage(trip, tell.by);
  await repo().updateTrip(tripId, { meetingPoints: withMeetingPoint(trip.meetingPoints, point), ...(told ? { updates: withUpdate(trip.updates, "meeting", meetingMessage(point), tell.by, point.at) } : {}) }, trip);
  if (told) notifyTrip(tripId, "update");
  if (before?.photo && before.photo.blobKey !== point.photo?.blobKey) purgeLater([before.photo.blobKey]);
}

/** Removes it and returns the undo; its photo goes once undo is no longer offered. */
export async function removeMeetingPoint(tripId: string, point: MeetingPoint): Promise<() => Promise<void>> {
  const trip = await currentTrip(tripId);
  if (trip) await repo().updateTrip(tripId, { meetingPoints: withoutMeetingPoint(trip.meetingPoints, point.id) }, trip);
  let back = false;
  if (point.photo) purgeLater([point.photo.blobKey], async () => !back);
  return async () => {
    back = true;
    const now: Trip | null = await currentTrip(tripId);
    if (now) await repo().updateTrip(tripId, { meetingPoints: withMeetingPoint(now.meetingPoints, point) }, now);
  };
}
