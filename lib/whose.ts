import { canManage } from "./agency";
import { memberNow } from "./money";
import type { Photo, Trip, TripDoc, UserId } from "./types";

/**
 * Who may delete what someone added to a trip's Vault or Photos: the person who added it, and whoever runs the
 * trip (its owner; on an agency trip also the agency and its tour leaders). Any member could delete anyone's
 * ticket or photo, and after the Undo window the file was gone for the whole group.
 * The security rules say the same (firebase/firestore.rules, docs and photos).
 */
type TripLike = Pick<Trip, "ownerId" | "agency" | "members">;

export function runsTrip(trip: Pick<Trip, "ownerId" | "agency">, uid: UserId): boolean {
  return trip.ownerId === uid || canManage(trip, uid);
}

export function mayDeleteDoc(trip: TripLike, uid: UserId, doc: Pick<TripDoc, "createdBy">): boolean {
  return doc.createdBy === uid || runsTrip(trip, uid);
}

export function mayDeletePhoto(trip: TripLike, uid: UserId, photo: Pick<Photo, "uploaderMemberId" | "uploaderUid">): boolean {
  if (runsTrip(trip, uid)) return true;
  if (photo.uploaderUid) return photo.uploaderUid === uid;
  // Photos from before the uploader's account was kept: by their row in the trip (which may have been merged since)
  return memberNow(trip.members, photo.uploaderMemberId)?.userId === uid;
}
