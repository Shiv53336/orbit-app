/**
 * The travellers' names as a file for the hotel or the bus company: names only. No phone numbers, no payments and
 * nothing about IDs, food or health.
 */
import { guests, travellers } from "../agency";
import { csvFile, csvStyle, type CsvStyle } from "../pay/export";
import type { Trip } from "../types";

export function namesCsv(trip: Pick<Trip, "name" | "members" | "agency" | "ownerId">, style: CsvStyle = csvStyle()): string {
  const clients = new Set(guests(trip).map((m) => m.id));
  const all = [...travellers(trip)].sort((a, b) => a.name.localeCompare(b.name));
  return csvFile([["No.", "Name", ""], ...all.map((m, i) => [i + 1, m.name, clients.has(m.id) ? "" : "Tour leader"])], style);
}
