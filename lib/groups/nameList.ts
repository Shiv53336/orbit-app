/**
 * The travellers' names as a file for the hotel or the bus company: names only. No phone numbers, no payments and
 * nothing about IDs, food or health.
 */
import { guests, travellers } from "../agency";
import { csvCell } from "../pay/export";
import type { Trip } from "../types";

export function namesCsv(trip: Pick<Trip, "name" | "members" | "agency" | "ownerId">): string {
  const clients = new Set(guests(trip).map((m) => m.id));
  const all = [...travellers(trip)].sort((a, b) => a.name.localeCompare(b.name));
  // The mark at the front tells Excel the file is UTF-8, so names in any script read right
  return "\ufeff" + [["No.", "Name", ""], ...all.map((m, i) => [i + 1, m.name, clients.has(m.id) ? "" : "Tour leader"])].map((r) => r.map(csvCell).join(",")).join("\r\n");
}
