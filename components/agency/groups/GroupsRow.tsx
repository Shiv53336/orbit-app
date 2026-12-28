"use client";

/** The "Groups" row on the Manage tab: what the trip is split into, or what splitting is for. */
import { groupsOf } from "@/lib/groups/groups";
import { useTripData } from "../../trip/TripContext";
import { LinkRow } from "../kit";

export { GroupsSheet } from "./GroupsSheet";

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export function GroupsRow({ onClick }: { onClick: () => void }) {
  const { trip } = useTripData();
  const groups = groupsOf(trip);
  const buses = groups.filter((g) => g.kind === "bus").length;
  const families = groups.filter((g) => g.kind === "family").length;
  const lists = groups.filter((g) => g.kind === "list").length;
  const text = groups.length
    ? [buses ? count(buses, "bus", "buses") : "", families ? count(families, "family", "families") : "", lists ? count(lists, "list", "lists") : ""].filter(Boolean).join(" · ")
    : "Buses with their own roll call, families who share a room";
  return <LinkRow icon="users" title="Groups" text={text} onClick={onClick} />;
}
