import {
  EXPENSE_CATEGORIES,
  VAULT_CATEGORIES,
  type BadgeColor,
  type CollectionMap,
  type CollectionName,
  type DocType,
  type Expense,
  type ExpenseCategory,
  type Trip,
  type TripBadge,
  type TripDoc,
  type TripTheme,
  type VaultCategory,
} from "./types";

/**
 * v1 -> v2 data migration (Screens 2–6):
 *  - trips get a badge (from their colour theme)
 *  - stop -> ticket links move from Stop.docId onto TripDoc.stopId
 *  - docs get a Vault category + visibility
 *  - expenses move to the new categories
 * Pure functions so they can be unit-tested and reused by the Firebase importer.
 */

const THEME_COLOR: Record<TripTheme, BadgeColor> = {
  orbit: "indigo",
  sunset: "amber",
  forest: "emerald",
  ocean: "sky",
  blossom: "rose",
};

export function defaultBadge(theme: TripTheme): TripBadge {
  return { kind: "icon", icon: "compass", color: THEME_COLOR[theme] ?? "indigo" };
}

const DOC_CATEGORY: Record<DocType, VaultCategory> = {
  Ticket: "Tickets & Darshan",
  Hotel: "Hotels & Stays",
  "Permit / ID": "Personal IDs",
  Insurance: "Car & Road",
  Other: "Tickets & Darshan",
};

const EXPENSE_CATEGORY: Record<string, ExpenseCategory> = {
  Transport: "Car/Parking",
  Activities: "Tickets",
  Shopping: "Misc",
  Other: "Misc",
};

export function migrateExpense(e: Expense): Expense {
  if ((EXPENSE_CATEGORIES as readonly string[]).includes(e.category)) return e;
  return { ...e, category: EXPENSE_CATEGORY[e.category] ?? "Misc" };
}

/** Returns the doc unchanged when it's already v2. */
export function migrateDoc(d: TripDoc, trip: Trip | undefined): TripDoc {
  const legacy = d as TripDoc & { type?: DocType };
  const hasCategory = (VAULT_CATEGORIES as readonly string[]).includes(legacy.category);
  if (hasCategory && legacy.visibility && legacy.stopId !== undefined) return d;
  let stopId: string | null = legacy.stopId ?? null;
  let day = legacy.day ?? null;
  if (!stopId && trip) {
    trip.days.forEach((dd, i) => {
      const s = dd.stops.find((st) => st.docId === d.id);
      if (s && !stopId) {
        stopId = s.id;
        day = i + 1;
      }
    });
  }
  return {
    ...d,
    category: hasCategory ? legacy.category : DOC_CATEGORY[legacy.type ?? "Other"] ?? "Tickets & Darshan",
    visibility: legacy.visibility ?? "shared",
    stopId,
    day,
  };
}

/** Badge + drop the v1 Stop.docId links (they've been copied onto the docs first). */
export function migrateTrip(t: Trip): Trip {
  const hasLinks = t.days.some((d) => d.stops.some((s) => s.docId !== undefined));
  if (t.badge && !hasLinks) return t;
  return {
    ...t,
    badge: t.badge ?? defaultBadge(t.theme),
    days: hasLinks
      ? t.days.map((d) => ({
          ...d,
          stops: d.stops.map((s) => {
            if (s.docId === undefined) return s;
            const rest = { ...s };
            delete rest.docId;
            return rest;
          }),
        }))
      : t.days,
  };
}

type TripItems = { [K in CollectionName]?: Record<string, CollectionMap[K]> };

export interface DBShape {
  version: number;
  trips: Record<string, Trip>;
  items: Record<string, TripItems>;
}

export const DB_VERSION = 2;

/** Brings a stored DB up to the current version. Returns the same object when nothing changed. */
export function migrateDB(db: DBShape): DBShape {
  if (db.version >= DB_VERSION) return db;
  const trips: Record<string, Trip> = {};
  const items: Record<string, TripItems> = {};
  for (const [id, t] of Object.entries(db.trips ?? {})) {
    const col = db.items?.[id] ?? {};
    const docs: Record<string, TripDoc> = {};
    for (const [docId, d] of Object.entries(col.docs ?? {})) docs[docId] = migrateDoc(d, t);
    const expenses: Record<string, Expense> = {};
    for (const [eId, e] of Object.entries(col.expenses ?? {})) expenses[eId] = migrateExpense(e);
    items[id] = { ...col, docs, expenses };
    trips[id] = migrateTrip(t);
  }
  return { version: DB_VERSION, trips, items };
}
