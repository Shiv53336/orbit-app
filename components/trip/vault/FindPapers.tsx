"use client";

import { VAULT_CATEGORIES, type TripDoc, type VaultCategory } from "@/lib/types";
import { vaultCategoryLabel } from "@/lib/theme";
import type { VaultScope } from "@/lib/ui-state";
import { Icon } from "../../ui/Icon";

/** Search, the kinds of paper, and who can see them. Only the kinds this Vault holds are offered. */
export function FindPapers({ docs, query, onQuery, category, onCategory, scope, onScope }: { docs: TripDoc[]; query: string; onQuery: (q: string) => void; category: "All" | VaultCategory; onCategory: (c: "All" | VaultCategory) => void; scope: VaultScope; onScope: (s: VaultScope) => void }) {
  const kinds = VAULT_CATEGORIES.filter((c) => c === category || docs.some((d) => d.category === c));
  const mine = docs.filter((d) => d.visibility === "private").length;
  return (
    <div className="vt-find">
      <div className="vt-search">
        <Icon name="search" className="w-5 h-5" strokeWidth={1.9} />
        <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Name, number or stop" aria-label="Search the papers by name, number or stop" className="td-wf" />
        {query && (
          <button type="button" onClick={() => onQuery("")} aria-label="Clear search">
            <Icon name="x" className="w-5 h-5" strokeWidth={1.9} />
          </button>
        )}
      </div>
      {kinds.length > 1 && (
        <div className="vt-kinds" role="group" aria-label="Kind of paper">
          {(["All", ...kinds] as const).map((c) => (
            <button key={c} type="button" aria-pressed={category === c} onClick={() => onCategory(c)}>
              {c === "All" ? "All kinds" : vaultCategoryLabel(c)}
            </button>
          ))}
        </div>
      )}
      {(mine > 0 || scope !== "all") && (
        <div className="pp-tabs" role="group" aria-label="Who can see them">
          {(
            [
              ["all", "All", docs.length],
              ["shared", "Shared", docs.length - mine],
              ["private", "Only me", mine],
            ] as const
          ).map(([key, label, n]) => (
            <button key={key} type="button" aria-pressed={scope === key} onClick={() => onScope(key)} className="tabular-nums">
              {label} {n}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
